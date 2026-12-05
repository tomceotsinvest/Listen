// Tiny DOM helpers. Everything is built with textContent, never innerHTML,
// so participant answers and model output can't inject markup.

export const h = (tag, attrs, ...kids) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === false || v === null || v === undefined) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v;
    else if (['checked', 'disabled', 'selected', 'hidden', 'readOnly'].includes(k)) el[k] = Boolean(v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid === null || kid === undefined || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
};

export const adminKey = () => { try { return localStorage.getItem('gwi-admin') || ''; } catch { return ''; } };
export const setAdminKey = (k) => { try { localStorage.setItem('gwi-admin', k); } catch { /* private mode */ } };

export class AuthError extends Error {}

export async function api(path, body, method) {
  const r = await fetch(path, {
    method: method || (body ? 'POST' : 'GET'),
    headers: { 'content-type': 'application/json', 'x-admin-key': adminKey() },
    body: body ? JSON.stringify(body) : undefined,
  });
  const j = await r.json().catch(() => ({ error: 'The server sent an unexpected response.' }));
  if (r.status === 401) throw new AuthError('Admin key required');
  if (!r.ok) throw new Error(j.error || r.statusText);
  return j;
}

export const sourceLink = (url) => !/^https?:/.test(String(url || '')) ? h('span', { class: 'small muted' }, 'GWI data') : h('a', { class: 'src', href: url, target: '_blank', rel: 'noopener noreferrer' }, 'Source');

export const spinner = (text) => h('div', { class: 'loading', role: 'status' }, h('div', { class: 'spinner' }), h('div', null, text));

export const dots = () => h('span', { class: 'dots', 'aria-hidden': 'true' }, h('i'), h('i'), h('i'));

export function button(label, { kind = 'primary', onclick, disabled, icon, href, target } = {}) {
  const children = [kind === 'primary' && icon ? dots() : null, label];
  const attrs = { class: `btn ${kind}`, onclick, disabled };
  if (href) return h('a', { ...attrs, href, target, rel: target ? 'noopener' : null }, children);
  return h('button', { ...attrs, type: 'button' }, children);
}

export function field(label, control, help) {
  return h('label', { class: 'field' }, h('span', { class: 'lab' }, label), control, help ? h('span', { class: 'help' }, help) : null);
}

export const chip = (text, kind) => h('span', { class: `chip ${kind || ''}` }, kind ? h('span', { class: 'dot' }) : null, text);

export const statusLabel = {
  draft: ['Draft', ''],
  audience_defined: ['Audience set', ''],
  task_defined: ['Task set', ''],
  guide_ready: ['Guide ready', 'warn'],
  approved: ['Approved', 'ok'],
  prolific_draft: ['Prolific draft', 'warn'],
  live: ['Live', 'live'],
  complete: ['Complete', 'ok'],
};

export const fmtDate = (iso) => {
  try { return new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }); } catch { return iso || ''; }
};

export const COUNTRIES = ['United Kingdom', 'United States', 'Canada', 'Australia', 'Ireland', 'Germany', 'France', 'Spain', 'Italy', 'Netherlands', 'Sweden', 'Poland', 'Portugal', 'Mexico', 'Brazil', 'South Africa', 'India', 'Japan'];

// Editorial palette, in the order the design system defines. Never reordered or cycled.
export const EDITORIAL = ['#940045', '#FF0077', '#729508', '#B9DB51', '#D5661B', '#FD9647'];
export const VIZ = { highlight: '#FF0077', context: '#B0ACAA', positive: '#729508', negative: '#FF0077' };
