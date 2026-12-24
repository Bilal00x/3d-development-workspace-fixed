import supabase from './db-client.js';
import {
  applyCors, parseBody, sendError, requireUser, requireProjectAccess, sanitizeText, sanitizeName,
  storageUpload, storagePublicUrl, storageSignedUrl, storageRemove, ASSET_BUCKET,
  logEvent, deliverWebhooks, contentTypeFor, checkProjectQuota,
} from './_lib.js';

/**
 * Export pipeline: .glb / .fbx / .zip produced in the browser and stored here.
 *  GET    /api/exports?project_id=1
 *  POST   /api/exports   -> store the produced file and register it
 *  GET    /api/exports?action=download&id=3 -> signed download URL
 *  DELETE /api/exports?id=3
 */
export default async function handler(req, res) {
  if (applyCors(req, res)) return;
  try {
    if (req.method === 'GET') {
      if (req.query.action === 'download') return await downloadUrl(req, res);
      const ctx = await requireUser(req, res);
      if (!ctx) return;
      const projectId = Number(req.query.project_id);
      const access = await requireProjectAccess(req, res, projectId, 'viewer');
      if (!access) return;
      const { data, error } = await supabase
        .from('exports')
        .select('*')
        .eq('project_id', projectId)
        .order('created_at', { ascending: false });
      if (error) throw error;
      // download_url is a public storage link; clients get signed links via ?action=download.
      return res.status(200).json({ exports: (data || []).map(({ download_url: _hidden, ...rest }) => rest) });
    }

    if (req.method === 'POST') {
      const ctx = await requireUser(req, res);
      if (!ctx) return;
      const body = parseBody(req);
      const projectId = Number(body.project_id);
      const access = await requireProjectAccess(req, res, projectId, 'editor');
      if (!access) return;
      const format = ['glb', 'fbx', 'zip', 'gltf'].includes(body.format) ? body.format : 'glb';
      const engine = sanitizeText(body.engine || 'generic', 40);
      const buffer = Buffer.from(body.data || '', 'base64');
      if (!buffer.length) return sendError(res, 400, 'Export payload is empty');
      const quotaError = await checkProjectQuota(projectId, buffer.length);
      if (quotaError) return sendError(res, 413, quotaError);

      const fileName = sanitizeName(body.name || `${engine}-export`, 100);
      const storagePath = `p${projectId}/exports/${Date.now()}-${fileName}.${format}`;
      await storageUpload(storagePath, buffer, contentTypeFor(format), ASSET_BUCKET);
      const publicUrl = await storagePublicUrl(storagePath);

      const { data, error } = await supabase
        .from('exports')
        .insert({
          project_id: projectId,
          asset_id: body.asset_id ? Number(body.asset_id) : null,
          format,
          engine,
          name: fileName,
          size_bytes: buffer.length,
          storage_path: storagePath,
          download_url: publicUrl,
          status: 'ready',
          created_by: ctx.email,
        })
        .select()
        .single();
      if (error) throw error;

      await logEvent({ projectId, assetId: data.asset_id, event: 'export.created', actor: ctx.email, meta: { format, engine, size: buffer.length } });
      await deliverWebhooks(projectId, 'export.created', { export: data });
      return res.status(201).json({ export: data });
    }

    if (req.method === 'DELETE') {
      const ctx = await requireUser(req, res);
      if (!ctx) return;
      const id = Number(req.query.id || parseBody(req).id);
      const { data: row } = await supabase.from('exports').select('*').eq('id', id).maybeSingle();
      if (!row) return sendError(res, 404, 'Export not found');
      const access = await requireProjectAccess(req, res, row.project_id, 'editor');
      if (!access) return;
      if (row.storage_path) await storageRemove(row.storage_path).catch(() => {});
      await supabase.from('exports').delete().eq('id', id);
      return res.status(200).json({ ok: true });
    }

    return sendError(res, 405, 'Method not allowed');
  } catch (err) {
    console.error('exports error', err);
    return sendError(res, 500, err.message || 'Unexpected server error');
  }
}

async function downloadUrl(req, res) {
  const ctx = await requireUser(req, res);
  if (!ctx) return;
  const id = Number(req.query.id);
  const { data: row } = await supabase.from('exports').select('*').eq('id', id).maybeSingle();
  if (!row) return sendError(res, 404, 'Export not found');
  const access = await requireProjectAccess(req, res, row.project_id, 'viewer');
  if (!access) return;
  const signed = await storageSignedUrl(row.storage_path, 900);
  await logEvent({ projectId: row.project_id, assetId: row.asset_id, event: 'export.downloaded', actor: ctx.email, meta: { format: row.format } });
  return res.status(200).json({ url: signed, expires_in: 900, export: row });
}
