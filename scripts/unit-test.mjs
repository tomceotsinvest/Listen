// Tests for the parts that need no live keys: GWI source verification, JSON extraction, Prolific request shape.
import assert from 'node:assert/strict';
import { buildInsightMap, verifyPoints, parseMetrics, verifyProfile } from '../lib/llm.js';
import { extractJSON, deepClean } from '../lib/util.js';

let n = 0;
const t = (name, fn) => { fn(); n++; console.log('ok  ', name); };

// Shape copied from a real GWI generate_insights tool result.
const toolResult = JSON.stringify({ results: [{ prompt: 'x', insights: [
  { id: 'a', is_simulated: false, text: '39% more likely to stream daily.', url: 'https://app.globalwebindex.com/chart-builder/insights-v2/a533' },
  { id: 'b', is_simulated: false, text: '19% discover brands via ads.', url: 'https://app.globalwebindex.com/chart-builder/insights-v2/8b88' },
] }] });

t('insight map is built from real tool output', () => {
  const m = buildInsightMap([toolResult]);
  assert.equal(m.size, 2);
});

t('verified points keep exact GWI wording, fabricated ones are dropped', () => {
  const m = buildInsightMap([toolResult]);
  const { kept, dropped } = verifyPoints([
    { text: 'Model paraphrase that changed the number to 45%', url: 'https://app.globalwebindex.com/chart-builder/insights-v2/a533' },
    { text: 'Invented stat', url: 'https://app.globalwebindex.com/chart-builder/insights-v2/FAKE' },
    { text: 'No url' },
  ], m);
  assert.equal(kept.length, 1);
  assert.equal(kept[0].text, '39% more likely to stream daily.');
  assert.equal(dropped, 2);
});

t('metrics are parsed from the GWI sentence, not the model', () => {
  assert.deepEqual(parseMetrics('39% more likely than the average person to stream daily.'), { share: null, index: 39 });
  assert.deepEqual(parseMetrics('25% of people prefer horror series, making them 20% more likely to prefer this genre.'), { share: 25, index: 20 });
  assert.deepEqual(parseMetrics('55% feel neutral about ads, making them 1.1% less likely to feel this way.'), { share: 55, index: -1.1 });
  assert.deepEqual(parseMetrics('No figures here.'), { share: null, index: null });
});

// Real GWI Spark output (UK, ChatGPT users, Q1 to Q4 2026), copied from a live generate_insights call.
const real = JSON.stringify({ results: [{ insights: [
  { id: 'b260', is_simulated: false, text: '15% of people who visited ChatGPT in the last month use Instagram daily, making them 31% more likely to do so than the average person.', url: 'https://app.globalwebindex.com/chart-builder/insights-v2/b260dac4-ac45-4dda-9f79-61ac156760af' },
  { id: '03d1', is_simulated: false, text: '7.2% of people who visited ChatGPT in the last month visit Reddit daily, making them 88% more likely to do so than the average person.', url: 'https://app.globalwebindex.com/chart-builder/insights-v2/03d117cc-2577-45dc-b4b2-146b96ac57f7' },
  { id: '409d', is_simulated: false, text: '15% of people who visited ChatGPT in the last month avoid all types of advertising, making them 26% less likely to do so than the average person.', url: 'https://app.globalwebindex.com/chart-builder/insights-v2/409de533-dfd6-4238-a3ba-8d476857eda7' },
  { id: '11ec', is_simulated: true, text: 'Among people who visited ChatGPT in the last month, 13% paid for an AI tool subscription in the last month, making them 150% more likely to do so than the average person.', url: 'https://app.globalwebindex.com/chart-builder/insights-v2/11ec535b-c1f1-4e02-a2a4-fb98e17723e5' },
] }] });

t('real GWI output: metrics, themes, simulated flag and fabricated rows', () => {
  const m = buildInsightMap([real]);
  const { items, dropped } = verifyProfile([
    { label: 'Instagram', theme: 'Media habits', text: 'x', url: 'https://app.globalwebindex.com/chart-builder/insights-v2/b260dac4-ac45-4dda-9f79-61ac156760af' },
    { label: 'Reddit', theme: 'Not a theme', text: 'x', url: 'https://app.globalwebindex.com/chart-builder/insights-v2/03d117cc-2577-45dc-b4b2-146b96ac57f7' },
    { label: 'Ads', theme: 'Attitudes', text: 'x', url: 'https://app.globalwebindex.com/chart-builder/insights-v2/409de533-dfd6-4238-a3ba-8d476857eda7' },
    { label: 'AI tools', theme: 'Behaviors', text: 'x', url: 'https://app.globalwebindex.com/chart-builder/insights-v2/11ec535b-c1f1-4e02-a2a4-fb98e17723e5' },
    { label: 'Made up', theme: 'Behaviors', text: 'x', url: 'https://app.globalwebindex.com/chart-builder/insights-v2/not-real' },
  ], m);
  assert.equal(dropped, 1);
  assert.deepEqual(items.map((i) => [i.share, i.index]), [[15, 31], [7.2, 88], [15, -26], [13, 150]]);
  assert.equal(items[1].theme, 'Other insights');
  assert.deepEqual(items.map((i) => i.simulated), [false, false, false, true]);
  assert.ok(items[0].text.startsWith('15% of people who visited ChatGPT'));
});

t('JSON extraction handles fences and chatter', () => {
  assert.deepEqual(extractJSON('{"a":1}'), { a: 1 });
  assert.deepEqual(extractJSON('Sure!\n```json\n{"a":2}\n```'), { a: 2 });
  assert.deepEqual(extractJSON('here: {"a":3} done'), { a: 3 });
  assert.equal(extractJSON('no json'), null);
});

t('em and en dashes are removed from generated copy', () => {
  assert.equal(deepClean({ a: 'one — two', b: ['x – y'] }).a, 'one - two');
  assert.equal(deepClean({ b: ['x–y'] }).b[0], 'x - y');
});

// Prolific: stub fetch and inspect the exact requests.
const calls = [];
globalThis.fetch = async (url, opts) => {
  calls.push({ url, opts });
  const u = String(url);
  const json = (o) => ({ ok: true, status: 200, text: async () => JSON.stringify(o) });
  if (u.endsWith('/filters/')) return json({ results: [
    { filter_id: 'current-country-of-residence', title: 'Current country of residence', type: 'select', choices: { 0: 'United Kingdom', 1: 'United States' } },
    { filter_id: 'age', title: 'Age', type: 'range', min: 18, max: 100 },
    { filter_id: 'sex', title: 'Sex', type: 'select', choices: { 0: 'Male', 1: 'Female' } },
  ] });
  if (u.endsWith('/studies/')) return json({ id: 'abc123', status: 'UNPUBLISHED' });
  return json({ status: 'ACTIVE' });
};
process.env.PROLIFIC_API_TOKEN = 'tok';
const pf = await import('../lib/prolific.js');

const run = async (name, fn) => { await fn(); n++; console.log('ok  ', name); };

await run('prolific filters resolve to choice ids and ranges, unresolved are reported', async () => {
  const r = await pf.resolveFilters({ countries: ['United Kingdom', 'Atlantis'], age: { min: 25, max: 40 }, genders: ['Female'] });
  assert.deepEqual(r.filters[0], { filter_id: 'current-country-of-residence', selected_values: ['0'] });
  assert.deepEqual(r.filters[1], { filter_id: 'age', selected_range: { lower: 25, upper: 40 } });
  assert.deepEqual(r.filters[2], { filter_id: 'sex', selected_values: ['1'] });
  assert.equal(r.unresolved.length, 1);
  assert.match(r.unresolved[0], /Atlantis/);
});

await run('prolific draft request has the documented fields and auth header', async () => {
  calls.length = 0;
  const out = await pf.createDraft({
    study: { id: 's1', name: 'N', guide: { estimated_minutes: 12, title: 'T' }, audience: { sampleSize: 30 }, delivery: { places: 25, reward: 200, title: 'T' }, brief: {} },
    interviewUrl: 'https://x.test/i?study=s1&PROLIFIC_PID={{%PROLIFIC_PID%}}', filters: [], completionCode: 'CODE123456',
  });
  assert.equal(out.id, 'abc123');
  const c = calls.find((x) => String(x.url).endsWith('/studies/'));
  assert.equal(c.opts.headers.Authorization, 'Token tok');
  const body = JSON.parse(c.opts.body);
  assert.equal(body.prolific_id_option, 'url_parameters');
  assert.equal(body.total_available_places, 25);
  assert.equal(body.reward, 200);
  assert.equal(body.estimated_completion_time, 12);
  assert.equal(body.completion_codes[0].code, 'CODE123456');
  assert.deepEqual(body.completion_codes[0].actions, [{ action: 'AUTOMATICALLY_APPROVE' }]);
  assert.equal(body.submissions_config.max_submissions_per_participant, 1);
  assert.match(body.external_study_url, /\{\{%PROLIFIC_PID%\}\}/);
});

await run('publish uses the transition endpoint', async () => {
  calls.length = 0;
  await pf.publish('abc123');
  assert.match(String(calls[0].url), /\/studies\/abc123\/transition\/$/);
  assert.deepEqual(JSON.parse(calls[0].opts.body), { action: 'PUBLISH' });
});

await run('insights without source urls are verified by exact wording', async () => {
  const chunk = JSON.stringify({ results: [{ insights: [{ id: 'x1', text: '25% of people who used Netflix prefer horror series, making them 20% more likely than average.' }] }] });
  const m = buildInsightMap([chunk]);
  const { items, dropped } = verifyProfile([
    { label: 'Horror', theme: 'Media habits', text: '25% of people who used Netflix prefer horror series, making them 20% more likely than average.', url: '' },
    { label: 'Invented', theme: 'Media habits', text: '99% of people love everything about this invented figure here.', url: '' },
  ], m);
  assert.equal(items.length, 1);
  assert.equal(dropped, 1);
  assert.equal(items[0].share, 25);
});

console.log(`\n${n} passed`);
