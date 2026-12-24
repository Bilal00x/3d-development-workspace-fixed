import crypto from 'node:crypto';
import supabase from './db-client.js';
import {
  applyCors, parseBody, sendError, requireUser, requireProjectAccess, sanitizeText,
  generateApiKey, hashKey, logEvent, deliverWebhooks, notify,
} from './_lib.js';

const ALLOWED_SCOPES = ['assets:read', 'assets:write', 'exports:read', 'projects:read'];

/**
 * Collaboration surface: comments, notifications, gallery, API keys, webhooks.
 * Everything is multiplexed through `?resource=` to stay within the Vercel
 * function budget while keeping a clean REST-ish surface.
 */
export default async function handler(req, res) {
  if (applyCors(req, res)) return;
  const resource = (req.query.resource || 'comments').toString();

  try {
    switch (resource) {
      case 'comments': return await commentRoutes(req, res);
      case 'notifications': return await notificationRoutes(req, res);
      case 'gallery': return await galleryRoutes(req, res);
      case 'keys': return await keyRoutes(req, res);
      case 'webhooks': return await webhookRoutes(req, res);
      case 'follows': return await followRoutes(req, res);
      default: return sendError(res, 400, `Unknown resource "${resource}"`);
    }
  } catch (err) {
    console.error('collaboration error', err);
    return sendError(res, 500, err.message || 'Unexpected server error');
  }
}

/* ------------------------------ comments --------------------------- */
async function commentRoutes(req, res) {
  if (req.method === 'GET') {
    const ctx = await requireUser(req, res);
    if (!ctx) return;
    const projectId = Number(req.query.project_id);
    const access = await requireProjectAccess(req, res, projectId, 'viewer');
    if (!access) return;
    let query = supabase.from('comments').select('*').eq('project_id', projectId);
    if (req.query.asset_id) query = query.eq('asset_id', Number(req.query.asset_id));
    const { data, error } = await query.order('created_at', { ascending: false });
    if (error) throw error;
    return res.status(200).json({ comments: data || [] });
  }

  if (req.method === 'POST') {
    const ctx = await requireUser(req, res);
    if (!ctx) return;
    const body = parseBody(req);
    const projectId = Number(body.project_id);
    const access = await requireProjectAccess(req, res, projectId, 'editor');
    if (!access) return;
    const text = sanitizeText(body.body, 1200);
    if (!text) return sendError(res, 400, 'Comment cannot be empty');
    if (body.asset_id) {
      const { data: asset } = await supabase.from('assets').select('project_id').eq('id', Number(body.asset_id)).maybeSingle();
      if (!asset || asset.project_id !== projectId) return sendError(res, 404, 'Asset not found in this project');
    }
    const { data, error } = await supabase
      .from('comments')
      .insert({
        project_id: projectId,
        asset_id: body.asset_id ? Number(body.asset_id) : null,
        node_id: sanitizeText(body.node_id || '', 120),
        node_name: sanitizeText(body.node_name || '', 160),
        body: text,
        author_email: ctx.email,
        author_name: sanitizeText(ctx.profile?.full_name || ctx.email, 120),
        resolved: false,
      })
      .select()
      .single();
    if (error) throw error;
    const { data: project } = await supabase.from('projects').select('owner_email, name').eq('id', projectId).maybeSingle();
    if (project && project.owner_email !== ctx.email) {
      await notify({ email: project.owner_email, type: 'comment', title: 'New scene comment', body: `${ctx.email}: ${text.slice(0, 120)}`, link: `/project/${projectId}/comments` });
    }
    await deliverWebhooks(projectId, 'comment.created', { comment: data });
    return res.status(201).json({ comment: data });
  }

  if (req.method === 'PUT') {
    const ctx = await requireUser(req, res);
    if (!ctx) return;
    const body = parseBody(req);
    const id = Number(body.id);
    const { data: comment } = await supabase.from('comments').select('*').eq('id', id).maybeSingle();
    if (!comment) return sendError(res, 404, 'Comment not found');
    const access = await requireProjectAccess(req, res, comment.project_id, 'editor');
    if (!access) return;
    const { data, error } = await supabase
      .from('comments')
      .update({ resolved: Boolean(body.resolved) })
      .eq('id', id)
      .select()
      .single();
    if (error) throw error;
    return res.status(200).json({ comment: data });
  }

  if (req.method === 'DELETE') {
    const ctx = await requireUser(req, res);
    if (!ctx) return;
    const id = Number(req.query.id || parseBody(req).id);
    const { data: comment } = await supabase.from('comments').select('*').eq('id', id).maybeSingle();
    if (!comment) return sendError(res, 404, 'Comment not found');
    const access = await requireProjectAccess(req, res, comment.project_id, 'editor');
    if (!access) return;
    await supabase.from('comments').delete().eq('id', id);
    return res.status(200).json({ ok: true });
  }

  return sendError(res, 405, 'Method not allowed');
}

/* --------------------------- notifications ------------------------- */
async function notificationRoutes(req, res) {
  if (req.method === 'GET') {
    const ctx = await requireUser(req, res);
    if (!ctx) return;
    const { data, error } = await supabase
      .from('notifications')
      .select('*')
      .eq('user_email', ctx.email)
      .order('created_at', { ascending: false })
      .limit(60);
    if (error) throw error;
    return res.status(200).json({ notifications: data || [] });
  }
  if (req.method === 'PUT') {
    const ctx = await requireUser(req, res);
    if (!ctx) return;
    const body = parseBody(req);
    let query = supabase.from('notifications').update({ read: true }).eq('user_email', ctx.email);
    if (body.id) query = query.eq('id', Number(body.id));
    const { error } = await query;
    if (error) throw error;
    return res.status(200).json({ ok: true });
  }
  return sendError(res, 405, 'Method not allowed');
}

/* ------------------------------ gallery ---------------------------- */
async function galleryRoutes(req, res) {
  if (req.method === 'GET') {
    const ctx = await requireUser(req, res);
    if (!ctx) return;
    if (req.query.action === 'my-purchases') {
      const { data } = await supabase.from('marketplace_purchases').select('*').eq('buyer_email', ctx.email);
      return res.status(200).json({ purchases: data || [] });
    }
    const { data: items, error } = await supabase
      .from('gallery_items')
      .select('*')
      .eq('published', true)
      .order('created_at', { ascending: false });
    if (error) throw error;
    const { data: likes } = await supabase.from('gallery_likes').select('gallery_item_id').eq('user_email', ctx.email);
    const liked = new Set((likes || []).map((l) => l.gallery_item_id));
    const { data: follows } = await supabase.from('follows').select('creator_email').eq('user_email', ctx.email);
    const followed = new Set((follows || []).map((f) => f.creator_email));
    return res.status(200).json({
      items: (items || []).map((i) => ({ ...i, liked: liked.has(i.id), followed: followed.has(i.author_email) })),
    });
  }

  if (req.method === 'POST') {
    const ctx = await requireUser(req, res);
    if (!ctx) return;
    const body = parseBody(req);
    const action = body.action;

    if (action === 'like' || action === 'unlike') {
      const itemId = Number(body.item_id);
      const { data: item } = await supabase.from('gallery_items').select('*').eq('id', itemId).maybeSingle();
      if (!item) return sendError(res, 404, 'Gallery item not found');
      if (action === 'like') {
        const { data: existing } = await supabase
          .from('gallery_likes')
          .select('id')
          .eq('gallery_item_id', itemId)
          .eq('user_email', ctx.email)
          .maybeSingle();
        if (!existing) {
          await supabase.from('gallery_likes').insert({ gallery_item_id: itemId, user_email: ctx.email });
          await supabase.from('gallery_items').update({ likes: (item.likes || 0) + 1 }).eq('id', itemId);
        }
      } else {
        await supabase.from('gallery_likes').delete().eq('gallery_item_id', itemId).eq('user_email', ctx.email);
        await supabase.from('gallery_items').update({ likes: Math.max(0, (item.likes || 0) - 1) }).eq('id', itemId);
      }
      const { data: fresh } = await supabase.from('gallery_items').select('*').eq('id', itemId).maybeSingle();
      return res.status(200).json({ item: fresh });
    }

    if (action === 'follow' || action === 'unfollow') {
      const creator = sanitizeText(body.creator_email, 160);
      if (action === 'follow') {
        const { data: existing } = await supabase.from('follows').select('id').eq('user_email', ctx.email).eq('creator_email', creator).maybeSingle();
        if (!existing) await supabase.from('follows').insert({ user_email: ctx.email, creator_email: creator });
      } else {
        await supabase.from('follows').delete().eq('user_email', ctx.email).eq('creator_email', creator);
      }
      return res.status(200).json({ ok: true, following: action === 'follow' });
    }

    if (action === 'feedback') {
      const itemId = Number(body.item_id);
      const text = sanitizeText(body.body, 800);
      if (!text) return sendError(res, 400, 'Feedback cannot be empty');
      const { data, error } = await supabase
        .from('gallery_feedback')
        .insert({
          gallery_item_id: itemId,
          user_email: ctx.email,
          body: text,
          rating: Math.min(5, Math.max(1, Number(body.rating || 5))),
        })
        .select()
        .single();
      if (error) throw error;
      const { data: item } = await supabase.from('gallery_items').select('author_email').eq('id', itemId).maybeSingle();
      if (item) await notify({ email: item.author_email, type: 'feedback', title: 'New gallery feedback', body: text.slice(0, 120), link: '/gallery' });
      return res.status(201).json({ feedback: data });
    }

    if (action === 'publish') {
      const assetId = Number(body.asset_id);
      const { data: asset } = await supabase.from('assets').select('*').eq('id', assetId).maybeSingle();
      if (!asset) return sendError(res, 404, 'Asset not found');
      const access = await requireProjectAccess(req, res, asset.project_id, 'editor');
      if (!access) return;
      const { data, error } = await supabase
        .from('gallery_items')
        .insert({
          asset_id: assetId,
          title: sanitizeText(body.title || asset.name, 120),
          description: sanitizeText(body.description || '', 600),
          author_email: ctx.email,
          author_name: sanitizeText(ctx.profile?.full_name || ctx.email, 120),
          cover_url: asset.thumbnail_url || asset.public_url,
          published: true,
          likes: 0,
          views: 0,
          downloads: 0,
        })
        .select()
        .single();
      if (error) throw error;
      await logEvent({ projectId: asset.project_id, assetId, event: 'gallery.published', actor: ctx.email });
      return res.status(201).json({ item: data });
    }

    return sendError(res, 400, 'Unknown gallery action');
  }

  return sendError(res, 405, 'Method not allowed');
}

/* ------------------------------ API keys --------------------------- */
async function keyRoutes(req, res) {
  if (req.method === 'GET') {
    const ctx = await requireUser(req, res);
    if (!ctx) return;
    const { data, error } = await supabase
      .from('api_keys')
      .select('id, name, key_prefix, scopes, last_used_at, revoked, created_at')
      .eq('user_email', ctx.email)
      .order('created_at', { ascending: false });
    if (error) throw error;
    return res.status(200).json({ keys: data || [] });
  }
  if (req.method === 'POST') {
    const ctx = await requireUser(req, res);
    if (!ctx) return;
    const body = parseBody(req);
    const { raw, prefix, hash } = generateApiKey();
    const requested = Array.isArray(body.scopes) && body.scopes.length ? body.scopes : ['assets:read', 'assets:write'];
    const scopes = requested.filter((s) => ALLOWED_SCOPES.includes(s));
    if (!scopes.length) return sendError(res, 400, `Scopes must be one of: ${ALLOWED_SCOPES.join(', ')}`);
    const { data, error } = await supabase
      .from('api_keys')
      .insert({
        user_email: ctx.email,
        name: sanitizeText(body.name || 'API key', 60),
        key_prefix: prefix,
        key_hash: hash,
        scopes,
        rate_limit: Math.min(1000, Math.max(10, Number(body.rate_limit) || 120)),
        revoked: false,
      })
      .select('id, name, key_prefix, scopes, created_at')
      .single();
    if (error) throw error;
    return res.status(201).json({ key: data, secret: raw });
  }
  if (req.method === 'DELETE') {
    const ctx = await requireUser(req, res);
    if (!ctx) return;
    const id = Number(req.query.id || parseBody(req).id);
    await supabase.from('api_keys').update({ revoked: true }).eq('id', id).eq('user_email', ctx.email);
    return res.status(200).json({ ok: true });
  }
  return sendError(res, 405, 'Method not allowed');
}

/* ------------------------------ webhooks --------------------------- */
async function webhookRoutes(req, res) {
  if (req.method === 'GET') {
    const ctx = await requireUser(req, res);
    if (!ctx) return;
    const projectId = Number(req.query.project_id);
    const access = await requireProjectAccess(req, res, projectId, 'viewer');
    if (!access) return;
    // The signing secret is returned once, on creation, and never again.
    const { data, error } = await supabase
      .from('webhooks')
      .select('id, project_id, url, events, active, created_at')
      .eq('project_id', projectId)
      .order('created_at', { ascending: false });
    if (error) throw error;
    const hookIds = (data || []).map((h) => h.id);
    // Deliveries are scoped to this project's webhooks (they used to span all projects).
    const { data: deliveries } = hookIds.length
      ? await supabase
        .from('webhook_deliveries')
        .select('*')
        .in('webhook_id', hookIds)
        .order('created_at', { ascending: false })
        .limit(20)
      : { data: [] };
    return res.status(200).json({ webhooks: data || [], deliveries: deliveries || [] });
  }
  if (req.method === 'POST') {
    const ctx = await requireUser(req, res);
    if (!ctx) return;
    const body = parseBody(req);
    const projectId = Number(body.project_id);
    const access = await requireProjectAccess(req, res, projectId, 'owner');
    if (!access) return;
    const url = sanitizeText(body.url, 300);
    if (!isSafeWebhookUrl(url)) return sendError(res, 400, 'Webhook URL must be a public https:// address');
    const { data, error } = await supabase
      .from('webhooks')
      .insert({
        project_id: projectId,
        url,
        events: Array.isArray(body.events) && body.events.length ? body.events : ['asset.uploaded', 'export.created'],
        secret: 'whsec_' + crypto.randomBytes(24).toString('base64url'),
        active: true,
      })
      .select()
      .single();
    if (error) throw error;
    return res.status(201).json({ webhook: data });
  }
  if (req.method === 'DELETE') {
    const ctx = await requireUser(req, res);
    if (!ctx) return;
    const id = Number(req.query.id || parseBody(req).id);
    const { data: hook } = await supabase.from('webhooks').select('*').eq('id', id).maybeSingle();
    if (!hook) return sendError(res, 404, 'Webhook not found');
    const access = await requireProjectAccess(req, res, hook.project_id, 'owner');
    if (!access) return;
    await supabase.from('webhooks').delete().eq('id', id);
    return res.status(200).json({ ok: true });
  }
  return sendError(res, 405, 'Method not allowed');
}

/* ------------------------------ follows ---------------------------- */
async function followRoutes(req, res) {
  if (req.method === 'GET') {
    const ctx = await requireUser(req, res);
    if (!ctx) return;
    const { data, error } = await supabase
      .from('follows')
      .select('creator_email, created_at')
      .eq('user_email', ctx.email)
      .order('created_at', { ascending: false });
    if (error) throw error;
    return res.status(200).json({ follows: data || [] });
  }
  return sendError(res, 405, 'Method not allowed');
}

/** SSRF guard for outbound webhooks: https only, no literal private or loopback hosts. */
function isSafeWebhookUrl(raw) {
  let url;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:') return false;
  const host = url.hostname.toLowerCase();
  if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) return false;
  if (host.includes(':') || host.startsWith('[')) return false; // IPv6 literals
  if (/^(0|10|127|169\.254|192\.168)\./.test(host)) return false;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(host)) return false;
  return true;
}
