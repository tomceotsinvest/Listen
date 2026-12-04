import { route, clip } from '../lib/util.js';
import { askJSON } from '../lib/llm.js';
import { isMock } from '../lib/llm.js';
import { savedAudiencesPrompt } from '../lib/prompts.js';

// Lists saved audiences from GWI so the researcher can pick one instead of describing it.
export default route(async ({ query }) => {
  const q = clip(query.q, 120).trim();
  if (!isMock() && !process.env.GWI_MCP_TOKEN) {
    return { available: false, audiences: [], reason: 'GWI is not connected yet. Add GWI_MCP_URL and GWI_MCP_TOKEN to use saved audiences.' };
  }
  const { system, messages } = savedAudiencesPrompt({ query: q });
  const { data, toolChunks, mock } = await askJSON({ kind: 'savedAudiences', system, messages, gwi: true, maxTokens: 3000, mockArgs: { query: q } });
  const raw = toolChunks.join('\n');
  // only keep audiences whose id really appears in the GWI tool output
  const audiences = (data.audiences || [])
    .filter((a) => a && /^[0-9a-f-]{36}$/i.test(String(a.id || '')) && (mock || raw.includes(a.id)))
    .map((a) => ({ id: a.id, name: clip(a.name, 160), description: clip(a.description, 400), type: ['authored', 'shared', 'curated'].includes(a.type) ? a.type : 'curated', simulated: a.simulated === true }));
  return { available: true, audiences };
}, { admin: true });
