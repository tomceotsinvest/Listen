import { buildReport, exportPdf, exportDocx, exportPptx } from './export.js';
import { h, api, button, chip, spinner, sourceLink, AuthError, VIZ } from './ui.js';

const pct = (x) => (x === null || x === undefined ? 'n/a' : `${Math.round(x * 100)}%`);
const num = (x, d = 0) => (x === null || x === undefined ? 'n/a' : Number(x).toFixed(d));
const VERDICT = {
  confirms: ['Confirms GWI', '#729508'],
  contradicts: ['Contradicts GWI', '#FF0077'],
  extends: ['Adds to GWI', '#D5661B'],
  no_baseline: ['No GWI baseline', '#B0ACAA'],
};

export async function renderResults(S, root) {
  root.replaceChildren(spinner('Loading results'));
  const R = await api(`/api/results?id=${S.id}`);
  draw(S, R, root);
}

function draw(S, R, root) {
  const k = R.kpis;
  const syn = R.synthesis;
  const qs = R.study.guide.sections.flatMap((s) => s.questions);
  const msg = h('div');

  const analyse = async (btn) => {
    btn.disabled = true;
    root.replaceChildren(spinner('Analyzing interviews and writing the synthesis. This can take a few minutes for large studies.'));
    try {
      let out;
      do { out = await api('/api/results', { id: S.id }); } while (out.remaining > 0);
      renderResults(S, root);
    } catch (e) { if (e instanceof AuthError) throw e; draw(S, R, root); root.prepend(h('div', { class: 'banner error' }, e.message)); }
  };

  const tile = (value, label, sub) => h('div', { class: 'card' }, h('div', { class: 'stat' }, value), h('div', { class: 'h5', style: 'margin-top:8px' }, label), sub ? h('div', { class: 'small muted' }, sub) : null);

  const needsAnalysis = k.completed > 0 && (R.pending_analysis > 0 || !syn || syn.stale);

  const analyseBtn = button(R.pending_analysis ? `Analyze ${R.pending_analysis} new interview${R.pending_analysis === 1 ? '' : 's'}` : 'Refresh synthesis', { onclick: (e) => analyse(e.currentTarget), icon: true });

  const exportMenu = () => {
    const rep = buildReport(S, R);
    const run = (fn) => (e) => { try { if (!rep) throw new Error('Analyze the interviews first. Export uses the written findings.'); fn(rep); e.currentTarget.closest('details').open = false; } catch (err) { msg.replaceChildren(h('div', { class: 'banner error' }, err.message)); } };
    return h('details', { class: 'menu' },
      h('summary', { class: 'btn secondary' }, 'Export'),
      h('div', { class: 'menu-pop stack' },
        rep ? null : h('p', { class: 'small muted', style: 'padding:8px 16px' }, 'Available once the interviews have been analyzed.'),
        h('button', { type: 'button', class: 'menu-item', onclick: run(exportPdf) }, h('b', null, 'PDF'), h('span', { class: 'small muted' }, 'Opens the print dialog. Choose Save as PDF.')),
        h('button', { type: 'button', class: 'menu-item', onclick: run(exportDocx) }, h('b', null, 'Word or Google Doc'), h('span', { class: 'small muted' }, 'Downloads a .docx. In Google Drive, upload it and open with Google Docs.')),
        h('button', { type: 'button', class: 'menu-item', onclick: run(exportPptx) }, h('b', null, 'PowerPoint or Google Slides'), h('span', { class: 'small muted' }, 'Downloads a .pptx. In Google Drive, upload it and open with Google Slides.'))));
  };

  root.replaceChildren(h('div', { class: 'stack-lg' },
    msg,
    h('div', { class: 'row', style: 'justify-content:flex-end' }, exportMenu()),
    h('div', { class: 'grid five' },
      tile(String(k.completed), 'Completes', k.places ? `of ${k.places} wanted` : null),
      tile(String(k.screened_out), 'Screened out', 'Did not fit the audience'),
      tile(pct(k.completion_rate), 'Completion rate', `${k.started} started${k.abandoned ? `, ${k.abandoned} abandoned` : ''}`),
      tile(num(k.median_minutes, 1), 'Median minutes', 'Consent to finish'),
      tile(num(k.avg_replies, 0), 'Replies each', 'Average per completed interview')),
    k.active ? h('div', { class: 'banner' }, `${k.active} interview${k.active === 1 ? ' is' : 's are'} in progress right now.`) : null,

    k.completed === 0
      ? h('div', { class: 'card empty' }, h('p', { class: 'h4' }, 'No completed interviews yet'), h('p', { class: 'muted' }, 'Results appear here as participants finish. Refresh to check.'), button('Refresh', { kind: 'secondary', onclick: () => renderResults(S, root) }))
      : null,

    needsAnalysis ? h('div', { class: 'card accent row between' },
      h('div', null, h('div', { class: 'h5' }, !syn ? 'Ready to analyze' : syn.stale ? 'New interviews since the last analysis' : 'Analysis pending'),
        h('div', { class: 'small muted' }, 'Reads each transcript, verifies quotes against what participants wrote, then compares the themes with GWI data.')),
      analyseBtn) : null,

    syn ? synthesisBlock(syn, k) : null,
    syn ? h('div', { class: 'stack-lg' }, h('h2', { class: 'h3' }, 'Question by question'), qs.map((q) => questionBlock(q, syn, R))) : null,
    adaptationsBlock(R),
    participantsBlock(S, R),
    h('p', { class: 'small muted' }, 'This is qualitative research. Counts are participants in this study, not shares of the wider population. GWI figures come from GWI\'s own survey data and are linked to their source.'),
  ));
}

function synthesisBlock(syn, k) {
  return h('div', { class: 'stack-lg' },
    h('div', { class: 'card pad-lg accent stack' },
      h('div', { class: 'tag' }, `Synthesis of ${syn.n} interview${syn.n === 1 ? '' : 's'}`),
      h('h2', { class: 'h3' }, syn.headline),
      syn.stale ? h('div', { class: 'banner' }, 'This synthesis does not include the newest interviews yet.') : null),
    syn.key_findings?.length ? h('div', { class: 'grid three' }, syn.key_findings.map((f) => h('div', { class: 'card stack' },
      h('div', { class: 'row' }, chip(`${f.session_ids.length} of ${syn.n} participants`), ...(f.qids || []).map((q) => chip(q))),
      h('h3', { class: 'h5' }, f.title), h('p', { class: 'small', style: 'margin:0' }, f.detail)))) : null,
    (syn.recommendations?.length || syn.caveats?.length) ? h('div', { class: 'grid two' },
      syn.recommendations?.length ? h('div', { class: 'card stack' }, h('div', { class: 'tag' }, 'Recommendations'), h('ul', { style: 'margin:0;padding-left:20px' }, syn.recommendations.map((r) => h('li', null, r)))) : null,
      syn.caveats?.length ? h('div', { class: 'card stack' }, h('div', { class: 'tag' }, 'Read with care'), h('ul', { style: 'margin:0;padding-left:20px' }, syn.caveats.map((r) => h('li', null, r)))) : null) : null,
  );
}

function questionBlock(q, syn, R) {
  const b = syn.by_question.find((x) => x.qid === q.id);
  if (!b) return null;
  const n = syn.n;
  const answers = R.answers.filter((a) => a.qid === q.id);
  const pos = answers.filter((a) => a.sentiment > 0).length;
  const neg = answers.filter((a) => a.sentiment < 0).length;
  const neu = answers.length - pos - neg;
  const quotes = pickQuotes(R.quotes.filter((x) => x.qid === q.id), 3);
  const v = VERDICT[b.gwi_comparison?.verdict] || VERDICT.no_baseline;
  const ctx = (q.gwi_context || [])[0];
  const gwiUrl = b.gwi_comparison?.gwi_url;

  return h('div', { class: 'card white pad-lg' },
    h('div', { class: 'row', style: 'align-items:flex-start;flex-wrap:nowrap' }, chip(q.id, 'solid'), h('h3', { class: 'h5', style: 'margin:0' }, q.text)),
    h('div', { class: 'grid two', style: 'margin-top:20px;gap:32px' },
      h('div', { class: 'stack' },
        h('p', { style: 'margin:0' }, b.summary),
        b.themes.length ? h('div', { class: 'bars' }, b.themes.slice(0, 6).map((t) => h('div', { class: 'bar-row' },
          h('div', null, t.label),
          h('div', { class: 'bar-track' }, h('div', { class: 'bar-fill', style: `width:${Math.max(4, (t.session_ids.length / n) * 100)}%` })),
          h('div', { class: 'bar-val' }, String(t.session_ids.length))))) : null,
        b.themes.length ? h('div', { class: 'small muted' }, `Participants per theme, out of ${n}. One person can raise several themes.`) : null,
        answers.length ? h('div', { class: 'stack', style: 'margin-top:8px' },
          h('div', { class: 'tag' }, 'How they felt'),
          h('div', { class: 'stack-bar', role: 'img', 'aria-label': `${pos} positive, ${neu} neutral, ${neg} negative` },
            pos ? h('div', { style: `flex:${pos};background:${VIZ.positive}` }) : null,
            neu ? h('div', { style: `flex:${neu};background:${VIZ.context}` }) : null,
            neg ? h('div', { style: `flex:${neg};background:${VIZ.negative}` }) : null),
          h('div', { class: 'legend' },
            h('span', null, h('i', { style: `background:${VIZ.positive}` }), `Positive ${pos}`),
            h('span', null, h('i', { style: `background:${VIZ.context}` }), `Neutral ${neu}`),
            h('span', null, h('i', { style: `background:${VIZ.negative}` }), `Negative ${neg}`))) : null,
        quotes.map((x) => h('blockquote', { class: 'quote' }, `“${x.quote}”`, h('span', { class: 'who' }, x.who)))),
      h('div', { class: 'stack' },
        h('div', { class: 'tag' }, 'Against GWI data'),
        h('span', { class: 'verdict' }, h('i', { style: `background:${v[1]}` }), v[0]),
        ctx ? h('div', { class: 'gwi-ctx', style: 'margin:0' }, h('div', { class: 'small' }, ctx.text), sourceLink(gwiUrl || ctx.url)) : h('div', { class: 'small muted' }, 'No GWI data point was attached to this question.'),
        b.gwi_comparison?.note ? h('p', { class: 'small', style: 'margin:0' }, b.gwi_comparison.note) : null,
        q.hypothesis ? h('div', { class: 'small muted' }, h('b', null, 'Our hypothesis: '), q.hypothesis) : null)),
  );
}

// prefer a spread of sentiments and distinct people
function pickQuotes(list, n) {
  const out = []; const seen = new Set();
  const order = [...list].sort((a, b) => Math.abs(b.sentiment) - Math.abs(a.sentiment) || b.quote.length - a.quote.length);
  for (const x of order) { if (!seen.has(x.who)) { out.push(x); seen.add(x.who); } if (out.length >= n) break; }
  return out;
}

function adaptationsBlock(R) {
  const a = R.adaptations;
  if (!a.dynamic.length && !a.signals.length) return null;
  return h('div', { class: 'stack' },
    h('h2', { class: 'h3' }, 'How the interviewer adapted'),
    h('p', { class: 'muted', style: 'margin:0' }, 'The guide is a plan. These are the questions the interviewer added on the fly and the signals it flagged, so you can see where conversations went beyond the script.'),
    h('div', { class: 'grid two' },
      h('div', { class: 'card stack' }, h('div', { class: 'tag' }, 'Questions added during interviews'),
        a.dynamic.length ? a.dynamic.map((d) => h('div', { class: 'point' }, h('div', null, h('div', null, d.text), h('div', { class: 'small muted' }, d.reason)), chip(`${d.sessions.length} participant${d.sessions.length === 1 ? '' : 's'}`))) : h('div', { class: 'muted' }, 'None so far.')),
      h('div', { class: 'card stack' }, h('div', { class: 'tag' }, 'Signals flagged'),
        a.signals.length ? a.signals.map((s) => h('div', { class: 'point' }, h('div', { class: 'small' }, s.text), chip(`×${s.count}`))) : h('div', { class: 'muted' }, 'None so far.'))));
}

function participantsBlock(S, R) {
  if (!R.participants.length) return null;
  const open = async (label) => {
    const t = await api(`/api/results?id=${S.id}&session=${encodeURIComponent(label)}`);
    const bg = h('div', { class: 'drawer-bg' });
    const close = () => { bg.remove(); panel.remove(); };
    const panel = h('aside', { class: 'drawer', role: 'dialog', 'aria-label': `Transcript ${label}` },
      h('div', { class: 'row between' }, h('h3', { class: 'h4' }, `Participant ${label}`), button('Close', { kind: 'secondary', onclick: close })),
      h('div', { class: 'row', style: 'margin:12px 0' }, chip(t.status.replace('_', ' ')), t.endedEarly ? chip('Ended before all must questions', 'warn') : null, ...(t.analysis?.quality?.flags || []).map((f) => chip(f, 'warn'))),
      t.analysis?.summary ? h('p', { class: 'muted' }, t.analysis.summary) : null,
      t.messages.map((m) => h('div', { class: `msg ${m.role === 'user' ? 'u' : 'a'}` },
        h('div', { class: 'meta' }, m.role === 'user' ? 'PARTICIPANT' : `INTERVIEWER${m.asking ? ` · ${m.asking}` : ''}${m.dynamic ? ' · added live' : ''}`),
        h('div', { class: 'b' }, m.content),
        ...(m.signals || []).map((s) => h('div', { class: 'meta' }, `Signal: ${s}`)))));
    bg.addEventListener('click', close);
    document.addEventListener('keydown', function esc(e) { if (e.key === 'Escape') { close(); document.removeEventListener('keydown', esc); } });
    document.body.append(bg, panel);
  };
  return h('div', { class: 'stack' },
    h('h2', { class: 'h3' }, 'Participants'),
    h('div', { class: 'card white', style: 'padding:8px 12px;overflow-x:auto' },
      h('table', { class: 'table' },
        h('thead', null, h('tr', null, ['Participant', 'Status', 'Replies', 'Minutes', 'Notes'].map((x) => h('th', null, x)))),
        h('tbody', null, R.participants.map((p) => h('tr', { class: 'click', tabindex: 0, onclick: () => open(p.label), onkeydown: (e) => { if (e.key === 'Enter') open(p.label); } },
          h('td', null, p.label), h('td', null, p.status.replace('_', ' ')), h('td', null, String(p.replies)), h('td', null, p.minutes === null ? '' : String(p.minutes)),
          h('td', null, [p.engaged === false ? 'Low engagement' : null, p.endedEarly ? 'Ended early' : null, ...p.flags].filter(Boolean).join(', '))))))));
}
