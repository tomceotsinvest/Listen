import { h, adminKey, button } from './ui.js';

const params = new URLSearchParams(location.search);
const studyId = params.get('study');
const pid = params.get('PROLIFIC_PID') || '';
const preview = params.get('preview') === '1';
const root = document.getElementById('root');
const bar = document.getElementById('bar');
const tag = document.getElementById('tag');
if (preview) tag.textContent = 'Preview. Not counted in results.';

async function call(body) {
  const headers = { 'content-type': 'application/json' };
  if (preview) headers['x-admin-key'] = adminKey();
  const r = await fetch('/api/interview', { method: 'POST', headers, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({ error: 'Something went wrong. Please try again.' }));
  if (!r.ok) throw new Error(j.error || 'Something went wrong. Please try again.');
  return j;
}

const page = (...nodes) => root.replaceChildren(h('main', { class: 'wrap narrow', style: 'padding:40px var(--gutter) 80px' }, ...nodes));
const banner = (text) => h('div', { class: 'banner error', role: 'alert' }, text);

let view = null;   // latest server view of the session
const key = `gwi-listen:${studyId}:${pid || 'preview'}`;

async function boot() {
  if (!studyId) return page(h('h1', { class: 'h-display' }, 'Link not recognized'), h('p', { class: 'body-md muted' }, 'Please open this study from Prolific.'));
  page(h('div', { class: 'loading' }, h('div', { class: 'spinner' }), 'Loading'));
  try {
    const saved = preview ? sessionStorage.getItem(key) : null;
    view = saved ? await call({ action: 'state', sessionId: saved }).catch(() => null) : null;
    if (!view) view = await call({ action: 'start', study: studyId, pid, prolificStudyId: params.get('STUDY_ID') || '', prolificSession: params.get('SESSION_ID') || '', preview });
    if (preview) sessionStorage.setItem(key, view.sessionId);
    route();
  } catch (e) {
    page(h('h1', { class: 'h-display' }, 'Not available'), h('p', { class: 'body-md' }, e.message));
  }
}

function route() {
  setProgress();
  if (view.status === 'consent') return consent();
  if (view.done) return finish();
  return chat();
}

function setProgress() {
  const p = view.progress;
  bar.style.width = view.done ? '100%' : p.total ? `${Math.min(95, Math.round((p.covered / p.total) * 100))}%` : '0%';
}

// ---------------------------------------------------------------- consent
function consent() {
  const ok = h('input', { type: 'checkbox' });
  const msg = h('div');
  const start = async (btn) => {
    if (!ok.checked) { msg.replaceChildren(banner('Please tick the box to continue.')); return; }
    btn.disabled = true;
    page(h('div', { class: 'loading' }, h('div', { class: 'spinner' }), 'Getting your interviewer ready'));
    try { view = await call({ action: 'begin', sessionId: view.sessionId, consent: true }); route(); }
    catch (e) { consent(); root.querySelector('main').prepend(banner(e.message)); }
  };
  page(h('div', { class: 'stack-lg' },
    h('h1', { class: 'h-display' }, view.title || 'A short conversation'),
    h('p', { class: 'body-md' }, `This takes about ${view.minutes} minutes. You will chat by typing, so a phone works fine.`),
    h('div', { class: 'card stack' },
      h('h2', { class: 'h5' }, 'Before you start'),
      h('ul', { style: 'margin:0;padding-left:20px', class: 'stack' },
        h('li', null, 'You are talking to an AI interviewer, not a person.'),
        h('li', null, 'There are no right or wrong answers. Say how things really are for you.'),
        h('li', null, 'Please don\'t share personal details like your name, address or contact information.'),
        h('li', null, 'Your answers are used for research by GWI. Your Prolific ID is used only to pay you and isn\'t shown in the results.'),
        h('li', null, 'You get a completion code at the end. If you leave early, you won\'t get one.'))),
    h('label', { class: 'check' }, ok, 'I am 18 or over, I know I am chatting with an AI, and I agree that my answers can be used for research.'),
    msg,
    h('div', null, button('Start the conversation', { onclick: (e) => start(e.currentTarget), icon: true })),
  ));
}

// ---------------------------------------------------------------- chat
function chat() {
  const list = h('div', { class: 'stack', 'aria-live': 'polite', 'aria-label': 'Conversation' });
  const input = h('textarea', { placeholder: 'Type your answer', rows: 1, 'aria-label': 'Your answer', maxlength: 2000 });
  const msg = h('div');
  let sending = false;

  const bubble = (m) => h('div', { class: `msg ${m.role === 'user' ? 'u' : 'a'}` }, h('div', { class: 'b' }, m.content));
  const typing = () => h('div', { class: 'typing', 'aria-label': 'The interviewer is typing' }, h('i'), h('i'), h('i'));
  const draw = () => {
    list.replaceChildren(...view.messages.map(bubble));
    window.scrollTo({ top: document.body.scrollHeight });
  };

  const send = async () => {
    const text = input.value.trim();
    if (!text || sending) return;
    sending = true; sendBtn.disabled = true; msg.replaceChildren();
    list.append(bubble({ role: 'user', content: text }), typing());
    input.value = ''; resize();
    window.scrollTo({ top: document.body.scrollHeight });
    try {
      view = await call({ action: 'turn', sessionId: view.sessionId, message: text });
      setProgress();
      if (view.done) { draw(); setTimeout(finish, 1200); return; }
      draw();
    } catch (e) {
      input.value = text; resize();
      draw();
      msg.replaceChildren(banner(`${e.message} Your answer is still in the box. Press send to try again.`));
    } finally { sending = false; sendBtn.disabled = false; input.focus(); }
  };

  const resize = () => { input.style.height = 'auto'; input.style.height = `${Math.min(180, input.scrollHeight)}px`; };
  input.addEventListener('input', resize);
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); } });
  const sendBtn = button('Send', { onclick: send });

  root.replaceChildren(
    h('main', { class: 'wrap narrow chat' }, list, msg),
    h('div', { class: 'composer' }, h('div', { class: 'wrap narrow' }, input, sendBtn)),
  );
  draw();
  input.focus();
}

// ---------------------------------------------------------------- finish
function finish() {
  setProgress();
  if (view.outcome === 'screened_out') {
    return page(h('div', { class: 'stack-lg' },
      h('h1', { class: 'h-display' }, 'Thanks for your time'),
      h('p', { class: 'body-md' }, 'This study isn\'t a fit for you this time. Please return to Prolific and choose to stop without completing, so your submission is closed correctly.'),
      h('div', null, button('Back to Prolific', { href: 'https://app.prolific.com/' }, { }))));
  }
  if (view.preview) {
    return page(h('div', { class: 'stack-lg' }, h('h1', { class: 'h-display' }, 'That is the end of the preview'),
      h('p', { class: 'body-md muted' }, 'This conversation was not counted in results and no completion code is issued for previews.')));
  }
  if (view.completionUrl) {
    return page(h('div', { class: 'stack-lg' },
      h('h1', { class: 'h-display' }, 'Thank you'),
      h('p', { class: 'body-md' }, 'You have finished. Press the button to return to Prolific so you get paid.'),
      h('div', null, button('Return to Prolific', { href: view.completionUrl, icon: true }))));
  }
  page(h('div', { class: 'stack-lg' },
    h('h1', { class: 'h-display' }, 'Thanks for your time'),
    h('p', { class: 'body-md' }, 'That conversation was too short for us to issue a completion code automatically. Please message the researcher through Prolific and they will look at it.')));
}

boot();
