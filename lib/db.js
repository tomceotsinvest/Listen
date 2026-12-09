import fs from 'node:fs';
import path from 'node:path';

// Storage: Upstash Redis over REST (Vercel Marketplace sets KV_REST_API_*).
// Falls back to a JSON file for local development only.

const URL_ = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;

async function cmd(args) {
  const r = await fetch(URL_, {
    method: 'POST',
    headers: { Authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' },
    body: JSON.stringify(args),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(`Storage error: ${j.error || r.status}`);
  return j.result;
}

// ---- local file fallback
const FILE = path.join(process.cwd(), '.data', 'db.json');
let mem = null;
function load() {
  if (mem) return mem;
  try { mem = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { mem = { kv: {}, sets: {} }; }
  return mem;
}
function persist() {
  if (process.env.VERCEL) return;
  try {
    fs.mkdirSync(path.dirname(FILE), { recursive: true });
    fs.writeFileSync(FILE, JSON.stringify(mem));
  } catch { /* ignore */ }
}

const useRedis = () => Boolean(URL_ && TOKEN);

function assertStorage() {
  if (!useRedis() && process.env.VERCEL) {
    throw new Error('No storage configured. Add Upstash Redis from the Vercel Marketplace (sets KV_REST_API_URL and KV_REST_API_TOKEN).');
  }
}

export const db = {
  async get(key) {
    assertStorage();
    if (useRedis()) {
      const v = await cmd(['GET', key]);
      return v ? JSON.parse(v) : null;
    }
    const v = load().kv[key];
    return v === undefined ? null : JSON.parse(JSON.stringify(v));
  },
  async set(key, value) {
    assertStorage();
    if (useRedis()) { await cmd(['SET', key, JSON.stringify(value)]); return; }
    load().kv[key] = JSON.parse(JSON.stringify(value));
    persist();
  },
  async del(key) {
    assertStorage();
    if (useRedis()) { await cmd(['DEL', key]); return; }
    delete load().kv[key];
    persist();
  },
  async sadd(set, member) {
    assertStorage();
    if (useRedis()) { await cmd(['SADD', set, member]); return; }
    const s = (load().sets[set] ||= []);
    if (!s.includes(member)) s.push(member);
    persist();
  },
  async srem(set, member) {
    assertStorage();
    if (useRedis()) { await cmd(['SREM', set, member]); return; }
    const l = load(); l.sets[set] = (l.sets[set] || []).filter((m) => m !== member);
    persist();
  },
  async smembers(set) {
    assertStorage();
    if (useRedis()) return (await cmd(['SMEMBERS', set])) || [];
    return [...(load().sets[set] || [])];
  },
};
