import { route, httpError, norm, now } from '../lib/util.js';
import { loadStudy, saveStudy, listSessions, saveSession } from '../lib/study.js';
import { askJSON } from '../lib/llm.js';
import { sessionAnalysisPrompt, synthesisPrompt } from '../lib/prompts.js';

const BATCH = 12;
const IDLE_MS = 45 * 60 * 1000;

const real = (sessions) => sessions.filter((s) => !s.preview);

function effectiveStatus(s) {
  if (s.status === 'active' && Date.now() - Date.parse(s.lastActive || s.startedAt) > IDLE_MS) return 'abandoned';
  return s.status;
}

// P1, P2... by start order. Prolific IDs never leave the server.
function labelMap(sessions) {
  const m = new Map();
  real(sessions).forEach((s, i) => m.set(s.id, `P${i + 1}`));
  return m;
}

const median = (a) => { if (!a.length) return null; const b = [...a].sort((x, y) => x - y); const h = b.length >> 1; return b.length % 2 ? b[h] : (b[h - 1] + b[h]) / 2; };

function kpis(study, sessions) {
  const rs = real(sessions);
  const by = (st) => rs.filter((s) => effectiveStatus(s) === st).length;
  const completed = rs.filter((s) => s.status === 'completed');
  const mins = completed.map((s) => (Date.parse(s.completedAt) - Date.parse(s.consentedAt || s.startedAt)) / 60000).filter((x) => x > 0);
  const userMsgs = completed.map((s) => s.messages.filter((m) => m.role === 'user').length);
  const started = rs.filter((s) => s.status !== 'consent').length;
  return {
    places: study.delivery?.places || study.audience?.sampleSize || null,
    started,
    completed: completed.length,
    screened_out: by('screened_out'),
    active: by('active'),
    abandoned: by('abandoned'),
    completion_rate: started ? completed.length / started : null,
    median_minutes: median(mins),
    avg_replies: userMsgs.length ? userMsgs.reduce((a, b) => a + b, 0) / userMsgs.length : null,
    ended_early: completed.filter((s) => s.endedEarly).length,
    analysed: completed.filter((s) => s.analysis).length,
  };
}

function verifyQuote(quote, userText) {
  if (!quote) return null;
  const q = norm(quote).replace(/[.…]+$/, '');
  return q.length >= 8 && norm(userText).includes(q) ? quote : null;
}

async function analyseSession(study, s) {
  const text = s.messages.map((m) => `${m.role === 'user' ? 'PARTICIPANT' : 'INTERVIEWER'}: ${m.content}`).join('\n');
  const { system, messages } = sessionAnalysisPrompt({ study, transcript: { text, dynamic: s.dynamicQuestions } });
  const { data } = await askJSON({ kind: 'sessionAnalysis', system, messages, maxTokens: 3000, mockArgs: { session: s, study } });
  const userText = s.messages.filter((m) => m.role === 'user').map((m) => m.content).join('\n');
  const qids = new Set(study.guide.sections.flatMap((x) => x.questions.map((q) => q.id)));
  const answers = (data.answers || [])
    .filter((a) => qids.has(a.qid))
    .map((a) => ({
      qid: a.qid,
      answer_summary: String(a.answer_summary || '').slice(0, 400),
      themes: (a.themes || []).map((t) => String(t).slice(0, 60)).slice(0, 4),
      sentiment: Math.max(-2, Math.min(2, Math.round(Number(a.sentiment) || 0))),
      quote: verifyQuote(a.quote, userText),
    }));
  s.analysis = {
    at: now(),
    summary: String(data.summary || '').slice(0, 500),
    qualified: data.qualified ?? s.screener?.qualified ?? null,
    answers,
    dynamic_findings: (data.dynamic_findings || []).map((d) => ({ text: String(d.text || '').slice(0, 300), quote: verifyQuote(d.quote, userText) })),
    surprises: (data.surprises || []).map((x) => String(x).slice(0, 300)).slice(0, 5),
    quality: { engaged: data.quality?.engaged !== false, flags: (data.quality?.flags || []).slice(0, 5) },
  };
  await saveSession(s);
}

async function pool(items, n, fn) {
  const queue = [...items];
  const workers = Array.from({ length: Math.min(n, queue.length) }, async () => {
    while (queue.length) { const it = queue.shift(); await fn(it); }
  });
  await Promise.all(workers);
}

async function synthesize(study, sessions) {
  const labels = labelMap(sessions);
  const analysed = real(sessions).filter((s) => s.status === 'completed' && s.analysis && s.analysis.quality?.engaged !== false);
  if (!analysed.length) throw httpError(400, 'No analysed interviews yet');
  const inputs = analysed.map((s) => ({ id: labels.get(s.id), analysis: { summary: s.analysis.summary, answers: s.analysis.answers.map(({ quote, ...rest }) => rest), dynamic_findings: s.analysis.dynamic_findings.map((d) => d.text), surprises: s.analysis.surprises } }));
  const { system, messages } = synthesisPrompt({ study, sessions: inputs });
  // mock path expects the analysed sessions keyed by label
  const mockSessions = analysed.map((s) => ({ id: labels.get(s.id), analysis: s.analysis }));
  const { data } = await askJSON({ kind: 'synthesis', system, messages, maxTokens: 6000, mockArgs: { study, sessions: mockSessions } });

  const valid = new Set(inputs.map((x) => x.id));
  const known = new Set(study.guide.sections.flatMap((x) => x.questions.map((q) => q.id)));
  const urls = new Set(study.guide.sections.flatMap((x) => x.questions.flatMap((q) => (q.gwi_context || []).map((c) => c.url))));
  const ids = (a) => [...new Set((a || []).filter((i) => valid.has(i)))];

  const out = {
    at: now(),
    n: analysed.length,
    headline: String(data.headline || '').slice(0, 300),
    key_findings: (data.key_findings || []).map((f) => ({
      title: String(f.title || '').slice(0, 160),
      detail: String(f.detail || '').slice(0, 500),
      session_ids: ids(f.session_ids),
      qids: (f.qids || []).filter((q) => known.has(q)),
    })).filter((f) => f.title),
    by_question: (data.by_question || []).filter((b) => known.has(b.qid)).map((b) => ({
      qid: b.qid,
      summary: String(b.summary || '').slice(0, 500),
      themes: (b.themes || []).map((t) => ({ label: String(t.label || '').slice(0, 60), session_ids: ids(t.session_ids) })).filter((t) => t.session_ids.length).sort((a, c) => c.session_ids.length - a.session_ids.length),
      gwi_comparison: {
        verdict: ['confirms', 'contradicts', 'extends', 'no_baseline'].includes(b.gwi_comparison?.verdict) ? b.gwi_comparison.verdict : 'no_baseline',
        gwi_url: urls.has(b.gwi_comparison?.gwi_url) ? b.gwi_comparison.gwi_url : null,
        note: String(b.gwi_comparison?.note || '').slice(0, 300),
      },
    })),
    recommendations: (data.recommendations || []).map((x) => String(x).slice(0, 300)).slice(0, 8),
    caveats: (data.caveats || []).map((x) => String(x).slice(0, 300)).slice(0, 6),
  };
  study.synthesis = out;
  await saveStudy(study);
  return out;
}

export default route(async ({ req, body, query }) => {
  if (req.method === 'GET') {
    const study = await loadStudy(query.id);
    const sessions = await listSessions(study.id);
    const labels = labelMap(sessions);

    if (query.session) {
      const s = sessions.find((x) => labels.get(x.id) === query.session);
      if (!s) throw httpError(404, 'Participant not found');
      return {
        label: query.session, status: effectiveStatus(s), screener: s.screener, analysis: s.analysis || null, endedEarly: s.endedEarly || null,
        messages: s.messages.map((m) => ({ role: m.role, content: m.content, asking: m.meta?.asking || null, signals: m.meta?.signals || [], dynamic: m.meta?.dynamic || null })),
      };
    }

    const rs = real(sessions);
    const dynamicMap = {};
    for (const s of rs) for (const d of s.dynamicQuestions || []) {
      const key = d.text.toLowerCase();
      (dynamicMap[key] ||= { text: d.text, reason: d.reason, triggers: [], sessions: [] });
      dynamicMap[key].triggers.push(d.triggered_by);
      dynamicMap[key].sessions.push(labels.get(s.id));
    }
    const signals = {};
    for (const s of rs) for (const m of s.messages) for (const sig of m.meta?.signals || []) signals[sig] = (signals[sig] || 0) + 1;

    const quotes = [];
    for (const s of rs) for (const a of s.analysis?.answers || []) if (a.quote) quotes.push({ who: labels.get(s.id), qid: a.qid, quote: a.quote, sentiment: a.sentiment });

    const k = kpis(study, sessions);
    const pending = rs.filter((s) => s.status === 'completed' && !s.analysis).length;
    return {
      study: { id: study.id, name: study.name, status: study.status, mock: study.mock, audience: study.audience, guide: study.guide, delivery: study.delivery ? { places: study.delivery.places, published: study.delivery.published } : null },
      kpis: k,
      participants: rs.map((s) => ({
        label: labels.get(s.id), status: effectiveStatus(s), replies: s.messages.filter((m) => m.role === 'user').length,
        minutes: s.completedAt ? Math.round(((Date.parse(s.completedAt) - Date.parse(s.consentedAt || s.startedAt)) / 60000) * 10) / 10 : null,
        covered: s.covered.length, endedEarly: Boolean(s.endedEarly), engaged: s.analysis ? s.analysis.quality?.engaged !== false : null,
        flags: s.analysis?.quality?.flags || [], analysed: Boolean(s.analysis), summary: s.analysis?.summary || null,
      })),
      answers: rs.filter((s) => s.analysis).flatMap((s) => s.analysis.answers.map((a) => ({ who: labels.get(s.id), qid: a.qid, sentiment: a.sentiment, themes: a.themes }))),
      quotes,
      adaptations: { dynamic: Object.values(dynamicMap), signals: Object.entries(signals).map(([text, count]) => ({ text, count })).sort((a, b) => b.count - a.count).slice(0, 12) },
      synthesis: study.synthesis ? { ...study.synthesis, stale: study.synthesis.n !== k.analysed } : null,
      pending_analysis: pending,
    };
  }

  // POST: analyse pending completed sessions in batches, then synthesize when nothing is pending
  const study = await loadStudy(body.id);
  let sessions = await listSessions(study.id);
  const pending = real(sessions).filter((s) => s.status === 'completed' && !s.analysis);
  const batch = pending.slice(0, BATCH);
  await pool(batch, 3, (s) => analyseSession(study, s));
  const remaining = pending.length - batch.length;
  sessions = await listSessions(study.id);
  if (remaining === 0 && real(sessions).some((s) => s.analysis)) await synthesize(study, sessions);
  return { analysed: batch.length, remaining };
});
