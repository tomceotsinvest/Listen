import { route, httpError, clip } from '../lib/util.js';
import { loadStudy, saveStudy } from '../lib/study.js';
import { askJSON, verifyProfile, isMock } from '../lib/llm.js';
import { moreInsightsPrompt } from '../lib/prompts.js';

// Add more GWI insights on a topic of the researcher's choosing to the audience profile.
export default route(async ({ body }) => {
  const s = await loadStudy(body.id);
  if (!s.audience) throw httpError(400, 'Define the audience first');
  const topic = clip(body.topic, 200).trim();
  if (!topic) throw httpError(400, 'Say what you want to know more about');
  if (!isMock() && !process.env.GWI_MCP_TOKEN) throw httpError(400, 'GWI is not connected yet. Add GWI_MCP_URL and GWI_MCP_TOKEN to pull more data.');

  const existing = (s.audience.profile || []).map((p) => p.url);
  const { system, messages } = moreInsightsPrompt({ audience: s.audience, topic, existing });
  const { data, insightMap, mock } = await askJSON({
    kind: 'moreInsights', system, messages, gwi: true, maxTokens: 3000, mockArgs: { topic, existing },
  });
  const { items } = verifyProfile(data.profile, insightMap, { mock, defaultTheme: 'Added by you' });
  const fresh = items.filter((p) => !existing.includes(p.url)).map((p) => ({ ...p, theme: 'Added by you' }));
  if (!fresh.length) throw httpError(404, 'GWI had no new verified data on that topic for this audience. Try different wording.');
  s.audience.profile = [...(s.audience.profile || []), ...fresh];
  return saveStudy(s);
});
