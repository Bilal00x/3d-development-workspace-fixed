import supabase from './db-client.js';
import {
  applyCors, parseBody, sendError, requireUser, requireProjectAccess, sanitizeText, sanitizeName,
  logEvent, notify, queueEmail,
} from './_lib.js';

/**
 * Platform services: marketplace, creator payouts, analytics and the
 * searchable documentation / tutorial library.
 */
export default async function handler(req, res) {
  if (applyCors(req, res)) return;
  const resource = (req.query.resource || 'marketplace').toString();

  try {
    switch (resource) {
      case 'marketplace': return await marketplaceRoutes(req, res);
      case 'payouts': return await payoutRoutes(req, res);
      case 'analytics': return await analyticsRoutes(req, res);
      case 'docs': return await docsRoutes(req, res);
      default: return sendError(res, 400, `Unknown resource "${resource}"`);
    }
  } catch (err) {
    console.error('platform error', err);
    return sendError(res, 500, err.message || 'Unexpected server error');
  }
}

async function marketplaceRoutes(req, res) {
  if (req.method === 'GET') {
    const ctx = await requireUser(req, res);
    if (!ctx) return;
    let query = supabase.from('marketplace_items').select('*').eq('published', true);
    if (req.query.category) query = query.eq('category', req.query.category);
    if (req.query.search) query = query.ilike('title', `%${sanitizeText(req.query.search, 60)}%`);
    const { data, error } = await query.order('created_at', { ascending: false });
    if (error) throw error;
    return res.status(200).json({ items: data || [], payments_configured: Boolean(process.env.STRIPE_SECRET_KEY) });
  }

  if (req.method === 'POST') {
    const ctx = await requireUser(req, res);
    if (!ctx) return;
    const body = parseBody(req);
    const action = body.action;

    if (action === 'purchase') {
      const itemId = Number(body.item_id);
      const { data: item } = await supabase.from('marketplace_items').select('*').eq('id', itemId).maybeSingle();
      if (!item) return sendError(res, 404, 'Marketplace item not found');
      const { data: existing } = await supabase
        .from('marketplace_purchases')
        .select('*')
        .eq('item_id', itemId)
        .eq('buyer_email', ctx.email)
        .maybeSingle();
      if (existing) return res.status(200).json({ purchase: existing, already_owned: true });

      // Stripe is optional: without a secret key we refuse the purchase
      // instead of pretending the payment succeeded.
      if (!process.env.STRIPE_SECRET_KEY) {
        return sendError(res, 501, 'Payments are not configured on this deployment. Set STRIPE_SECRET_KEY to enable checkout.');
      }
      const { data: purchase, error } = await supabase
        .from('marketplace_purchases')
        .insert({
          item_id: itemId,
          buyer_email: ctx.email,
          amount_cents: item.price_cents,
          currency: item.currency || 'usd',
          status: 'pending',
          provider: 'stripe',
        })
        .select()
        .single();
      if (error) throw error;
      return res.status(201).json({ purchase });
    }

    if (action === 'publish') {
      const title = sanitizeName(body.title, 100);
      if (!title) return sendError(res, 400, 'A title is required');
      if (body.asset_id) {
        // Only an editor of the asset's project may publish it.
        const { data: asset } = await supabase.from('assets').select('project_id').eq('id', Number(body.asset_id)).maybeSingle();
        if (!asset) return sendError(res, 404, 'Asset not found');
        const access = await requireProjectAccess(req, res, asset.project_id, 'editor');
        if (!access) return;
      }
      const { data, error } = await supabase
        .from('marketplace_items')
        .insert({
          title,
          description: sanitizeText(body.description || '', 800),
          category: sanitizeText(body.category || 'models', 40),
          price_cents: Math.max(0, Number(body.price_cents || 0)),
          currency: 'usd',
          cover_url: sanitizeText(body.cover_url || '', 500),
          asset_id: body.asset_id ? Number(body.asset_id) : null,
          creator_email: ctx.email,
          creator_name: sanitizeText(ctx.profile?.full_name || ctx.email, 100),
          downloads: 0,
          rating: 0,
          published: true,
        })
        .select()
        .single();
      if (error) throw error;
      return res.status(201).json({ item: data });
    }

    return sendError(res, 400, 'Unknown marketplace action');
  }

  return sendError(res, 405, 'Method not allowed');
}

async function payoutRoutes(req, res) {
  if (req.method === 'GET') {
    const ctx = await requireUser(req, res);
    if (!ctx) return;
    const { data: purchases } = await supabase.from('marketplace_purchases').select('*').eq('status', 'paid');
    const earnings = {};
    for (const p of purchases || []) {
      earnings[p.item_id] = (earnings[p.item_id] || 0) + Number(p.amount_cents || 0);
    }
    const { data: items } = await supabase
      .from('marketplace_items')
      .select('id, title, creator_email, creator_name, price_cents')
      .eq('creator_email', ctx.email);
    const { data: payouts } = await supabase
      .from('creator_payouts')
      .select('*')
      .eq('creator_email', ctx.email)
      .order('created_at', { ascending: false });
    return res.status(200).json({
      items: (items || []).map((i) => ({ ...i, earned_cents: earnings[i.id] || 0 })),
      payouts: payouts || [],
      balance_cents: (items || []).reduce((sum, i) => sum + (earnings[i.id] || 0), 0),
    });
  }
  return sendError(res, 405, 'Method not allowed');
}

async function analyticsRoutes(req, res) {
  if (req.method === 'GET') {
    const ctx = await requireUser(req, res);
    if (!ctx) return;
    const projectId = Number(req.query.project_id);
    // Analytics for a project are visible to its members only (previously any signed-in user).
    const access = await requireProjectAccess(req, res, projectId, 'viewer');
    if (!access) return;
    const { data: events, error } = await supabase
      .from('analytics_events')
      .select('*')
      .eq('project_id', projectId)
      .order('created_at', { ascending: false })
      .limit(500);
    if (error) throw error;
    const { data: assets } = await supabase.from('assets').select('id, name, kind, size_bytes').eq('project_id', projectId);
    const { data: exportsRows } = await supabase.from('exports').select('*').eq('project_id', projectId);

    const counts = {};
    for (const e of events || []) counts[e.event] = (counts[e.event] || 0) + 1;
    const byDay = {};
    for (const e of events || []) {
      const day = String(e.created_at).slice(0, 10);
      byDay[day] = (byDay[day] || 0) + 1;
    }
    const topAssets = Object.entries(
      (events || []).reduce((acc, e) => {
        if (e.asset_id) acc[e.asset_id] = (acc[e.asset_id] || 0) + 1;
        return acc;
      }, {}),
    )
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([assetId, count]) => ({
        asset_id: Number(assetId),
        name: (assets || []).find((a) => a.id === Number(assetId))?.name || `#${assetId}`,
        count,
      }));

    return res.status(200).json({
      counts: {
        views: counts['view'] || counts['gallery.published'] || 0,
        downloads: counts['asset.downloaded'] || counts['export.downloaded'] || 0,
        uploads: counts['asset.uploaded'] || 0,
        exports: counts['export.created'] || 0,
        sales: counts['marketplace.purchased'] || 0,
        comments: counts['comment.created'] || 0,
      },
      timeline: Object.entries(byDay).sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([day, count]) => ({ day, count })),
      top_assets: topAssets,
      storage_bytes: (assets || []).reduce((s, a) => s + Number(a.size_bytes || 0), 0),
      export_count: (exportsRows || []).length,
      events: (events || []).slice(0, 40),
    });
  }
  return sendError(res, 405, 'Method not allowed');
}

async function docsRoutes(req, res) {
  if (req.method === 'GET') {
    const ctx = await requireUser(req, res);
    if (!ctx) return;
    let query = supabase.from('docs').select('*');
    if (req.query.category) query = query.eq('category', req.query.category);
    if (req.query.slug) query = query.eq('slug', req.query.slug);
    if (req.query.search) {
      const term = sanitizeText(String(req.query.search), 60).replace(/[(),%*\\]/g, ' ').trim();
      if (term) query = query.or(`title.ilike.%${term}%,body.ilike.%${term}%`);
    }
    const { data, error } = await query.order('category', { ascending: true });
    if (error) throw error;
    return res.status(200).json({ docs: data || [] });
  }
  return sendError(res, 405, 'Method not allowed');
}
