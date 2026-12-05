import { route, httpError, clip } from '../lib/util.js';
import { loadStudy, saveStudy, deriveStatus } from '../lib/study.js';
import { askJSON, verifyProfile } from '../lib/llm.js';
import { audiencePrompt } from '../lib/prompts.js';

// Step 1 (audience and brief): define the audience and profile it with GWI data.
export default route(async ({ body }) => {
  const s = await loadStudy(body.id);
  const sv = body.savedAudience;
  const saved = sv && /^[0-9a-f-]{36}$/i.test(String(sv.id || '')) ? { id: sv.id, name: clip(sv.name, 160), description: clip(sv.description, 400) } : null;
  const description = clip(body.description, 1200).trim() || (saved ? saved.name : '');
  if (!description) throw httpError(400, 'Choose a saved GWI audience or describe who you want to hear from');
  const country = clip(body.country, 80).trim() || 'United Kingdom';
  const sampleSize = Math.max(1, Math.min(2000, Number(body.sampleSize) || 30));
  const age = body.age && (body.age.min || body.age.max) ? { min: Number(body.age.min) || null, max: Number(body.age.max) || null } : null;
  const genders = Array.isArray(body.genders) ? body.genders.filter(Boolean) : [];

  const { system, messages } = audiencePrompt({ description, country, sampleSize, age, genders, topic: clip(body.topic, 300), saved });
  const { data, insightMap, mock, diag } = await askJSON({
    kind: 'audience', system, messages, gwi: true, maxTokens: 4000,
    mockArgs: { description, country, saved },
  });

  const { items, dropped } = verifyProfile(data.profile, insightMap, { mock });
  const warnings = [...(data.warnings || [])];
  if (dropped) warnings.push(`${dropped} profile point${dropped > 1 ? 's' : ''} removed because they could not be matched to a GWI source.`);

  if (!mock && !items.length) {
    const why = diag?.errors?.length ? `GWI reported: ${diag.errors[0]}`
      : !diag?.calls?.length ? 'The model did not call GWI at all, so check the GWI connection in Connections on the home page.'
      : `GWI was called (${[...new Set(diag.calls)].join(', ')}) but returned no insights with source links.`;
    warnings.unshift(`No GWI insights could be pulled for this audience. ${why}`);
  }

  s.audience = {
    description,
    name: clip(data.name, 120) || 'Audience',
    who: clip(data.who, 600),
    market: data.market || country,
    sampleSize,
    gwi_audience: saved ? { found: true, id: saved.id, name: saved.name, description: saved.description, saved: true } : (data.gwi_audience || null),
    profile: items,
    screener: Array.isArray(data.screener) ? data.screener : [],
    prolific: {
      countries: data.prolific?.countries?.length ? data.prolific.countries : [country],
      age: data.prolific?.age || age,
      genders: data.prolific?.genders || (genders.length ? genders : null),
    },
    feasibility: clip(data.feasibility, 500),
    warnings,
  };
  if (!s.name || s.name === 'Untitled study') s.name = s.audience.name;
  s.mock = Boolean(mock);
  // changing the audience invalidates any existing guide approval
  if (s.guide) { s.guide.version = (s.guide.version || 1) + 1; s.approval = null; }
  s.status = deriveStatus(s);
  return saveStudy(s);
});
