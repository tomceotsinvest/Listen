// Export of the results page: PDF (print view), Word (.docx, opens in Google Docs) and PowerPoint (.pptx, opens in Google Slides).
// Built in the browser from the same data the page shows. Nothing new is sent anywhere.
const VERDICT = { confirms: 'Confirms GWI', contradicts: 'Contradicts GWI', extends: 'Adds to GWI', no_baseline: 'No GWI baseline' };

export function buildReport(S, R) {
  const syn = R.synthesis;
  if (!syn) return null;
  const qs = R.study.guide.sections.flatMap((s) => s.questions);
  const pick = (list) => [...list].sort((a, b) => Math.abs(b.sentiment) - Math.abs(a.sentiment) || b.quote.length - a.quote.length).slice(0, 2);
  return {
    title: S.name || 'Interview results',
    audience: S.audience?.who || S.audience?.name || '',
    objective: R.study.guide.objective || '',
    date: new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }),
    n: syn.n, headline: syn.headline,
    findings: (syn.key_findings || []).map((f) => ({ title: f.title, detail: f.detail, people: (f.session_ids || []).length })),
    questions: qs.map((q) => {
      const b = syn.by_question.find((x) => x.qid === q.id);
      if (!b) return null;
      const ctx = (q.gwi_context || [])[0];
      return {
        id: q.id, text: q.text, summary: b.summary,
        themes: (b.themes || []).slice(0, 6).map((t) => ({ label: t.label, count: t.session_ids.length })),
        gwi: { verdict: VERDICT[b.gwi_comparison?.verdict] || VERDICT.no_baseline, text: ctx?.text || '', url: b.gwi_comparison?.gwi_url || ctx?.url || '', note: b.gwi_comparison?.note || '' },
        quotes: pick(R.quotes.filter((x) => x.qid === q.id)).map((x) => ({ quote: x.quote, who: x.who })),
      };
    }).filter(Boolean),
    recommendations: syn.recommendations || [],
    caveats: syn.caveats || [],
    method: 'Qualitative research. Counts are participants in this study, not shares of the wider population. GWI figures come from GWI survey data and link to their source.',
  };
}

const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const safeName = (t) => String(t || 'results').replace(/[^\p{L}\p{N} ._-]/gu, '').trim().replace(/\s+/g, ' ') || 'results';

// ---------------------------------------------------------------- PDF (print view)
export function exportPdf(rep) {
  const w = window.open('', '_blank');
  if (!w) throw new Error('Your browser blocked the pop-up. Allow pop-ups for this site and try again.');
  const base = location.origin;
  const css = `@font-face{font-family:Ovo;src:url(${base}/fonts/Ovo-Regular.woff2)}@font-face{font-family:'Instrument Sans';src:url(${base}/fonts/InstrumentSans-Variable.woff2);font-weight:400 700}
@page{size:A4;margin:18mm}body{font-family:'Instrument Sans',Arial,sans-serif;color:#1E1B1A;font-size:11pt;line-height:1.5;margin:0}
h1,h2{font-family:Ovo,Georgia,serif;font-weight:400}h1{font-size:30pt;margin:0 0 6pt}h2{font-size:17pt;margin:22pt 0 6pt}h3{font-size:12pt;margin:0 0 4pt}
.sub{color:#4C4947}.bar{height:6pt;background:#FF0077;width:60pt;margin-bottom:14pt}.q{border-top:1px solid #E8E5E3;padding-top:12pt;margin-top:14pt;break-inside:avoid}
.f{background:#FFF1F5;border-radius:8pt;padding:9pt 12pt;margin:7pt 0;break-inside:avoid}.tag{display:inline-block;font-size:9pt;font-weight:700;border-radius:99pt;padding:1pt 8pt;background:#EDFFB8}
blockquote{margin:6pt 0;padding-left:10pt;border-left:3pt solid #FF0077;font-style:italic}blockquote span{display:block;font-style:normal;font-size:9pt;color:#4C4947}
.th{display:flex;gap:8pt;font-size:10pt}.th b{min-width:18pt}.src{font-size:9pt;color:#4C4947;word-break:break-all}`;
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(safeName(rep.title))}</title><style>${css}</style></head><body>
<div class="bar"></div><h1>${esc(rep.title)}</h1><div class="sub">${esc(rep.audience)}<br>${rep.n} completed interviews · ${esc(rep.date)}</div>
<h2>Headline</h2><p>${esc(rep.headline)}</p>
${rep.objective ? `<p class="sub"><b>Objective:</b> ${esc(rep.objective)}</p>` : ''}
${rep.findings.length ? `<h2>Key findings</h2>${rep.findings.map((f) => `<div class="f"><h3>${esc(f.title)}</h3>${esc(f.detail)}<div class="src">${f.people} participants</div></div>`).join('')}` : ''}
<h2>Question by question</h2>
${rep.questions.map((q) => `<div class="q"><h3>${esc(q.id)}. ${esc(q.text)}</h3><p>${esc(q.summary)}</p>
${q.themes.map((t) => `<div class="th"><b>${t.count}</b><span>${esc(t.label)}</span></div>`).join('')}
${q.quotes.map((x) => `<blockquote>“${esc(x.quote)}”<span>${esc(x.who)}</span></blockquote>`).join('')}
<p><span class="tag">${esc(q.gwi.verdict)}</span> ${esc(q.gwi.note)}</p>${q.gwi.text ? `<div class="src">GWI: ${esc(q.gwi.text)} ${esc(q.gwi.url)}</div>` : ''}</div>`).join('')}
${rep.recommendations.length ? `<h2>Recommendations</h2><ol>${rep.recommendations.map((r) => `<li>${esc(r)}</li>`).join('')}</ol>` : ''}
${rep.caveats.length ? `<h2>Caveats</h2><ul>${rep.caveats.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>` : ''}
<p class="sub" style="margin-top:20pt">${esc(rep.method)}</p></body></html>`;
  w.document.open(); w.document.write(html); w.document.close();
  w.document.fonts?.ready.then(() => setTimeout(() => w.print(), 300)).catch(() => w.print());
}

// ---------------------------------------------------------------- minimal zip (stored) for OOXML
const crcTable = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (b) => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = crcTable[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
function zip(files) {
  const enc = new TextEncoder(); const chunks = []; const central = []; let offset = 0;
  const u16 = (v) => [v & 255, (v >> 8) & 255]; const u32 = (v) => [v & 255, (v >> 8) & 255, (v >> 16) & 255, (v >>> 24) & 255];
  for (const [name, content] of files) {
    const nameB = enc.encode(name); const data = typeof content === 'string' ? enc.encode(content) : content; const crc = crc32(data);
    const local = new Uint8Array([0x50, 0x4b, 3, 4, ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(data.length), ...u32(data.length), ...u16(nameB.length), ...u16(0), ...nameB]);
    chunks.push(local, data);
    central.push(new Uint8Array([0x50, 0x4b, 1, 2, ...u16(20), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(data.length), ...u32(data.length), ...u16(nameB.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(offset), ...nameB]));
    offset += local.length + data.length;
  }
  const cdSize = central.reduce((a, c) => a + c.length, 0);
  const end = new Uint8Array([0x50, 0x4b, 5, 6, ...u16(0), ...u16(0), ...u16(files.length), ...u16(files.length), ...u32(cdSize), ...u32(offset), ...u16(0)]);
  return new Blob([...chunks, ...central, end]);
}
function download(blob, name) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';

// ---------------------------------------------------------------- Word
export function exportDocx(rep) {
  const run = (t, o = {}) => `<w:r><w:rPr>${o.font ? `<w:rFonts w:ascii="${o.font}" w:hAnsi="${o.font}"/>` : ''}${o.b ? '<w:b/>' : ''}${o.i ? '<w:i/>' : ''}${o.color ? `<w:color w:val="${o.color}"/>` : ''}${o.sz ? `<w:sz w:val="${o.sz}"/>` : ''}</w:rPr><w:t xml:space="preserve">${esc(t)}</w:t></w:r>`;
  const p = (t, o = {}) => `<w:p><w:pPr>${o.style ? `<w:pStyle w:val="${o.style}"/>` : ''}${o.ind ? `<w:ind w:left="${o.ind}"/>` : ''}<w:spacing w:after="${o.after ?? 120}"/></w:pPr>${Array.isArray(t) ? t.join('') : run(t, o)}</w:p>`;
  const body = [
    p(rep.title, { style: 'Title' }),
    p(`${rep.audience}`, { color: '4C4947' }),
    p(`${rep.n} completed interviews · ${rep.date}`, { color: '4C4947', after: 240 }),
    p('Headline', { style: 'Heading1' }), p(rep.headline),
    rep.objective ? p([run('Objective: ', { b: true }), run(rep.objective)]) : '',
    rep.findings.length ? p('Key findings', { style: 'Heading1' }) : '',
    ...rep.findings.flatMap((f) => [p(f.title, { style: 'Heading2' }), p(`${f.detail} (${f.people} participants)`)]),
    p('Question by question', { style: 'Heading1' }),
    ...rep.questions.flatMap((q) => [
      p(`${q.id}. ${q.text}`, { style: 'Heading2' }), p(q.summary),
      ...q.themes.map((t) => p([run(`${t.count}  `, { b: true, color: 'CC005F' }), run(t.label)], { ind: 360, after: 40 })),
      ...q.quotes.map((x) => p([run(`“${x.quote}” `, { i: true }), run(`(${x.who})`, { color: '4C4947', sz: 18 })], { ind: 360 })),
      p([run(`${q.gwi.verdict}. `, { b: true, color: '729508' }), run(q.gwi.note)]),
      q.gwi.text ? p(`GWI: ${q.gwi.text}${q.gwi.url ? ` ${q.gwi.url}` : ''}`, { color: '4C4947', sz: 18 }) : '',
    ]),
    rep.recommendations.length ? p('Recommendations', { style: 'Heading1' }) : '',
    ...rep.recommendations.map((r, i) => p(`${i + 1}. ${r}`, { ind: 360 })),
    rep.caveats.length ? p('Caveats', { style: 'Heading1' }) : '',
    ...rep.caveats.map((r) => p(`• ${r}`, { ind: 360 })),
    p(rep.method, { color: '4C4947', sz: 18 }),
  ].join('');
  const ns = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
  const sty = (id, name, font, sz, color, extra = '') => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:before="240" w:after="120"/>${extra}</w:pPr><w:rPr><w:rFonts w:ascii="${font}" w:hAnsi="${font}"/><w:color w:val="${color}"/><w:sz w:val="${sz}"/></w:rPr></w:style>`;
  const files = [
    ['[Content_Types].xml', `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`],
    ['_rels/.rels', `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`],
    ['word/_rels/document.xml.rels', `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ['word/styles.xml', `${XML}<w:styles ${ns}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Instrument Sans" w:hAnsi="Instrument Sans"/><w:sz w:val="22"/></w:rPr></w:rPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>${sty('Title', 'Title', 'Ovo', 60, '1E1B1A')}${sty('Heading1', 'heading 1', 'Ovo', 36, '940045', '<w:keepNext/>')}${sty('Heading2', 'heading 2', 'Instrument Sans', 26, '1E1B1A', '<w:keepNext/>')}</w:styles>`],
    ['word/document.xml', `${XML}<w:document ${ns}><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`],
  ];
  download(zip(files).slice(0, undefined, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'), `${safeName(rep.title)}.docx`);
}

// ---------------------------------------------------------------- PowerPoint
export function exportPptx(rep) {
  const W = 12192000, H = 6858000, M = 640000;
  const emu = (x) => Math.round(x);
  let sid = 1;
  const box = (x, y, w, h, paras, o = {}) => {
    const id = ++sid;
    const ps = paras.map((q) => `<a:p><a:pPr${q.bullet ? ' marL="285750" indent="-285750"' : ''}${q.spc ? '' : ''}>${q.bullet ? '<a:buChar char="•"/>' : '<a:buNone/>'}</a:pPr><a:r><a:rPr lang="en-US" sz="${q.sz || 1800}" b="${q.b ? 1 : 0}" i="${q.i ? 1 : 0}" dirty="0"><a:solidFill><a:srgbClr val="${q.color || '1E1B1A'}"/></a:solidFill><a:latin typeface="${q.font || 'Instrument Sans'}"/></a:rPr><a:t>${esc(q.t)}</a:t></a:r></a:p>`).join('');
    return `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="Text ${id}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${emu(x)}" y="${emu(y)}"/><a:ext cx="${emu(w)}" cy="${emu(h)}"/></a:xfrm><a:prstGeom prst="${o.round ? 'roundRect' : 'rect'}"><a:avLst/></a:prstGeom>${o.fill ? `<a:solidFill><a:srgbClr val="${o.fill}"/></a:solidFill>` : '<a:noFill/>'}</p:spPr><p:txBody><a:bodyPr wrap="square" lIns="${o.fill ? 180000 : 0}" tIns="${o.fill ? 120000 : 0}" rIns="${o.fill ? 180000 : 0}" bIns="${o.fill ? 120000 : 0}" anchor="${o.anchor || 't'}"><a:normAutofit/></a:bodyPr><a:lstStyle/>${ps}</p:txBody></p:sp>`;
  };
  const bar = () => `<p:sp><p:nvSpPr><p:cNvPr id="${++sid}" name="Accent"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${M}" y="380000"/><a:ext cx="720000" cy="70000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:solidFill><a:srgbClr val="FF0077"/></a:solidFill></p:spPr><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:endParaRPr lang="en-US"/></a:p></p:txBody></p:sp>`;
  const title = (t) => box(M, 520000, W - 2 * M, 900000, [{ t, sz: 3000, font: 'Ovo' }], { anchor: 'ctr' });
  const slides = [];
  const slide = (...shapes) => { sid = 1; slides.push(shapes); };

  sid = 1;
  slides.push([bar(), box(M, 1500000, W - 2 * M, 1700000, [{ t: rep.title, sz: 5000, font: 'Ovo' }], { anchor: 'b' }),
    box(M, 3400000, W - 2 * M, 1400000, [{ t: rep.audience, sz: 2000, color: '4C4947' }, { t: `${rep.n} completed interviews · ${rep.date}`, sz: 1800, color: '4C4947' }])]);
  sid = 1;
  slides.push([bar(), title('Headline'), box(M, 1700000, W - 2 * M, 2600000, [{ t: rep.headline, sz: 2800, font: 'Ovo' }]),
    rep.objective ? box(M, 4600000, W - 2 * M, 1300000, [{ t: `Objective: ${rep.objective}`, sz: 1600, color: '4C4947' }]) : '']);
  if (rep.findings.length) {
    for (let i = 0; i < rep.findings.length; i += 3) {
      sid = 1; const grp = rep.findings.slice(i, i + 3); const cw = (W - 2 * M - 2 * 240000) / 3;
      slides.push([bar(), title(i ? 'Key findings, continued' : 'Key findings'), ...grp.map((f, j) => box(M + j * (cw + 240000), 1700000, cw, 3000000,
        [{ t: f.title, sz: 2000, b: true }, { t: f.detail, sz: 1500 }, { t: `${f.people} participants`, sz: 1300, color: '4C4947' }], { fill: ['FFE8EE', 'EDFFB8', 'EBDDF7'][j % 3], round: true }))]);
    }
  }
  for (const q of rep.questions) {
    sid = 1;
    const half = (W - 2 * M - 360000) / 2;
    slides.push([bar(), box(M, 500000, W - 2 * M, 1000000, [{ t: `${q.id}. ${q.text}`, sz: 2400, font: 'Ovo' }], { anchor: 'ctr' }),
      box(M, 1650000, half, 4300000, [{ t: q.summary, sz: 1600 }, ...q.themes.slice(0, 5).map((t) => ({ t: `${t.count}  ${t.label}`, sz: 1500, bullet: true })),
        ...q.quotes.slice(0, 1).map((x) => ({ t: `“${x.quote}” (${x.who})`, sz: 1400, i: true, color: '4C4947' }))]),
      box(M + half + 360000, 1650000, half, 3200000, [{ t: q.gwi.verdict, sz: 1800, b: true, color: '4F6606' }, { t: q.gwi.note, sz: 1500 }, q.gwi.text ? { t: `GWI: ${q.gwi.text}`, sz: 1200, color: '4C4947' } : { t: '', sz: 1200 }], { fill: 'F9F7F6', round: true })]);
  }
  if (rep.recommendations.length) { sid = 1; slides.push([bar(), title('Recommendations'), box(M, 1700000, W - 2 * M, 4300000, rep.recommendations.slice(0, 6).map((r) => ({ t: r, sz: 1800, bullet: true })))]); }
  sid = 1;
  slides.push([bar(), title('Caveats and method'), box(M, 1700000, W - 2 * M, 4300000, [...rep.caveats.map((r) => ({ t: r, sz: 1600, bullet: true })), { t: rep.method, sz: 1400, color: '4C4947' }])]);

  const A = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
  const RT = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const grp = '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>';
  const files = [
    ['[Content_Types].xml', `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/><Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/><Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/><Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>${slides.map((_, i) => `<Override PartName="/ppt/slides/slide${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`).join('')}</Types>`],
    ['_rels/.rels', `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${RT}/officeDocument" Target="ppt/presentation.xml"/></Relationships>`],
    ['ppt/presentation.xml', `${XML}<p:presentation ${A}><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst>${slides.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 2}"/>`).join('')}</p:sldIdLst><p:sldSz cx="${W}" cy="${H}"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`],
    ['ppt/_rels/presentation.xml.rels', `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${RT}/slideMaster" Target="slideMasters/slideMaster1.xml"/>${slides.map((_, i) => `<Relationship Id="rId${i + 2}" Type="${RT}/slide" Target="slides/slide${i + 1}.xml"/>`).join('')}</Relationships>`],
    ['ppt/slideMasters/slideMaster1.xml', `${XML}<p:sldMaster ${A}><p:cSld><p:bg><p:bgPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:effectLst/></p:bgPr></p:bg><p:spTree>${grp}</p:spTree></p:cSld><p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst></p:sldMaster>`],
    ['ppt/slideMasters/_rels/slideMaster1.xml.rels', `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${RT}/slideLayout" Target="../slideLayouts/slideLayout1.xml"/><Relationship Id="rId2" Type="${RT}/theme" Target="../theme/theme1.xml"/></Relationships>`],
    ['ppt/slideLayouts/slideLayout1.xml', `${XML}<p:sldLayout ${A} type="blank" preserve="1"><p:cSld name="Blank"><p:spTree>${grp}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`],
    ['ppt/slideLayouts/_rels/slideLayout1.xml.rels', `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${RT}/slideMaster" Target="../slideMasters/slideMaster1.xml"/></Relationships>`],
    ['ppt/theme/theme1.xml', `${XML}<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="GWI"><a:themeElements><a:clrScheme name="GWI"><a:dk1><a:srgbClr val="1E1B1A"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1><a:dk2><a:srgbClr val="4C4947"/></a:dk2><a:lt2><a:srgbClr val="F9F7F6"/></a:lt2><a:accent1><a:srgbClr val="FF0077"/></a:accent1><a:accent2><a:srgbClr val="729508"/></a:accent2><a:accent3><a:srgbClr val="D5661B"/></a:accent3><a:accent4><a:srgbClr val="940045"/></a:accent4><a:accent5><a:srgbClr val="B9DB51"/></a:accent5><a:accent6><a:srgbClr val="FD9647"/></a:accent6><a:hlink><a:srgbClr val="CC005F"/></a:hlink><a:folHlink><a:srgbClr val="940045"/></a:folHlink></a:clrScheme><a:fontScheme name="GWI"><a:majorFont><a:latin typeface="Ovo"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont><a:minorFont><a:latin typeface="Instrument Sans"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont></a:fontScheme><a:fmtScheme name="GWI"><a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst><a:lnStyleLst><a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst><a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst><a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`],
    ...slides.flatMap((shapes, i) => [
      [`ppt/slides/slide${i + 1}.xml`, `${XML}<p:sld ${A}><p:cSld><p:spTree>${grp}${shapes.join('')}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`],
      [`ppt/slides/_rels/slide${i + 1}.xml.rels`, `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${RT}/slideLayout" Target="../slideLayouts/slideLayout1.xml"/></Relationships>`],
    ]),
  ];
  download(zip(files).slice(0, undefined, 'application/vnd.openxmlformats-officedocument.presentationml.presentation'), `${safeName(rep.title)}.pptx`);
}
