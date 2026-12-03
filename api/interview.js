import { route, httpError, clip, now, uid, requireAdmin } from '../lib/util.js';
import { loadStudy, loadSession, saveSession, saveStudy, listSessions } from '../lib/study.js';
import { askJSON } from '../lib/llm.js';
import { interviewSystem } from '../lib/prompts.js';

const MAX_USER_CHARS = 2000;
const MAX_TURNS = 45;

const flatQs = (g) => g.sections.flatMap((s) => s.questions);
const isApproved = (s) => Boolean(s.guide && s.approval && s.approval.version === s.guide.version);

function progressOf(study, session) {
  const required = flatQs(study.guide).filter((q) => q.priority !== 'could');
  const done = required.filter((q) => session.covered.includes(q.id)).length;
  return { covered: done, total: required.length };
}

function publicView(study, session) {
  return {
    sessionId: session.id,
    status: session.status,
    preview: session.preview,
    minutes: study.guide.estimated_minutes,
    title: study.guide.title,
    messages: session.messages.map((m) => ({ role: m.role, content: m.content })),
    progress: progressOf(study, session),
    ...finishInfo(study, session),
  };
}

function finishInfo(study, session) {
  const done = ['completed', 'screened_out'].includes(session.status);
  let completionUrl = null;
  if (session.status === 'completed' && !session.preview && session.codeIssued && study.delivery?.completionCode) {
    completionUrl = `https://app.prolific.com/submissions/complete?cc=${encodeURIComponent(study.delivery.completionCode)}`;
  }
  return { done, outcome: done ? session.status : null, completionUrl };
}

function computeState(study, session, pendingUserMessage = false) {
  const g = study.guide;
  const qs = flatQs(g);
  const covered = session.covered;
  const must = qs.filter((q) => q.priority === 'must').map((q) => q.id);
  const should = qs.filter((q) => q.priority === 'should').map((q) => q.id);
  const mustRemaining = must.filter((id) => !covered.includes(id));
  const requiredRemaining = [...must, ...should].filter((id) => !covered.includes(id));
  const turns = session.messages.filter((m) => m.role === 'user').length + (pendingUserMessage ? 1 : 0);
  const elapsedMinutes = Math.round(((Date.now() - new Date(session.startedAt).getTime()) / 60000) * 10) / 10;
  const est = g.estimated_minutes || 12;
  const sc = session.screener || {};
  return {
    turns, covered, mustRemaining, requiredRemaining, elapsedMinutes,
    overTime: elapsedMinutes > est * 1.6 || turns >= MAX_TURNS - 3,
    forceWrap: requiredRemaining.length === 0 || turns >= MAX_TURNS,
    dynamicUsed: (session.dynamicQuestions || []).length,
    dynamicCap: Math.max(2, Math.round(est / 4)),
    screenerNote: sc.qualified === true ? 'Qualified' : sc.qualified === false ? 'Did not qualify' : (study.audience?.screener?.length ? 'Not checked yet' : 'No screener'),
  };
}

function toModelMessages(session, extraUser) {
  const msgs = [{ role: 'user', content: '[The participant has joined. Begin the conversation.]' }];
  for (const m of session.messages) {
    msgs.push({ role: m.role, content: m.role === 'assistant' ? (m.meta?.raw || JSON.stringify({ reply: m.content })) : m.content });
  }
  if (extraUser !== null) msgs.push({ role: 'user', content: extraUser });
  return msgs;
}

async function modelTurn(study, session, userMessage) {
  const qids = new Set(flatQs(study.guide).map((q) => q.id));
  let state = computeState(study, session, userMessage !== null);
  let attempt = 0;
  let out;
  while (true) {
    const system = interviewSystem({ study, session, state });
    const messages = toModelMessages(session, userMessage);
    if (attempt > 0) messages.push({ role: 'user', content: `[System note: you tried to end, but these required questions are still open: ${state.mustRemaining.join(', ')}. Continue the interview and ask about the next open one. Do not end yet.]` });
    const res = await askJSON({
      kind: 'interview', system, messages, gwi: process.env.INTERVIEW_LIVE_GWI === '1', maxTokens: 900,
      mockArgs: { study, session, message: userMessage, state },
    });
    out = res.data;
    out.reply = clip(out.reply, 1500).trim();
    if (!out.reply) throw httpError(502, 'The interviewer returned an empty reply. Please try again.');

    // merge coverage with ids that exist
    const merged = new Set(session.covered);
    for (const id of out.covered || []) if (qids.has(id)) merged.add(id);
    const mustLeft = flatQs(study.guide).filter((q) => q.priority === 'must' && !merged.has(q.id)).map((q) => q.id);
    const mayEnd = out.screener?.qualified === false || mustLeft.length === 0 || state.overTime;
    if (out.end && !mayEnd && attempt === 0) {
      attempt++; state = { ...state, mustRemaining: mustLeft };
      continue;
    }
    if (out.end && !mayEnd) session.endedEarly = { remaining: mustLeft };
    session.covered = [...merged];
    break;
  }
  return out;
}

function applyTurn(study, session, out) {
  const state = computeState(study, session);
  if (out.screener && out.screener.qualified !== null && out.screener.qualified !== undefined) {
    session.screener = { qualified: Boolean(out.screener.qualified), reason: clip(out.screener.reason, 200) };
  }
  let dynamic = null;
  if (out.dynamic_question?.text && state.dynamicUsed < state.dynamicCap) {
    dynamic = {
      id: `D${state.dynamicUsed + 1}`,
      text: clip(out.dynamic_question.text, 400),
      reason: clip(out.dynamic_question.reason, 400),
      triggered_by: clip(out.dynamic_question.triggered_by, 300),
      atMessage: session.messages.length,
    };
    (session.dynamicQuestions ||= []).push(dynamic);
  }
  session.messages.push({
    role: 'assistant', content: out.reply, t: now(),
    meta: {
      asking: clip(out.asking, 40),
      signals: (out.signals || []).slice(0, 5).map((x) => clip(x, 200)),
      dynamic: dynamic ? dynamic.id : null,
      raw: JSON.stringify({ reply: out.reply, asking: out.asking, covered: session.covered, screener: out.screener, dynamic_question: out.dynamic_question || null, signals: out.signals || [], end: Boolean(out.end) }),
    },
  });
  if (session.screener?.qualified === false) {
    session.status = 'screened_out';
    session.completedAt = now();
  } else if (out.end) {
    session.status = 'completed';
    session.completedAt = now();
    const userMsgs = session.messages.filter((m) => m.role === 'user').length;
    session.codeIssued = userMsgs >= 4; // withhold the code from instant, empty sessions
  }
}

export default route(async ({ req, body }) => {
  const action = body.action;

  if (action === 'start') {
    const study = await loadStudy(body.study);
    if (!study.guide) throw httpError(404, 'This study is not available');
    const preview = Boolean(body.preview);
    if (preview) requireAdmin(req);
    else {
      if (!isApproved(study) || !study.delivery?.published) throw httpError(403, 'This study is not open yet.');
      const all = (await listSessions(study.id)).filter((x) => !x.preview);
      const pid = clip(body.pid, 64);
      if (!pid) throw httpError(400, 'Please open this study from Prolific so we know who you are.');
      const existing = all.find((x) => x.pid === pid);
      if (existing) return publicView(study, existing);
      // idle active sessions (45 min) no longer hold a place
      const idle = (x) => x.status === 'active' && Date.now() - Date.parse(x.lastActive || x.startedAt) > 45 * 60 * 1000;
      const taken = all.filter((x) => !idle(x)).length;
      if (taken >= (study.delivery.places || 9999) + 5) throw httpError(403, 'This study is full. Thank you for your interest.');
    }
    const session = {
      id: uid(20), studyId: study.id, preview,
      pid: preview ? null : clip(body.pid, 64) || null,
      prolificStudyId: clip(body.prolificStudyId, 64) || null,
      prolificSessionId: clip(body.prolificSession, 64) || null,
      guideVersion: study.guide.version,
      status: 'consent', startedAt: now(), messages: [], covered: [], dynamicQuestions: [], screener: { qualified: null, reason: '' },
    };
    await saveSession(session);
    return publicView(study, session);
  }

  const session = await loadSession(body.sessionId);
  const study = await loadStudy(session.studyId);

  if (action === 'state') return publicView(study, session);

  if (action === 'begin') {
    if (session.status !== 'consent') return publicView(study, session);
    if (body.consent !== true) throw httpError(400, 'Consent is needed to begin');
    session.status = 'active';
    session.startedAt = now();
    session.consentedAt = now();
    const out = await modelTurn(study, session, null);
    applyTurn(study, session, out);
    await saveSession(session);
    return publicView(study, session);
  }

  if (action === 'turn') {
    if (session.status !== 'active') return publicView(study, session);
    const message = clip(body.message, MAX_USER_CHARS).trim();
    if (!message) throw httpError(400, 'Write a reply first');
    if (session.busyUntil && Date.parse(session.busyUntil) > Date.now()) {
      throw httpError(409, 'Still waiting for the interviewer. Try again in a moment.');
    }
    session.busyUntil = new Date(Date.now() + 90_000).toISOString();
    await saveSession(session);
    try {
      // The new message is passed separately so it is not duplicated in the transcript.
      const out = await modelTurn(study, session, message);
      session.messages.push({ role: 'user', content: message, t: now() });
      session.lastActive = now();
      applyTurn(study, session, out);
    } finally {
      session.busyUntil = null;
      await saveSession(session);
    }
    return publicView(study, session);
  }

  throw httpError(400, 'Unknown action');
}, { admin: false });
