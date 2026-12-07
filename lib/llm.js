import { httpError, extractJSON, deepClean } from './util.js';
import { mocks } from './mocks.js';

const BASE = (process.env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com').replace(/\/$/, '');
export const MODEL = () => process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5';
export const isMock = () => process.env.MOCK_LLM === '1';

const GWI_URL = () => process.env.GWI_MCP_URL || 'https://api.globalwebindex.com/v2/spark-api/mcp';

async function post(body, { gwi }) {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw httpError(500, 'ANTHROPIC_API_KEY is not set');
  const headers = {
    'x-api-key': key,
    'anthropic-version': '2023-06-01',
    'content-type': 'application/json',
  };
  if (gwi) {
    headers['anthropic-beta'] = 'mcp-client-2025-11-20';
    const server = { type: 'url', url: GWI_URL(), name: 'gwi' };
    if (process.env.GWI_MCP_TOKEN) server.authorization_token = process.env.GWI_MCP_TOKEN;
    body.mcp_servers = [server];
    body.tools = [{ type: 'mcp_toolset', mcp_server_name: 'gwi' }];
  }
  const r = await fetch(`${BASE}/v1/messages`, { method: 'POST', headers, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw httpError(502, `Claude API error: ${j.error?.message || r.status}`);
  return j;
}

// Map of { url -> insight text } built from the raw GWI tool results.
// Anything the model cites that is not in here did not come from GWI.
export function buildInsightMap(toolChunks) {
  const map = new Map();
  const simulated = new Set();
  map.simulated = simulated;
  // Some GWI responses carry no source URL. Those insights are indexed by wording so they can still be verified.
  const byText = new Map();
  map.byText = byText;
  const norm = (t) => String(t).toLowerCase().replace(/\s+/g, ' ').trim();
  const hash = (t) => { let h = 5381; for (const c of norm(t)) h = ((h * 33) ^ c.charCodeAt(0)) >>> 0; return h.toString(36); };
  const visit = (v) => {
    if (!v || typeof v !== 'object') return;
    if (Array.isArray(v)) return v.forEach(visit);
    if (typeof v.text === 'string' && v.text.length > 20 && (typeof v.url === 'string' || v.id !== undefined || v.is_simulated !== undefined)) {
      const key = typeof v.url === 'string' && v.url ? v.url : `gwi-insight:${v.id ?? hash(v.text)}`;
      map.set(key, v.text);
      byText.set(norm(v.text), key);
      if (v.is_simulated === true) simulated.add(key);
    }
    Object.values(v).forEach(visit);
  };
  for (const chunk of toolChunks) {
    const parsed = extractJSON(chunk);
    if (parsed) visit(parsed);
    // also catch URLs in non-JSON tool output
    for (const m of String(chunk).matchAll(/https:\/\/app\.globalwebindex\.com\/[^\s"')\]]+/g)) {
      if (!map.has(m[0])) map.set(m[0], null);
    }
  }
  return map;
}

// Keep only data points whose URL exists in the tool results, and restore the exact GWI wording.
export function verifyPoints(points, insightMap, { mock = false } = {}) {
  const kept = [];
  let dropped = 0;
  for (const p of points || []) {
    if (!p) { dropped++; continue; }
    if (!p.url && !mock && insightMap.byText) {
      const t = String(p.text || '').toLowerCase().replace(/\s+/g, ' ').trim();
      let key = insightMap.byText.get(t);
      if (!key && t.length > 40) for (const [k, v] of insightMap.byText) if (k.includes(t) || t.includes(k)) { key = v; break; }
      if (key) { kept.push({ text: insightMap.get(key), url: key }); continue; }
    }
    if (!p.url) { dropped++; continue; }
    if (mock) { kept.push({ text: p.text, url: p.url }); continue; }
    if (!insightMap.has(p.url)) { dropped++; continue; }
    const exact = insightMap.get(p.url);
    kept.push({ text: exact || p.text, url: p.url });
  }
  return { kept, dropped };
}

/**
 * Ask Claude for a JSON object.
 * kind: used to route to mocks in MOCK_LLM mode.
 * gwi: attach the GWI MCP server so the model can call GWI tools.
 */
export async function askJSON({ kind, system, messages, gwi = false, maxTokens = 4000, mockArgs }) {
  if (isMock()) {
    const data = await mocks[kind](mockArgs);
    return { data, toolChunks: [], insightMap: new Map(), mock: true };
  }
  let msgs = [...messages];
  const toolChunks = [];
  const diag = { calls: [], errors: [] };
  let text = '';
  for (let i = 0; i < 6; i++) {
    const j = await post({ model: MODEL(), max_tokens: maxTokens, system, messages: msgs }, { gwi });
    for (const b of j.content || []) {
      if (b.type === 'mcp_tool_use') diag.calls.push(b.name);
      if (b.type === 'mcp_tool_result') {
        const txt = typeof b.content === 'string' ? b.content : (b.content || []).map((c) => c.text || '').join('\n');
        toolChunks.push(txt);
        if (b.is_error) diag.errors.push(txt.slice(0, 300));
      }
    }
    text = (j.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('\n');
    if (j.stop_reason === 'pause_turn') {
      msgs = [...msgs, { role: 'assistant', content: j.content }];
      continue;
    }
    break;
  }
  let data = extractJSON(text);
  if (data === null) {
    // one repair attempt without tools
    const j = await post({
      model: MODEL(),
      max_tokens: maxTokens,
      system: 'You return only one valid JSON object and nothing else.',
      messages: [{ role: 'user', content: `Rewrite the following as a single valid JSON object, no commentary:\n\n${text}` }],
    }, { gwi: false });
    data = extractJSON((j.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('\n'));
  }
  if (data === null) throw httpError(502, 'The model did not return valid JSON. Try again.');
  return { data: deepClean(data), toolChunks, insightMap: buildInsightMap(toolChunks), mock: false, diag };
}

export const THEMES = ['Personality and outlook', 'Values and motivations', 'Who they are', 'Media habits', 'Attitudes', 'Behaviors', 'Brands and shopping'];

// Pull the headline figures out of GWI's own sentence. Never taken from the model.
// share: "19% of people who ..."  index: "39% more likely" (positive) or "6.3% less likely" (negative)
export function parseMetrics(text) {
  const t = String(text || '');
  let index = null;
  let share = null;
  const im = t.match(/(\d+(?:\.\d+)?)%\s+(more|less)\s+likely/i);
  if (im) index = (im[2].toLowerCase() === 'less' ? -1 : 1) * Number(im[1]);
  const sm = t.match(/(\d+(?:\.\d+)?)%(?!\s+(?:more|less)\s+likely)/i);
  if (sm) share = Number(sm[1]);
  return { share, index };
}

// Verify profile points one by one so labels and themes stay with the right insight.
export function verifyProfile(points, insightMap, { mock = false, defaultTheme = 'Other insights' } = {}) {
  const items = [];
  let dropped = 0;
  for (const p of points || []) {
    const { kept } = verifyPoints([p], insightMap, { mock });
    if (!kept.length) { dropped++; continue; }
    items.push({
      label: String(p.label || 'Insight').slice(0, 60),
      theme: THEMES.includes(p.theme) ? p.theme : defaultTheme,
      ...kept[0], ...parseMetrics(kept[0].text), simulated: Boolean(insightMap.simulated?.has(kept[0].url)), use: true,
    });
  }
  return { items, dropped };
}
