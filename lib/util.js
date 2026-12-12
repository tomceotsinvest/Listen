import crypto from 'node:crypto';

export const uid = (len = 12) => crypto.randomUUID().replace(/-/g, '').slice(0, len);
export const now = () => new Date().toISOString();

export function httpError(status, message) {
  const e = new Error(message);
  e.status = status;
  return e;
}

export async function readBody(req) {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'string') {
      try { return JSON.parse(req.body || '{}'); } catch { throw httpError(400, 'Invalid JSON body'); }
    }
    return req.body;
  }
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const raw = Buffer.concat(chunks).toString('utf8');
  if (!raw) return {};
  try { return JSON.parse(raw); } catch { throw httpError(400, 'Invalid JSON body'); }
}

export function queryOf(req) {
  if (req.query) return req.query;
  const u = new URL(req.url, 'http://x');
  return Object.fromEntries(u.searchParams.entries());
}

export function send(res, status, payload) {
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.end(JSON.stringify(payload));
}

function safeEqual(a, b) {
  const x = Buffer.from(String(a || ''));
  const y = Buffer.from(String(b || ''));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

// OPEN_ACCESS=1 turns on internal test mode: anyone with the link can use the app without signing in.
// Actions that spend money or destroy data (Prolific, removing studies, connection checks) still need the password.
export const openAccess = () => process.env.OPEN_ACCESS === '1' || process.env.OPEN_ACCESS === 'true';

export function requireAdmin(req, strict = false) {
  if (!strict && openAccess()) return;
  const pw = process.env.ADMIN_PASSWORD;
  if (!pw) {
    if (process.env.VERCEL) throw httpError(500, 'ADMIN_PASSWORD is not set. Add it in Vercel environment variables.');
    return; // local development
  }
  if (!safeEqual(req.headers['x-admin-key'], pw)) throw httpError(401, 'Admin key required');
}

// Wraps a handler with error handling, JSON body parsing and optional admin auth.
export function route(handler, { admin = true } = {}) {
  return async (req, res) => {
    try {
      if (admin) requireAdmin(req, admin === 'strict');
      const body = req.method === 'GET' || req.method === 'HEAD' ? {} : await readBody(req);
      const out = await handler({ req, res, body, query: queryOf(req) });
      if (out !== undefined && !res.writableEnded) send(res, 200, out);
    } catch (e) {
      const status = e.status || 500;
      if (status >= 500) console.error(e);
      if (!res.writableEnded) send(res, status, { error: e.message || 'Server error' });
    }
  };
}

export function clip(s, n) {
  s = String(s ?? '');
  return s.length > n ? s.slice(0, n) : s;
}

export function appUrl(req) {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/$/, '');
  const proto = req.headers['x-forwarded-proto'] || 'http';
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  return `${proto}://${host}`;
}

export function extractJSON(text) {
  if (!text) return null;
  const tryParse = (s) => { try { return JSON.parse(s); } catch { return undefined; } };
  let v = tryParse(text.trim());
  if (v !== undefined) return v;
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) { v = tryParse(fence[1].trim()); if (v !== undefined) return v; }
  const a = text.indexOf('{');
  const b = text.lastIndexOf('}');
  if (a >= 0 && b > a) { v = tryParse(text.slice(a, b + 1)); if (v !== undefined) return v; }
  return null;
}

// House style: no em or en dashes in generated copy.
export function cleanCopy(s) {
  return typeof s === 'string' ? s.replace(/\s*[–—]\s*/g, ' - ') : s;
}

export function deepClean(v) {
  if (typeof v === 'string') return cleanCopy(v);
  if (Array.isArray(v)) return v.map(deepClean);
  if (v && typeof v === 'object') {
    const o = {};
    for (const k of Object.keys(v)) o[k] = deepClean(v[k]);
    return o;
  }
  return v;
}

export const norm = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
