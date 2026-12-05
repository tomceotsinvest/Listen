import { route, httpError, clip } from '../lib/util.js';
import { loadStudy, saveStudy, deriveStatus } from '../lib/study.js';

function sanitizeGuide(g) {
  if (!g || !Array.isArray(g.sections)) throw httpError(400, 'Invalid guide');
  const seen = new Set();
  for (const s of g.sections) {
    s.title = clip(s.title, 120);
    s.questions = (s.questions || []).filter((q) => q && String(q.text || '').trim());
    for (const q of s.questions) {
      q.id = clip(q.id, 12);
      if (!q.id || seen.has(q.id)) throw httpError(400, `Duplicate or missing question id: ${q.id}`);
      seen.add(q.id);
      q.text = clip(q.text, 600);
      q.priority = ['must', 'should', 'could'].includes(q.priority) ? q.priority : 'should';
      q.probes = (q.probes || []).map((p) => clip(p, 300)).filter(Boolean).slice(0, 4);
      q.gwi_context = q.gwi_context || [];
    }
  }
  g.sections = g.sections.filter((s) => s.questions.length);
  if (!g.sections.length) throw httpError(400, 'A guide needs at least one question');
  return g;
}

export default route(async ({ req, body, query }) => {
  if (req.method === 'GET') return loadStudy(query.id);

  const s = await loadStudy(body.id || query.id);
  const p = body.patch || {};

  if (p.name !== undefined) s.name = clip(p.name, 120);

  if (p.audience && s.audience) {
    const a = p.audience;
    if (a.name !== undefined) s.audience.name = clip(a.name, 120);
    if (a.who !== undefined) s.audience.who = clip(a.who, 600);
    if (a.screener !== undefined) s.audience.screener = a.screener;
    if (a.prolific !== undefined) s.audience.prolific = a.prolific;
    if (Array.isArray(a.profileUse)) {
      const use = new Set(a.profileUse.map(String));
      s.audience.profile = (s.audience.profile || []).map((p) => ({ ...p, use: use.has(p.url) }));
    }
    if (a.useHypotheses !== undefined && s.audience.narrative) s.audience.narrative.useHypotheses = Boolean(a.useHypotheses);
    if (a.sampleSize !== undefined) s.audience.sampleSize = Math.max(1, Math.min(2000, Number(a.sampleSize) || 30));
    const onlySelection = Object.keys(a).every((k) => k === 'profileUse' || k === 'useHypotheses');
    if (s.guide && !onlySelection) { s.guide.version = (s.guide.version || 1) + 1; s.approval = null; }
  }

  if (p.brief) {
    s.brief = { ...(s.brief || {}), ...p.brief };
    s.brief.minutes = Math.max(5, Math.min(30, Number(s.brief.minutes) || 12));
  }

  if (p.guide) {
    const prev = s.guide;
    const g = sanitizeGuide(p.guide);
    g.version = (prev?.version || 0) + 1;
    s.guide = g;
    s.approval = null; // any edit needs a fresh sign-off
  }

  if (p.delivery) {
    if (s.delivery?.published) throw httpError(409, 'The study is already live. Delivery settings are locked.');
    s.delivery = { ...(s.delivery || {}), ...p.delivery };
  }

  s.status = deriveStatus(s);
  return saveStudy(s);
});
