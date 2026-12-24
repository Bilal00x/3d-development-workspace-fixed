import supabase from './db-client.js';
import {
  applyCors, parseBody, sendError, requireUser, requireProjectAccess, sanitizeText,
  logEvent, deliverWebhooks, nowIso,
} from './_lib.js';

/**
 * Scene version history (save / list / restore / delete + autosave).
 *  GET    /api/scene-versions?project_id=1&asset_id=2
 *  POST   /api/scene-versions          -> save a new version
 *  PUT    /api/scene-versions          -> restore a version (returns the document)
 *  DELETE /api/scene-versions?id=3
 */
export default async function handler(req, res) {
  if (applyCors(req, res)) return;
  try {
    if (req.method === 'GET') return await listVersions(req, res);
    if (req.method === 'POST') return await saveVersion(req, res);
    if (req.method === 'PUT') return await restoreVersion(req, res);
    if (req.method === 'DELETE') return await deleteVersion(req, res);
    return sendError(res, 405, 'Method not allowed');
  } catch (err) {
    console.error('scene-versions error', err);
    return sendError(res, 500, err.message || 'Unexpected server error');
  }
}

async function listVersions(req, res) {
  const ctx = await requireUser(req, res);
  if (!ctx) return;
  const projectId = Number(req.query.project_id);
  const access = await requireProjectAccess(req, res, projectId, 'viewer');
  if (!access) return;
  let query = supabase.from('scene_versions').select('*').eq('project_id', projectId);
  if (req.query.asset_id) query = query.eq('asset_id', Number(req.query.asset_id));
  const { data, error } = await query.order('created_at', { ascending: false });
  if (error) throw error;
  return res.status(200).json({ versions: data || [] });
}

async function saveVersion(req, res) {
  const ctx = await requireUser(req, res);
  if (!ctx) return;
  const body = parseBody(req);
  const projectId = Number(body.project_id);
  const access = await requireProjectAccess(req, res, projectId, 'editor');
  if (!access) return;
  const doc = body.document;
  if (!doc || typeof doc !== 'object') return sendError(res, 400, 'A scene document is required');

  const assetId = Number(body.asset_id) || null;
  if (assetId) {
    // The asset must belong to the project the caller was authorised for.
    const { data: asset } = await supabase.from('assets').select('project_id').eq('id', assetId).maybeSingle();
    if (!asset || asset.project_id !== projectId) return sendError(res, 404, 'Asset not found in this project');
  }
  const isAutosave = Boolean(body.autosave);
  const label = sanitizeText(body.label || (isAutosave ? 'Autosave' : 'Manual save'), 80);

  // Autosaves keep only the newest snapshot for the same scene.
  if (isAutosave && assetId) {
    await supabase.from('scene_versions').delete().eq('asset_id', assetId).eq('project_id', projectId).eq('autosave', true);
  }

  const { data: latest } = await supabase
    .from('scene_versions')
    .select('version')
    .eq('project_id', projectId)
    .eq('asset_id', assetId)
    .order('version', { ascending: false })
    .limit(1);
  const nextVersion = (latest?.[0]?.version || 0) + 1;

  const payload = JSON.stringify(doc);
  if (payload.length > 20 * 1024 * 1024) return sendError(res, 413, 'Scene document is too large (20 MB max)');
  const { data, error } = await supabase
    .from('scene_versions')
    .insert({
      project_id: projectId,
      asset_id: assetId,
      version: nextVersion,
      label,
      note: sanitizeText(body.note || '', 300),
      data: doc,
      autosave: isAutosave,
      size_bytes: payload.length,
      created_by: ctx.email,
    })
    .select()
    .single();
  if (error) throw error;
  if (!isAutosave) {
    await logEvent({ projectId, assetId, event: 'scene.version_saved', actor: ctx.email, meta: { version: nextVersion } });
    await deliverWebhooks(projectId, 'scene.version_saved', { version: data });
  }
  return res.status(201).json({ version: data });
}

async function restoreVersion(req, res) {
  const ctx = await requireUser(req, res);
  if (!ctx) return;
  const body = parseBody(req);
  const versionId = Number(body.id || req.query.id);
  const { data: version } = await supabase.from('scene_versions').select('*').eq('id', versionId).maybeSingle();
  if (!version) return sendError(res, 404, 'Version not found');
  const access = await requireProjectAccess(req, res, version.project_id, 'editor');
  if (!access) return;
  await logEvent({ projectId: version.project_id, assetId: version.asset_id, event: 'scene.version_restored', actor: ctx.email, meta: { version: version.version } });
  return res.status(200).json({ version, document: version.data });
}

async function deleteVersion(req, res) {
  const ctx = await requireUser(req, res);
  if (!ctx) return;
  const id = Number(req.query.id || parseBody(req).id);
  const { data: version } = await supabase.from('scene_versions').select('*').eq('id', id).maybeSingle();
  if (!version) return sendError(res, 404, 'Version not found');
  const access = await requireProjectAccess(req, res, version.project_id, 'editor');
  if (!access) return;
  await supabase.from('scene_versions').delete().eq('id', id);
  return res.status(200).json({ ok: true });
}
