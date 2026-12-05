// Offline stand-ins for the model, used only when MOCK_LLM=1 (local testing and demos).
// The GWI figures below are real insights returned by GWI Spark for UK Netflix users (Q1 to Q3 2026).

const I = {
  streamFreq: {
    text: 'People who used Netflix to watch TV shows, films, or videos in the last month are 39% more likely than the average person to stream every day or most days in a week.',
    url: 'https://app.globalwebindex.com/chart-builder/insights-v2/a533bb7a-36da-4762-9890-5ae6244151f5',
  },
  adDiscover: {
    text: '19% of individuals who used Netflix to watch TV shows, films, or videos in the last month discover new brands through ads shown before videos or TV shows on streaming accounts or smart TVs, making them 21% more likely to do so than the average person.',
    url: 'https://app.globalwebindex.com/chart-builder/insights-v2/8b886df8-fa7e-4b9b-a616-4c9bcd9efbed',
  },
  adNeutral: {
    text: '55% of individuals who used Netflix to watch TV shows, films, or videos in the last month feel neutral about short pre-recorded ads inserted into shows, making them 1.1% less likely to feel this way than the average person.',
    url: 'https://app.globalwebindex.com/chart-builder/insights-v2/446ff790-8465-4a09-9f91-7d45131e7063',
  },
  adAvoid: {
    text: '46% of individuals who used Netflix to watch TV shows, films, or videos in the last month are bothered by audio ads and avoid them when possible, making them 6.3% more likely to feel this way than the average person.',
    url: 'https://app.globalwebindex.com/chart-builder/insights-v2/f563eaea-2834-451b-8a96-59653d8ea660',
  },
  reality: {
    text: '23% of people who used Netflix to watch TV shows, films, or videos in the last month prefer reality shows, making them 22% more likely to prefer this genre than the average person.',
    url: 'https://app.globalwebindex.com/chart-builder/insights-v2/ffc83ee9-08a3-4142-b854-ff7dce2aaaed',
  },
  horror: {
    text: '25% of people who used Netflix to watch TV shows, films, or videos in the last month prefer horror series, making them 20% more likely to prefer this genre than the average person.',
    url: 'https://app.globalwebindex.com/chart-builder/insights-v2/afeba638-2ab5-4c1e-8779-d536ad2a0ea8',
  },
  family: {
    text: '14% of people who used Netflix to watch TV shows, films, or videos in the last month prefer family/kids series, making them 27% more likely to prefer this genre than the average person.',
    url: 'https://app.globalwebindex.com/chart-builder/insights-v2/dc6f143d-1f5a-4a31-bf37-297ed58bc86e',
  },
};

const flatQs = (g) => g.sections.flatMap((s) => s.questions);

export const mocks = {
  async narrative({ profile }) {
    await sleep(300);
    const n = (re) => (profile || []).findIndex((p) => re.test(p.text)) + 1;
    const pick2 = (...a) => a.filter(Boolean);
    return {
      summary: 'Heavy, habitual streamers who treat ads as an irritation to manage, not a dealbreaker. They are open to discovering brands through video and cooler on audio ads.',
      themes: [
        { title: 'How they watch', theme: 'Media habits', body: 'This is a high-frequency audience. They are far more likely than average to stream every day or most days, so ask what they would miss first.', insights: pick2(n(/every day or most days/), n(/horror/)) },
        { title: 'How they feel about ads', theme: 'Attitudes', body: 'Reaction to ads is mostly tolerance, not hostility, yet audio ads are avoided when possible. The tension to probe is what makes a video ad acceptable and an audio ad not.', insights: pick2(n(/short pre-recorded ads/), n(/audio ads/)) },
        { title: 'How they discover brands', theme: 'Brands and shopping', body: 'Video is a live discovery channel for this audience, which makes an ad tier a commercial question as well as a cost one.', insights: pick2(n(/discover new brands/)) },
      ],
      implications: ['Start from value for money, because heavy viewing raises the stakes of every cancel decision.', 'Test the ad tier idea against video ads and keep audio out of the comparison.', 'There is no GWI baseline for price sensitivity, so treat it as exploratory.'],
    };
  },

  async moreInsights({ topic, existing }) {
    await sleep(300);
    const left = Object.values(I).filter((x) => !(existing || []).includes(x.url)).slice(0, 2);
    return { profile: left.map((x) => ({ label: `Added: ${String(topic || 'topic').slice(0, 30)}`, ...pick(x) })) };
  },

  async savedAudiences({ query }) {
    await sleep(200);
    const all = [
      { id: '3f1b7c52-0a64-4c1e-9d0e-0a1b2c3d4e01', name: 'Media: Netflix Users', description: 'Individuals who have used Netflix to watch TV shows, films, or videos in the last month.', type: 'curated' },
      { id: '3f1b7c52-0a64-4c1e-9d0e-0a1b2c3d4e02', name: 'Streaming cancellers', description: 'Paying streaming subscribers who have cancelled a service in the last year.', type: 'authored' },
      { id: '3f1b7c52-0a64-4c1e-9d0e-0a1b2c3d4e03', name: 'Generation: Gen Z', description: 'Born 1997 to 2012.', type: 'curated' },
    ];
    const q = String(query || '').toLowerCase();
    return { audiences: q ? all.filter((a) => (a.name + a.description).toLowerCase().includes(q)) : all };
  },

  async audience({ description, country }) {
    await sleep(400);
    return {
      name: 'UK Netflix viewers',
      who: `Adults in ${country || 'the UK'} who used Netflix to watch TV shows, films or videos in the last month. Researcher brief: ${description}`.slice(0, 220),
      market: country || 'UK',
      gwi_audience: { found: true, name: 'Media: Netflix Users', description: 'Individuals who have used Netflix to watch TV shows, films, or videos in the last month.' },
      profile: [
        { label: 'Viewing intensity', theme: 'Media habits', ...pick(I.streamFreq) },
        { label: 'Brand discovery', theme: 'Brands and shopping', ...pick(I.adDiscover) },
        { label: 'Neutral on ads', theme: 'Attitudes', ...pick(I.adNeutral) },
        { label: 'Avoids audio ads', theme: 'Attitudes', ...pick(I.adAvoid) },
        { label: 'Horror series', theme: 'Media habits', ...pick(I.horror) },
        { label: 'Reality shows', theme: 'Media habits', ...pick(I.reality) },
      ],
      screener: [
        { id: 'S1', criterion: 'Has used Netflix in the last month', ask: 'Quick check before we start: have you watched anything on Netflix in the past month?', qualify_if: 'Yes' },
      ],
      prolific: { countries: ['United Kingdom'], age: { min: 18, max: 65 }, genders: null },
      feasibility: 'Broad audience, easy to recruit on Prolific. The in-interview screener keeps out anyone who has not used Netflix recently.',
      warnings: ['Demo mode: this profile uses real GWI figures for UK Netflix viewers, whatever audience you typed.'],
    };
  },

  async guide({ audience, brief }) {
    await sleep(500);
    const q = (id, text, intent, priority, probes, hypothesis, adapt, ctx = [], gap = false) => ({
      id, text, intent, priority, probes, hypothesis, adapt, data_gap: gap, gwi_context: ctx.map(pick),
    });
    return {
      title: brief.title || 'How UK viewers decide what to keep watching',
      objective: brief.objective,
      estimated_minutes: brief.minutes || 12,
      context_summary: [
        { text: 'UK Netflix viewers are heavy, habitual streamers.', ...pick(I.streamFreq) },
        { text: 'Most are neutral about short ads, but many still avoid audio ads when they can.', ...pick(I.adNeutral) },
        { text: 'Ads on streaming are a real brand discovery route for about one in five.', ...pick(I.adDiscover) },
      ],
      intro: "Hi, I'm an AI interviewer working with GWI. We'll chat for about 12 minutes about how you use streaming services. There are no right or wrong answers, so just tell me how it really is for you.",
      sections: [
        { id: 'A', title: 'Everyday viewing', objective: 'Understand real routines', questions: [
          q('Q1', 'Think about the last time you sat down to watch something. What did you watch, and how did you end up choosing it?', 'Baseline of real choice behavior', 'must',
            ['Where did you look first?', 'Who else was involved in the decision?'],
            'Habitual, heavy viewing means choices are often quick and driven by familiarity.',
            'If they describe a long browse, ask what made it hard. If it was instant, ask what made it easy.', [I.streamFreq]),
          q('Q2', 'How would you describe your typical week of streaming, from the busiest day to the quietest?', 'Routine and intensity', 'should',
            ['What usually decides when you watch?'], 'Daily or near daily for most of this audience.', 'If low frequency, explore what changed.', [I.streamFreq]),
        ] },
        { id: 'B', title: 'Content and taste', objective: 'What keeps people subscribed', questions: [
          q('Q3', 'What was the last thing you watched that you would recommend to a friend, and why that one?', 'Content value drivers', 'must',
            ['What did it have that others don\'t?'], 'Genre tastes lean to horror, reality and family content.',
            'If they name a genre outside the usual, probe what pulled them in.', [I.horror, I.reality, I.family]),
          q('Q4', 'Has there been a show or film you wanted to see but couldn\'t find where to watch it? What happened next?', 'Fragmentation and piracy risk', 'should',
            ['Did you pay, wait, or give up?'], 'No GWI baseline, exploratory', 'Explore workarounds and willingness to pay.', [], true),
        ] },
        { id: 'C', title: 'Price and plans', objective: 'Willingness to pay and churn triggers', questions: [
          q('Q5', 'Tell me about the last time you thought about cancelling or switching a streaming subscription. What was going on?', 'Churn triggers', 'must',
            ['What would have made you stay?', 'What did you do in the end?'], 'No GWI baseline, exploratory',
            'If they never considered it, ask what would make them think about it.', [], true),
          q('Q6', 'How do you feel about paying for a cheaper plan that includes ads?', 'Ad tier acceptance', 'must',
            ['Which kinds of ads bother you most?', 'Would anything make them feel worth it?'],
            'Most feel neutral about short ads, but a large minority avoid audio ads.', 'If positive, ask what they get from ads. If negative, ask what the tipping point would be.', [I.adNeutral, I.adAvoid]),
        ] },
        { id: 'D', title: 'Advertising', objective: 'Role of ads in discovery', questions: [
          q('Q7', 'Can you think of a brand or product you first noticed through an ad on a streaming service? What happened afterwards?', 'Ad effectiveness and discovery', 'should',
            ['How did you feel about the ad at the time?'], 'About one in five discover brands this way.', 'If none, explore where they do discover brands.', [I.adDiscover]),
        ] },
      ],
      wrap_up: 'Last one: if you could change one thing about how streaming works today, what would it be? Thanks so much for your time, that was really helpful.',
    };
  },

  async reviseGuide({ guide, instruction }) {
    await sleep(300);
    const g = JSON.parse(JSON.stringify(guide));
    const last = g.sections[g.sections.length - 1];
    const n = flatQs(g).length + 1;
    last.questions.push({
      id: `Q${n}`, text: `Following your note ("${instruction.slice(0, 80)}"): can you tell me more about how that shows up in your own viewing?`,
      intent: 'Added from researcher instruction', priority: 'could', probes: ['Can you give me an example?'],
      hypothesis: 'No GWI baseline, exploratory', adapt: 'Follow the participant.', data_gap: true, gwi_context: [],
    });
    return g;
  },

  async interview({ study, session, message, state }) {
    await sleep(250);
    const g = study.guide;
    const qs = flatQs(g);
    const screener = study.audience?.screener || [];
    const m = (session.mock ||= { phase: screener.length ? 'screener' : 'main', idx: 0, probed: false });
    const covered = [...state.covered];
    const out = { reply: '', asking: '', covered, screener: { qualified: null, reason: '' }, dynamic_question: null, signals: [], end: false };

    const askQ = (i) => { const q = qs[i]; m.probed = false; out.asking = q.id; return q.text; };
    const ack = (t) => {
      const w = String(t).split(/\s+/).filter(Boolean);
      return w.length > 6 ? `Thanks, that's helpful.` : 'Got it.';
    };

    if (message === null) {
      if (m.phase === 'screener') { out.asking = `screener:${screener[0].id}`; out.reply = `${g.intro}\n\n${screener[0].ask}`; }
      else { out.reply = `${g.intro}\n\n${askQ(0)}`; m.phase = 'main'; }
      return out;
    }

    if (m.phase === 'screener') {
      if (/^\s*(no|nope|never|not really)\b/i.test(message)) {
        out.screener = { qualified: false, reason: 'Answered no to screener' };
        out.reply = "Thanks for being upfront. This study is looking for people who've used Netflix recently, so it isn't a fit this time. You can return to Prolific now.";
        out.end = true; out.asking = 'wrap';
        return out;
      }
      out.screener = { qualified: true, reason: 'Met screener' };
      m.phase = 'main'; m.idx = 0;
      out.reply = `Great, thanks. Let's get started.\n\n${askQ(0)}`;
      return out;
    }

    // The previous turn was a dynamic question: its answer is captured, now resume the guide.
    if (m.pendingDynamic) {
      m.pendingDynamic = false;
      if (m.idx >= qs.length) {
        out.reply = `${ack(message)} ${g.wrap_up}`;
        out.asking = 'wrap'; out.end = true;
        return out;
      }
      out.reply = `${ack(message)} ${askQ(m.idx)}`;
      return out;
    }

    const cur = qs[m.idx];
    if (!m.probed && cur.probes?.length && String(message).trim().split(/\s+/).length < 28) {
      m.probed = true; out.asking = `probe:${cur.id}`;
      out.reply = `${ack(message)} ${cur.probes[0]}`;
      return out;
    }
    if (!covered.includes(cur.id)) covered.push(cur.id);
    out.covered = covered;
    m.idx += 1;

    if (/\b(price|cost|expensive|cheap|afford|pay(ing)?)\b/i.test(message) && state.dynamicUsed < state.dynamicCap && cur.id !== 'Q6') {
      out.dynamic_question = {
        text: 'You mentioned cost. When does a price rise tip you from grumbling to actually acting?',
        reason: 'Price came up unprompted, so the tipping point is worth understanding for the objective.',
        triggered_by: 'Participant raised price without being asked',
      };
      out.signals.push('Unprompted price mention');
      out.asking = 'dynamic';
      out.reply = `${ack(message)} ${out.dynamic_question.text}`;
      m.pendingDynamic = true;
      return out;
    }

    if (m.idx >= qs.length) {
      out.reply = `${ack(message)} ${g.wrap_up}`;
      out.asking = 'wrap'; out.end = true;
      return out;
    }
    out.reply = `${ack(message)} ${askQ(m.idx)}`;
    return out;
  },

  async sessionAnalysis({ session, study }) {
    await sleep(150);
    const pairs = [];
    const msgs = session.messages;
    for (let i = 0; i < msgs.length - 1; i++) {
      if (msgs[i].role === 'assistant' && msgs[i + 1].role === 'user') {
        const a = msgs[i].meta?.asking || '';
        const qid = a.startsWith('probe:') ? a.slice(6) : a;
        if (/^Q\d+$/.test(qid)) pairs.push({ qid, text: msgs[i + 1].content });
      }
    }
    const byQ = {};
    for (const p of pairs) (byQ[p.qid] ||= []).push(p.text);
    const answers = Object.entries(byQ).map(([qid, texts]) => {
      const all = texts.join(' ');
      return {
        qid,
        answer_summary: all.length > 160 ? `${all.slice(0, 157)}...` : all,
        themes: themesOf(all),
        sentiment: sentimentOf(all),
        quote: texts.reduce((a, b) => (b.length > a.length ? b : a), '').slice(0, 240),
      };
    });
    const dyn = (session.dynamicQuestions || []).map((d) => ({ text: `Raised unprompted: ${d.triggered_by}`, quote: '' }));
    const userMsgs = msgs.filter((x) => x.role === 'user');
    const avg = userMsgs.reduce((n, x) => n + x.content.split(/\s+/).length, 0) / Math.max(1, userMsgs.length);
    return {
      summary: `Participant gave ${answers.length} usable answers across the guide.`,
      qualified: session.screener?.qualified ?? true,
      answers,
      dynamic_findings: dyn.filter((d) => d.quote),
      surprises: [],
      quality: { engaged: avg > 4, flags: avg > 4 ? [] : ['Very short answers'] },
    };
  },

  async synthesis({ study, sessions }) {
    await sleep(300);
    const done = sessions.filter((s) => s.analysis);
    const n = done.length;
    const qs = flatQs(study.guide);
    const by_question = qs.map((q) => {
      const themeMap = {};
      for (const s of done) for (const a of s.analysis.answers || []) if (a.qid === q.id) for (const t of a.themes || []) (themeMap[t] ||= new Set()).add(s.id);
      const themes = Object.entries(themeMap).map(([label, set]) => ({ label, session_ids: [...set] })).sort((a, b) => b.session_ids.length - a.session_ids.length).slice(0, 6);
      const hasCtx = (q.gwi_context || []).length > 0;
      const verdicts = ['confirms', 'extends', 'extends', 'contradicts'];
      const h = [...q.id].reduce((x, c) => x + c.charCodeAt(0), 0);
      return {
        qid: q.id,
        summary: themes.length ? `Most common theme: ${themes[0].label} (${themes[0].session_ids.length} of ${n}).` : 'Not enough answers yet.',
        themes,
        gwi_comparison: hasCtx
          ? { verdict: verdicts[h % verdicts.length], gwi_url: q.gwi_context[0].url, note: 'Demo mode: verdict is illustrative.' }
          : { verdict: 'no_baseline', gwi_url: null, note: 'No GWI baseline for this question.' },
      };
    });
    const top = by_question.filter((b) => b.themes.length).sort((a, b) => b.themes[0].session_ids.length - a.themes[0].session_ids.length).slice(0, 3);
    return {
      headline: `Qualitative read from ${n} interviews: directional evidence, not population estimates.`,
      key_findings: top.map((b) => ({
        title: `${b.themes[0].label} comes up most for ${b.qid}`,
        detail: `${b.themes[0].session_ids.length} of ${n} participants raised this. Read the quotes for the reasons behind it.`,
        session_ids: b.themes[0].session_ids, qids: [b.qid],
      })),
      by_question,
      recommendations: ['Demo mode: recommendations come from the live model on a real study.'],
      caveats: [`Small sample (${n}). Themes are counts of participants, not shares of the population.`],
    };
  },
};

const pick = (x) => ({ text: x.text, url: x.url });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function themesOf(t) {
  const s = t.toLowerCase();
  const out = [];
  if (/price|cost|expensive|cheap|afford|pay/.test(s)) out.push('Price sensitivity');
  if (/\bads?\b|advert/.test(s)) out.push('Ad tolerance');
  if (/show|series|film|movie|content|episode/.test(s)) out.push('Content library');
  if (/family|kids|partner|wife|husband|together/.test(s)) out.push('Household decisions');
  if (/every day|evening|routine|habit|after work|weekend/.test(s)) out.push('Routine viewing');
  if (/cancel|switch|stop|leave|quit/.test(s)) out.push('Switching and churn');
  if (/recommend|friend|word of mouth|told me/.test(s)) out.push('Word of mouth');
  return out.length ? out.slice(0, 3) : ['Other'];
}
function sentimentOf(t) {
  const s = t.toLowerCase();
  let n = 0;
  for (const w of ['love', 'great', 'good', 'like', 'enjoy', 'worth', 'happy', 'easy']) if (s.includes(w)) n++;
  for (const w of ['hate', 'annoying', 'expensive', 'too much', 'bad', 'cancel', 'frustrat', 'waste', 'hard']) if (s.includes(w)) n--;
  return Math.max(-2, Math.min(2, n));
}
