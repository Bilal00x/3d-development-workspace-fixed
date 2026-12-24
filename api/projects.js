import supabase from './db-client.js';
import {
  applyCors, parseBody, sendError, requireUser, requireProjectAccess, sanitizeText, sanitizeName,
  slugify, getMembership, notify, queueEmail, logEvent, deliverWebhooks, nowIso,
} from './_lib.js';

/**
 * Projects + team membership + invitations.
 * GET    /api/projects                 -> list projects for the signed-in user
 * GET    /api/projects?id=1            -> single project + members + stats
 * POST   /api/projects                 -> create project (owner)
 * PUT    /api/projects                 -> update project
 * DELETE /api/projects?id=1            -> delete project
 * POST   /api/projects?action=invite   -> invite a member
 * PUT    /api/projects?action=member   -> change a member role
 * POST   /api/projects?action=accept   -> accept an invitation
 * DELETE /api/projects?action=member   -> remove a member
 */
export default async function handler(req, res) {
  if (applyCors(req, res)) return;
  const action = (req.query.action || '').toString();

  try {
    if (action === 'invite') return await inviteMember(req, res);
    if (action === 'member') {
      if (req.method === 'PUT') return await updateMember(req, res);
      if (req.method === 'DELETE') return await removeMember(req, res);
      return sendError(res, 405, 'Method not allowed');
    }
    if (action === 'accept') return await acceptInvite(req, res);

    if (req.method === 'GET') {
      const id = req.query.id ? Number(req.query.id) : null;
      if (id) return await getProject(req, res, id);
      return await listProjects(req, res);
    }
    if (req.method === 'POST') return await createProject(req, res);
    if (req.method === 'PUT') return await updateProject(req, res);
    if (req.method === 'DELETE') return await deleteProject(req, res);
    return sendError(res, 405, 'Method not allowed');
  } catch (err) {
    console.error('projects error', err);
    return sendError(res, 500, err.message || 'Unexpected server error');
  }
}

async function listProjects(req, res) {
  const ctx = await requireUser(req, res);
  if (!ctx) return;
  const { data: owned } = await supabase
    .from('projects')
    .select('*')
    .eq('owner_email', ctx.email)
    .order('updated_at', { ascending: false });
  const { data: memberships } = await supabase
    .from('project_members')
    .select('*')
    .eq('user_email', ctx.email)
    .eq('status', 'active');
  const memberProjectIds = (memberships || []).map((m) => m.project_id);
  let shared = [];
  if (memberProjectIds.length) {
    const { data } = await supabase
      .from('projects')
      .select('*')
      .in('id', memberProjectIds)
      .order('updated_at', { ascending: false });
    shared = data || [];
  }
  const all = [...(owned || []), ...shared.filter((p) => !(owned || []).some((o) => o.id === p.id))];
  // Only read usage for projects this user can see (never the whole table).
  const visibleIds = all.map((p) => p.id);
  const { data: assets } = visibleIds.length
    ? await supabase.from('assets').select('project_id, size_bytes').in('project_id', visibleIds)
    : { data: [] };
  const usage = {};
  const assetCount = {};
  for (const a of assets || []) {
    usage[a.project_id] = (usage[a.project_id] || 0) + Number(a.size_bytes || 0);
    assetCount[a.project_id] = (assetCount[a.project_id] || 0) + 1;
  }

  return res.status(200).json({
    projects: all.map((p) => ({
      ...p,
      role: p.owner_email === ctx.email ? 'owner' : (memberships || []).find((m) => m.project_id === p.id)?.role || 'viewer',
      storage_bytes: usage[p.id] || 0,
      asset_count: assetCount[p.id] || 0,
    })),
  });
}

async function getProject(req, res, id) {
  const ctx = await requireUser(req, res);
  if (!ctx) return;
  const { data: project } = await supabase.from('projects').select('*').eq('id', id).maybeSingle();
  if (!project) return sendError(res, 404, 'Project not found');
  const { role } = await getMembership(id, ctx.email);
  if (!role) return sendError(res, 403, 'You do not have access to this project');

  const { data: members } = await supabase
    .from('project_members')
    .select('*')
    .eq('project_id', id)
    .order('created_at', { ascending: true });
  const { data: assets } = await supabase.from('assets').select('*').eq('project_id', id).order('created_at', { ascending: false });
  const { data: scenes } = await supabase
    .from('scene_versions')
    .select('id, asset_id, version, label, created_at, created_by, autosave')
    .eq('project_id', id)
    .order('created_at', { ascending: false })
    .limit(25);
  const storageBytes = (assets || []).reduce((sum, a) => sum + Number(a.size_bytes || 0), 0);

  return res.status(200).json({
    project: { ...project, role, storage_bytes: storageBytes, asset_count: (assets || []).length },
    members: members || [],
    assets: assets || [],
    versions: scenes || [],
  });
}

async function createProject(req, res) {
  const ctx = await requireUser(req, res);
  if (!ctx) return;
  const body = parseBody(req);
  const name = sanitizeName(body.name, 90);
  if (!name) return sendError(res, 400, 'Project name is required');
  const slug = slugify(name);
  const { data: existing } = await supabase.from('projects').select('id').eq('slug', slug).maybeSingle();
  const finalSlug = existing ? `${slug}-${Date.now().toString(36).slice(-4)}` : slug;

  const { data: project, error } = await supabase
    .from('projects')
    .insert({
      name,
      slug: finalSlug,
      description: sanitizeText(body.description || '', 400),
      engine: sanitizeText(body.engine || 'unity', 40),
      status: 'active',
      owner_email: ctx.email,
      owner_id: ctx.id,
      color: /^#[0-9a-fA-F]{3,8}$/.test(body.color || '') ? body.color : '#6366f1',
    })
    .select()
    .single();
  if (error) throw error;

  await supabase.from('project_members').insert({
    project_id: project.id,
    user_email: ctx.email,
    user_id: ctx.id,
    role: 'owner',
    status: 'active',
  });
  await logEvent({ projectId: project.id, event: 'project_created', actor: ctx.email });
  return res.status(201).json({ project });
}

async function updateProject(req, res) {
  const body = parseBody(req);
  const id = Number(body.id || req.query.id);
  const access = await requireProjectAccess(req, res, id, 'editor');
  if (!access) return;
  const patch = {};
  if (body.name !== undefined) patch.name = sanitizeName(body.name, 90);
  if (body.description !== undefined) patch.description = sanitizeText(body.description, 400);
  if (body.engine !== undefined) patch.engine = sanitizeText(body.engine, 40);
  if (body.status !== undefined) patch.status = sanitizeText(body.status, 30);
  if (body.thumbnail_url !== undefined) patch.thumbnail_url = sanitizeText(body.thumbnail_url, 500);
  patch.updated_at = nowIso();
  const { data, error } = await supabase.from('projects').update(patch).eq('id', id).select().single();
  if (error) throw error;
  return res.status(200).json({ project: data });
}

async function deleteProject(req, res) {
  const id = Number(req.query.id || parseBody(req).id);
  const access = await requireProjectAccess(req, res, id, 'owner');
  if (!access) return;
  const { data: assets } = await supabase.from('assets').select('id, storage_path').eq('project_id', id);
  const { data: exportRows } = await supabase.from('exports').select('storage_path').eq('project_id', id);
  const paths = [...(assets || []), ...(exportRows || [])].map((r) => r.storage_path).filter(Boolean);
  if (paths.length) {
    // Awaited: a serverless function may be frozen as soon as the response is sent.
    await supabase.storage.from('scene-assets').remove(paths).catch((err) => console.error('storage cleanup failed', err.message));
  }
  await supabase.from('assets').delete().eq('project_id', id);
  await supabase.from('exports').delete().eq('project_id', id);
  await supabase.from('scene_versions').delete().eq('project_id', id);
  await supabase.from('comments').delete().eq('project_id', id);
  await supabase.from('project_members').delete().eq('project_id', id);
  await supabase.from('folders').delete().eq('project_id', id);
  await supabase.from('webhooks').delete().eq('project_id', id);
  await supabase.from('upload_sessions').delete().eq('project_id', id);
  const { error } = await supabase.from('projects').delete().eq('id', id);
  if (error) throw error;
  return res.status(200).json({ ok: true });
}

async function inviteMember(req, res) {
  const body = parseBody(req);
  const projectId = Number(body.project_id);
  const access = await requireProjectAccess(req, res, projectId, 'owner');
  if (!access) return;
  const email = sanitizeText(body.email, 160).toLowerCase();
  if (!email || !email.includes('@')) return sendError(res, 400, 'A valid email address is required');
  const role = ['editor', 'viewer'].includes(body.role) ? body.role : 'viewer';

  const { data: existing } = await supabase
    .from('project_members')
    .select('*')
    .eq('project_id', projectId)
    .eq('user_email', email)
    .maybeSingle();
  if (existing) {
    if (existing.role === 'owner') return sendError(res, 400, 'The project owner cannot be re-invited');
    // Changing a role does not accept an invitation: the invitee must still accept it.
    const { data } = await supabase
      .from('project_members')
      .update({ role })
      .eq('id', existing.id)
      .select()
      .single();
    return res.status(200).json({ member: data, invited: false });
  }
  const { data, error } = await supabase
    .from('project_members')
    .insert({
      project_id: projectId,
      user_email: email,
      role,
      status: 'invited',
      invited_by: access.email,
    })
    .select()
    .single();
  if (error) throw error;
  await notify({ email, type: 'invite', title: 'You were invited to a project', body: `${access.email} invited you as ${role}.`, link: `/project/${projectId}` });
  await queueEmail({ to: email, subject: 'SceneHub project invitation', body: `You were invited to project #${projectId} as ${role}.` });
  await deliverWebhooks(projectId, 'member.invited', { email, role });
  return res.status(201).json({ member: data, invited: true });
}

async function updateMember(req, res) {
  const body = parseBody(req);
  const memberId = Number(body.member_id);
  const { data: member } = await supabase.from('project_members').select('*').eq('id', memberId).maybeSingle();
  if (!member) return sendError(res, 404, 'Member not found');
  const access = await requireProjectAccess(req, res, member.project_id, 'owner');
  if (!access) return;
  if (member.role === 'owner') return sendError(res, 400, 'The owner role cannot be changed here');
  const role = ['editor', 'viewer'].includes(body.role) ? body.role : member.role;
  const { data, error } = await supabase
    .from('project_members')
    .update({ role })
    .eq('id', memberId)
    .select()
    .single();
  if (error) throw error;
  return res.status(200).json({ member: data });
}

async function removeMember(req, res) {
  const memberId = Number(req.query.member_id || parseBody(req).member_id);
  const { data: member } = await supabase.from('project_members').select('*').eq('id', memberId).maybeSingle();
  if (!member) return sendError(res, 404, 'Member not found');
  const access = await requireProjectAccess(req, res, member.project_id, 'owner');
  if (!access) return;
  if (member.role === 'owner') return sendError(res, 400, 'The project owner cannot be removed');
  await supabase.from('project_members').delete().eq('id', memberId);
  return res.status(200).json({ ok: true });
}

async function acceptInvite(req, res) {
  const ctx = await requireUser(req, res);
  if (!ctx) return;
  const body = parseBody(req);
  const projectId = Number(body.project_id);
  const { data: member } = await supabase
    .from('project_members')
    .select('*')
    .eq('project_id', projectId)
    .eq('user_email', ctx.email)
    .maybeSingle();
  if (!member) return sendError(res, 404, 'No invitation found for this account');
  const { data, error } = await supabase
    .from('project_members')
    .update({ status: 'active', user_id: ctx.id })
    .eq('id', member.id)
    .select()
    .single();
  if (error) throw error;
  await logEvent({ projectId, event: 'member.joined', actor: ctx.email });
  return res.status(200).json({ member: data });
}
