import supabase from './db-client.js';
import {
  applyCors, parseBody, sendError, requireUser, requireProjectAccess, sanitizeText, sanitizeName,
  extOf, validateUpload, storageUpload, storagePublicUrl, storageRemove, ASSET_BUCKET, TMP_BUCKET,
  logEvent, deliverWebhooks, nowIso, MAX_UPLOAD_BYTES, ALLOWED_EXTENSIONS, contentTypeFor, checkProjectQuota,
} from './_lib.js';

/**
 * Resumable / chunked upload protocol.
 *
 *  POST /api/uploads?action=init    -> create a session, returns upload_id + chunk_size
 *  POST /api/uploads?action=chunk   -> upload one chunk (base64), returns received count
 *  POST /api/uploads?action=complete-> assemble chunks, store the file, create the asset
 *  POST /api/uploads?action=abort   -> discard a session and its temporary parts
 *  POST /api/uploads                 -> single-shot upload (small files)
 */
export default async function handler(req, res) {
  if (applyCors(req, res)) return;
  if (req.method !== 'POST') return sendError(res, 405, 'Method not allowed');
  const action = (req.query.action || 'single').toString();

  try {
    if (action === 'init') return await initSession(req, res);
    if (action === 'chunk') return await uploadChunk(req, res);
    if (action === 'complete') return await completeUpload(req, res);
    if (action === 'abort') return await abortSession(req, res);
    return await singleUpload(req, res);
  } catch (err) {
    console.error('uploads error', err);
    return sendError(res, 500, err.message || 'Unexpected server error');
  }
}

async function initSession(req, res) {
  const ctx = await requireUser(req, res);
  if (!ctx) return;
  const body = parseBody(req);
  const projectId = Number(body.project_id);
  const access = await requireProjectAccess(req, res, projectId, 'editor');
  if (!access) return;

  const filename = sanitizeName(body.filename || 'upload.bin', 140);
  const size = Number(body.size || 0);
  if (size <= 0) return sendError(res, 400, 'Invalid file size');
  // Without these checks a client could open a 1 TB session and make the server
  // allocate one temp object per chunk.
  if (size > MAX_UPLOAD_BYTES) return sendError(res, 413, 'File exceeds the upload limit');
  const ext = extOf(filename);
  if (!ALLOWED_EXTENSIONS.includes(ext)) return sendError(res, 400, `Unsupported file type ".${ext}"`);
  const quotaError = await checkProjectQuota(projectId, size);
  if (quotaError) return sendError(res, 413, quotaError);
  const chunkSize = Math.min(Math.max(Number(body.chunk_size) || 2 * 1024 * 1024, 256 * 1024), 3 * 1024 * 1024);
  const totalChunks = Math.max(1, Math.ceil(size / chunkSize));

  // Resume support: reuse an open session for the same file when the client
  // reports the same signature (name + size + last modified).
  const signature = `${filename}:${size}:${body.last_modified || 0}`;
  const { data: existing } = await supabase
    .from('upload_sessions')
    .select('*')
    .eq('project_id', projectId)
    .eq('signature', signature)
    .eq('user_email', ctx.email)
    .eq('status', 'open')
    .maybeSingle();
  if (existing) {
    return res.status(200).json({
      upload_id: existing.upload_id,
      chunk_size: existing.chunk_size,
      total_chunks: existing.total_chunks,
      received: existing.received || [],
      resumed: true,
    });
  }

  const uploadId = `up_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  const { data, error } = await supabase
    .from('upload_sessions')
    .insert({
      upload_id: uploadId,
      project_id: projectId,
      filename,
      mime_type: sanitizeText(body.mime_type || 'application/octet-stream', 120),
      size_bytes: size,
      chunk_size: chunkSize,
      total_chunks: totalChunks,
      received: [],
      status: 'open',
      storage_prefix: `${uploadId}`,
      signature,
      user_email: ctx.email,
    })
    .select()
    .single();
  if (error) throw error;
  return res.status(201).json({
    upload_id: data.upload_id,
    chunk_size: data.chunk_size,
    total_chunks: data.total_chunks,
    received: [],
    resumed: false,
  });
}

async function uploadChunk(req, res) {
  const ctx = await requireUser(req, res);
  if (!ctx) return;
  const body = parseBody(req);
  const uploadId = sanitizeText(body.upload_id, 80);
  const index = Number(body.index);
  if (!Number.isInteger(index)) return sendError(res, 400, 'Chunk index must be an integer');
  const { data: session } = await supabase.from('upload_sessions').select('*').eq('upload_id', uploadId).maybeSingle();
  if (!session) return sendError(res, 404, 'Upload session not found');
  const access = await requireProjectAccess(req, res, session.project_id, 'editor');
  if (!access) return;
  if (session.user_email !== ctx.email) return sendError(res, 403, 'This upload belongs to another user');
  if (session.status !== 'open') return sendError(res, 409, 'Upload session is no longer open');
  if (index < 0 || index >= session.total_chunks) return sendError(res, 400, 'Chunk index out of range');

  const buffer = Buffer.from(body.data || '', 'base64');
  if (!buffer.length) return sendError(res, 400, 'Empty chunk');
  const path = `${session.storage_prefix}/${index}.part`;
  await storageUpload(path, buffer, 'application/octet-stream', TMP_BUCKET);

  const received = Array.from(new Set([...(session.received || []), index])).sort((a, b) => a - b);
  const { data: updated } = await supabase
    .from('upload_sessions')
    .update({ received })
    .eq('upload_id', uploadId)
    .select()
    .single();
  return res.status(200).json({
    received,
    received_count: received.length,
    total_chunks: session.total_chunks,
    progress: Math.round((received.length / session.total_chunks) * 100),
  });
}

async function completeUpload(req, res) {
  const ctx = await requireUser(req, res);
  if (!ctx) return;
  const body = parseBody(req);
  const uploadId = sanitizeText(body.upload_id, 80);
  const { data: session } = await supabase.from('upload_sessions').select('*').eq('upload_id', uploadId).maybeSingle();
  if (!session) return sendError(res, 404, 'Upload session not found');
  const access = await requireProjectAccess(req, res, session.project_id, 'editor');
  if (!access) return;

  if (session.user_email !== ctx.email) return sendError(res, 403, 'This upload belongs to another user');
  if (session.status !== 'open') return sendError(res, 409, 'Upload session is no longer open');

  const received = session.received || [];
  if (received.length !== session.total_chunks) {
    return sendError(res, 409, `Upload incomplete: ${received.length}/${session.total_chunks} chunks received`);
  }

  // Assemble the chunks back into the original file.
  const parts = [];
  for (let i = 0; i < session.total_chunks; i += 1) {
    const path = `${session.storage_prefix}/${i}.part`;
    const { data, error } = await supabase.storage.from(TMP_BUCKET).download(path);
    if (error) throw new Error(`Missing chunk ${i}: ${error.message}`);
    const buf = Buffer.from(await data.arrayBuffer());
    parts.push(buf);
  }
  const fileBuffer = Buffer.concat(parts);
  if (fileBuffer.length !== Number(session.size_bytes)) {
    await supabase.from('upload_sessions').update({ status: 'failed' }).eq('upload_id', uploadId);
    return sendError(res, 400, 'Assembled file size does not match the declared size');
  }

  // Validate the *assembled* bytes, not the client metadata.
  const validation = validateUpload({ buffer: fileBuffer, filename: session.filename, declaredSize: fileBuffer.length });
  if (!validation.ok) {
    await supabase.from('upload_sessions').update({ status: 'failed' }).eq('upload_id', uploadId);
    return sendError(res, 400, validation.error);
  }

  const quotaError = await checkProjectQuota(session.project_id, fileBuffer.length);
  if (quotaError) {
    await supabase.from('upload_sessions').update({ status: 'failed' }).eq('upload_id', uploadId);
    return sendError(res, 413, quotaError);
  }

  const ext = validation.ext;
  const assetName = sanitizeName(body.name || session.filename, 120);
  const storagePath = `p${session.project_id}/${Date.now()}-${assetName}.${ext}`;
  await storageUpload(storagePath, fileBuffer, contentTypeFor(ext), ASSET_BUCKET);
  const publicUrl = await storagePublicUrl(storagePath);

  const { data: asset, error: insertError } = await supabase
    .from('assets')
    .insert({
      project_id: session.project_id,
      folder_id: body.folder_id || null,
      name: assetName,
      original_name: session.filename,
      kind: classify(ext),
      mime_type: contentTypeFor(ext),
      extension: ext,
      size_bytes: fileBuffer.length,
      storage_path: storagePath,
      public_url: publicUrl,
      thumbnail_url: body.thumbnail_url || null,
      width: body.width || null,
      height: body.height || null,
      tags: Array.isArray(body.tags) ? body.tags.slice(0, 24) : [],
      status: 'ready',
      version: 1,
      uploaded_by: ctx.email,
    })
    .select()
    .single();
  if (insertError) throw insertError;

  // Clean up the temporary parts.
  const tmpPaths = Array.from({ length: session.total_chunks }, (_, i) => `${session.storage_prefix}/${i}.part`);
  await storageRemove(tmpPaths, TMP_BUCKET).catch(() => {});
  await supabase.from('upload_sessions').update({ status: 'completed', completed_at: nowIso() }).eq('upload_id', uploadId);

  await logEvent({ projectId: session.project_id, assetId: asset.id, event: 'asset.uploaded', actor: ctx.email, meta: { size: fileBuffer.length, kind: asset.kind } });
  await deliverWebhooks(session.project_id, 'asset.uploaded', { asset });
  return res.status(201).json({ asset, upload_id: uploadId });
}

async function abortSession(req, res) {
  const ctx = await requireUser(req, res);
  if (!ctx) return;
  const body = parseBody(req);
  const uploadId = sanitizeText(body.upload_id, 80);
  const { data: session } = await supabase.from('upload_sessions').select('*').eq('upload_id', uploadId).maybeSingle();
  if (!session) return res.status(200).json({ ok: true });
  const access = await requireProjectAccess(req, res, session.project_id, 'editor');
  if (!access) return;
  const tmpPaths = Array.from({ length: session.total_chunks }, (_, i) => `${session.storage_prefix}/${i}.part`);
  await storageRemove(tmpPaths, TMP_BUCKET).catch(() => {});
  await supabase.from('upload_sessions').update({ status: 'aborted' }).eq('upload_id', uploadId);
  return res.status(200).json({ ok: true });
}

async function singleUpload(req, res) {
  const ctx = await requireUser(req, res);
  if (!ctx) return;
  const body = parseBody(req);
  const projectId = Number(body.project_id);
  const access = await requireProjectAccess(req, res, projectId, 'editor');
  if (!access) return;

  const filename = sanitizeName(body.filename || 'upload.bin', 140);
  const buffer = Buffer.from(body.data || '', 'base64');
  const validation = validateUpload({ buffer, filename, declaredSize: buffer.length });
  if (!validation.ok) return sendError(res, 400, validation.error);
  const quotaError = await checkProjectQuota(projectId, buffer.length);
  if (quotaError) return sendError(res, 413, quotaError);

  const ext = validation.ext;
  const storagePath = `p${projectId}/${Date.now()}-${filename}.${ext}`;
  await storageUpload(storagePath, buffer, contentTypeFor(ext), ASSET_BUCKET);
  const publicUrl = await storagePublicUrl(storagePath);
  const assetName = sanitizeName(body.name || filename, 120);

  const { data: asset, error } = await supabase
    .from('assets')
    .insert({
      project_id: projectId,
      folder_id: body.folder_id || null,
      name: assetName,
      original_name: filename,
      kind: classify(ext),
      mime_type: contentTypeFor(ext),
      extension: ext,
      size_bytes: buffer.length,
      storage_path: storagePath,
      public_url: publicUrl,
      thumbnail_url: body.thumbnail_url || null,
      width: body.width || null,
      height: body.height || null,
      tags: Array.isArray(body.tags) ? body.tags.slice(0, 24) : [],
      status: 'ready',
      version: 1,
      uploaded_by: ctx.email,
    })
    .select()
    .single();
  if (error) throw error;

  await logEvent({ projectId, assetId: asset.id, event: 'asset.uploaded', actor: ctx.email, meta: { size: buffer.length } });
  await deliverWebhooks(projectId, 'asset.uploaded', { asset });
  return res.status(201).json({ asset });
}

function classify(ext) {
  if (['glb', 'gltf', 'fbx', 'obj'].includes(ext)) return 'model';
  if (['png', 'jpg', 'jpeg', 'webp', 'ktx2', 'basis', 'exr', 'hdr', 'tga'].includes(ext)) return 'texture';
  if (['mp4', 'webm', 'wav'].includes(ext)) return 'audio';
  if (['json'].includes(ext)) return 'scene';
  return 'other';
}
