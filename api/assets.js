import supabase from './db-client.js';
import {
  applyCors, parseBody, sendError, requireUser, requireProjectAccess, sanitizeText, sanitizeName,
  extOf, logEvent, deliverWebhooks, nowIso, isHttpUrl, ASSET_BUCKET,
} from './_lib.js';

/**
 * Asset library: files, folders, tags, search, filters and bulk actions.
 * GET    /api/assets?project_id=1&search=&tag=&kind=&folder_id=
 * POST   /api/assets                  -> register an asset row (after upload)
 * PUT    /api/assets                  -> rename / retag / move
 * DELETE /api/assets?ids=1,2,3        -> bulk delete
 * GET    /api/assets?resource=folders&project_id=1
 * POST   /api/assets?resource=folders -> create folder
 * DELETE /api/assets?resource=folders&folder_id=1
 */
export default async function handler(req, res) {
  if (applyCors(req, res)) return;
  const resource = (req.query.resource || 'assets').toString();

  try {
    if (resource === 'folders') return await folderRoutes(req, res);

    if (req.method === 'GET') {
      const ctx = await requireUser(req, res);
      if (!ctx) return;
      const projectId = Number(req.query.project_id);
      if (!projectId) return sendError(res, 400, 'project_id is required');
      const { role } = await requireProjectAccess(req, res, projectId, 'viewer');
      if (!role) return;

      let query = supabase.from('assets').select('*').eq('project_id', projectId);
      if (req.query.folder_id) query = query.eq('folder_id', Number(req.query.folder_id));
      if (req.query.kind) query = query.eq('kind', req.query.kind);
      if (req.query.tag) query = query.contains('tags', [req.query.tag]);
      if (req.query.search) query = query.ilike('name', `%${searchTerm(req.query.search)}%`);
      const { data, error } = await query.order('created_at', { ascending: false });
      if (error) throw error;
      return res.status(200).json({ assets: data || [] });
    }

    if (req.method === 'POST') {
      const body = parseBody(req);
      const projectId = Number(body.project_id);
      const access = await requireProjectAccess(req, res, projectId, 'editor');
      if (!access) return;
      const folderError = await checkFolder(body.folder_id, projectId);
      if (folderError) return sendError(res, 400, folderError);

      const name = sanitizeName(body.name || body.original_name || 'untitled', 120);
      const { data, error } = await supabase
        .from('assets')
        .insert({
          project_id: projectId,
          folder_id: body.folder_id || null,
          name,
          original_name: sanitizeName(body.original_name || name, 140),
          kind: ['model', 'texture', 'audio', 'scene', 'archive', 'other'].includes(body.kind) ? body.kind : 'other',
          mime_type: sanitizeText(body.mime_type || 'application/octet-stream', 120),
          extension: extOf(body.original_name || name),
          size_bytes: Number(body.size_bytes || 0),
          // A client may only reference files inside its own project prefix; otherwise
          // a later DELETE would remove storage objects that belong to someone else.
          storage_path: ownStoragePath(body.storage_path, projectId),
          public_url: isHttpUrl(body.public_url) ? sanitizeText(body.public_url, 500) : null,
          thumbnail_url: isHttpUrl(body.thumbnail_url) ? sanitizeText(body.thumbnail_url, 500) : null,
          source_url: isHttpUrl(body.source_url) ? sanitizeText(body.source_url, 500) : null,
          width: body.width || null,
          height: body.height || null,
          tags: Array.isArray(body.tags) ? body.tags.map((t) => sanitizeText(String(t), 30)).slice(0, 24) : [],
          status: body.status === 'processing' ? 'processing' : 'ready',
          version: Number(body.version || 1),
          uploaded_by: access.email,
          notes: sanitizeText(body.notes || '', 500),
        })
        .select()
        .single();
      if (error) throw error;
      await logEvent({ projectId, assetId: data.id, event: 'asset.created', actor: access.email, meta: { kind: data.kind } });
      await deliverWebhooks(projectId, 'asset.created', { asset: data });
      return res.status(201).json({ asset: data });
    }

    if (req.method === 'PUT') {
      const body = parseBody(req);
      const ids = Array.isArray(body.ids) ? body.ids.map(Number) : [Number(body.id)].filter(Boolean);
      if (!ids.length) return sendError(res, 400, 'No asset id supplied');

      // Every id must exist and belong to ONE project the caller can edit.
      // (Checking only the first row would let a caller touch other projects' assets.)
      const scope = await assetsScope(ids);
      if (scope.error) return sendError(res, scope.status, scope.error);
      const access = await requireProjectAccess(req, res, scope.projectId, 'editor');
      if (!access) return;

      const patch = { updated_at: nowIso() };
      if (body.name !== undefined) patch.name = sanitizeName(body.name, 120);
      if (body.tags !== undefined) patch.tags = Array.isArray(body.tags) ? body.tags.map((t) => sanitizeText(String(t), 30)).slice(0, 24) : [];
      if (body.folder_id !== undefined) {
        const folderError = await checkFolder(body.folder_id, scope.projectId);
        if (folderError) return sendError(res, 400, folderError);
        patch.folder_id = body.folder_id ? Number(body.folder_id) : null;
      }
      if (body.notes !== undefined) patch.notes = sanitizeText(body.notes, 500);
      if (body.status !== undefined) patch.status = sanitizeText(body.status, 30);
      if (body.version !== undefined) patch.version = Number(body.version);

      const { data, error } = await supabase
        .from('assets')
        .update(patch)
        .in('id', ids)
        .eq('project_id', scope.projectId)
        .select();
      if (error) throw error;
      await deliverWebhooks(scope.projectId, 'asset.updated', { ids });
      return res.status(200).json({ assets: data });
    }

    if (req.method === 'DELETE') {
      const body = parseBody(req);
      const ids = String(req.query.ids || body.ids || '')
        .split(',')
        .map((v) => Number(v))
        .filter(Boolean);
      if (!ids.length) return sendError(res, 400, 'No asset id supplied');

      const scope = await assetsScope(ids);
      if (scope.error) return sendError(res, scope.status, scope.error);
      const access = await requireProjectAccess(req, res, scope.projectId, 'editor');
      if (!access) return;

      const { data: existing } = await supabase.from('assets').select('id, storage_path').in('id', ids).eq('project_id', scope.projectId);
      const paths = (existing || []).map((a) => a.storage_path).filter(Boolean);
      if (paths.length) await supabase.storage.from(ASSET_BUCKET).remove(paths).catch(() => {});
      await supabase.from('scene_versions').delete().in('asset_id', ids).eq('project_id', scope.projectId);
      const { error } = await supabase.from('assets').delete().in('id', ids).eq('project_id', scope.projectId);
      if (error) throw error;
      await logEvent({ projectId: scope.projectId, event: 'asset.deleted', actor: access.email, meta: { ids } });
      await deliverWebhooks(scope.projectId, 'asset.deleted', { ids });
      return res.status(200).json({ ok: true, deleted: ids.length });
    }

    return sendError(res, 405, 'Method not allowed');
  } catch (err) {
    console.error('assets error', err);
    return sendError(res, 500, err.message || 'Unexpected server error');
  }
}

/** Resolve the single project that owns all of `ids`. */
async function assetsScope(ids) {
  const { data: rows, error } = await supabase.from('assets').select('id, project_id').in('id', ids);
  if (error) throw error;
  if (!rows || rows.length !== new Set(ids).size) return { error: 'Asset not found', status: 404 };
  const projects = new Set(rows.map((r) => r.project_id));
  if (projects.size !== 1) return { error: 'Assets must belong to the same project', status: 400 };
  return { projectId: rows[0].project_id };
}

/** Returns an error message if the folder is missing or belongs to another project. */
async function checkFolder(folderId, projectId) {
  if (!folderId) return null;
  const { data } = await supabase.from('folders').select('project_id').eq('id', Number(folderId)).maybeSingle();
  if (!data || data.project_id !== projectId) return 'Folder not found in this project';
  return null;
}

function ownStoragePath(value, projectId) {
  const path = sanitizeText(value || '', 400);
  return path.startsWith(`p${projectId}/`) ? path : null;
}

function searchTerm(value) {
  // Escape LIKE wildcards so user input is matched literally.
  return sanitizeText(String(value), 80).replace(/[%_\\]/g, (c) => `\\${c}`);
}

async function folderRoutes(req, res) {
  if (req.method === 'GET') {
    const ctx = await requireUser(req, res);
    if (!ctx) return;
    const projectId = Number(req.query.project_id);
    const access = await requireProjectAccess(req, res, projectId, 'viewer');
    if (!access) return;
    const { data, error } = await supabase
      .from('folders')
      .select('*')
      .eq('project_id', projectId)
      .order('name', { ascending: true });
    if (error) throw error;
    return res.status(200).json({ folders: data || [] });
  }

  if (req.method === 'POST') {
    const body = parseBody(req);
    const projectId = Number(body.project_id);
    const access = await requireProjectAccess(req, res, projectId, 'editor');
    if (!access) return;
    const name = sanitizeName(body.name, 80);
    if (!name) return sendError(res, 400, 'Folder name is required');
    const parentError = await checkFolder(body.parent_id, projectId);
    if (parentError) return sendError(res, 400, parentError);
    const color = /^#[0-9a-fA-F]{3,8}$/.test(body.color || '') ? body.color : '#6366f1';
    const { data, error } = await supabase
      .from('folders')
      .insert({
        project_id: projectId,
        name,
        parent_id: body.parent_id || null,
        color,
      })
      .select()
      .single();
    if (error) throw error;
    return res.status(201).json({ folder: data });
  }

  if (req.method === 'DELETE') {
    const folderId = Number(req.query.folder_id || parseBody(req).folder_id);
    const { data: folder } = await supabase.from('folders').select('*').eq('id', folderId).maybeSingle();
    if (!folder) return sendError(res, 404, 'Folder not found');
    const access = await requireProjectAccess(req, res, folder.project_id, 'editor');
    if (!access) return;
    await supabase.from('assets').update({ folder_id: null }).eq('folder_id', folderId).eq('project_id', folder.project_id);
    await supabase.from('folders').delete().eq('id', folderId);
    return res.status(200).json({ ok: true });
  }

  return sendError(res, 405, 'Method not allowed');
}
