import { httpError, uid, norm } from './util.js';

const BASE = 'https://api.prolific.com/api/v1';
export const isMock = () => process.env.PROLIFIC_MOCK === '1';

async function pf(path, { method = 'GET', body } = {}) {
  const token = process.env.PROLIFIC_API_TOKEN;
  if (!token) throw httpError(500, 'PROLIFIC_API_TOKEN is not set');
  const r = await fetch(`${BASE}${path}`, {
    method,
    headers: { Authorization: `Token ${token}`, 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await r.text();
  let j; try { j = JSON.parse(text); } catch { j = { raw: text }; }
  if (!r.ok) {
    const detail = j?.error?.detail || j?.error?.title || j?.detail || j?.raw || r.status;
    throw httpError(502, `Prolific API error (${r.status}): ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`);
  }
  return j;
}

const findFilter = (filters, ids, titleRe) =>
  filters.find((f) => ids.includes(f.filter_id)) || filters.find((f) => titleRe.test(f.title || ''));

const findChoice = (filter, label) => {
  const want = norm(label);
  for (const [id, lbl] of Object.entries(filter.choices || {})) if (norm(lbl) === want) return id;
  for (const [id, lbl] of Object.entries(filter.choices || {})) if (norm(lbl).includes(want) || want.includes(norm(lbl))) return id;
  return null;
};

// Translate the audience's Prolific pre-filters into Prolific filter objects.
// Returns what could be resolved and what could not, so nothing is dropped silently.
export async function resolveFilters(pre) {
  const unresolved = [];
  const filters = [];
  if (isMock()) {
    if (pre?.countries?.length) filters.push({ filter_id: 'current-country-of-residence', selected_values: ['mock'] });
    if (pre?.age) filters.push({ filter_id: 'age', selected_range: { lower: pre.age.min, upper: pre.age.max } });
    return { filters, unresolved };
  }
  const list = (await pf('/filters/')).results || [];

  if (pre?.countries?.length) {
    const f = findFilter(list, ['current-country-of-residence', 'country-of-residence'], /country of residence/i);
    if (!f) unresolved.push('Country: filter not found on Prolific');
    else {
      const ids = [];
      for (const c of pre.countries) {
        const id = findChoice(f, c);
        if (id === null) unresolved.push(`Country "${c}" not found on Prolific`); else ids.push(id);
      }
      if (ids.length) filters.push({ filter_id: f.filter_id, selected_values: ids });
    }
  }
  if (pre?.age && (pre.age.min || pre.age.max)) {
    const f = findFilter(list, ['age'], /^age$/i);
    if (!f) unresolved.push('Age: filter not found on Prolific');
    else filters.push({ filter_id: f.filter_id, selected_range: { lower: pre.age.min ?? f.min ?? 18, upper: pre.age.max ?? f.max ?? 100 } });
  }
  if (pre?.genders?.length) {
    const f = findFilter(list, ['sex', 'gender'], /^(sex|gender)$/i);
    if (!f) unresolved.push('Gender: filter not found on Prolific');
    else {
      const ids = [];
      for (const g of pre.genders) {
        const id = findChoice(f, g);
        if (id === null) unresolved.push(`Gender "${g}" not found on Prolific`); else ids.push(id);
      }
      if (ids.length) filters.push({ filter_id: f.filter_id, selected_values: ids });
    }
  }
  return { filters, unresolved };
}

export function rewardFor(minutes) {
  const rate = Number(process.env.PROLIFIC_RATE_PER_HOUR || 1000);
  return Math.max(50, Math.round((rate * minutes) / 60));
}

export async function createDraft({ study, interviewUrl, filters, completionCode }) {
  const g = study.guide;
  const minutes = Math.max(1, Math.round(g.estimated_minutes || 12));
  const places = study.delivery?.places || study.audience?.sampleSize || 30;
  const reward = study.delivery?.reward || rewardFor(minutes);
  if (isMock()) {
    return { id: `mock_${uid(8)}`, status: 'UNPUBLISHED', mock: true, reward, places, minutes };
  }
  const body = {
    name: study.delivery?.title || study.name,
    internal_name: `GWI Listen ${study.id}`,
    description: study.delivery?.description || defaultDescription(study, minutes),
    external_study_url: interviewUrl,
    prolific_id_option: 'url_parameters',
    total_available_places: places,
    estimated_completion_time: minutes,
    reward,
    completion_codes: [{
      code: completionCode,
      code_type: 'COMPLETED',
      actions: [{ action: 'AUTOMATICALLY_APPROVE' }],
    }],
    device_compatibility: ['desktop', 'mobile', 'tablet'],
    peripheral_requirements: [],
    filters,
    submissions_config: { max_submissions_per_participant: 1 },
  };
  const j = await pf('/studies/', { method: 'POST', body });
  return { id: j.id, status: j.status, reward, places, minutes };
}

export async function publish(id) {
  if (isMock() || String(id).startsWith('mock_')) return { status: 'ACTIVE', mock: true };
  const j = await pf(`/studies/${id}/transition/`, { method: 'POST', body: { action: 'PUBLISH' } });
  return { status: j.status || 'ACTIVE' };
}

export async function getStudy(id) {
  if (isMock() || String(id).startsWith('mock_')) {
    return { status: 'ACTIVE', number_of_submissions: 0, places_taken: 0, total_available_places: 0, mock: true };
  }
  return pf(`/studies/${id}/`);
}

function defaultDescription(study, minutes) {
  return [
    `<p>Have a short conversation with an AI interviewer about ${escapeHtml(study.brief?.topicLabel || 'your habits and opinions')}. It takes about ${minutes} minutes.</p>`,
    '<p>You will chat by typing, so you can use your phone or a computer. There are no right or wrong answers. The interviewer is an AI, and your answers are used for research only.</p>',
    '<p>At the end you will get a button that returns you to Prolific with your completion code.</p>',
  ].join('');
}
const escapeHtml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export const newCompletionCode = () => uid(10).toUpperCase().replace(/[^A-Z0-9]/g, 'X');
