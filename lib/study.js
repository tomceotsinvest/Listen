import { db } from './db.js';
import { httpError, now, uid } from './util.js';

export async function loadStudy(id) {
  if (!id) throw httpError(400, 'Missing study id');
  const s = await db.get(`study:${id}`);
  if (!s) throw httpError(404, 'Study not found');
  return s;
}

export async function saveStudy(s) {
  s.updatedAt = now();
  await db.set(`study:${s.id}`, s);
  return s;
}

export async function createStudy(name) {
  const s = {
    id: uid(10),
    name: name || 'Untitled study',
    status: 'draft',
    createdAt: now(),
    updatedAt: now(),
    audience: null,
    brief: null,
    guide: null,
    approval: null,
    delivery: null,
    synthesis: null,
    mock: false,
  };
  await db.set(`study:${s.id}`, s);
  await db.sadd('studies', s.id);
  return s;
}

export async function listStudies() {
  const ids = await db.smembers('studies');
  const studies = (await Promise.all(ids.map((id) => db.get(`study:${id}`)))).filter(Boolean);
  studies.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
  const out = [];
  for (const s of studies) {
    const sessions = await listSessions(s.id);
    const real = sessions.filter((x) => !x.preview);
    out.push({
      id: s.id, name: s.name, status: s.status, updatedAt: s.updatedAt, mock: s.mock,
      audience: s.audience?.name || null,
      completes: real.filter((x) => x.status === 'completed').length,
      interviews: real.length,
      onProlific: Boolean(s.delivery?.prolificId),
      places: s.delivery?.places || s.audience?.sampleSize || null,
    });
  }
  return out;
}

// Removes a study and its interview sessions from this app. Anything already created on Prolific is left as it is.
export async function deleteStudy(id) {
  const s = await loadStudy(id);
  if (s.delivery?.published && s.status !== 'complete') {
    throw httpError(409, 'This study is live on Prolific. Pause or close it there first, then remove it here.');
  }
  const sessions = await listSessions(id);
  for (const x of sessions) await db.del(`session:${x.id}`);
  await db.del(`sessions:${id}`);
  await db.del(`study:${id}`);
  await db.srem('studies', id);
  return { removed: id, sessions: sessions.length, prolific: Boolean(s.delivery?.prolificId) };
}

export async function loadSession(id) {
  const s = await db.get(`session:${id}`);
  if (!s) throw httpError(404, 'Session not found');
  return s;
}

export async function saveSession(s) {
  await db.set(`session:${s.id}`, s);
  await db.sadd(`sessions:${s.studyId}`, s.id);
  return s;
}

export async function listSessions(studyId) {
  const ids = await db.smembers(`sessions:${studyId}`);
  const rows = (await Promise.all(ids.map((id) => db.get(`session:${id}`)))).filter(Boolean);
  rows.sort((a, b) => (a.startedAt || '').localeCompare(b.startedAt || ''));
  return rows;
}

// Recompute the overall pipeline status from what exists.
export function deriveStatus(s) {
  if (s.delivery?.published) return s.status === 'complete' ? 'complete' : 'live';
  if (s.delivery?.prolificId) return 'prolific_draft';
  if (s.approval && s.guide && s.approval.version === s.guide.version) return 'approved';
  if (s.guide) return 'guide_ready';
  if (s.brief) return 'task_defined';
  if (s.audience) return 'audience_defined';
  return 'draft';
}
