import { route, httpError, clip } from '../lib/util.js';
import { loadStudy, saveStudy } from '../lib/study.js';
import { askJSON } from '../lib/llm.js';
import { narrativePrompt } from '../lib/prompts.js';

const nums = (t) => String(t || '').match(/\d+(?:\.\d+)?/g) || [];
const sentences = (t) => String(t || '').match(/[^.!?]+[.!?]*\s*/g) || [];

// Every number in the written text must exist in the GWI insights it was written from. Sentences that fail are removed.
function checkText(text, allowed) {
  let removed = 0;
  const out = sentences(text).filter((sn) => {
    const bad = nums(sn).some((n) => !allowed.has(n) && !/^(1|2|3|4|5|6|7|8|9|10)$/.test(n) && !/^20\d\d$/.test(n));
    if (bad) removed++;
    return !bad;
  }).join('').trim();
  return { text: out, removed };
}

// Written read of the audience, built only from the verified GWI insights already in the profile.
export default route(async ({ body }) => {
  const s = await loadStudy(body.id);
  if (!s.audience) throw httpError(400, 'Define the audience first');
  const profile = s.audience.profile || [];
  if (!profile.length) throw httpError(400, 'There are no GWI insights to write from yet. Define the audience first.');

  const { system, messages } = narrativePrompt({ audience: s.audience, brief: s.brief || {}, profile });
  const { data, mock } = await askJSON({ kind: 'narrative', system, messages, gwi: false, maxTokens: 3000, mockArgs: { audience: s.audience, profile } });

  const allowed = new Set(profile.flatMap((p) => nums(p.text)));
  let removed = 0;
  const clean = (t) => { const r = checkText(clip(t, 900), allowed); removed += r.removed; return r.text; };

  const themes = (data.themes || []).slice(0, 5).map((t) => {
    const urls = [...new Set((t.insights || []).map((n) => profile[Number(n) - 1]?.url).filter(Boolean))];
    return { title: clip(t.title, 60), theme: clip(t.theme, 40), body: clean(t.body), insights: urls };
  }).filter((t) => t.body && t.insights.length);
  if (!themes.length) throw httpError(502, 'The written read could not be verified against the GWI data. Try again.');

  s.audience.narrative = {
    summary: clean(data.summary),
    themes,
    implications: (data.implications || []).slice(0, 4).map((x) => clean(x)).filter(Boolean),
    removed,
    at: new Date().toISOString(),
    mock: Boolean(mock),
  };
  return saveStudy(s);
});
