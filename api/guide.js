import { route, httpError, clip } from '../lib/util.js';
import { loadStudy, saveStudy, deriveStatus } from '../lib/study.js';
import { askJSON, verifyPoints } from '../lib/llm.js';
import { guidePrompt, reviseGuidePrompt } from '../lib/prompts.js';

// Re-match every GWI data point against the actual tool results. Drop anything unverifiable.
function verifyGuide(guide, insightMap, mock) {
  let dropped = 0;
  for (const sec of guide.sections || []) {
    for (const q of sec.questions || []) {
      const { kept, dropped: d } = verifyPoints(q.gwi_context, insightMap, { mock });
      q.gwi_context = kept;
      dropped += d;
      if (!kept.length) {
        q.data_gap = true;
        if (!/no gwi baseline/i.test(q.hypothesis || '')) q.hypothesis = `No GWI baseline, exploratory. ${q.hypothesis || ''}`.trim();
      }
    }
  }
  const cs = verifyPoints(guide.context_summary, insightMap, { mock });
  guide.context_summary = cs.kept;
  return dropped + cs.dropped;
}

// Steps 2 and 3: turn the task into a guide grounded in GWI data, or revise it.
export default route(async ({ body }) => {
  const s = await loadStudy(body.id);
  if (!s.audience) throw httpError(400, 'Define the audience first');

  if (body.action === 'revise') {
    if (!s.guide) throw httpError(400, 'No guide to revise yet');
    const instruction = clip(body.instruction, 800).trim();
    if (!instruction) throw httpError(400, 'Tell me what to change');
    const useGwi = Boolean(body.useGwi);
    const { system, messages } = reviseGuidePrompt({ audience: s.audience, guide: s.guide, instruction, useGwi });
    const { data, insightMap, mock } = await askJSON({
      kind: 'reviseGuide', system, messages, gwi: useGwi, maxTokens: 8000,
      mockArgs: { guide: s.guide, instruction },
    });
    // Existing data points are already verified. Only verify new ones when fresh data was pulled.
    if (useGwi) verifyGuide(data, insightMap, mock);
    data.version = (s.guide.version || 1) + 1;
    data.revisions = [...(s.guide.revisions || []), { at: new Date().toISOString(), instruction }].slice(-20);
    s.guide = data;
    s.approval = null;
    s.status = deriveStatus(s);
    return saveStudy(s);
  }

  // generate
  const brief = s.brief || {};
  if (!String(brief.objective || '').trim()) throw httpError(400, 'Describe the research objective first');
  const pinned = (s.audience.profile || []).filter((p) => p.use !== false);
  const { system, messages } = guidePrompt({ audience: s.audience, brief, pinned, hypotheses: s.audience.narrative?.useHypotheses ? s.audience.narrative.implications : [] });
  const { data, insightMap, mock } = await askJSON({
    kind: 'guide', system, messages, gwi: true, maxTokens: 12000,
    mockArgs: { audience: s.audience, brief },
  });
  if (!Array.isArray(data.sections) || !data.sections.length) throw httpError(502, 'The model returned an empty guide. Try again.');
  // selected insights were verified when they were added, so they count as real sources here
  for (const p of pinned) if (!insightMap.has(p.url) || insightMap.get(p.url) === null) insightMap.set(p.url, p.text);
  const dropped = verifyGuide(data, insightMap, mock);
  const used = new Set([...(data.context_summary || []), ...data.sections.flatMap((x) => x.questions.flatMap((q) => q.gwi_context || []))].map((c) => c.url));
  const unused = pinned.filter((p) => !used.has(p.url));
  data.version = (s.guide?.version || 0) + 1;
  data.estimated_minutes = brief.minutes || data.estimated_minutes || 12;
  data.warnings = [];
  if (dropped) data.warnings.push(`${dropped} GWI data point${dropped > 1 ? 's' : ''} removed because they could not be matched to a real GWI source.`);
  if (unused.length) data.warnings.push(`${unused.length} selected insight${unused.length > 1 ? 's were' : ' was'} not used in any question: ${unused.map((p) => p.label).join(', ')}. Use "Edit audience and brief" to adjust, or ask for a revision.`);
  s.guide = data;
  s.approval = null;
  s.mock = s.mock || Boolean(mock);
  s.status = deriveStatus(s);
  return saveStudy(s);
});
