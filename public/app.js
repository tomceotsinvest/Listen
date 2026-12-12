import { h, api, button, field, chip, spinner, sourceLink, statusLabel, fmtDate, COUNTRIES, AuthError, setAdminKey, adminKey } from './ui.js';
import { renderResults } from './results.js';

const app = document.getElementById('app');
const nav = document.getElementById('nav');
let S = null; // the study being edited

const show = (...nodes) => { app.replaceChildren(...nodes.flat().filter(Boolean)); };
const errorBanner = (e) => h('div', { class: 'banner error', role: 'alert' }, e.message || String(e));
const approvedNow = (s) => Boolean(s.guide && s.approval && s.approval.version === s.guide.version);
const go = (hash) => { location.hash = hash; };

function renderNav() {
  nav.replaceChildren(...[
    h('a', { href: '#/' }, 'Studies'),
    adminKey() ? h('button', { class: 'link-btn', onclick: () => { setAdminKey(''); location.hash = '#/'; location.reload(); } }, 'Sign out') : null,
  ].filter(Boolean));
}

// ------------------------------------------------------------------ login
function loginView() {
  const input = h('input', { type: 'password', placeholder: 'Admin password', autocomplete: 'current-password' });
  const msg = h('div');
  const submit = async () => {
    setAdminKey(input.value);
    try { await api('/api/studies'); route(); } catch (e) { msg.replaceChildren(errorBanner(e)); }
  };
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
  show(h('div', { class: 'narrow stack-lg' },
    h('h1', { class: 'h-display' }, 'GWI Listen'),
    h('p', { class: 'body-md muted' }, 'Sign in to build and run conversational research.'),
    field('Admin password', input), msg, button('Sign in', { onclick: submit }),
  ));
}

// ------------------------------------------------------------------ study list
async function listView() {
  show(spinner('Loading studies'));
  const { studies } = await api('/api/studies');
  const cfg = await fetch('/api/config').then((r) => r.json()).catch(() => ({}));
  const testMode = Boolean(cfg.open) && !adminKey();
  const create = async () => {
    const s = await api('/api/studies', { name: '' });
    go(`#/s/${s.id}/audience`);
  };
  show(
    testMode ? h('div', { class: 'banner', style: 'margin-bottom:24px' }, h('strong', null, 'Internal test mode. '), 'You can build studies, preview interviews and read results. Publishing to Prolific, removing studies and connection checks need the admin password. ', h('button', { class: 'link-btn', type: 'button', onclick: loginView }, 'Admin sign in')) : null,
    h('div', { class: 'row between', style: 'margin-bottom:32px' },
      h('div', null, h('h1', { class: 'h-display' }, 'Studies'), h('p', { class: 'body-md muted', style: 'margin:8px 0 0' }, 'Define an audience, build a guide from GWI data, and listen at scale.')),
      button('New study', { onclick: create, icon: true })),
    studies.length
      ? h('div', null, studies.map((s) => {
          const [label, kind] = statusLabel[s.status] || [s.status, ''];
          const live = s.status === 'live';
          const remove = async (e) => {
            e.preventDefault(); e.stopPropagation();
            const detail = s.interviews ? ` This also deletes ${s.interviews} interview${s.interviews === 1 ? '' : 's'} and their transcripts.` : '';
            const prol = s.onProlific ? ' Anything already created on Prolific stays there and is not removed.' : '';
            if (!confirm(`Remove "${s.name}"?${detail}${prol} This cannot be undone.`)) return;
            try { await api('/api/studies', { action: 'delete', id: s.id }); listView(); }
            catch (err) { if (err instanceof AuthError) throw err; alert(err.message); }
          };
          return h('div', { class: 'study-wrap' },
            h('a', { class: 'study-row', href: `#/s/${s.id}/${s.status === 'live' || s.status === 'complete' ? 'results' : 'audience'}` },
              h('div', null,
                h('div', { class: 'h5' }, s.name),
                h('div', { class: 'small muted' }, [s.audience, `Updated ${fmtDate(s.updatedAt)}`].filter(Boolean).join(' · '))),
              h('div', { class: 'row' }, s.places ? chip(`${s.completes} of ${s.places} complete`) : null, s.mock ? chip('Demo') : null, chip(label, kind))),
            testMode ? null : h('button', { type: 'button', class: 'link-btn danger small study-remove', 'aria-label': `Remove ${s.name}`, title: live ? 'Live on Prolific. Pause or close it there first.' : 'Remove study', disabled: live, onclick: remove }, 'Remove'));
        }))
      : h('div', { class: 'card empty' }, h('p', { class: 'h4' }, 'No studies yet'), h('p', { class: 'muted' }, 'Start with the audience you want to hear from.')),
    testMode ? null : connectionsCard(),
  );
}

function connectionsCard() {
  const rows = h('div', { class: 'stack' });
  const NAMES = { claude: 'Claude', gwi: 'GWI Spark', prolific: 'Prolific', admin: 'Admin password' };
  const check = async (btn) => {
    btn.disabled = true;
    rows.replaceChildren(h('p', { class: 'small muted' }, 'Checking each connection. This can take up to a minute.'));
    try {
      const r = await api('/api/health');
      rows.replaceChildren(...Object.entries(NAMES).map(([k, label]) => h('div', { class: 'row between' }, h('span', null, label), h('span', { class: 'row' }, h('span', { class: 'small muted' }, r[k]?.note || ''), chip(r[k]?.ok ? 'OK' : 'Needs attention', r[k]?.ok ? 'ok' : 'warn')))));
    } catch (e) { if (e instanceof AuthError) throw e; rows.replaceChildren(errorBanner(e)); }
    btn.disabled = false;
  };
  return h('div', { class: 'card pad-lg stack', style: 'margin-top:32px' },
    h('div', { class: 'row between' }, h('div', null, h('h2', { class: 'h5' }, 'Connections'), h('p', { class: 'small muted' }, 'Check that Claude, GWI Spark and Prolific are reachable from this app.')),
      button('Check connections', { kind: 'secondary', onclick: (e) => check(e.currentTarget) })),
    rows);
}

// ------------------------------------------------------------------ study shell
const STEPS = [
  { key: 'audience', label: 'Audience and brief' },
  { key: 'context', label: 'Context' },
  { key: 'guide', label: 'Discussion guide' },
  { key: 'signoff', label: 'Sign-off' },
  { key: 'deliver', label: 'Deliver' },
  { key: 'results', label: 'Results' },
];

function stepState(s) {
  const has = { audience: !!s.audience, brief: !!s.brief?.objective, guide: !!s.guide, ok: approvedNow(s), drafted: !!s.delivery?.prolificId, live: !!s.delivery?.published };
  return {
    audience: { done: has.audience && has.brief, open: true },
    context: { done: has.guide, open: has.audience && has.brief },
    guide: { done: has.guide, open: has.guide || (has.audience && has.brief) },
    signoff: { done: has.ok, open: has.guide },
    deliver: { done: has.live, open: has.ok || has.drafted },
    results: { done: false, open: has.live },
  };
}

async function studyView(id, step) {
  if (step === 'task') step = 'audience'; // the task step was merged into the audience page
  if (!S || S.id !== id) { show(spinner('Loading study')); S = await api(`/api/study?id=${id}`); }
  else S = await api(`/api/study?id=${id}`);
  const st = stepState(S);
  if (!STEPS.some((x) => x.key === step) || !st[step].open) step = STEPS.find((x) => st[x.key].open && !st[x.key].done)?.key || 'audience';
  const [label, kind] = statusLabel[S.status] || [S.status, ''];

  const renameBtn = h('button', { class: 'link-btn small', onclick: async () => {
    const n = prompt('Study name', S.name);
    if (n && n.trim()) { S = await api('/api/study', { id: S.id, patch: { name: n.trim() } }); studyView(S.id, step); }
  } }, 'Rename');

  const body = h('div');
  show(
    h('div', { class: 'row between' },
      h('h1', { class: 'h-display' }, S.name || 'New study'),
      h('div', { class: 'row' }, S.mock ? chip('Demo mode') : null, chip(label, kind), renameBtn)),
    S.mock ? h('div', { class: 'banner', style: 'margin-top:16px' }, 'Demo mode: the interviewer and analysis are simulated, and the GWI figures shown are real insights for UK Netflix viewers whatever audience you enter.') : null,
    h('ol', { class: 'stepper', 'aria-label': 'Study steps' }, STEPS.map((x, i) => h('li', null,
      h('a', { href: `#/s/${S.id}/${x.key}`, class: `${x.key === step ? 'current' : ''} ${st[x.key].done ? 'done' : ''} ${st[x.key].open ? '' : 'locked'}`, 'aria-current': x.key === step ? 'step' : null },
        h('span', { class: 'n' }, st[x.key].done && x.key !== step ? '✓' : String(i + 1)), x.label)))),
    body,
  );
  const views = { audience: (b) => audienceStep(b, 'brief'), context: (b) => audienceStep(b, 'context'), guide: guideStep, signoff: signoffStep, deliver: deliverStep, results: (b) => renderResults(S, b) };
  try { await views[step](body); } catch (e) { if (e instanceof AuthError) throw e; body.replaceChildren(errorBanner(e)); }
}

const rerender = (step) => studyView(S.id, step);

// run an async action with a loading state, restoring the UI on failure
async function withLoading(target, text, fn) {
  const prev = [...target.childNodes];
  target.replaceChildren(spinner(text));
  try { return await fn(); } catch (e) { target.replaceChildren(...prev, errorBanner(e)); throw e; }
}

// ------------------------------------------------------------------ step 1: audience and brief (three steps on one page)
let nextStage = null;
const metricText = (p) => (p.share !== null && p.share !== undefined ? `${p.share}%` : p.index !== null && p.index !== undefined ? fmtIdx(p.index) : '');

function stepCard({ n, title, state, summary, onEdit, body, total = 2 }) {
  const num = h('span', { class: `sn ${state}`, 'aria-hidden': 'true' }, state === 'done' ? '✓' : String(n));
  if (state === 'open') {
    return h('section', { class: 'stepcard open stack-lg', 'aria-label': `Step ${n}: ${title}` },
      h('div', { class: 'row', style: 'gap:16px;flex-wrap:nowrap' }, num, h('h2', { class: 'h4' }, title)), body);
  }
  return h('section', { class: `stepcard ${state}`, 'aria-label': `Step ${n}: ${title}` },
    h('div', { class: 'row between', style: 'flex-wrap:nowrap' },
      h('div', { class: 'row', style: 'gap:16px;flex-wrap:nowrap' }, num, h('div', null, h('div', { class: 'small muted' }, `Step ${n} of ${total} · ${title}`), summary)),
      state === 'done' && onEdit ? h('button', { class: 'link-btn small', type: 'button', onclick: onEdit }, 'Edit') : null));
}

function audienceStep(root, mode = 'brief') {
  let a = S.audience;
  const b = S.brief || {};
  let stage = mode === 'context' ? 3 : (nextStage || (!a ? 1 : 2));
  nextStage = null;
  let prevStage = stage;
  let picked = a?.gwi_audience?.saved ? { id: a.gwi_audience.id, name: a.gwi_audience.name, description: a.gwi_audience.description || '' } : null;
  const use = new Set((a?.profile || []).filter((p) => p.use !== false).map((p) => p.url));
  const topics = (b.topics || []).map((label) => ({ label }));
  const linked = (label) => (a?.profile || []).find((p) => p.label.toLowerCase() === String(label).toLowerCase());
  const out = h('div');

  // ---- step 1 inputs: saved GWI audiences
  const search = h('input', { type: 'text', placeholder: 'Search your saved GWI audiences', 'aria-label': 'Search saved GWI audiences' });
  const results = h('div', { class: 'stack' });
  const pickedBox = h('div');
  const TYPE = { authored: 'My audience', shared: 'Shared', curated: 'GWI audience' };
  let lastList = null;
  const drawPicked = () => {
    pickedBox.replaceChildren(...(picked ? [h('div', { class: 'banner ok row between' },
      h('div', null, h('strong', null, picked.name), picked.description ? h('div', { class: 'small muted' }, picked.description) : null),
      h('button', { class: 'link-btn small', type: 'button', onclick: () => { picked = null; drawPicked(); drawResults(lastList); } }, 'Clear'))] : []));
  };
  const drawResults = (r) => {
    lastList = r;
    if (!r) return results.replaceChildren();
    if (!r.available) return results.replaceChildren(h('p', { class: 'small muted' }, r.reason || 'Saved audiences are not available right now. Describe the audience below instead.'));
    if (!r.audiences.length) return results.replaceChildren(h('p', { class: 'small muted' }, 'No saved audiences matched. Try another search, or describe the audience below.'));
    results.replaceChildren(...r.audiences.map((x) => h('button', {
      type: 'button', class: `aud-opt${picked?.id === x.id ? ' on' : ''}`, 'aria-pressed': picked?.id === x.id ? 'true' : 'false',
      onclick: () => { picked = { id: x.id, name: x.name, description: x.description }; drawPicked(); drawResults(null); },
    }, h('span', { class: 'aud-name' }, x.name), h('span', { class: 'row' }, x.simulated ? chip('Simulated', 'warn') : null, chip(TYPE[x.type] || x.type)), x.description ? h('span', { class: 'small muted aud-desc' }, x.description) : null)));
  };
  const load = async (btn) => {
    if (btn) btn.disabled = true;
    results.replaceChildren(spinner('Searching your GWI audiences. This can take a few seconds.'));
    try { drawResults(await api(`/api/gwi-audiences?q=${encodeURIComponent(search.value.trim())}`)); }
    catch (e) { if (e instanceof AuthError) throw e; results.replaceChildren(errorBanner(e)); }
    if (btn) btn.disabled = false;
  };
  search.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); load(); } });
  drawPicked();

  const desc = h('textarea', { placeholder: 'For example: UK adults who watch Netflix and have thought about cancelling a streaming subscription', value: a?.description || '' });
  const country = h('select', null, COUNTRIES.map((c) => h('option', { value: c, selected: (a?.market || 'United Kingdom') === c }, c)));
  const size = h('input', { type: 'number', min: 1, max: 2000, value: a?.sampleSize || 30 });
  const minutes = h('select', null, [8, 10, 12, 15, 20].map((m) => h('option', { value: m, selected: (b.minutes || 12) === m }, `${m} minutes`)));
  const ageMin = h('input', { type: 'number', min: 18, max: 99, placeholder: 'Min', value: a?.prolific?.age?.min || '' });
  const ageMax = h('input', { type: 'number', min: 18, max: 99, placeholder: 'Max', value: a?.prolific?.age?.max || '' });
  const genders = ['Female', 'Male'].map((g) => ({ g, el: h('input', { type: 'checkbox', checked: (a?.prolific?.genders || []).includes(g) }) }));

  // ---- step 2 inputs: objective and topics
  const objective = h('textarea', { placeholder: 'For example: Understand what makes UK viewers keep or cancel a streaming subscription, and how they feel about an ad-supported tier.', value: b.objective || '' });
  const decisions = h('input', { type: 'text', placeholder: 'For example: Pricing and the messaging for our ad tier launch', value: b.decisions || '' });
  const avoid = h('input', { type: 'text', placeholder: 'Optional: sensitive subjects or things not to ask', value: b.avoid || '' });
  const newTopic = h('input', { type: 'text', placeholder: 'Add your own topic', 'aria-label': 'Add your own topic' });
  const msg1 = h('div'); const msg2 = h('div');

  const briefPatch = () => ({ objective: objective.value, decisions: decisions.value, topics: topics.map((t) => t.label), avoid: avoid.value, minutes: Number(minutes.value) });

  // ---- step 3: screener and recruitment editor
  const screenerEd = () => {
    const name = h('input', { type: 'text', value: a.name });
    const who = h('textarea', { value: a.who });
    const countries = h('input', { type: 'text', value: (a.prolific?.countries || []).join(', ') });
    const screener = (a.screener || []).map((x) => ({ ...x }));
    const list = h('div', { class: 'stack' });
    const drawScreener = () => list.replaceChildren(...screener.map((sc, i) => h('div', { class: 'q-card' },
      h('div', { class: 'row between' }, chip(sc.id || `S${i + 1}`), h('button', { class: 'link-btn danger small', type: 'button', onclick: () => { screener.splice(i, 1); drawScreener(); } }, 'Remove')),
      h('div', { class: 'stack', style: 'margin-top:10px' },
        field('Must be true', h('input', { type: 'text', value: sc.criterion, oninput: (e) => { sc.criterion = e.target.value; } })),
        field('How the interviewer checks it', h('textarea', { value: sc.ask, oninput: (e) => { sc.ask = e.target.value; } }))))));
    drawScreener();
    const node = h('details', { class: 'more' },
      h('summary', null, 'Audience details, screener and recruitment'),
      h('div', { class: 'stack-lg', style: 'margin-top:16px' },
        (a.warnings || []).map((w) => h('div', { class: 'banner' }, w)),
        field('Audience name', name), field('Who they are', who),
        a.feasibility ? h('p', { class: 'small muted' }, a.feasibility) : null,
        h('div', { class: 'stack' }, h('h3', { class: 'h5' }, 'Screener'),
          h('p', { class: 'small muted' }, 'Prolific can only pre-filter on basic demographics. Anything about behavior is checked by the interviewer in the first minute, and people who do not fit are thanked and finish early.'),
          list, button('Add a screener question', { kind: 'secondary', onclick: () => { screener.push({ id: `S${screener.length + 1}`, criterion: '', ask: '', qualify_if: '' }); drawScreener(); } })),
        field('Prolific country filter', countries, 'Comma separated. Matched to Prolific\'s own country names when you create the draft.')));
    const collect = () => ({
      name: name.value, who: who.value,
      screener: screener.filter((x) => x.criterion.trim() || x.ask.trim()).map((x, i) => ({ ...x, id: x.id || `S${i + 1}` })),
      prolific: { countries: countries.value.split(',').map((x) => x.trim()).filter(Boolean), age: a.prolific?.age || null, genders: a.prolific?.genders || null },
    });
    return { node, collect };
  };
  let ed = null;

  const saveAll = async () => {
    try {
      S = await api('/api/study', { id: S.id, patch: { brief: briefPatch(), audience: { profileUse: [...use], ...(ed ? ed.collect() : {}) } } });
      a = S.audience;
      return true;
    } catch (e) { if (e instanceof AuthError) throw e; msg2.replaceChildren(errorBanner(e)); return false; }
  };

  // ---- actions
  const define = async () => {
    if (!picked && !desc.value.trim()) { msg1.replaceChildren(errorBanner(new Error('Choose a saved GWI audience or describe who you want to hear from first.'))); return; }
    const keep = [...root.childNodes];
    root.replaceChildren(spinner('Defining the audience and profiling it with live GWI data. This usually takes up to a minute.'));
    try {
      S = await api('/api/study', { id: S.id, patch: { brief: briefPatch() } });
      S = await api('/api/audience', {
        id: S.id, description: desc.value, country: country.value, sampleSize: Number(size.value) || 30, savedAudience: picked,
        age: { min: ageMin.value, max: ageMax.value }, genders: genders.filter((x) => x.el.checked).map((x) => x.g), topic: (desc.value || picked?.name || '').slice(0, 280),
      });
      nextStage = 2;
      rerender('audience');
    } catch (e) { if (e instanceof AuthError) throw e; root.replaceChildren(...keep); msg1.replaceChildren(errorBanner(e)); }
  };

  const toEvidence = async (btn) => {
    if (!objective.value.trim()) { msg2.replaceChildren(errorBanner(new Error('Describe the research objective first.'))); objective.focus(); return; }
    btn.disabled = true;
    msg2.replaceChildren();
    if (await saveAll()) go(`#/s/${S.id}/context`); else btn.disabled = false;
  };

  const buildGuide = async () => {
    if (!objective.value.trim()) { msg2.replaceChildren(errorBanner(new Error('Describe the research objective first.'))); return; }
    if (S.guide && !confirm('This replaces the current guide, including any edits you made. Continue?')) return;
    if (!(await saveAll())) return;
    const keep = [...root.childNodes];
    root.replaceChildren(spinner('Building the discussion guide from live GWI data. This usually takes one to two minutes.'));
    try {
      S = await api('/api/guide', { id: S.id, action: 'generate' });
      go(`#/s/${S.id}/guide`);
    } catch (e) { if (e instanceof AuthError) throw e; root.replaceChildren(...keep); msg2.replaceChildren(errorBanner(e)); }
  };

  const addTopic = (label) => {
    const t = String(label || '').trim();
    if (!t || topics.some((x) => x.label.toLowerCase() === t.toLowerCase())) return;
    topics.push({ label: t });
    newTopic.value = '';
    const p = linked(t); if (p) use.add(p.url);
    draw();
  };
  newTopic.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addTopic(newTopic.value); } });

  // ---- pieces
  const suggestions = () => {
    const seen = new Set();
    return [...(a?.profile || [])].sort((x, y) => Math.abs(y.index ?? 0) - Math.abs(x.index ?? 0) || (y.share ?? 0) - (x.share ?? 0))
      .filter((p) => { const k = p.label.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 6);
  };

  const warnNodes = () => {
    const all = (a?.warnings || []).filter((w) => !/\burls?\b/i.test(w) || /^No GWI insights/.test(w));
    const crit = all.filter((w) => /^No GWI insights/.test(w));
    const rest = all.filter((w) => !crit.includes(w));
    return [...crit.map((w) => h('div', { class: 'banner' }, w)),
      rest.length ? h('details', { class: 'more' }, h('summary', null, `Notes on this audience (${rest.length})`), h('div', { class: 'stack', style: 'margin-top:12px' }, rest.map((w) => h('p', { class: 'small muted' }, w)))) : null].filter(Boolean);
  };

  const step1Body = () => h('div', { class: 'stack-lg' },
    h('div', { class: 'stack' },
      h('span', { class: 'lab', style: 'font-size:14px;font-weight:600' }, 'Use a saved GWI audience'),
      h('div', { class: 'row', style: 'flex-wrap:nowrap' }, search, button('Search', { kind: 'secondary', onclick: (e) => load(e.currentTarget) })),
      h('p', { class: 'small muted' }, 'Pick one you or your team already built in GWI. Or describe a new audience below.'),
      pickedBox, results),
    field(picked ? 'Anything to add (optional)' : 'Or describe the audience', desc, 'In plain words. GWI data then defines and profiles it, and the interviewer screens for it.'),
    h('div', { class: 'grid three' }, field('Market', country), field('Completes', size), field('Interview length', minutes)),
    h('details', { class: 'more' }, h('summary', null, 'More options: age and gender pre-filters'),
      h('div', { class: 'stack', style: 'margin-top:12px' },
        field('Age range', h('div', { class: 'row', style: 'flex-wrap:nowrap' }, ageMin, ageMax), 'Optional Prolific pre-filter.'),
        h('div', null, h('span', { class: 'lab', style: 'display:block;font-size:14px;font-weight:600;margin-bottom:6px' }, 'Gender'),
          h('div', { class: 'row' }, genders.map((x) => h('label', { class: 'check' }, x.el, x.g)))))),
    msg1,
    h('div', { class: 'row' },
      button(a ? 'Redefine audience' : 'Define audience', { onclick: define, icon: true }),
      a ? button('Cancel', { kind: 'secondary', onclick: () => { stage = prevStage; draw(); } }) : null));

  const step2Body = () => {
    return h('div', { class: 'stack-lg' },
      field('Research objective', objective, 'The one question this research has to answer.'),
      h('div', { class: 'stack' },
        h('span', { style: 'font-size:14px;font-weight:600' }, 'Topics to cover'),
        topics.length ? topics.map((t, i) => {
          return h('div', { class: 'topic-row' },
            h('div', { style: 'font-weight:600' }, t.label),
            h('button', { class: 'link-btn small', type: 'button', 'aria-label': `Remove ${t.label}`, onclick: () => { topics.splice(i, 1); draw(); } }, 'Remove'));
        }) : h('p', { class: 'small muted' }, 'Add the topics you want the interviews to cover. GWI will suggest more on the next step.'),
        h('div', { class: 'row', style: 'flex-wrap:nowrap' }, newTopic, button('Add', { kind: 'secondary', onclick: () => addTopic(newTopic.value) }))),
      h('details', { class: 'more' }, h('summary', null, 'Decisions it informs, topics to avoid'),
        h('div', { class: 'stack', style: 'margin-top:12px' }, field('Decisions it informs', decisions), field('Be careful about', avoid))),
      msg2,
      h('div', null, button('Next: add context', { onclick: (e) => toEvidence(e.currentTarget), icon: true })));
  };

  const narrativeCard = () => {
    const box = h('div');
    const gen = async () => {
      box.replaceChildren(spinner('Writing the audience read from the GWI insights. This takes a few seconds.'));
      try { S = await api('/api/narrative', { id: S.id }); a = S.audience; paint(); }
      catch (e) { if (e instanceof AuthError) throw e; box.replaceChildren(h('div', { class: 'stack' }, errorBanner(e), button('Try again', { kind: 'secondary', onclick: gen }))); }
    };
    const paint = () => {
      const n = a.narrative;
      if (!n) return gen();
      const byUrl = new Map((a.profile || []).map((p) => [p.url, p]));
      const setTheme = (t, on) => { for (const u of t.insights) (on ? use.add(u) : use.delete(u)); drawAside(); };
      box.replaceChildren(h('div', { class: 'stack-lg' },
        h('div', { class: 'suggest stack' },
          h('div', { class: 'tag' }, 'The audience in short'),
          h('p', { style: 'font-family:var(--font-display);font-size:24px;line-height:1.4' }, n.summary),
          h('div', { class: 'row between' }, h('span', { class: 'small muted' }, `Written by Claude from ${(a.profile || []).length} GWI insights. Every figure is checked against them.`), button('Regenerate', { kind: 'secondary', onclick: gen }))),
        h('div', { class: 'stack' }, h('div', { style: 'font-size:14px;font-weight:600' }, 'The detail, by theme'),
          h('div', { class: 'small muted' }, 'Tick what the discussion guide should build on. The figures are GWI, the wording around them is written for this study.')),
        ...n.themes.map((t) => {
          const pts = t.insights.map((u) => byUrl.get(u)).filter(Boolean);
          const cb = h('input', { type: 'checkbox', checked: t.insights.every((u) => use.has(u)), onchange: (e) => setTheme(t, e.target.checked) });
          return h('div', { class: 'q-card stack' },
            h('div', { class: 'row between' }, h('div', { class: 'row' }, h('h3', { class: 'h5' }, t.title), chip(t.theme)), h('label', { class: 'check' }, cb, 'Use in guide')),
            h('p', { style: 'font-size:17px;line-height:1.6' }, t.body),
            h('div', { class: 'row', style: 'gap:24px;border-top:1px solid var(--n30);padding-top:12px' }, pts.map((p) => h('span', null, h('span', { style: 'font-family:var(--font-display);font-size:22px;color:var(--pink-deep)' }, metricText(p) || ''), ' ', h('span', { class: 'small muted' }, p.label), ' ', sourceLink(p.url)))));
        }),
        n.implications?.length ? h('div', { class: 'stack', style: 'border:1px dashed var(--n60);border-radius:20px;padding:24px' },
          h('div', { class: 'tag' }, 'What this means for your research'),
          h('ul', { style: 'padding-left:20px', class: 'stack' }, n.implications.map((x) => h('li', null, x))),
          h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: Boolean(n.useHypotheses), onchange: async (e) => { n.useHypotheses = e.target.checked; try { S = await api('/api/study', { id: S.id, patch: { audience: { useHypotheses: e.target.checked } } }); a = S.audience; } catch (err) { if (err instanceof AuthError) throw err; } } }), 'Add these as starting hypotheses in the guide')) : null));
    };
    if ((a.profile || []).length) paint();
    return box;
  };

  const suggestBlock = () => {
    const box = h('div');
    const paint = () => {
      const sug = suggestions();
      if (!sug.length) return box.replaceChildren();
      box.replaceChildren(h('div', { class: 'suggest stack' },
        h('div', { class: 'row between' }, h('span', { style: 'font-size:14px;font-weight:600' }, 'GWI suggests focusing on'), h('span', { class: 'small muted' }, 'Based on how this audience differs from average')),
        h('div', { class: 'row' }, sug.map((p) => {
          const on = topics.some((t) => t.label.toLowerCase() === p.label.toLowerCase());
          return h('button', { type: 'button', class: `chip-btn${on ? ' on' : ''}`, 'aria-pressed': on ? 'true' : 'false', onclick: () => {
            if (on) topics.splice(topics.findIndex((t) => t.label.toLowerCase() === p.label.toLowerCase()), 1); else { topics.push({ label: p.label }); use.add(p.url); }
            paint(); drawAside();
          } }, h('span', { 'aria-hidden': 'true' }, on ? '✓' : '+'), p.label, h('span', { class: 'muted' }, metricText(p)));
        })),
        topics.length ? h('p', { class: 'small muted' }, `${topics.length} topic${topics.length > 1 ? 's' : ''} selected. They are saved with the study and shape the guide.`) : null));
    };
    paint();
    return box;
  };

  const step3Body = () => {
    ed = screenerEd();
    return h('div', { class: 'stack-lg' },
      ...warnNodes(),
      suggestBlock(),
      narrativeCard(),
      insightsCard(a, use, drawAside, { bare: true }),
      ed.node,
      msg2,
      h('div', { class: 'row' },
        button(S.guide ? 'Rebuild discussion guide' : 'Build discussion guide', { onclick: buildGuide }, { icon: true }),
        S.guide ? button('Back to current guide', { kind: 'secondary', onclick: () => go(`#/s/${S.id}/guide`) }) : null,
        button('Save', { kind: 'secondary', onclick: async () => { if (await saveAll()) msg2.replaceChildren(h('div', { class: 'banner ok' }, 'Saved.')); } })));
  };

  const main = h('div', { class: 'main stack' });
  const aside = h('aside', { class: 'aside-card stack', 'aria-label': 'Your brief so far' });
  const sub1 = () => [a?.gwi_audience?.found ? 'GWI audience' : null, a?.market, `${a?.sampleSize || size.value} completes`, `${minutes.value}`].filter(Boolean).join(' · ');

  function drawAside() {
    const backed = topics.filter((t) => linked(t.label)).length;
    const own = topics.length - backed;
    aside.replaceChildren(...[
      h('div', { class: 'tag' }, 'Your brief so far'),
      a ? h('div', null, h('div', { class: 'small muted' }, 'Audience'), h('div', { style: 'font-weight:600' }, a.name)) : h('p', { class: 'small muted' }, 'Your audience, objective and topics appear here as you set them up.'),
      objective.value.trim() ? h('div', null, h('div', { class: 'small muted' }, 'Objective'), h('div', null, objective.value.trim().slice(0, 140) + (objective.value.trim().length > 140 ? '...' : ''))) : null,
      topics.length ? h('div', null, h('div', { class: 'small muted' }, 'Topics'), h('div', null, mode === 'context' ? `${topics.length} topic${topics.length > 1 ? 's' : ''}, ${backed} backed by GWI data${own ? `, ${own} exploratory` : ''}` : topics.map((t) => t.label).join(', '))) : null,
      a && mode === 'context' ? h('div', { class: 'aside-big' }, h('div', { class: 'big-num' }, String(use.size)), h('div', { class: 'small muted' }, 'GWI insights ready to carry into the guide')) : null,
      mode === 'context' ? h('div', { class: 'aside-note small muted' }, 'After the interviews, answers are compared with GWI figures for this audience, so you see where they confirm or break the data.') : null].filter(Boolean));
  }
  objective.addEventListener('input', drawAside);

  function draw() {
    if (mode === 'context') {
      const back = (st) => () => { nextStage = st; go(`#/s/${S.id}/audience`); };
      main.replaceChildren(
        out,
        h('section', { class: 'stepcard done', 'aria-label': 'Audience and brief' },
          h('div', { class: 'row between', style: 'flex-wrap:nowrap' },
            h('div', null, h('div', { class: 'small muted' }, 'Audience and brief'), h('div', { style: 'font-size:18px;font-weight:600' }, a?.name || ''),
              h('div', { class: 'small muted' }, `${(objective.value.trim().slice(0, 120) || '')}${objective.value.trim().length > 120 ? '...' : ''}`)),
            h('button', { class: 'link-btn small', type: 'button', onclick: back(2) }, 'Edit'))),
        stepCard({ n: 1, title: 'Context', state: 'open', body: step3Body(), total: 1 }));
      drawAside();
      return;
    }
    const s1 = stage === 1 ? 'open' : 'done';
    const s2 = !a ? 'locked' : stage === 2 ? 'open' : 'done';
    main.replaceChildren(
      out,
      stepCard({ n: 1, title: 'Audience', state: s1, body: s1 === 'open' ? step1Body() : null,
        summary: h('div', null, h('div', { style: 'font-size:18px;font-weight:600' }, a?.name || ''), h('div', { class: 'small muted' }, sub1())),
        onEdit: () => { prevStage = stage; stage = 1; draw(); } }),
      stepCard({ n: 2, title: 'Objective', state: s2, body: s2 === 'open' ? step2Body() : null,
        summary: s2 === 'done' ? h('div', null, h('div', { style: 'font-weight:600' }, (objective.value.trim().slice(0, 110) || 'Objective') + (objective.value.trim().length > 110 ? '...' : '')), h('div', { class: 'small muted' }, `${topics.length} topic${topics.length === 1 ? '' : 's'}`)) : h('div', { class: 'small muted' }, 'What you need to learn. Opens after step 1.'),
        onEdit: () => { prevStage = stage; stage = 2; draw(); } }));
    drawAside();
  }

  draw();
  root.replaceChildren(h('div', { class: 'split' }, main, aside));
}

// ------------------------------------------------------------------ GWI insights (visual)
const THEME_ORDER = ['Personality and outlook', 'Values and motivations', 'Who they are', 'Media habits', 'Attitudes', 'Behaviors', 'Brands and shopping', 'Added by you', 'Other insights'];
const fmtIdx = (n) => `${n > 0 ? '+' : n < 0 ? '-' : ''}${Math.abs(n)}%`;

function indexChart(points) {
  const rows = points.filter((p) => p.index !== null && p.index !== undefined).sort((x, y) => y.index - x.index);
  if (!rows.length) return null;
  const max = Math.max(20, ...rows.map((p) => Math.abs(p.index)));
  return h('div', { class: 'idx-chart', role: 'img', 'aria-label': 'How this audience differs from the average person, one bar per insight' },
    h('div', { class: 'idx-head' }, h('span', null, 'Less likely than average'), h('span', null, 'More likely than average')),
    rows.map((p) => h('div', { class: 'idx-row' },
      h('div', { class: 'idx-lab' }, p.label),
      h('div', { class: 'idx-track' }, h('i', { class: `idx-bar ${p.index < 0 ? 'neg' : 'pos'}`, style: `width:${(Math.abs(p.index) / max) * 50}%;${p.index < 0 ? 'right' : 'left'}:50%` })),
      h('div', { class: 'idx-val' }, fmtIdx(p.index)))));
}

function insightsCard(a, use, onChange = () => {}, { bare = false } = {}) {
  const points = a.profile || [];
  const count = h('span', { class: 'small muted' });
  const boxes = [];
  const refresh = () => { count.textContent = `${use.size} of ${points.length} selected for the guide`; onChange(); };
  const setAll = (on) => { for (const bx of boxes) { bx.el.checked = on; bx.el.dispatchEvent(new Event('change')); } };

  const TONES = ['pink', 'lime', 'purple'];
  const card = (p, i) => {
    const el = h('input', { type: 'checkbox', checked: use.has(p.url), 'aria-label': `Use "${p.label}" in the guide` });
    const big = p.share !== null && p.share !== undefined ? `${p.share}%` : p.index !== null && p.index !== undefined ? fmtIdx(p.index) : '';
    const pill = p.index !== null && p.index !== undefined ? `${fmtIdx(p.index)} vs average` : p.share !== null && p.share !== undefined ? 'of this audience' : '';
    const root = h('div', { class: `tile ${TONES[i % 3]}${use.has(p.url) ? '' : ' off'}`, title: p.text },
      h('div', { class: 'tile-top' }, h('span', { class: 'tile-theme' }, p.theme || 'Insight'), h('label', { class: 'tile-tick', title: 'Use in guide' }, el, h('span', { class: 'tile-box', 'aria-hidden': 'true' }, '✓'))),
      big ? h('div', { class: 'tile-num' }, big) : null,
      h('div', { class: 'tile-label' }, p.label, p.simulated ? ' (simulated)' : ''),
      h('p', { class: 'tile-text' }, p.text),
      h('div', { class: 'tile-foot' }, pill ? h('span', { class: 'tile-pill' }, pill) : h('span'), sourceLink(p.url)));
    el.addEventListener('change', () => { if (el.checked) use.add(p.url); else use.delete(p.url); root.classList.toggle('off', !el.checked); refresh(); });
    boxes.push({ el });
    return root;
  };

  const sorted = [...points].sort((x, y) => THEME_ORDER.indexOf(x.theme || 'Other insights') - THEME_ORDER.indexOf(y.theme || 'Other insights'));

  const topic = h('input', { type: 'text', placeholder: 'For example: price sensitivity, or why people cancel subscriptions', 'aria-label': 'Topic to pull more GWI data on' });
  const msg = h('div');
  const addMore = async (btn) => {
    if (!topic.value.trim()) { msg.replaceChildren(errorBanner(new Error('Say what you want to know more about.'))); return; }
    btn.disabled = true;
    msg.replaceChildren(h('p', { class: 'small muted' }, 'Asking GWI. This usually takes up to a minute.'));
    try {
      await api('/api/study', { id: S.id, patch: { audience: { profileUse: [...use] } } });
      S = await api('/api/insights', { id: S.id, topic: topic.value });
      rerender('context');
    } catch (e) { if (e instanceof AuthError) throw e; btn.disabled = false; msg.replaceChildren(errorBanner(e)); }
  };

  refresh();
  const node = h('div', { class: bare ? 'stack-lg' : 'card pad-lg stack-lg' },
    h('div', null,
      bare ? null : h('h2', { class: 'h4' }, `What GWI tells us about ${a.name || 'this audience'}`),
      h('p', { class: 'small muted', style: bare ? '' : 'margin-top:4px' }, 'Tick the insights the discussion guide should build on. Selected ones shape the hypotheses and follow-ups. Every figure links to its GWI source.')),
    points.length
      ? [
        h('div', { class: 'row between' }, count,
          h('div', { class: 'row' }, h('button', { class: 'link-btn small', onclick: () => setAll(true) }, 'Select all'), h('button', { class: 'link-btn small', onclick: () => setAll(false) }, 'Clear'))),
        h('div', { class: 'tile-grid' }, sorted.map(card),
          h('button', { type: 'button', class: 'tile add', onclick: () => topic.focus() }, h('span', { class: 'tile-plus', 'aria-hidden': 'true' }, '+'), h('span', { class: 'tile-label' }, 'Add GWI data'), h('span', { class: 'small muted' }, 'Pull more insights on any topic'))),
      ]
      : h('p', { class: 'muted' }, 'No verified GWI data points came back for this audience. You can ask for a specific topic below.'),
    h('div', { class: 'stack' },
      h('div', { class: 'tag' }, 'Want more on a topic?'),
      h('div', { class: 'row', style: 'flex-wrap:nowrap' }, topic, button('Add GWI data', { kind: 'secondary', onclick: (e) => addMore(e.currentTarget) })),
      msg));
  return node;
}

// ------------------------------------------------------------------ step 2: guide
function guideStep(root) {
  if (!S.guide) { root.replaceChildren(h('div', { class: 'card empty' }, h('p', { class: 'h4' }, 'No guide yet'), button('Set up the audience and brief', { onclick: () => go(`#/s/${S.id}/audience`) }))); return; }
  const G = structuredClone(S.guide);
  let dirty = false;
  const listBox = h('div', { class: 'stack-lg' });
  const saveBar = h('div', { class: 'sticky-save', hidden: true });
  const msg = h('div');
  const markDirty = () => { dirty = true; saveBar.hidden = false; };

  const nextId = () => {
    const all = G.sections.flatMap((s) => s.questions.map((q) => Number((q.id.match(/\d+/) || [0])[0])));
    return `Q${Math.max(0, ...all) + 1}`;
  };

  const saveAll = async () => {
    try {
      S = await api('/api/study', { id: S.id, patch: { guide: G } });
      dirty = false; saveBar.hidden = true;
      rerender('guide');
    } catch (e) { msg.replaceChildren(errorBanner(e)); window.scrollTo({ top: 0, behavior: 'smooth' }); }
  };

  const questionCard = (sec, q, qi) => {
    const prio = h('select', { style: 'width:auto;padding:6px 12px', onchange: (e) => { q.priority = e.target.value; markDirty(); } },
      ['must', 'should', 'could'].map((p) => h('option', { value: p, selected: q.priority === p }, p === 'must' ? 'Must ask' : p === 'should' ? 'Should ask' : 'Could ask')));
    return h('div', { class: 'q-card' },
      h('div', { class: 'row between' },
        h('div', { class: 'row' }, chip(q.id, 'solid'), prio, q.data_gap ? chip('No GWI baseline', 'warn') : chip(`${q.gwi_context.length} GWI data point${q.gwi_context.length === 1 ? '' : 's'}`, 'ok')),
        h('button', { class: 'link-btn danger small', onclick: () => { sec.questions.splice(qi, 1); markDirty(); draw(); } }, 'Remove')),
      h('div', { class: 'stack', style: 'margin-top:12px' },
        h('textarea', { 'aria-label': `Question ${q.id}`, value: q.text, oninput: (e) => { q.text = e.target.value; markDirty(); } }),
        q.intent ? h('div', { class: 'small muted' }, h('b', null, 'Why we ask: '), q.intent) : null,
        field('Probes (one per line)', h('textarea', { style: 'min-height:56px', value: (q.probes || []).join('\n'), oninput: (e) => { q.probes = e.target.value.split('\n').map((x) => x.trim()).filter(Boolean); markDirty(); } })),
        q.hypothesis ? h('div', { class: 'small' }, h('b', null, 'Hypothesis: '), q.hypothesis) : null,
        q.adapt ? h('div', { class: 'small muted' }, h('b', null, 'Adapt: '), q.adapt) : null,
        q.gwi_context?.length ? h('div', { class: 'gwi-ctx' }, h('div', { class: 'tag' }, 'GWI context (private to the interviewer)'),
          q.gwi_context.map((c) => h('div', { class: 'point' }, h('div', { class: 'small' }, c.text), sourceLink(c.url)))) : null));
  };

  const draw = () => listBox.replaceChildren(...G.sections.map((sec) => h('section', { class: 'stack' },
    h('div', null, h('h3', { class: 'h4' }, sec.title), sec.objective ? h('div', { class: 'small muted' }, sec.objective) : null),
    sec.questions.map((q, qi) => questionCard(sec, q, qi)),
    button('Add a question', { kind: 'secondary', onclick: () => { sec.questions.push({ id: nextId(), text: '', intent: '', priority: 'should', probes: [], hypothesis: 'No GWI baseline, exploratory', adapt: '', data_gap: true, gwi_context: [] }); markDirty(); draw(); } }))));
  draw();

  const instruction = h('textarea', { placeholder: 'For example: Add a question about what happens when a favorite show leaves the service. Make question 3 less leading.', style: 'min-height:72px' });
  const useGwi = h('input', { type: 'checkbox' });
  const revise = async () => {
    if (!instruction.value.trim()) return;
    if (dirty && !confirm('You have unsaved edits. Revising now will use the last saved version. Continue?')) return;
    root.replaceChildren(spinner(useGwi.checked ? 'Revising the guide with fresh GWI data. This can take a minute or two.' : 'Revising the guide'));
    try { S = await api('/api/guide', { id: S.id, action: 'revise', instruction: instruction.value, useGwi: useGwi.checked }); rerender('guide'); }
    catch (e) { rerender('guide').then(() => app.prepend(errorBanner(e))); }
  };

  const qs = G.sections.flatMap((s) => s.questions);
  root.replaceChildren(h('div', { class: 'stack-lg' },
    msg,
    h('div', { class: 'card pad-lg accent stack' },
      h('div', { class: 'row' }, chip(`Version ${G.version}`), chip(`${G.estimated_minutes} minutes`), chip(`${qs.length} questions`), chip(`${qs.filter((q) => q.gwi_context.length).length} grounded in GWI data`, 'ok'), S.approval && S.approval.version === G.version ? chip('Signed off', 'ok') : chip('Not signed off', 'warn')),
      h('h2', { class: 'h4' }, G.title), h('p', { class: 'muted' }, G.objective),
      (G.warnings || []).map((w) => h('div', { class: 'banner' }, w)),
      G.context_summary?.length ? h('div', null, h('div', { class: 'tag' }, 'What GWI already tells us'), G.context_summary.map((c) => h('div', { class: 'point' }, h('div', null, c.text), sourceLink(c.url)))) : null),
    h('div', { class: 'card pad-lg stack' }, h('h3', { class: 'h5' }, 'Opening message'),
      h('textarea', { value: G.intro, oninput: (e) => { G.intro = e.target.value; markDirty(); } })),
    listBox,
    h('div', { class: 'card pad-lg stack' }, h('h3', { class: 'h5' }, 'Closing message'),
      h('textarea', { value: G.wrap_up, oninput: (e) => { G.wrap_up = e.target.value; markDirty(); } })),
    h('div', { class: 'card pad-lg stack' },
      h('h3', { class: 'h4' }, 'Ask Claude to change the guide'),
      field('What should change?', instruction),
      h('label', { class: 'check' }, useGwi, h('span', null, 'Pull fresh GWI data for the change ', h('span', { class: 'muted small' }, '(slower)'))),
      h('div', null, button('Revise guide', { kind: 'secondary', onclick: revise }))),
    h('div', { class: 'banner' }, 'Any change to the guide voids sign-off. You approve the final version in the next step.'),
    h('div', { class: 'row' }, button('Continue to sign-off', { onclick: () => { if (dirty) { msg.replaceChildren(errorBanner(new Error('Save your edits first.'))); window.scrollTo({ top: 0, behavior: 'smooth' }); } else go(`#/s/${S.id}/signoff`); }, icon: true }),
      button('Edit audience and brief', { kind: 'secondary', onclick: () => go(`#/s/${S.id}/audience`) })),
  ));
  saveBar.append(h('div', { class: 'wrap' }, h('div', { class: 'h5' }, 'You have unsaved changes'), button('Save changes', { onclick: saveAll })));
  document.body.append(saveBar);
  window.addEventListener('hashchange', () => saveBar.remove(), { once: true });
}

// ------------------------------------------------------------------ step 3: sign-off
function signoffStep(root) {
  const g = S.guide;
  if (!g) { go(`#/s/${S.id}/guide`); return; }
  const qs = g.sections.flatMap((s) => s.questions);
  const count = (p) => qs.filter((q) => q.priority === p).length;
  const grounded = qs.filter((q) => q.gwi_context.length).length;
  const ok = approvedNow(S);
  const name = h('input', { type: 'text', placeholder: 'Your full name', value: S.approval?.name || '' });
  const checks = ['I have read every question and probe.', 'I have checked the GWI context and the sources behind it.', 'The screener and the audience are right.'].map((t) => ({ t, el: h('input', { type: 'checkbox' }) }));
  const msg = h('div');
  const approve = async () => {
    if (!checks.every((c) => c.el.checked)) { msg.replaceChildren(errorBanner(new Error('Tick all three checks first.'))); return; }
    try { S = await api('/api/approve', { id: S.id, name: name.value, version: g.version }); rerender('signoff'); } catch (e) { msg.replaceChildren(errorBanner(e)); }
  };
  const tile = (k, v) => h('div', { class: 'card' }, h('div', { class: 'stat' }, String(v)), h('div', { class: 'small muted' }, k));

  root.replaceChildren(h('div', { class: 'stack-lg' },
    h('div', { class: 'grid five' }, tile('Questions', qs.length), tile('Must ask', count('must')), tile('Grounded in GWI', `${grounded}`), tile('Exploratory', qs.length - grounded), tile('Minutes', g.estimated_minutes)),
    h('div', { class: 'card pad-lg stack' },
      h('h2', { class: 'h4' }, 'Review'),
      h('div', null, h('div', { class: 'tag' }, 'Audience'), h('div', null, S.audience?.who)),
      h('div', null, h('div', { class: 'tag' }, 'Objective'), h('div', null, g.objective)),
      h('div', null, h('div', { class: 'tag' }, 'Screener'), (S.audience?.screener || []).length ? S.audience.screener.map((s) => h('div', null, s.ask)) : h('div', { class: 'muted' }, 'None')),
      qs.length - grounded ? h('div', { class: 'banner' }, `${qs.length - grounded} question${qs.length - grounded === 1 ? '' : 's'} have no GWI baseline. They are marked exploratory in the guide.`) : null,
      h('div', { class: 'row' }, button('Review the guide', { kind: 'secondary', onclick: () => go(`#/s/${S.id}/guide`) }),
        button('Try the interview yourself', { kind: 'secondary', href: `/i?study=${S.id}&preview=1`, target: '_blank' })),
      h('p', { class: 'small muted' }, 'A preview runs the real interviewer on this guide. It never counts in results and never touches Prolific.')),
    ok
      ? h('div', { class: 'card pad-lg accent stack' },
          h('h2', { class: 'h4' }, `Signed off by ${S.approval.name}`),
          h('p', { class: 'muted' }, `${fmtDate(S.approval.at)} · guide version ${S.approval.version}`),
          h('div', { class: 'row' },
            button('Continue to delivery', { onclick: () => go(`#/s/${S.id}/deliver`), icon: true }),
            S.delivery?.published ? null : button('Revoke sign-off', { kind: 'secondary', onclick: async () => { S = await api('/api/approve', { id: S.id }, 'DELETE'); rerender('signoff'); } })))
      : h('div', { class: 'card pad-lg stack' },
          h('h2', { class: 'h4' }, 'Sign off'),
          checks.map((c) => h('label', { class: 'check' }, c.el, c.t)),
          field('Your name', name, `This approves guide version ${g.version}. Editing the guide afterwards voids it.`),
          msg, h('div', null, button(`Approve guide version ${g.version}`, { onclick: approve, icon: true }))),
  ));
}

// ------------------------------------------------------------------ step 4: deliver (Prolific)
async function deliverStep(root) {
  root.replaceChildren(spinner('Loading delivery'));
  const info = await api(`/api/launch?id=${S.id}`);
  const d = info.delivery;
  const g = S.guide;
  const msg = h('div');
  const suggested = info.suggested || { reward: 200, places: S.audience?.sampleSize || 30 };

  const title = h('input', { type: 'text', value: d?.title || g.title || S.name });
  const places = h('input', { type: 'number', min: 1, max: 2000, value: d?.places || suggested.places, disabled: Boolean(d?.prolificId) });
  const reward = h('input', { type: 'number', min: 0.5, step: 0.01, value: ((d?.reward || suggested.reward) / 100).toFixed(2), disabled: Boolean(d?.prolificId) });
  const est = h('div', { class: 'h5' });
  const upd = () => { est.textContent = `About ${(Number(places.value || 0) * Number(reward.value || 0)).toFixed(2)} in participant rewards, before Prolific fees.`; };
  places.addEventListener('input', upd); reward.addEventListener('input', upd); upd();

  const base = location.origin;
  const local = /localhost|127\.0\.0\.1/.test(base);
  const interviewUrl = `${base}/i?study=${S.id}&PROLIFIC_PID={{%PROLIFIC_PID%}}&STUDY_ID={{%STUDY_ID%}}&SESSION_ID={{%SESSION_ID%}}`;

  const createDraft = async () => {
    root.replaceChildren(spinner('Creating the draft on Prolific'));
    try { await api('/api/launch', { id: S.id, action: 'draft', title: title.value, places: Number(places.value), reward: Math.round(Number(reward.value) * 100) }); S = await api(`/api/study?id=${S.id}`); rerender('deliver'); }
    catch (e) { await rerender('deliver'); app.prepend(errorBanner(e)); }
  };
  const confirmBox = h('input', { type: 'checkbox' });
  const publish = async () => {
    if (!confirmBox.checked) { msg.replaceChildren(errorBanner(new Error('Confirm that you understand this recruits and pays participants.'))); return; }
    try { await api('/api/launch', { id: S.id, action: 'publish', confirm: true }); S = await api(`/api/study?id=${S.id}`); rerender('deliver'); } catch (e) { msg.replaceChildren(errorBanner(e)); }
  };

  const remote = info.remote || {};
  root.replaceChildren(h('div', { class: 'stack-lg' },
    info.mock ? h('div', { class: 'banner' }, 'Prolific mock mode: nothing is created on Prolific.') : null,
    local && !info.mock ? h('div', { class: 'banner error' }, 'This app is running on localhost, so Prolific participants could not reach it. Deploy it first, then create the draft from the deployed URL.') : null,
    h('div', { class: 'card pad-lg stack' },
      h('h2', { class: 'h4' }, 'Study on Prolific'),
      h('div', { class: 'grid three' }, field('Public title', title, 'Participants see this.'), field('Completes wanted', places), field('Reward per participant', reward, 'In your Prolific account currency.')),
      est,
      h('div', null, h('div', { class: 'tag' }, 'Length'), h('div', null, `About ${g.estimated_minutes} minutes`)),
      h('div', null, h('div', { class: 'tag' }, 'Audience pre-filters on Prolific'),
        h('div', null, [
          (S.audience?.prolific?.countries || []).join(', ') || 'No country filter',
          S.audience?.prolific?.age ? `ages ${S.audience.prolific.age.min || '18'} to ${S.audience.prolific.age.max || '99'}` : null,
          (S.audience?.prolific?.genders || []).join(', ') || null,
        ].filter(Boolean).join(' · ')),
        h('div', { class: 'small muted' }, 'Behavioral criteria are checked by the interviewer, not by Prolific.')),
      h('div', null, h('div', { class: 'tag' }, 'Link participants are sent to'), h('code', { class: 'small', style: 'overflow-wrap:anywhere' }, interviewUrl)),
      d?.prolificId ? null : h('div', null, button('Create draft on Prolific', { onclick: createDraft, icon: true, disabled: local && !info.mock }))),
    d?.prolificId ? h('div', { class: 'card pad-lg accent stack' },
      h('h2', { class: 'h4' }, d.published ? 'Live on Prolific' : 'Draft created on Prolific'),
      h('div', { class: 'row' }, chip(`Prolific study ${d.prolificId}`), chip(d.published ? (remote.status || 'ACTIVE') : 'Unpublished', d.published ? 'live' : 'warn'), d.mock ? chip('Mock') : null),
      (d.unresolved || []).length ? h('div', { class: 'banner' }, h('b', null, 'Some filters could not be matched on Prolific and were left out: '), d.unresolved.join('; '), '. Check the audience in the Prolific draft before publishing.') : null,
      h('p', { class: 'muted' }, `${d.places} places · reward ${(d.reward / 100).toFixed(2)} each · completion code is checked by the app, so participants can't skip the interview.`),
      d.published
        ? h('div', { class: 'row' }, remote.number_of_submissions !== undefined && !remote.mock ? chip(`${remote.number_of_submissions} submissions on Prolific`) : null, button('See results', { onclick: () => go(`#/s/${S.id}/results`), icon: true }))
        : h('div', { class: 'stack' },
            h('p', null, 'Review the draft in Prolific if you like. Publishing recruits participants right away and charges your Prolific account.'),
            h('label', { class: 'check' }, confirmBox, 'I understand that publishing recruits and pays participants.'),
            msg, h('div', null, button('Publish study', { onclick: publish, icon: true }))),
    ) : null,
  ));
}

// ------------------------------------------------------------------ boot
async function route() {
  renderNav();
  document.querySelectorAll('.sticky-save').forEach((n) => n.remove());
  const parts = location.hash.replace(/^#\/?/, '').split('/');
  try {
    if (parts[0] === 's' && parts[1]) await studyView(parts[1], parts[2] || 'audience');
    else { S = null; await listView(); }
  } catch (e) {
    if (e instanceof AuthError) loginView();
    else show(errorBanner(e));
  }
}
window.addEventListener('hashchange', route);
route();
