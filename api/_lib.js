import crypto from 'node:crypto';
import supabase from './db-client.js';

/**
 * Shared helpers for every API route.
 * NOTE: this file lives in api/ with a leading underscore so Vercel does not
 * turn it into a serverless function of its own.
 */

export const MAX_UPLOAD_BYTES = 200 * 1024 * 1024; // 200 MB per file
export const MAX_PROJECT_BYTES = 5 * 1024 * 1024 * 1024; // 5 GB per project

// SVG is deliberately not allowed: it can carry script, and uploaded files are
// served from a public storage origin.
export const ALLOWED_EXTENSIONS = [
  'glb', 'gltf', 'fbx', 'obj', 'json', 'mtl', 'png', 'jpg', 'jpeg', 'webp',
  'ktx2', 'basis', 'exr', 'hdr', 'tga', 'mp4', 'webm', 'wav', 'txt', 'blend', 'usdz',
];

export const MODEL_EXTENSIONS = ['glb', 'gltf', 'fbx', 'obj', 'json'];
export const IMAGE_EXTENSIONS = ['png', 'jpg', 'jpeg', 'webp', 'ktx2', 'basis', 'exr', 'hdr', 'tga'];

/** Content types are derived from the validated extension, never from the client. */
const CONTENT_TYPES = {
  glb: 'model/gltf-binary',
  gltf: 'model/gltf+json',
  json: 'application/json',
  obj: 'text/plain; charset=utf-8',
  mtl: 'text/plain; charset=utf-8',
  txt: 'text/plain; charset=utf-8',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  mp4: 'video/mp4',
  webm: 'video/webm',
  wav: 'audio/wav',
  zip: 'application/zip',
};

export function contentTypeFor(ext) {
  return CONTENT_TYPES[ext] || 'application/octet-stream';
}

export function isHttpUrl(value) {
  return typeof value === 'string' && /^https?:\/\//i.test(value.trim());
}

export function applyCors(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-API-Key');
  res.setHeader('Access-Control-Expose-Headers', 'X-RateLimit-Remaining');
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return true;
  }
  return false;
}

export function parseBody(req) {
  const b = req.body;
  if (!b) return {};
  if (typeof b === 'string') {
    try { return JSON.parse(b); } catch { return {}; }
  }
  return b;
}

export function sendError(res, status, message, extra = {}) {
  return res.status(status).json({ error: message, ...extra });
}

/** Strip control characters + trim + clamp length (input sanitisation). */
export function sanitizeText(value, max = 500) {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/[<>]/g, '')
    .trim()
    .slice(0, max);
}

export function sanitizeName(value, max = 120) {
  const clean = sanitizeText(value, max);
  return clean.replace(/[/\\?%*:|"<>]/g, '-').replace(/\s+/g, ' ').trim();
}

export function slugify(value) {
  return sanitizeText(value, 80)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'item';
}

export function extOf(filename = '') {
  const parts = String(filename).toLowerCase().split('.');
  const ext = parts.length > 1 ? parts.pop() : '';
  return ext.replace(/[^a-z0-9]/g, '');
}

export function humanBytes(bytes = 0) {
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let n = Number(bytes) || 0;
  let i = 0;
  while (n >= 1024 && i < units.length - 1) { n /= 1024; i += 1; }
  return `${n.toFixed(n < 10 && i > 0 ? 1 : 0)} ${units[i]}`;
}

/* ------------------------------------------------------------------ *
 * Magic-byte sniffing: never trust the client supplied MIME type.    *
 * ------------------------------------------------------------------ */
const MAGIC_SIGNATURES = [
  { ext: 'glb', bytes: [0x67, 0x6c, 0x54, 0x46], label: 'glTF binary' },
  { ext: 'png', bytes: [0x89, 0x50, 0x4e, 0x47], label: 'PNG image' },
  { ext: 'jpg', bytes: [0xff, 0xd8, 0xff], label: 'JPEG image' },
];

export function sniffFormat(buffer, filename = '') {
  if (!buffer || buffer.length < 4) return null;
  const head = Buffer.from(buffer.slice(0, 32));
  for (const sig of MAGIC_SIGNATURES) {
    if (sig.bytes.every((b, i) => head[i] === b)) return sig.ext;
  }
  // RIFF....WEBP
  if (head.slice(0, 4).toString('ascii') === 'RIFF' && head.slice(8, 12).toString('ascii') === 'WEBP') return 'webp';
  // ftyp box (HEIC / AVIF / MP4)
  if (head.slice(4, 8).toString('ascii') === 'ftyp') {
    const brand = head.slice(8, 12).toString('ascii').toLowerCase();
    if (brand.startsWith('hei') || brand.startsWith('mif') || brand.startsWith('msf')) return 'heic';
    if (brand.startsWith('avif')) return 'avif';
  }
  // ASCII text payloads (obj / gltf / json / mtl)
  const text = head.toString('utf8');
  if (/^\s*[{[]/.test(text)) return 'json';
  if (/Kaydara FBX/i.test(text)) return 'fbx';
  if (/^\s*;/i.test(text)) return 'fbx';
  if (/^\s*(v|vn|vt|f|o|g|#|mtllib)\s/m.test(text)) return 'obj';
  if (/^\s*(#\s*3D\s*Studio|#\s*Blender|;)/i.test(text)) return 'mtl';
  const ext = extOf(filename);
  return ext || null;
}

/**
 * Validate an upload payload without trusting client metadata.
 * @returns {{ok: true, ext: string} | {ok: false, error: string}}
 */
function sameFormat(a, b) {
  const norm = (x) => (x === 'jpeg' ? 'jpg' : x);
  return norm(a) === norm(b);
}

export function validateUpload({ buffer, filename, declaredSize }) {
  const ext = extOf(filename);
  if (!ext) return { ok: false, error: 'File has no extension' };
  if (!ALLOWED_EXTENSIONS.includes(ext)) {
    return { ok: false, error: `Unsupported file type ".${ext}". Allowed: ${ALLOWED_EXTENSIONS.slice(0, 12).join(', ')}…` };
  }
  const size = declaredSize ?? buffer?.length ?? 0;
  if (size <= 0) return { ok: false, error: 'File is empty' };
  if (size > MAX_UPLOAD_BYTES) {
    return { ok: false, error: `File exceeds the ${humanBytes(MAX_UPLOAD_BYTES)} limit (${humanBytes(size)})` };
  }
  const sniffed = sniffFormat(buffer, filename);
  if (sniffed === 'heic') {
    return { ok: false, error: 'HEIC files must be converted to JPEG before upload' };
  }
  if (sniffed && IMAGE_EXTENSIONS.includes(ext) && !sameFormat(sniffed, ext)) {
    return { ok: false, error: `Content does not match the ".${ext}" extension (detected .${sniffed})` };
  }
  if (sniffed && MODEL_EXTENSIONS.includes(ext) && !['json', 'fbx', 'obj'].includes(sniffed) && !sameFormat(sniffed, ext)) {
    return { ok: false, error: `Content does not match the ".${ext}" extension (detected .${sniffed})` };
  }
  return { ok: true, ext };
}

/* ----------------------------- auth -------------------------------- */

/** Resolve the Supabase user + workspace profile from a bearer token. */
export async function resolveUser(req) {
  const header = req.headers.authorization || req.headers.Authorization || '';
  const token = header.replace(/^Bearer\s+/i, '').trim();
  if (!token) return null;
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data?.user) return null;
  const user = data.user;
  // Memberships and profiles are matched by e-mail, so an unverified address
  // must never be trusted (someone could sign up with a colleague's address).
  if (!user.email_confirmed_at) return null;
  const profile = await ensureProfile(user);
  return { user, profile, email: user.email, id: user.id };
}

export async function requireUser(req, res) {
  const ctx = await resolveUser(req);
  if (!ctx) {
    sendError(res, 401, 'Authentication required');
    return null;
  }
  return ctx;
}

/** Create (or refresh) the workspace profile that mirrors the auth user. */
export async function ensureProfile(user) {
  const email = (user.email || '').toLowerCase();
  const meta = user.user_metadata || {};
  const fullName = meta.full_name || meta.name || email.split('@')[0];
  const { data: existing } = await supabase
    .from('profiles')
    .select('*')
    .eq('email', email)
    .maybeSingle();
  if (existing) {
    if (existing.user_id !== user.id || existing.avatar_url !== (meta.avatar_url || existing.avatar_url)) {
      const { data: updated } = await supabase
        .from('profiles')
        .update({ user_id: user.id, avatar_url: meta.avatar_url || existing.avatar_url })
        .eq('id', existing.id)
        .select()
        .single();
      return updated || existing;
    }
    return existing;
  }
  const { data: created } = await supabase
    .from('profiles')
    .insert({
      user_id: user.id,
      email,
      full_name: fullName,
      avatar_url: meta.avatar_url || null,
      role: 'member',
    })
    .select()
    .single();
  return created;
}

/* ----------------------------- API keys ---------------------------- */

export function hashKey(rawKey) {
  return crypto.createHash('sha256').update(String(rawKey)).digest('hex');
}

export function generateApiKey() {
  const raw = `shk_${crypto.randomBytes(24).toString('base64url')}`;
  return { raw, prefix: raw.slice(0, 12), hash: hashKey(raw) };
}

/** In-memory fixed window rate limiter (per warm lambda instance). */
const buckets = new Map();
export function rateLimit(key, limit = 120, windowMs = 60_000) {
  const now = Date.now();
  const entry = buckets.get(key);
  if (!entry || now > entry.reset) {
    buckets.set(key, { count: 1, reset: now + windowMs });
    return { ok: true, remaining: limit - 1, reset: now + windowMs };
  }
  entry.count += 1;
  if (entry.count > limit) return { ok: false, remaining: 0, reset: entry.reset };
  return { ok: true, remaining: limit - entry.count, reset: entry.reset };
}

export async function requireApiKey(req, res, scopes = []) {
  const raw = req.headers['x-api-key'];
  if (!raw) {
    sendError(res, 401, 'Missing API key. Send it in the X-API-Key header.');
    return null;
  }
  const { data: key } = await supabase
    .from('api_keys')
    .select('*')
    .eq('key_hash', hashKey(raw))
    .maybeSingle();
  if (!key || key.revoked) {
    sendError(res, 401, 'Invalid or revoked API key');
    return null;
  }
  const granted = Array.isArray(key.scopes) ? key.scopes : [];
  if (scopes.length && !granted.includes('*') && !scopes.some((s) => granted.includes(s))) {
    sendError(res, 403, `API key is missing the required scope: ${scopes.join(', ')}`);
    return null;
  }
  const limit = Number(key.rate_limit || 120);
  const rl = rateLimit(`apikey:${key.id}`, limit, 60_000);
  res.setHeader('X-RateLimit-Remaining', String(Math.max(0, rl.remaining)));
  if (!rl.ok) {
    sendError(res, 429, 'Rate limit exceeded. Retry in a minute.');
    return null;
  }
  supabase.from('api_keys').update({ last_used_at: new Date().toISOString() }).eq('id', key.id).then(() => {});
  return key;
}

/* ------------------------- project membership ---------------------- */

export async function getMembership(projectId, email) {
  const id = Number(projectId);
  const { data: project } = await supabase.from('projects').select('*').eq('id', id).maybeSingle();
  if (!project) return { role: null, project: null };
  if (project.owner_email === email) return { role: 'owner', project };
  const { data: member } = await supabase
    .from('project_members')
    .select('*')
    .eq('project_id', id)
    .eq('user_email', email)
    .maybeSingle();
  if (member && member.status === 'active') return { role: member.role, project };
  return { role: null, project };
}

export async function requireProjectAccess(req, res, projectId, minRole = 'viewer') {
  const ctx = await requireUser(req, res);
  if (!ctx) return null;
  const { role, project } = await getMembership(projectId, ctx.email);
  if (!project) {
    sendError(res, 404, 'Project not found');
    return null;
  }
  const rank = { viewer: 1, editor: 2, owner: 3 };
  if (!role || rank[role] < rank[minRole]) {
    sendError(res, 403, `Requires ${minRole} access to this project`);
    return null;
  }
  return { ...ctx, role, project };
}

/* ----------------------------- storage ----------------------------- */

export const ASSET_BUCKET = 'scene-assets';
export const TMP_BUCKET = 'scene-upload-tmp';

export async function storageUpload(path, buffer, contentType = 'application/octet-stream', bucket = ASSET_BUCKET) {
  const { error } = await supabase.storage.from(bucket).upload(path, buffer, { contentType, upsert: true });
  if (error) throw error;
  return path;
}

export async function storagePublicUrl(path, bucket = ASSET_BUCKET) {
  const { data } = supabase.storage.from(bucket).getPublicUrl(path);
  return data?.publicUrl || null;
}

export async function storageSignedUrl(path, expires = 900, bucket = ASSET_BUCKET) {
  const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, expires);
  if (error) throw error;
  return data?.signedUrl || null;
}

export async function storageRemove(path, bucket = ASSET_BUCKET) {
  const { error } = await supabase.storage.from(bucket).remove([path]);
  if (error) throw error;
}

/* ------------------------ events / webhooks ------------------------ */

export async function logEvent({ projectId = null, assetId = null, event, actor = null, meta = {} }) {
  const { error } = await supabase.from('analytics_events').insert({
    project_id: projectId,
    asset_id: assetId,
    event,
    actor_email: actor,
    meta,
  });
  if (error) console.error('analytics insert failed', error.message);
}

export async function deliverWebhooks(projectId, event, payload) {
  if (!projectId) return;
  const { data: hooks } = await supabase
    .from('webhooks')
    .select('*')
    .eq('project_id', projectId)
    .eq('active', true);
  if (!hooks?.length) return;
  await Promise.all(hooks.map(async (hook) => {
    const events = Array.isArray(hook.events) ? hook.events : [];
    if (!events.includes('*') && !events.includes(event)) return;
    const body = JSON.stringify({ event, project_id: projectId, payload, timestamp: new Date().toISOString() });
    if (!hook.secret) return; // never sign with a guessable default
    const signature = crypto.createHmac('sha256', hook.secret).update(body).digest('hex');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const res = await fetch(hook.url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-SceneHub-Event': event,
          'X-SceneHub-Signature': `sha256=${signature}`,
        },
        body,
        signal: controller.signal,
        redirect: 'error',
      });
      await supabase.from('webhook_deliveries').insert({
        webhook_id: hook.id,
        event,
        status_code: res.status,
        ok: res.ok,
        payload: { event, project_id: projectId },
      });
    } catch (err) {
      await supabase.from('webhook_deliveries').insert({
        webhook_id: hook.id,
        event,
        status_code: 0,
        ok: false,
        payload: { error: String(err?.message || err) },
      });
    } finally {
      clearTimeout(timer);
    }
  }));
}

export async function notify({ email, type, title, body = '', link = null }) {
  if (!email) return;
  await supabase.from('notifications').insert({ user_email: email, type, title, body, link });
}

/** Outbound email is queued in `email_outbox`; a SMTP provider can drain it. */
export async function queueEmail({ to, subject, body }) {
  if (!to) return;
  await supabase.from('email_outbox').insert({ to_email: to, subject, body, status: 'queued' });
}

export function nowIso() {
  return new Date().toISOString();
}

/* ------------------------------- quotas ---------------------------- */

/** Bytes stored by a project (assets + exports). */
export async function projectUsageBytes(projectId) {
  const [assets, exportRows] = await Promise.all([
    supabase.from('assets').select('size_bytes').eq('project_id', projectId),
    supabase.from('exports').select('size_bytes').eq('project_id', projectId),
  ]);
  const sum = (result) => (result.data || []).reduce((total, row) => total + Number(row.size_bytes || 0), 0);
  return sum(assets) + sum(exportRows);
}

/** Returns an error message if `incoming` bytes would exceed the per-project limit. */
export async function checkProjectQuota(projectId, incoming) {
  const used = await projectUsageBytes(projectId);
  if (used + incoming > MAX_PROJECT_BYTES) {
    return `Project storage limit reached (${humanBytes(MAX_PROJECT_BYTES)}).`;
  }
  return null;
}
