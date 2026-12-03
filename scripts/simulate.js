// Drives the whole pipeline through the HTTP API. With the mock model this needs no keys.
//   node scripts/simulate.js [baseUrl] [participants]
const BASE = process.argv[2] || 'http://localhost:3000';
const N = Number(process.argv[3] || 8);
const ADMIN = process.env.ADMIN_PASSWORD || '';

async function call(path, body, method) {
  const r = await fetch(`${BASE}${path}`, {
    method: method || (body ? 'POST' : 'GET'),
    headers: { 'content-type': 'application/json', 'x-admin-key': ADMIN },
    body: body ? JSON.stringify(body) : undefined,
  });
  const j = await r.json();
  if (!r.ok) throw new Error(`${path}: ${j.error}`);
  return j;
}

const ANSWERS = [
  'I put on Netflix most evenings after the kids are in bed, and honestly I usually just scroll for ages until my partner suggests something.',
  'Last night we watched a crime drama. My friend told me it was brilliant so we gave it a go and finished three episodes. I love when a show hooks you early.',
  'The price keeps going up and I keep thinking about cancelling, but then something good comes out and I stay. It feels expensive for what I actually watch.',
  'I would try the ad plan if it saved money, ads are fine if they are short. The audio ones where the volume jumps are annoying though.',
  'Yes, I saw an ad for a trainer brand before a show and ended up checking them out later on my phone. It was actually useful.',
  'I wish it was easier to find things we both like. Family choices are hard with the kids wanting something different every time.',
  'Mostly weekends, a couple of hours each night during the week. It is a habit really, like the telly used to be.',
  'I tried to find a film once and it was not on any service I pay for, so I just gave up and watched something else.',
];

async function participant(studyId, i) {
  const v = await call('/api/interview', { action: 'start', study: studyId, pid: `SIM${Date.now()}${i}`, prolificStudyId: 'sim', prolificSession: 'sim' });
  let r = await call('/api/interview', { action: 'begin', sessionId: v.sessionId, consent: true });
  const screenOut = i % 7 === 6;
  let turns = 0;
  while (!r.done && turns < 40) {
    const last = r.messages[r.messages.length - 1].content;
    const msg = turns === 0 && screenOut ? 'No, not really' : turns === 0 ? 'Yes, I have' : ANSWERS[(turns + i) % ANSWERS.length];
    r = await call('/api/interview', { action: 'turn', sessionId: v.sessionId, message: msg });
    turns++;
  }
  return { i, outcome: r.outcome, turns, completionUrl: r.completionUrl };
}

(async () => {
  console.log('Creating study');
  let s = await call('/api/studies', { name: 'Simulated study' });
  s = await call('/api/audience', { id: s.id, description: 'UK adults who watch Netflix', country: 'United Kingdom', sampleSize: 20, age: { min: 18, max: 65 } });
  console.log('Audience:', s.audience.name, '| profile points:', s.audience.profile.length, '| screener:', s.audience.screener.length);
  s = await call('/api/study', { id: s.id, patch: { brief: { objective: 'Understand what makes UK viewers keep or cancel a streaming subscription', decisions: 'Pricing and ad tier messaging', topics: ['content', 'price', 'ads'], minutes: 12 } } });
  s = await call('/api/guide', { id: s.id, action: 'generate' });
  const qn = s.guide.sections.flatMap((x) => x.questions).length;
  console.log('Guide v' + s.guide.version, '| questions:', qn, '| with GWI data:', s.guide.sections.flatMap((x) => x.questions).filter((q) => q.gwi_context.length).length);
  try { await call('/api/launch', { id: s.id, action: 'draft' }); console.log('FAIL: draft allowed before sign-off'); } catch (e) { console.log('Blocked before sign-off (expected):', e.message); }
  s = await call('/api/approve', { id: s.id, name: 'Tom', version: s.guide.version });
  console.log('Approved by', s.approval.name, 'status', s.status);
  s = await call('/api/study', { id: s.id, patch: { guide: { ...s.guide, sections: s.guide.sections } } });
  console.log('Edit voids approval (expected null):', s.approval);
  s = await call('/api/approve', { id: s.id, name: 'Tom', version: s.guide.version });
  let d = await call('/api/launch', { id: s.id, action: 'draft', places: 20 });
  console.log('Prolific draft:', d.delivery.prolificId, '| reward', d.delivery.reward, '| unresolved', d.delivery.unresolved);
  try { await call('/api/launch', { id: s.id, action: 'publish' }); console.log('FAIL: published without confirm'); } catch (e) { console.log('Publish needs confirm (expected):', e.message); }
  d = await call('/api/launch', { id: s.id, action: 'publish', confirm: true });
  console.log('Published:', d.delivery.published);

  const results = [];
  for (let i = 0; i < N; i++) results.push(await participant(s.id, i));
  console.table(results.map((r) => ({ participant: r.i, outcome: r.outcome, replies: r.turns, completionUrl: r.completionUrl ? 'yes' : 'no' })));

  let a;
  do { a = await call('/api/results', { id: s.id }); console.log('Analysed', a.analysed, 'remaining', a.remaining); } while (a.remaining > 0);
  const res = await call(`/api/results?id=${s.id}`);
  console.log('KPIs', res.kpis);
  console.log('Headline:', res.synthesis?.headline);
  console.log('Adaptations:', res.adaptations.dynamic.length, 'dynamic question(s)');
  console.log('STUDY_ID=' + s.id);
})().catch((e) => { console.error('SIMULATION FAILED:', e.message); process.exit(1); });
