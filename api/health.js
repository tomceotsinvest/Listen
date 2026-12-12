import { route } from '../lib/util.js';
import { askJSON, isMock as llmMock } from '../lib/llm.js';
import { savedAudiencesPrompt } from '../lib/prompts.js';
import { isMock as pfMock } from '../lib/prolific.js';

const run = async (fn) => {
  try { return { ok: true, note: await fn() }; }
  catch (e) { return { ok: false, note: String(e.message || e).slice(0, 300) }; }
};

// Live connection check for the three services the app depends on. Admin only.
export default route(async () => {
  const out = {};
  out.claude = process.env.ANTHROPIC_API_KEY || llmMock()
    ? await run(async () => {
      if (llmMock()) return 'Demo mode (no live calls)';
      const r = await askJSON({ kind: 'x', system: 'Return only JSON.', messages: [{ role: 'user', content: 'Return {"ok":true}' }], maxTokens: 50 });
      if (r.data?.ok !== true) throw new Error('Unexpected reply');
      return 'Connected';
    })
    : { ok: false, note: 'ANTHROPIC_API_KEY is not set' };

  out.gwi = llmMock() ? { ok: true, note: 'Demo mode (no live calls)' }
    : !process.env.ANTHROPIC_API_KEY ? { ok: false, note: 'Needs the Claude key first' }
    : !process.env.GWI_MCP_TOKEN ? { ok: false, note: 'GWI_MCP_TOKEN is not set' }
    : await run(async () => {
      const { system, messages } = savedAudiencesPrompt({ query: '' });
      const r = await askJSON({ kind: 'savedAudiences', system, messages, gwi: true, maxTokens: 1500, mockArgs: {} });
      if (!r.toolChunks.length) throw new Error('Claude could not reach the GWI server. Check GWI_MCP_URL and GWI_MCP_TOKEN.');
      return `Connected, ${(r.data.audiences || []).length} saved audiences visible`;
    });

  out.prolific = pfMock() ? { ok: true, note: 'Demo mode (no live calls)' }
    : !process.env.PROLIFIC_API_TOKEN ? { ok: false, note: 'PROLIFIC_API_TOKEN is not set' }
    : await run(async () => {
      const r = await fetch('https://api.prolific.com/api/v1/users/me/', { headers: { Authorization: `Token ${process.env.PROLIFIC_API_TOKEN}` } });
      if (!r.ok) throw new Error(`Prolific said ${r.status}. Check the token.`);
      return 'Connected';
    });

  out.admin = { ok: Boolean(process.env.ADMIN_PASSWORD), note: process.env.ADMIN_PASSWORD ? 'Set' : 'ADMIN_PASSWORD is not set' };
  return out;
}, { admin: 'strict' });
