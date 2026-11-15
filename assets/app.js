/* Unravel — all behaviour (Build Spec v5). No dependencies, no build step.
   Every word on screen, every number, unit, colour and address is read from data/seaad-mtg.json. The only English in this
   file is the two-line message shown when that file cannot be loaded at all, because then there is nothing to read it from.
   Each view is a plain function from (data, state) to DOM, so it ports to a component framework one function at a time.
   What is kept on the device: the poll result and the essay draft, in localStorage, and nothing else.
   What leaves the device: nothing, unless config.pollEndpoint is set, and then only the six poll answers and class code. */
(() => {
  'use strict';

  const DATA_URL = 'data/seaad-mtg.json';
  const LOAD_FAIL = ['The data did not load', 'If you opened this page straight from a folder, serve the folder instead: run “python3 -m http.server” in it and open http://localhost:8000.'];
  const ui = (k) => (data && data.ui && isText(data.ui[k]) ? data.ui[k] : '');

  const $ = (id) => document.getElementById(id);
  const main = $('main');
  const api = {};         // per-section keyboard handlers, filled in as the sections are built
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const still = () => reducedMotion.matches;
  let data = null;

  const state = {
    tab: '', cur: null,
    caseId: null, step: 0, view: 0, predictions: {}, strat: {}, didWork: false, showAllCases: false,
    sandbox: null, snapshotMade: false, showAllCells: false,
    cloze: new Map(),
    poll: { answers: {}, classCode: '', submitted: null, index: 0, phase: 'ask', codeOpen: false },
  };

  /* ---------- helpers ---------- */

  const SVG_NS = 'http://www.w3.org/2000/svg';
  function h(tag, attrs, ...kids) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') node.className = v;
      else if (k === 'text') node.textContent = v;
      else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
      else node.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat(Infinity)) {
      if (kid === null || kid === undefined || kid === false || kid === '') continue;
      node.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
    }
    return node;
  }
  function s(tag, attrs, text) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs || {})) if (v !== null && v !== undefined) node.setAttribute(k, v);
    if (text !== undefined) node.textContent = text;
    return node;
  }
  const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
  const isText = (v) => typeof v === 'string' && v.trim() !== '';
  const list = (v) => (Array.isArray(v) ? v.filter((x) => x !== null && x !== undefined && x !== '') : []);
  const isUrl = (v) => isText(v) && /^https:\/\//.test(v);

  function num(v, digits = 1) {
    if (!isNum(v)) return '';
    let d = digits;
    while (v !== 0 && d < 6 && Number(v.toFixed(d)) === 0) d += 1;
    return new Intl.NumberFormat('en-GB', { maximumFractionDigits: d }).format(v);
  }
  // A number never appears without its unit. If the data gives none, say so on screen.
  function qty(v, unit, digits = 1) {
    const shown = isNum(v) ? num(v, digits) : isText(v) ? v : '';
    if (shown === '') return '';
    const u = isText(unit) ? unit : ui('unitMissing');
    return shown + (/^[%°]/.test(u) ? '' : ' ') + u;
  }
  function fmtDate(v) {
    if (!isText(v) || !/^\d{4}-\d{2}-\d{2}/.test(v)) return isText(v) ? v : '';
    const d = new Date(v);
    return Number.isNaN(d.getTime()) ? v : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  }

  // Device storage, used only for the poll result and the essay draft. Fails quietly where storage is blocked.
  const store = {
    get(k) { try { return JSON.parse(localStorage.getItem('unravel.' + k)); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem('unravel.' + k, JSON.stringify(v)); } catch (e) { /* storage blocked: carry on in memory */ } },
    del(k) { try { localStorage.removeItem('unravel.' + k); } catch (e) { /* nothing to clear */ } },
  };

  /* ---------- tokens: sentences in the data quote live values ---------- */

  const TOKEN = /\{\{\s*([A-Za-z0-9]+)\s*\}\}/g;
  // {{donorTotal}} and {{cellsTotal}} are the bare numbers: the sentence around them names what is counted.
  function baseVars() {
    const p = data.prize || {};
    const m = data.meta || {};
    const bare = (o) => (o && isNum(o.value) ? num(o.value, 0) : '');
    return { prizeValue: p.value, wordsMin: p.wordsMin, wordsMax: p.wordsMax, donorTotal: bare(m.donorTotal), cellsTotal: bare(m.cellsTotal), deadline: fmtDate((data.config || {}).essayDeadline) };
  }
  const lookup = (name, vars) => {
    const all = Object.assign(baseVars(), vars || {});
    const v = all[name];
    return v === undefined || v === null || v === '' ? undefined : String(v);
  };
  function fill(template, vars) {
    if (!isText(template)) return '';
    return template.replace(TOKEN, (whole, name) => { const v = lookup(name, vars); return v === undefined ? whole : v; });
  }
  function fillNodes(template, vars) {
    if (!isText(template)) return [];
    const out = [];
    let last = 0;
    template.replace(TOKEN, (whole, name, at) => {
      if (at > last) out.push(template.slice(last, at));
      const v = lookup(name, vars);
      out.push(v === undefined ? h('mark', { class: 'badtoken', text: whole }) : v);
      last = at + whole.length;
      return whole;
    });
    if (last < template.length) out.push(template.slice(last));
    return out;
  }
  const para = (t, cls, vars) => (isText(t) ? h('p', { class: cls || null }, richNodes(t, vars)) : null);
  const paras = (arr, cls, vars) => list(arr).map((t) => para(t, cls, vars));
  const monoLabel = (t, tag, vars, extra) => (isText(t) ? h(tag || 'span', Object.assign({ class: 'label' }, extra || {}), fillNodes(t, vars)) : null);

  /* ---------- part D: guided text. Copy in the data file marks the few words that carry the point, and the renderer turns them into colour and weight.
     Syntax: **strong**  [[glossary term]]  {cell:id} or {cell:id|words}  ==marker== (at most one per screen). Everything else is literal text. ---------- */
  const RICH = /\*\*([^*]+)\*\*|\[\[([^\]]+)\]\]|\{cell:([a-z0-9-]+)(?:\|([^}]*))?\}|==([^=]+)==/g;
  const glossOf = (term) => list(data.glossary).find((g) => g && isText(g.term) && isText(g.plain) && g.term.toLowerCase() === String(term).toLowerCase());
  let richSeen = new Set();                       // glossary terms already explained on this screen
  const richScreen = () => { richSeen = new Set(); };
  function termNode(text, g) {
    if (!g || richSeen.has(g.term.toLowerCase())) return document.createTextNode(text);
    richSeen.add(g.term.toLowerCase());
    const def = h('span', { class: 'gldef', hidden: true, role: 'note', text: ` ${g.plain}.` });
    const btn = h('button', { type: 'button', class: 'term', 'aria-expanded': 'false', onclick: () => { const open = def.hidden; def.hidden = !open; btn.setAttribute('aria-expanded', String(open)); } }, text);
    const wrap = h('span', { class: 'termwrap' }, btn, def);
    return wrap;
  }
  function cellNode(id, words) {
    const c = cellOf(id);
    const text = isText(words) ? words : (c && (c.plain || label(c))) || id;
    return h('strong', { class: 'cellname', style: c ? `--c:${colourOf(c)}` : null }, text);
  }
  // one string of marked-up copy -> DOM nodes
  function richParse(str) {
    const out = [];
    let last = 0; let m;
    RICH.lastIndex = 0;
    while ((m = RICH.exec(str)) !== null) {
      if (m.index > last) out.push(str.slice(last, m.index));
      if (m[1] !== undefined) out.push(h('strong', {}, m[1]));
      else if (m[2] !== undefined) out.push(termNode(m[2], glossOf(m[2])));
      else if (m[3] !== undefined) out.push(cellNode(m[3], m[4]));
      else if (m[5] !== undefined) out.push(h('mark', { class: 'marker' }, m[5]));
      last = m.index + m[0].length;
    }
    if (last < str.length) out.push(str.slice(last));
    return out;
  }
  // Tokens are filled into one string first, so a mark may wrap a token (**{{donorTotal}} people**); then the inline syntax,
  // then any glossary term that has not been explained on this screen yet. A token with no value is still shown, highlighted.
  function badTokens(str) {
    const out = []; let last = 0;
    String(str).replace(TOKEN, (whole, name, at) => { if (at > last) out.push(str.slice(last, at)); out.push(h('mark', { class: 'badtoken', text: whole })); last = at + whole.length; return whole; });
    if (last < str.length) out.push(str.slice(last));
    return out;
  }
  function richNodes(template, vars) {
    if (!isText(template)) return [];
    return richParse(fill(template, vars)).flatMap((p) => (typeof p === 'string' ? autoTerms(p).flatMap((q) => (typeof q === 'string' ? badTokens(q) : [q])) : [p]));
  }
  function autoTerms(str) {
    const terms = list(data.glossary).filter((g) => g && isText(g.term) && g.term !== 'PLACEHOLDER' && isText(g.plain) && !richSeen.has(g.term.toLowerCase())).sort((a, b) => b.term.length - a.term.length);
    if (!terms.length) return [str];
    const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp('\\b(' + terms.map((g) => esc(g.term)).join('|') + ')\\b', 'i');
    const out = [];
    let rest = str;
    for (;;) {
      const m = re.exec(rest);
      if (!m) { out.push(rest); break; }
      const g = glossOf(m[1]);
      out.push(rest.slice(0, m.index));
      out.push(g && !richSeen.has(g.term.toLowerCase()) ? termNode(m[1], g) : m[1]);
      rest = rest.slice(m.index + m[1].length);
    }
    return out;
  }
  // a numbered square in the dot-matrix face with a mono label: used where a panel has several things to read in order
  window.__rich = (t, v) => richNodes(t, v);   // read by the checks
  const stepMark = (n, name) => h('p', { class: 'smark' }, h('span', { class: 'sq' }, dm(String(n))), h('span', { class: 'label', text: name || '' }));

  /* ---------- data access ---------- */

  // Everyday words first; the technical term goes underneath, in a mono label.
  const lowerFirst = (t) => (/^[A-Z][a-z]/.test(String(t)) ? String(t).charAt(0).toLowerCase() + String(t).slice(1) : String(t));
  const label = (x) => (x ? (isText(x.plainLabel) ? x.plainLabel : x.label) || x.id || '' : '');
  const tech = (x) => (x && isText(x.label) && x.label !== label(x) ? x.label : '');
  const byId = (arr, id) => list(arr).find((x) => x && x.id === id) || null;
  const metricOf = (id) => byId(data.metrics, id);
  const cellOf = (id) => byId(data.cellTypes, id);
  const groupingOf = (id) => byId(data.groupings, id);
  const seriesOf = (metric, cellType) => list(data.series).find((x) => x.metric === metric && x.cellType === cellType && Array.isArray(x.values)) || null;
  const colourOf = (cell) => (cell && /^#[0-9a-fA-F]{6}$/.test(cell.colour || '') ? cell.colour : css('--cream', '#FBE9CF'));
  const donorUnit = () => ((data.meta || {}).donorTotal || {}).unit;

  function quantile(sorted, q) {
    if (!sorted.length) return NaN;
    const pos = (sorted.length - 1) * q;
    const lo = Math.floor(pos);
    const hi = Math.ceil(pos);
    return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
  }
  function summary(values) {
    const v = values.filter(isNum).sort((a, b) => a - b);
    const mean = v.length ? v.reduce((a, x) => a + x, 0) / v.length : NaN;
    const sd = v.length > 1 ? Math.sqrt(v.reduce((a, x) => a + (x - mean) ** 2, 0) / (v.length - 1)) : NaN;
    return { n: v.length, median: quantile(v, 0.5), q1: quantile(v, 0.25), q3: quantile(v, 0.75), mean, sd };
  }
  // The effect size: Cohen's d between the first and last group with donors, on donor-level values, pooled SD.
  function cohensD(a, b) {
    if (!a || !b || a === b || a.n < 2 || b.n < 2) return NaN;
    const pooled = Math.sqrt(((a.n - 1) * a.sd ** 2 + (b.n - 1) * b.sd ** 2) / (a.n + b.n - 2));
    return pooled > 0 ? (b.mean - a.mean) / pooled : NaN;
  }
  // Fold change: median of the last group over median of the first. Undefined when the first median is not above zero.
  const foldChange = (a, b) => (a && b && a !== b && a.median > 0 && isNum(b.median) ? b.median / a.median : NaN);
  // Mann-Whitney U on the two end groups' donor values (normal approximation with tie correction and continuity correction).
  function normCdf(z) {
    const t = 1 / (1 + 0.2316419 * Math.abs(z));
    const p = 0.3989422804 * Math.exp(-z * z / 2) * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
    return z > 0 ? 1 - p : p;
  }
  function mannWhitney(xs, ys) {
    const n1 = xs.length, n2 = ys.length;
    if (n1 < 1 || n2 < 1) return null;
    const all = xs.map((v) => ({ v, g: 0 })).concat(ys.map((v) => ({ v, g: 1 }))).sort((p, q) => p.v - q.v);
    let r1 = 0, tie = 0;
    for (let i = 0; i < all.length;) {
      let j = i;
      while (j < all.length && all[j].v === all[i].v) j += 1;
      const rank = (i + 1 + j) / 2, t = j - i;
      for (let k = i; k < j; k += 1) if (all[k].g === 0) r1 += rank;
      tie += t ** 3 - t;
      i = j;
    }
    const u1 = r1 - n1 * (n1 + 1) / 2, u2 = n1 * n2 - u1, n = n1 + n2;
    const sd = Math.sqrt(n1 * n2 / 12 * ((n + 1) - tie / (n * (n - 1))));
    const z = sd > 0 ? (Math.abs(u1 - n1 * n2 / 2) - 0.5) / sd : 0;
    return { u: Math.min(u1, u2), p: Math.min(1, Math.max(0, 2 * (1 - normCdf(Math.max(0, z))))), n1, n2 };
  }
  function stratumOf(donor, conf) {
    if (!conf) return null;
    const raw = donor[conf.key];
    if (Array.isArray(conf.bins)) { const bin = conf.bins.find((b) => !isNum(b.below) || raw < b.below); return bin ? bin.label : null; }
    return raw === undefined || raw === null ? null : String(raw);
  }
  const strataOf = (conf) => {
    if (!conf) return [];
    if (Array.isArray(conf.bins)) return conf.bins.map((b) => b.label);
    return [...new Set(list(data.donors).map((d) => stratumOf(d, conf)).filter((x) => x !== null))].sort();
  };

  // One question = one metric in one cell type, split across one grouping (optionally filtered and stratified).
  function buildQuestion(q) {
    const metric = metricOf(q.metric);
    const cell = cellOf(q.cellType);
    const grouping = groupingOf(q.grouping);
    const ser = seriesOf(q.metric, q.cellType);
    if (!metric || !grouping || !ser) return null;
    const conf = q.confounder ? byId(data.confounders, q.confounder) : null;
    const strata = strataOf(conf);
    const rows = list(data.donors).map((donor, i) => ({ donor, value: ser.values[i] }))
      .filter((r) => isNum(r.value) && (!q.filter || list(q.filter.values).includes(r.donor[q.filter.key])));
    const order = list(grouping.order).length ? grouping.order : [...new Set(rows.map((r) => r.donor[grouping.key]))];
    const groups = order.map((name) => {
      const mine = rows.filter((r) => String(r.donor[grouping.key]) === String(name));
      const parts = conf ? strata.map((st) => { const sub = mine.filter((r) => stratumOf(r.donor, conf) === st); return Object.assign({ stratum: st, rows: sub }, summary(sub.map((r) => r.value))); }) : null;
      return Object.assign({ name: String(name), rows: mine, parts }, summary(mine.map((r) => r.value)));
    });
    const live = groups.filter((g) => g.n > 0);
    const first = live[0] || null;
    const last = live[live.length - 1] || null;
    let trend = 'same';
    if (first && last && first !== last) {
      const spread = live.reduce((a, g) => a + (g.q3 - g.q1), 0) / live.length || 1;
      const diff = last.median - first.median;
      trend = Math.abs(diff) < 0.5 * spread ? 'same' : diff > 0 ? 'up' : 'down';
    }
    const dec = isNum(metric.decimals) ? metric.decimals : 1;
    return { q, metric, cell, grouping, conf, strata, groups, first, last, trend, dec, unit: metric.unit, d: cohensD(first, last), fold: foldChange(first, last), mw: first && last && first !== last ? mannWhitney(first.rows.map((r) => r.value), last.rows.map((r) => r.value)) : null, max: Math.max(0, ...rows.map((r) => r.value)) };
  }
  // "% of all cells" becomes "%" where the sentence already says what is counted
  const shortUnit = (u) => (/^%/.test(String(u || '')) ? '%' : u);
  function questionVars(Q) {
    if (!Q) return {};
    return {
      metricLabel: label(Q.metric), metricLower: lowerFirst(label(Q.metric)), groupingShort: isText(Q.grouping.shortName) ? Q.grouping.shortName : label(Q.grouping), cellLabel: label(Q.cell), groupingLabel: label(Q.grouping), unit: Q.unit || ui('unitMissing'),
      firstGroup: Q.first && Q.first.name, lastGroup: Q.last && Q.last.name,
      nFirst: Q.first && qty(Q.first.n, donorUnit(), 0), nLast: Q.last && qty(Q.last.n, donorUnit(), 0),
      diffMedians: Q.first && Q.last && qty(Q.last.median - Q.first.median, Q.unit, Q.dec),
      medianFirst: Q.first && qty(Q.first.median, Q.unit, Q.dec), medianFirstShort: Q.first && qty(Q.first.median, shortUnit(Q.unit), Q.dec), medianLastShort: Q.last && qty(Q.last.median, shortUnit(Q.unit), Q.dec), medianLast: Q.last && qty(Q.last.median, Q.unit, Q.dec),
      nDonors: qty(Q.groups.reduce((a, g) => a + g.n, 0), donorUnit(), 0),
      trend: ((data.lab || {}).trendWords || {})[Q.trend] || Q.trend,
    };
  }

  /* ---------- the chart: one dot per donor, never a bar ---------- */

  // Tokens never change at run time, so each is read from the stylesheet once.
  const tokenCache = new Map();
  const css = (name, fallback) => { if (!tokenCache.has(name)) tokenCache.set(name, getComputedStyle(document.documentElement).getPropertyValue(name).trim()); return tokenCache.get(name) || fallback; };
  const rgbOf = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  function mix(a, b, t) {
    const [A, B] = [rgbOf(a), rgbOf(b)];
    return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join('');
  }
  // A zero-based axis with exactly three tick marks above zero.
  function niceAxis(maxValue) {
    const max = maxValue > 0 ? maxValue : 1;
    const rough = max / 3;
    const pow = Math.pow(10, Math.floor(Math.log10(rough)));
    const step = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].map((m) => m * pow).find((c) => c * 3 >= max - 1e-9);
    return { max: step * 3, ticks: [1, 2, 3].map((k) => Number((k * step).toPrecision(10))) };
  }
  function marker(shape, x, y, r, attrs) {
    if (shape === 2) return s('rect', Object.assign({ x: x - r * 0.85, y: y - r * 0.85, width: r * 1.7, height: r * 1.7 }, attrs));
    if (shape === 1) return s('path', Object.assign({ d: `M${x} ${y - r * 1.2}L${x + r * 1.1} ${y + r * 0.8}L${x - r * 1.1} ${y + r * 0.8}Z` }, attrs));
    return s('circle', Object.assign({ cx: x, cy: y, r }, attrs));
  }

  // Where the label already says what the unit says ("Share of all cells" / "% of all cells"), show the unit alone.
  function yTitle(Q) {
    const unit = Q.unit || ui('unitMissing');
    const bare = String(unit).replace(/^%\s*/, '').toLowerCase();
    return bare && label(Q.metric).toLowerCase().includes(bare) ? unit : `${label(Q.metric)} (${unit})`;
  }
  // Draws with literal attributes, so the same SVG can be exported as a picture in the same dark skin.
  function drawChart(Q, width, forExport) {
    const lab = data.lab || {};
    const W = Math.max(280, Math.round(width));
    const narrow = W < 520;
    const ends = list(Q.grouping.ends);
    const notes = Q.grouping.bandNotes || {};
    const subs = (forExport || window.innerWidth >= 480) && Q.groups.some((g) => isText(notes[g.name]));
    const m = { l: narrow ? 44 : 56, r: 14, t: 52, b: ends.length === 2 ? 92 + (subs ? 18 : 0) : 94 + (subs ? 24 : 0) };
    const H = (narrow ? 300 : 360) + m.b - 70;
    const cream = css('--cream', '#FBE9CF');
    const muted = css('--muted', '#B2ABA0');
    const line = css('--line', '#6B6B70');
    const lo = css('--peri', '#8F92E6');
    const hi = css('--coral', '#F28B74');
    const axis = niceAxis(Q.max * 1.05);
    const Y = (v) => m.t + (1 - v / axis.max) * (H - m.t - m.b);
    const band = (W - m.l - m.r) / Math.max(1, Q.groups.length);
    const sans = '"Plus Jakarta Sans", system-ui, Arial, sans-serif';
    const mono = '"DM Mono", ui-monospace, Menlo, monospace';
    const monoText = (attrs, t) => s('text', Object.assign({ 'font-family': mono, 'font-size': 12, 'letter-spacing': 1.2, fill: muted }, attrs), String(t).toUpperCase());
    const svg = s('svg', { xmlns: SVG_NS, viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'img', 'font-family': sans,
      'aria-label': [label(Q.metric), label(Q.cell), label(Q.grouping)].filter(Boolean).join(', ') });
    if (forExport) svg.append(s('rect', { width: W, height: H, fill: css('--card', '#1A1A1D') }));
    // axis title: everyday words, with the technical term beneath in mono
    svg.append(s('text', { x: 0, y: 16, fill: cream, 'font-size': 15, 'font-weight': 600 }, yTitle(Q)));
    if (tech(Q.metric)) svg.append(monoText({ x: 0, y: 36 }, tech(Q.metric)));
    svg.append(s('line', { x1: m.l, x2: W - m.r, y1: Y(0), y2: Y(0), stroke: line, 'stroke-width': 1.5 }));
    svg.append(monoText({ x: m.l - 8, y: Y(0) + 4, 'text-anchor': 'end' }, '0'));
    axis.ticks.forEach((t) => {
      svg.append(s('line', { x1: m.l - 4, x2: m.l + 6, y1: Y(t), y2: Y(t), stroke: line, 'stroke-width': 1 }));
      svg.append(monoText({ x: m.l - 8, y: Y(t) + 4, 'text-anchor': 'end' }, num(t, 2)));
    });
    const r = 5;
    const nG = Q.groups.length;
    let dotIndex = 0;
    Q.groups.forEach((g, gi) => {
      const x0 = m.l + gi * band;
      const t = nG > 1 ? gi / (nG - 1) : 0;
      const colour = nG > 1 ? mix(lo, hi, t) : lo;
      const lanes = g.parts || [Object.assign({ stratum: null }, g)];
      const laneW = (band * 0.84) / lanes.length;
      lanes.forEach((lane, li) => {
        const cx = x0 + band * 0.08 + laneW * (li + 0.5);
        const half = Math.min(laneW * 0.36, 34);
        // every group is a circle (position and colour separate the groups); only a confounder split uses other shapes, and its legend says so
        const shape = g.parts ? li % 3 : 0;
        if (lane.n > 0) svg.append(s('rect', { x: cx - half - 4, width: 2 * half + 8, y: Y(lane.q3), height: Math.max(1, Y(lane.q1) - Y(lane.q3)), fill: cream, 'fill-opacity': 0.08, rx: 4 }));
        lane.rows.forEach((row, i) => {
          const jitter = ((i * 0.61803398875) % 1) * 2 - 1;
          const attrs = { fill: colour, 'fill-opacity': 0.85 };
          if (!forExport) { attrs.class = 'dot'; attrs.style = `--i:${dotIndex}`; }
          const dot = marker(shape, cx + jitter * half, Y(row.value), r, attrs);
          dotIndex += 1;
          const tip = fill(lab.donorTitle, { donorId: row.donor.id, value: qty(row.value, Q.unit, Q.dec + 1), age: row.donor.age, sex: row.donor.sex });
          if (tip) dot.append(s('title', {}, tip));
          svg.append(dot);
        });
        if (lane.n > 0) svg.append(s('line', { x1: cx - half - 6, x2: cx + half + 6, y1: Y(lane.median), y2: Y(lane.median), stroke: cream, 'stroke-width': 3, 'stroke-linecap': 'round' }));
      });
      svg.append(monoText({ x: x0 + band / 2, y: H - m.b + 22, 'text-anchor': 'middle', fill: cream }, g.name));
      // what each band means sits directly under its name, in the muted colour
      const sub = subs && isText(notes[g.name]) && notes[g.name].length * 7 <= band ? notes[g.name] : '';
      if (sub) svg.append(s('text', { x: x0 + band / 2, y: H - m.b + 39, 'text-anchor': 'middle', fill: muted, 'font-size': 13 }, sub));
      // the donor count per group, where there is room for it (it is always in the table under For the curious)
      if (band >= 56) svg.append(monoText({ x: x0 + band / 2, y: H - m.b + (sub || subs ? 58 : 40), 'text-anchor': 'middle' }, fill(lab.nLabel, { n: g.n }) || String(g.n)));
    });
    const by = H - 10;
    if (ends.length === 2) {
      svg.append(s('text', { x: m.l, y: by - 20, fill: cream, 'font-size': 15, 'font-weight': 600 }, '← ' + ends[0]));
      svg.append(s('text', { x: W - m.r, y: by - 20, fill: cream, 'font-size': 15, 'font-weight': 600, 'text-anchor': 'end' }, ends[1] + ' →'));
      svg.append(monoText({ x: m.l + (W - m.l - m.r) / 2, y: by, 'text-anchor': 'middle' }, [axisTitle(Q), tech(Q.grouping)].filter(Boolean).join(' · ')));
    } else {
      svg.append(s('text', { x: m.l + (W - m.l - m.r) / 2, y: by - 18, 'text-anchor': 'middle', fill: cream, 'font-size': 15, 'font-weight': 600 }, axisTitle(Q)));
      if (tech(Q.grouping)) svg.append(monoText({ x: m.l + (W - m.l - m.r) / 2, y: by, 'text-anchor': 'middle' }, tech(Q.grouping)));
    }
    return svg;
  }

  // The axis title and what each band means come from the grouping in the data file.
  const axisTitle = (Q) => (isText(Q.grouping.axisTitle) ? Q.grouping.axisTitle : label(Q.grouping));
  function groupingNote(Q) {
    const g = Q.grouping, notes = g.bandNotes || {};
    const names = Q.groups.map((x) => x.name).filter((n) => isText(notes[n]));
    return names.length ? h('p', { class: 'soft bandnote' }, names.map((n, i) => [i ? ' ' : '', h('strong', { text: n + ': ' }), notes[n] + '.'])) : null;
  }
  const groupingExplainer = (Q) => (isText(Q.grouping.explainer) ? h('p', { class: 'soft' }, Q.grouping.explainer) : null);

  function strataLegend(Q) {
    if (!Q.conf) return null;
    return h('p', { class: 'legend' }, monoLabel(Q.conf.label), Q.strata.map((st, i) => {
      const svg = s('svg', { viewBox: '0 0 16 16', width: 14, height: 14, 'aria-hidden': 'true' });
      svg.append(marker(i % 3, 8, 8, 5, { fill: css('--cream', '#FBE9CF') }));
      return h('span', {}, svg, st);
    }));
  }

  function statsTable(Q) {
    const cols = (data.lab || {}).tableColumns || {};
    const unit = Q.unit || ui('unitMissing');
    const rows = [];
    Q.groups.forEach((g) => {
      const lanes = g.parts ? g.parts.map((p) => Object.assign({ title: `${g.name} · ${p.stratum}` }, p)) : [Object.assign({ title: g.name }, g)];
      lanes.forEach((x) => rows.push(h('tr', {},
        h('th', { scope: 'row', text: x.title }),
        h('td', { class: 'num', text: String(x.n) }),
        h('td', { class: 'num', text: x.n ? num(x.median, Q.dec + 1) : '–' }),
        h('td', { class: 'num', text: x.n ? `${num(x.q1, Q.dec + 1)} – ${num(x.q3, Q.dec + 1)}` : '–' }))));
    });
    return h('div', { class: 'tablewrap' }, h('table', {},
      h('thead', {}, h('tr', {},
        h('th', { scope: 'col', text: [cols.group, label(Q.grouping)].filter(isText).join(': ') }),
        h('th', { scope: 'col', class: 'num', text: cols.n || donorUnit() || ui('unitMissing') }),
        h('th', { scope: 'col', class: 'num', text: `${cols.median || ''} (${unit})`.trim() }),
        h('th', { scope: 'col', class: 'num', text: `${cols.iqr || ''} (${unit})`.trim() }))),
      h('tbody', {}, rows)));
  }

  /* ---------- pictures out: chart PNG and the snapshot card, in the same dark skin with the wordmark ---------- */

  function saveBlob(blob, name) {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = h('a', { href: url, download: name });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }
  function svgImage(svg) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(svg));
    });
  }
  function wrapText(g, text, x, y, maxWidth, lineHeight) {
    let line = '';
    let yy = y;
    for (const word of String(text).split(/\s+/)) {
      const next = line ? line + ' ' + word : word;
      if (g.measureText(next).width > maxWidth && line) { g.fillText(line, x, yy); line = word; yy += lineHeight; } else line = next;
    }
    if (line) g.fillText(line, x, yy);
    return yy + lineHeight;
  }
  const questionText = (Q) => fill((data.lab || {}).snapshotQuestion, questionVars(Q)) || [label(Q.metric), label(Q.cell), label(Q.grouping)].filter(Boolean).join(' · ');
  const sourceLine = () => [data.meta.source, data.meta.dataset, data.meta.citation].filter(isText).join(' · ');

  async function composeCard(Q, withStats) {
    const lab = data.lab || {};
    const titleFont = '"Bagel Fat One", "Lilita One", sans-serif';
    try { await Promise.all([document.fonts.load(`40px ${titleFont}`), document.fonts.load('12px "DM Mono"')]); } catch (e) { /* draw with what is there */ }
    const img = await svgImage(drawChart(Q, 1040, true));
    const pad = 40;
    const Wc = 1120;
    const Hc = pad + 70 + (withStats ? 30 : 0) + 96 + img.height + (withStats ? 50 + (Q.groups.length + 1) * 30 : 0) + 110;
    const canvas = h('canvas', { width: Wc * 2, height: Hc * 2 });
    const g = canvas.getContext('2d');
    g.scale(2, 2);
    const bg = css('--bg', '#0E0E10');
    const cream = css('--cream', '#FBE9CF');
    const muted = css('--muted', '#B2ABA0');
    const coral = css('--coral', '#F28B74');
    g.fillStyle = bg; g.fillRect(0, 0, Wc, Hc);
    const glow = g.createRadialGradient(Wc / 2, 0, 0, Wc / 2, 0, Wc * 0.7);
    glow.addColorStop(0, coral + '55'); glow.addColorStop(1, bg + '00');
    g.fillStyle = glow; g.fillRect(0, 0, Wc, Hc);
    const sans = '"Plus Jakarta Sans", system-ui, Arial, sans-serif';
    const mono = '"DM Mono", ui-monospace, monospace';
    let y = pad;
    // the wordmark, with its coral A
    g.font = `400 40px ${titleFont}`;
    let x = pad;
    for (const ch of String(data.meta.title || '').toUpperCase()) { g.fillStyle = cream; g.fillText(ch, x, y + 36); x += g.measureText(ch).width; }
    y += 70;
    if (withStats && isText(lab.snapshotTitle)) { g.fillStyle = muted; g.font = `400 13px ${mono}`; g.fillText(lab.snapshotTitle.toUpperCase(), pad, y); y += 30; }
    g.fillStyle = cream; g.font = `600 24px ${sans}`;
    y = wrapText(g, questionText(Q), pad, y + 20, Wc - 2 * pad, 30) + 6;
    if (Q.q.filter && isText(Q.q.filter.note)) { g.fillStyle = muted; g.font = `400 15px ${sans}`; g.fillText(Q.q.filter.note, pad, y); y += 22; }
    g.drawImage(img, pad, y); y += img.height + 16;
    if (withStats) {
      const cols = lab.tableColumns || {};
      const unit = Q.unit || ui('unitMissing');
      const heads = [label(Q.grouping), cols.n || donorUnit() || '', `${cols.median || ''} (${unit})`, `${cols.iqr || ''} (${unit})`];
      const rows = Q.groups.map((gr) => [gr.name, String(gr.n), gr.n ? num(gr.median, Q.dec + 1) : '–', gr.n ? `${num(gr.q1, Q.dec + 1)} – ${num(gr.q3, Q.dec + 1)}` : '–']);
      // Each column is as wide as its widest cell plus a gap, so columns can never run into each other.
      const widths = heads.map((t, i) => { g.font = `700 14px ${sans}`; let w = g.measureText(t).width; g.font = `400 14px ${sans}`; rows.forEach((r) => { w = Math.max(w, g.measureText(r[i]).width); }); return w; });
      const gapX = Math.max(16, Math.min(40, (Wc - 2 * pad - widths.reduce((a, w) => a + w, 0)) / (heads.length - 1)));
      const xs = widths.reduce((acc, w, i) => { acc.push(i ? acc[i - 1] + widths[i - 1] + gapX : pad); return acc; }, []);
      g.font = `700 14px ${sans}`; g.fillStyle = muted;
      heads.forEach((t, i) => g.fillText(t, xs[i], y + 14));
      y += 30; g.font = `400 14px ${sans}`; g.fillStyle = cream;
      rows.forEach((r) => { r.forEach((t, i) => g.fillText(t, xs[i], y + 14)); y += 30; });
      y += 10;
    }
    g.fillStyle = muted; g.font = `400 13px ${sans}`;
    y = wrapText(g, [lab.dotNote, sourceLine()].filter(isText).join(' '), pad, y + 16, Wc - 2 * pad, 18);
    if (data.meta.PLACEHOLDER) { g.fillStyle = coral; g.font = `700 13px ${sans}`; wrapText(g, data.meta.placeholderNotice || 'PLACEHOLDER', pad, y + 4, Wc - 2 * pad, 18); }
    return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  }
  const fileStem = (Q) => ['unravel', Q.q.metric, Q.q.cellType, Q.q.grouping].filter(Boolean).join('-').toLowerCase().replace(/[^a-z0-9-]+/g, '-');

  /* ---------- the seven components ---------- */

  const arrow = (ch) => h('span', { class: 'arr', 'aria-hidden': 'true', text: ch });
  // pill button: the one coral action on each screen
  const pill = (text, onclick, attrs) => (isText(text) ? h('button', Object.assign({ type: 'button', class: 'pill', onclick }, attrs || {}), text) : null);
  const pillLink = (text, href, attrs) => (isText(text) ? h('a', Object.assign({ class: 'pill', href }, attrs || {}), text, arrow('→')) : null);
  // any second action is a periwinkle text link
  const link = (text, onclick, attrs) => (isText(text) ? h('button', Object.assign({ type: 'button', class: 'link', onclick }, attrs || {}), text) : null);
  const chip = (text, attrs, icon) => (isText(text) ? h(attrs && attrs.onclick ? 'button' : 'span', Object.assign({ class: 'chip' }, attrs && attrs.onclick ? { type: 'button' } : {}, attrs || {}), icon || null, text) : null);
  // stat card: a mono label top-left, one big number bottom-left
  // A headline figure sits on the page or inside the one panel as plain text; it is never a card of its own.
  function statCard(tint, labelText, value, unit, note, goTo) {
    return h('div', { class: 'stat' },
      monoLabel(labelText, 'p'),
      h('p', { class: 'num' }, value, isText(unit) && h('small', { text: unit })),
      note ? h('p', { class: 'note' }, note) : null,
      goTo ? h('a', { class: 'link', href: goTo.href, 'aria-label': goTo.label }, goTo.label, arrow('→')) : null);
  }
  // the one card style; the colour argument is kept for the callers but no longer used (colour lives in the page background)
  const panel = (tint, cls, kids) => h('div', { class: 'card' + (cls ? ' ' + cls : '') }, kids);
  // a choice card: the same card, equal in size to its neighbours; selection is a 2px cream border
  const tileClass = () => 'card tile pick';
  // orbs: a radio group with arrow-key movement. Shows four, and a More chip for the rest.
  function orbGroup(items, current, onpick, groupLabel, showAll, onMore) {
    const shown = showAll || items.length <= 4 || items.findIndex((x) => x.id === current) >= 4 ? items : items.slice(0, 4);
    const orbs = shown.map((it) => h('button', { type: 'button', class: 'orb', role: 'radio', 'aria-checked': it.id === current ? 'true' : 'false', tabindex: it.id === current ? '0' : '-1', 'data-k': 'orb-' + it.id, style: `--c:${colourOf(it)}`, onclick: () => onpick(it.id) }, label(it)));
    if (!orbs.some((o) => o.getAttribute('tabindex') === '0') && orbs[0]) orbs[0].setAttribute('tabindex', '0');
    const group = h('div', { class: 'orbs', role: 'radiogroup', 'aria-label': groupLabel || null, onkeydown: (ev) => {
      const move = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[ev.key];
      if (!move) return;
      ev.preventDefault();
      const i = orbs.indexOf(document.activeElement);
      const to = shown[(i + move + shown.length) % shown.length];
      onpick(to.id);
    } }, orbs);
    return [group, shown.length < items.length && chip(ui('more'), { onclick: onMore, 'aria-expanded': 'false', 'data-k': 'more-orbs' })];
  }

  /* ---------- reusable blocks ---------- */

  const charts = new Set();
  const repaintCharts = () => charts.forEach((c) => { if (c.holder.isConnected) c.paint(); else charts.delete(c); });
  // Repaint a panel in place: pin its height and the scroll position so the page never jumps.
  function keepScroll(box, fn) {
    if (!box.isConnected) { fn(); return; }
    const y = window.scrollY;
    box.style.minHeight = box.offsetHeight + 'px';
    fn();
    window.scrollTo(window.scrollX, y);
    requestAnimationFrame(() => { window.scrollTo(window.scrollX, y); box.style.minHeight = ''; });
  }
  const focusIn = (box, key) => { if (!key) return; const t = box.querySelector(`[data-k="${key}"]`); if (t) t.focus({ preventScroll: true }); };

  // Every chart comes with its explanation attached: three short lines, always on screen.
  function explainBlock(ex, vars) {
    const labels = (data.lab || {}).explainLabels || {};
    return h('dl', { class: 'explain' }, ['look', 'shows', 'matters'].map((k) => h('div', {}, h('dt', { class: 'label', text: labels[k] || k }), h('dd', {}, fillNodes((ex || {})[k], vars)))));
  }
  // The only fold on the site. The only place a p-value appears. Closed by default.
  function curiousBlock(Q, curious) {
    const lab = data.lab || {};
    const c = curious || {};
    return h('details', { class: 'curious' }, h('summary', { text: lab.curiousLabel || '' }),
      h('div', { class: 'inner' },
        para(lab.dotNote, 'soft'),
        isText(Q.grouping.drawerLine) && h('p', { class: 'soft' }, Q.grouping.drawerLine),
        cohensLine(Q),
        isText(c.pValue) && h('p', {}, monoLabel(lab.pValueLabel), ' ', c.pValue),
        paras(c.notes, 'soft'),
        isText(lab.statsHeading) && monoLabel(lab.statsHeading, 'p'),
        statsTable(Q)));
  }
  // Headline: the plain difference between the two end groups' medians, with the donor numbers beside it.
  // Shown only when both end groups have enough donors; otherwise the dots stand alone.
  const minDonors = () => (isNum((data.lab || {}).minDonorsPerGroup) ? data.lab.minDonorsPerGroup : 5);
  const enoughDonors = (Q) => !!(Q.first && Q.last && Q.first !== Q.last && Q.first.n >= minDonors() && Q.last.n >= minDonors());
  // "about 1.4 times higher", "about the same" (0.9 to 1.1), "about 30% lower"
  function foldWords(r) {
    const w = (data.lab || {}).foldWords || {};
    if (!isNum(r)) return '';
    if (r >= 0.9 && r <= 1.1) return w.same || '';
    if (r > 1.1) return fill(w.higher, { foldTimes: num(Math.round(r * 10) / 10, 1) });
    return fill(w.lower, { foldPct: String(Math.max(1, Math.round((1 - r) * 100))) });
  }
  function effectCard(Q) {
    const lab = data.lab || {};
    const tint = Q.trend === 'down' ? css('--peri', '#8F92E6') : css('--coral', '#F28B74');
    const vars = questionVars(Q);
    const words = (card) => { const n = card.querySelector('.num'); if (n) n.classList.add('words'); return card; };
    if (!enoughDonors(Q)) return words(statCard(tint, fill(lab.effectLabel, vars), lab.tooFewLabel || '', '', fill(lab.tooFewNote, Object.assign({ minDonors: String(minDonors()) }, vars))));
    if (!isNum(Q.fold)) return words(statCard(tint, fill(lab.effectLabel, vars), lab.noRatioLabel || '', '', fill(lab.noRatioNote, vars)));
    return words(statCard(tint, fill(lab.effectLabel, vars), foldWords(Q.fold), '', fill(lab.effectNote, vars)));
  }
  function cohensLine(Q) {
    const lab = data.lab || {};
    const words = lab.effectWords || {};
    if (!enoughDonors(Q)) return h('p', { class: 'soft' }, fill(lab.tooFewNote, Object.assign({ minDonors: String(minDonors()) }, questionVars(Q))));
    const d = Q.d, mw = Q.mw;
    const size = !isNum(d) ? '' : Math.abs(d) < 0.2 ? words.none : Math.abs(d) < 0.5 ? words.small : Math.abs(d) < 0.8 ? words.moderate : words.large;
    const pTxt = mw ? (mw.p < 0.001 ? '< 0.001' : num(mw.p, 3)) : '';
    return h('div', {},
      isNum(d) && h('p', {}, monoLabel(lab.dLabel), ' ', num(d, 2), ' ', isText(lab.effectUnit) ? lab.effectUnit : '', isText(size) ? '. ' + size + '. ' : '', fill(lab.dNote, questionVars(Q))),
      mw && h('p', {}, monoLabel(lab.uLabel), ' ', num(mw.u, 1), '. ', monoLabel(lab.uPLabel), ' ', pTxt, '. ', fill(lab.uNote, questionVars(Q))),
      h('p', {}, monoLabel(lab.sizesLabel), ' ', fill(lab.sizesNote, questionVars(Q))));
  }

  function chartBlock(Q, opts) {
    const o = opts || {};
    const lab = data.lab || {};
    const holder = h('div', { class: 'chart' });
    const paint = () => holder.replaceChildren(drawChart(Q, holder.clientWidth || Math.max(280, main.clientWidth - 64)));
    charts.add({ holder, paint });
    requestAnimationFrame(paint);
    if ('ResizeObserver' in window) {
      let lastW = 0;
      new ResizeObserver(() => { const w = holder.clientWidth; if (holder.isConnected && w && Math.abs(w - lastW) > 8) { lastW = w; paint(); } }).observe(holder);
    }
    // Dots are visible by default. The fade-in is an enhancement: it only hides them (class "pre") while the chart waits below the fold,
    // and several independent triggers (observer, timer, scroll) remove that, so a failed reveal can never hide the data.
    const dots = () => list(Q.groups).reduce((a, g) => a + g.n, 0);
    let revealed = false;
    const inView = () => { const r = holder.getBoundingClientRect(); return r.width > 0 && r.bottom > 0 && r.top < (window.innerHeight || 800) * 0.92; };
    const reveal = () => {
      if (revealed) return;
      revealed = true;
      holder.classList.add('in');
      holder.classList.remove('pre');
      setTimeout(() => holder.classList.add('done'), still() ? 220 : 420 + dots() * 8);
      window.removeEventListener('scroll', check);
    };
    const check = () => { if (holder.isConnected && inView()) reveal(); };
    if (!still() && 'IntersectionObserver' in window) {
      holder.classList.add('pre');
      const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); reveal(); } }, { threshold: 0.25 });
      requestAnimationFrame(() => { io.observe(holder); check(); });
      window.addEventListener('scroll', check, { passive: true });
      setTimeout(check, 1200);
    } else reveal();
    const vars = Object.assign(questionVars(Q), o.vars || {});
    return h('div', { class: 'stack' },
      h('div', { class: 'plotgrid' },
        effectCard(Q),
        h('figure', { class: 'plot' },
          h('figcaption', { class: 'callout' }, questionText(Q)),
          Q.q.filter && para(Q.q.filter.note, 'soft'),
          groupingExplainer(Q),
          strataLegend(Q),
          holder,
          groupingNote(Q),
          explainBlock(o.explain, vars),
          h('div', { class: 'links' },
            isText(lab.exportLabel) && link(lab.exportLabel, async () => { try { saveBlob(await composeCard(Q, false), fileStem(Q) + '.png'); } catch (e) { /* the picture could not be made on this device */ } }, { 'data-k': 'export' })))),
      curiousBlock(Q, o.curious));
  }

  // A passage with gaps: choose the right words. Wrong choices are marked and you try again.
  function clozeBlock(key, passage, vars) {
    const parts = list(passage.parts).filter((p) => p && (p.type === 'text' || p.type === 'break' || (p.type === 'blank' && list(p.options).length >= 2)));
    const blanks = parts.filter((p) => p.type === 'blank');
    if (!state.cloze.has(key)) state.cloze.set(key, { done: new Map(), tried: new Map(), active: null, last: null });
    const st = state.cloze.get(key);
    const box = h('div', { class: 'cloze stepbody' });
    const idOf = (b) => blanks.indexOf(b);
    const opt = (b, i) => fill(String(b.options[i]), vars);
    const paint = (focus) => {
      const open = blanks.filter((b) => !st.done.has(idOf(b)));
      if (!open.some((b) => idOf(b) === st.active)) st.active = open.length ? idOf(open[0]) : null;
      const active = blanks.find((b) => idOf(b) === st.active) || null;
      const text = h('div', { class: 'passage' });
      let line = h('p', {});
      text.append(line);
      for (const p of parts) {
        if (p.type === 'break') { line = h('p', {}); text.append(line); continue; }
        if (p.type === 'text') { line.append(...fillNodes(p.text, vars)); continue; }
        const n = idOf(p) + 1;
        if (st.done.has(idOf(p))) line.append(h('span', { class: 'gap filled', text: opt(p, p.correct) }));
        else line.append(h('button', { type: 'button', class: 'gap' + (idOf(p) === st.active ? ' active' : ''), 'aria-label': `${n} / ${blanks.length}`, onclick: () => { st.active = idOf(p); st.last = null; paint('option'); } }, h('span', { class: 'gapnum', 'aria-hidden': 'true', text: String(n) })));
      }
      const status = h('p', { class: 'feedback', role: 'status', 'aria-live': 'polite' }, st.last && h('span', { class: st.last.good ? 'good' : '', text: st.last.text }));
      let chooser = null;
      if (active) {
        const tried = st.tried.get(idOf(active)) || new Set();
        const finish = () => { st.done.set(idOf(active), 'right'); st.last = { good: true, text: ['“' + opt(active, active.correct) + '”', (active.feedback || {}).right].filter(isText).join(' ') }; paint(open.length > 1 ? 'option' : 'done'); };
        const options = active.options.map((_, i) => h('button', { type: 'button', role: 'radio', 'aria-checked': 'false', tabindex: i === 0 ? '0' : '-1', class: 'opt' + (tried.has(i) ? ' tried' : ''),
          onclick: () => { if (i === active.correct) { finish(); return; } tried.add(i); st.tried.set(idOf(active), tried); st.last = { good: false, text: (active.feedback || {}).wrong || '' }; paint('option:' + i); } },
          opt(active, i), tried.has(i) && h('span', { class: 'sr', text: ` — ${ui('tried')}` })));
        chooser = h('div', { class: 'chooser' },
          h('div', { class: 'opts', role: 'radiogroup', 'aria-label': `${idOf(active) + 1} / ${blanks.length}`,
            onkeydown: (ev) => { const move = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[ev.key]; if (!move) return; ev.preventDefault(); const to = options[(options.indexOf(document.activeElement) + move + options.length) % options.length]; options.forEach((o) => o.setAttribute('tabindex', o === to ? '0' : '-1')); to.focus(); } },
            options));
      }
      box.replaceChildren(...[text, status, chooser].filter(Boolean));
      if (!focus) return;
      const target = focus === 'done' ? status : focus.startsWith('option:') ? box.querySelectorAll('.opt')[Number(focus.slice(7))] : box.querySelector('.opt');
      if (!target) return;
      if (focus === 'done') target.setAttribute('tabindex', '-1');
      else box.querySelectorAll('.opt').forEach((o) => o.setAttribute('tabindex', o === target ? '0' : '-1'));
      target.focus({ preventScroll: true });
    };
    paint(null);
    return box;
  }

  const linkOut = (url, text, cls) => h('a', { class: cls || 'link', href: url, target: '_blank', rel: 'noopener' }, text, h('span', { class: 'sr', text: ' ' + ui('newTab') }), h('span', { 'aria-hidden': 'true', text: '↗' }));
  // A link to a form on another site, or a switched-off button with a note while the address is not set.
  function formButton(url, text, pendingNote, id) {
    if (!isText(text)) return null;
    if (isUrl(url)) return linkOut(url, text, 'pill');
    return [h('button', { type: 'button', class: 'pill', disabled: true, 'aria-describedby': isText(pendingNote) ? id : null, text }), isText(pendingNote) && h('p', { id, class: 'soft', text: pendingNote })];
  }

  /* ---------- site-started scrolling: one function, 1600ms, easeInOutCubic. The reader's own scroll is never touched. ---------- */

  const SCROLL_MS = 1600;
  let scrollAnim = 0;
  const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  function cancelScroll() { if (scrollAnim) { cancelAnimationFrame(scrollAnim); scrollAnim = 0; document.documentElement.classList.remove('no-snap'); } }
  function scrollToY(target, done) {
    cancelScroll();
    const root = document.scrollingElement || document.documentElement;
    const from = root.scrollTop;
    const to = Math.max(0, Math.min(target, root.scrollHeight - window.innerHeight));
    if (still() || Math.abs(to - from) < 2) { root.scrollTop = to; if (done) done(); return; }
    document.documentElement.classList.add('no-snap');   // snapping would fight the animation; it comes back at the end
    const t0 = performance.now();
    const stepFn = (now) => {
      const t = Math.min(1, (now - t0) / SCROLL_MS);
      root.scrollTop = from + (to - from) * easeInOutCubic(t);
      if (t < 1) scrollAnim = requestAnimationFrame(stepFn);
      else { scrollAnim = 0; document.documentElement.classList.remove('no-snap'); if (done) done(); }
    };
    scrollAnim = requestAnimationFrame(stepFn);
  }
  // the reader takes over at once: any wheel, touch or key stops a site-started scroll (listeners are passive)
  ['wheel', 'touchstart', 'keydown', 'pointerdown'].forEach((ev) => window.addEventListener(ev, (e) => { if (ev !== 'keydown' || ['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(e.key)) cancelScroll(); }, { passive: true }));
  const topOf = (el) => el.getBoundingClientRect().top + window.scrollY;
  function scrollToId(id, instant) {
    const el = $(id);
    if (!el) return;
    const focus = () => { const hd = el.querySelector('h1, h2'); if (hd) { hd.setAttribute('tabindex', '-1'); hd.focus({ preventScroll: true }); } };
    if (instant) { (document.scrollingElement || document.documentElement).scrollTop = topOf(el); focus(); return; }
    scrollToY(topOf(el), focus);
  }

  /* ---------- the home page: the title, the film, then the journey, as one continuous page ---------- */

  const KNOWN = ['question', 'video', 'poll', 'pivot', 'lab', 'explore', 'further'];
  const pad3 = (n) => String(n).padStart(3, '0');
  let homeSecs = [];
  let hooks = {};          // refresh functions the sections register so they can update each other
  const checkIssues = new Set();

  function homeSections() {
    const hasPoll = !!(data.poll && list(data.poll.items).length);
    const hasLab = !!(data.lab && list(data.series).length && list(data.donors).length);
    const have = { question: !!data.hero, video: !!(data.video && isText(data.video.src)), poll: hasPoll, pivot: list(data.insights).length > 0, lab: hasLab && list(data.caseStudies).length > 0, explore: hasLab, further: !!data.further };
    const wanted = Array.isArray(data.sections) ? data.sections : KNOWN.map((id) => ({ id }));
    const seen = new Set();
    return wanted.filter((x) => x && KNOWN.includes(x.id) && have[x.id] && !seen.has(x.id) && seen.add(x.id)).map((x) => Object.assign({ name: x.id }, x));
  }
  const badge = (n, name) => monoLabel(`${pad3(n)} · ${name}`, 'p');
  // A section is one black surface: no border, no background. It declares its glow, and holds a head, a visual and an action.
  function sectionEl(def, cls, headKids, visual, action) {
    return h('section', { class: ['sec', 'rv', cls].filter(Boolean).join(' '), id: def.id, 'data-id': def.id, 'aria-label': def.title || def.name,
      'data-tint': def.tint || 'coral', 'data-glow-x': isNum(def.glowX) ? def.glowX : 50, 'data-glow-y': isNum(def.glowY) ? def.glowY : 100 },
    h('div', { class: 'wrap' },
      h('div', { class: 'shead', 'data-rv': '0' }, list(headKids.flat ? headKids.flat(Infinity) : headKids)),
      visual && h('div', { class: 'visual', 'data-rv': '1' }, visual),
      action && h('div', { class: 'actions', 'data-rv': '2' }, action)));
  }
  const nextId = (def) => { const i = homeSecs.findIndex((x) => x.id === def.id); return i >= 0 && homeSecs[i + 1] ? homeSecs[i + 1].id : null; };
  const nextPill = (def, text, attrs) => (isText(text) && nextId(def) ? pill(text, () => go(nextId(def)), attrs) : null);
  /* ---------- chapter openers (round 2, part C): every main section starts with a kicker, a big fitted title and one line ---------- */
  const OPENERS = new Set();
  function openerEl(def) {
    if (!isText(def.title)) return null;
    const words = String(def.title).split(/\s+/);
    const tEl = h('h2', { class: 'otitle', 'aria-label': def.title });
    const op = h('header', { class: 'opener' }, h('p', { class: 'okick label', text: def.kicker || '' }), tEl, para(def.line, 'oline'));
    op._words = words; op._title = tEl;
    OPENERS.add(op);
    return op;
  }
  // the same fit-to-width as UNRAVEL: the title spans 88% of the content width; under 600px wide a title of two or more words breaks onto two lines
  function fitOpeners() {
    OPENERS.forEach((op) => {
      if (!op.isConnected) { OPENERS.delete(op); return; }
      const narrow = document.documentElement.clientWidth < 600 && op._words.length > 1;
      const key = narrow ? 'n' : 'w';
      if (op._key !== key) {
        op._key = key;
        const cut = narrow ? Math.ceil(op._words.length / 2) : op._words.length;
        const lines = [op._words.slice(0, cut).join(' '), op._words.slice(cut).join(' ')].filter(Boolean);
        let i = 0;
        op._title.replaceChildren(...lines.map((ln) => h('span', { class: 'oln', 'aria-hidden': 'true' }, [...ln].map((ch) => h('span', { class: 'ol', style: `--i:${i++}`, text: ch === ' ' ? '\u00a0' : ch })))));
      }
      const avail = op.clientWidth || op.parentElement.clientWidth;
      op._title.style.fontSize = '100px';
      const widest = Math.max(...[...op._title.children].map((x) => x.offsetWidth)) || 1;
      op._title.style.fontSize = Math.max(28, 100 * 0.88 * avail / widest) + 'px';
    });
  }
  // under the opener, the section's own heading is a sub-heading, unless it only repeats the opener's line
  const same = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
  const head = (n, def, title, lead) => [openerEl(def), isText(title) && !same(title, def.line) && !same(title, def.title) ? h('h3', { class: 'sech' }, fillNodes(title)) : null, para(lead, 'lead')];

  /* 001 · the title screen: UNRAVEL, one sentence, one button. The word is fitted to the width; the thread leaves its last letter. */
  const ROTATE = [-4, 3, -2, 4, -3, 2, -4];
  function secTitle(def) {
    const hero = data.hero || {};
    const word = String(data.meta.title || '').toUpperCase();
    const letters = [...word].map((ch, i) => h('span', { class: 'l', 'aria-hidden': 'true', style: `--i:${i};--r:${ROTATE[i % ROTATE.length]}deg;--dy:${i % 2 ? 0.04 : 0}em`, text: ch }));
    // a zero-size marker sits on the last letter's baseline, so the browser tells us where the baseline is
    letters[letters.length - 1].append(h('i', { class: 'bl', 'aria-hidden': 'true' }));
    const title = h('h1', { class: 'title', 'aria-label': data.meta.title || '', tabindex: '-1' }, letters);
    // Start goes to the poll (the next section if there is no poll)
    const start = pill(hero.cta, () => go($('poll') ? 'poll' : nextId(def)));
    const sec = h('section', { class: 'sec titlescreen', id: def.id, 'data-id': def.id, 'aria-label': def.name, 'data-tint': def.tint || 'coral', 'data-glow-x': isNum(def.glowX) ? def.glowX : 50, 'data-glow-y': isNum(def.glowY) ? def.glowY : 100 },
      h('div', { class: 'hero-glow', 'aria-hidden': 'true' }),
      h('div', { class: 'wrap' }, title, para(hero.tagline, 'tagline'), h('div', { class: 'act' }, start)));
    return sec;
  }

  // Where the last letter's foot ends and how thick it is, read from the font itself (em units, relative to the text origin and baseline).
  let footCache = null;
  function footOfL(ch) {
    const ready = !document.fonts || document.fonts.check('200px "Bagel Fat One"');
    if (footCache && footCache.ch === ch && footCache.ready) return footCache;
    const R = 200, cv = document.createElement('canvas');
    cv.width = 420; cv.height = 420;
    const g = cv.getContext('2d', { willReadFrequently: true });
    g.font = `${R}px "Bagel Fat One", "Lilita One", sans-serif`;
    g.textBaseline = 'alphabetic';
    const mt = g.measureText(ch);
    g.fillText(ch, 40, 300);
    const px = g.getImageData(0, 0, 420, 420).data;
    const ink = (x, y) => px[(y * 420 + x) * 4 + 3] > 128;
    let xr = 0;
    for (let x = 419; x >= 0 && !xr; x -= 1) for (let y = 0; y < 420; y += 1) if (ink(x, y)) { xr = x; break; }
    const col = Math.round(xr - 0.07 * R);
    let yt = -1, yb = -1;
    for (let y = 0; y < 420; y += 1) if (ink(col, y)) { if (yt < 0) yt = y; yb = y; }
    footCache = {
      ch, ready, endX: (xr + 1 - 40) / R, top: (yt - 300) / R, bottom: (yb + 1 - 300) / R,
      asc: (mt.fontBoundingBoxAscent || 0.95 * R) / R, desc: (mt.fontBoundingBoxDescent || 0.25 * R) / R,
    };
    return footCache;
  }

  /* The thread. A centre line through loose waypoints (one loop, then two or three wide curves across the lower half, behind the tagline,
     out through the bottom edge), turned into a filled shape: as thick as the L's foot where it starts, 2px from 160px on.
     The waypoints sway a few pixels on a 9 to 12 second loop and lean toward the pointer. Reduced motion: drawn once, still. */
  /* ======================================================================================================
     THE THREAD (site-wide round 2, part A). One solid 3px cream line for the whole home view, from the L of UNRAVEL to the footer:
     a single SVG overlay as tall as the document holding a single path. It leaves the L, follows the title screen's curve, then runs
     down a left gutter (along the lab stage's left edge while the stage is open), makes one loose loop beside each chapter opener,
     and ends in a small coil in the footer. The whole path is one Catmull-Rom spline through waypoints, converted to cubic Beziers.
     ====================================================================================================== */
  const HT = { svg: null, path: null, bead: null, gaps: null, wp: [], static: null, knots: [], on: false, raf: 0, pending: 0, title: null, titleRoute: null,
    tipY: 0, drawnY: 0, startAt: 0, lean: { x: 0, y: 0 }, aim: { x: 0, y: 0 }, geo: {}, ro: null, mo: null, log: null, lastD: '' };
  const pageRect = (el) => { const r = el.getBoundingClientRect(); return { l: r.left + window.scrollX, t: r.top + window.scrollY, r: r.right + window.scrollX, b: r.bottom + window.scrollY, w: r.width, h: r.height }; };
  const HT_WAVE_PERIOD = 12;     // seconds, inside the 10 to 14 asked for
  const HT_WAVE_LENGTH = 1100;   // px of thread per wave

  // Catmull-Rom through the points (direction at each point is the chord between its neighbours), as cubic Beziers
  function htSpline(P, startDir) {
    const n = P.length, d = (a, b) => Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const u = P.map((q, i) => {
      if (i === 0) return startDir || { x: (P[1].x - q.x) / d(q, P[1]), y: (P[1].y - q.y) / d(q, P[1]) };
      if (i === n - 1) return { x: (q.x - P[i - 1].x) / d(P[i - 1], q), y: (q.y - P[i - 1].y) / d(P[i - 1], q) };
      const dx = P[i + 1].x - P[i - 1].x, dy = P[i + 1].y - P[i - 1].y, m = Math.hypot(dx, dy) || 1;
      return { x: dx / m, y: dy / m };
    });
    const segs = [];
    for (let i = 0; i < n - 1; i += 1) {
      const k = d(P[i], P[i + 1]) / 3;
      segs.push({ a: P[i], b: { x: P[i].x + u[i].x * k, y: P[i].y + u[i].y * k }, c: { x: P[i + 1].x - u[i + 1].x * k, y: P[i + 1].y - u[i + 1].y * k }, e: P[i + 1] });
    }
    return segs;
  }
  const bez = (g, t) => { const m = 1 - t, a = m * m * m, b = 3 * m * m * t, c = 3 * m * t * t, e = t * t * t; return { x: a * g.a.x + b * g.b.x + c * g.c.x + e * g.e.x, y: a * g.a.y + b * g.b.y + c * g.c.y + e * g.e.y }; };
  const bezLen = (g) => { let L = 0, p = g.a; for (let k = 1; k <= 8; k += 1) { const q = bez(g, k / 8); L += Math.hypot(q.x - p.x, q.y - p.y); p = q; } return L; };
  const f2 = (v) => v.toFixed(1);
  window.__thread = { HT, bez, bezLen };   // read by the checks
  window.__thread.frame = (now, still0) => htSpline(htFrame(now, !!still0), HT.geo.startDir);   // one frame of the path without painting it
  function htPathD(segs, upTo) {   // the path up to (segment index, t): whole segments, then the last one split with de Casteljau
    if (!segs.length) return '';
    const last = upTo ? Math.min(upTo.i, segs.length - 1) : segs.length - 1, tt = upTo ? (upTo.i >= segs.length ? 1 : upTo.t) : 1;
    let d = `M${f2(segs[0].a.x)} ${f2(segs[0].a.y)}`;
    for (let i = 0; i < last; i += 1) { const g = segs[i]; d += `C${f2(g.b.x)} ${f2(g.b.y)} ${f2(g.c.x)} ${f2(g.c.y)} ${f2(g.e.x)} ${f2(g.e.y)}`; }
    const g = segs[last];
    if (tt >= 0.999) return d + `C${f2(g.b.x)} ${f2(g.b.y)} ${f2(g.c.x)} ${f2(g.c.y)} ${f2(g.e.x)} ${f2(g.e.y)}`;
    if (tt <= 0.001) return d;
    const lp = (p, q) => ({ x: p.x + (q.x - p.x) * tt, y: p.y + (q.y - p.y) * tt });
    const ab = lp(g.a, g.b), bc = lp(g.b, g.c), ce = lp(g.c, g.e), abc = lp(ab, bc), bce = lp(bc, ce), m = lp(abc, bce);
    return d + `C${f2(ab.x)} ${f2(ab.y)} ${f2(abc.x)} ${f2(abc.y)} ${f2(m.x)} ${f2(m.y)}`;
  }

  /* the title screen's own route (fitted title, the L's foot, the curve beside Start), in page coordinates; the engine continues it down the gutter */
  function makeTitleRoute(sec, title) {
    const lastL = title.lastElementChild;
    const tagline = sec.querySelector('.tagline'), pillEl = sec.querySelector('.pill');
    function fit() {
      const vw = document.documentElement.clientWidth, vh = window.innerHeight;
      title.style.fontSize = '100px';
      const w100 = title.offsetWidth || 1;
      title.style.fontSize = Math.max(24, Math.min(100 * 0.92 * vw / w100, 0.46 * vh / 0.85)) + 'px';
    }
    function measure() {
      const fs = parseFloat(getComputedStyle(title).fontSize);
      const f = footOfL(lastL.textContent);
      const sr = sec.getBoundingClientRect(), tr = title.getBoundingClientRect();
      const ox = tr.left - sr.left, oy = tr.top - sr.top;                       // the title's own box (it is never rotated)
      const L = { x: lastL.offsetLeft, y: lastL.offsetTop, w: lastL.offsetWidth, h: lastL.offsetHeight };
      const mk = lastL.querySelector('.bl');
      const base = mk ? mk.offsetTop - L.y : (L.h - (f.asc + f.desc) * fs) / 2 + f.asc * fs;   // baseline inside the letter's box, as the browser lays it out
      const r = parseFloat(getComputedStyle(lastL).getPropertyValue('--r')) * Math.PI / 180;
      const dy = (parseFloat(getComputedStyle(lastL).getPropertyValue('--dy')) || 0) * fs;
      const place = (lx, ly) => {                                                // a point in the letter's box -> section coordinates, after its tilt
        const cx = lx - L.w / 2, cy = ly - L.h / 2;
        return { x: ox + L.x + L.w / 2 + cx * Math.cos(r) - cy * Math.sin(r), y: oy + L.y + L.h / 2 + cx * Math.sin(r) + cy * Math.cos(r) + dy };
      };
      const end = place(f.endX * fs, base + ((f.top + f.bottom) / 2) * fs);   // the foot's right end, at mid-height of the foot
      const mid = end;
      // the text block the thread must keep clear of: the tagline's text and the Start pill, in section coordinates
      const rects = [];
      if (tagline) { const rg = document.createRange(); rg.selectNodeContents(tagline); rects.push(...rg.getClientRects()); }
      if (pillEl) rects.push(pillEl.getBoundingClientRect());
      const box = rects.length ? { l: Math.min(...rects.map((q) => q.left)) - sr.left, r: Math.max(...rects.map((q) => q.right)) - sr.left, t: Math.min(...rects.map((q) => q.top)) - sr.top, b: Math.max(...rects.map((q) => q.bottom)) - sr.top } : { l: sr.width / 2, r: sr.width / 2, t: sr.height / 2, b: sr.height / 2 };
      return { W: sr.width, H: sr.height, E: end, ang: r, fs, box };
    }
    /* The route, as guide points. Every bend is an arc or a smooth join of arcs; the radii never go below minR
       (40px on desktop, 24px on a phone). Each point has a weight: 0 stays put, 1 sways the full amount. */
    function guides(gm) {
      const { W, H, E, ang, box } = gm;
      const minR = W < 600 ? 24 : 40;
      const Rt = 1.5 * minR;                            // the second quarter-turn, beside the text block
      const R = 1.62 * minR;                            // the loop (its tightest part comes out at about 0.7 R)
      const pad = 44;                                   // 24px of clear space is required; the rest covers the sway and the lean
      const bx = { l: box.l - pad, r: box.r + pad, t: box.t - pad, b: box.b + pad };
      const deg = Math.PI / 180, a0 = ang;
      const pts = [];
      const add = (x, y, w) => pts.push({ x, y, w: w || 0 });
      // 1. out of the foot along the way it points, then a quarter-turn down (centre below the start)
      const edge = W - 12;
      const Rq = 1.3 * minR;                            // the first quarter-turn; the curve through the guide points cuts corners by about 10%, so this is drawn a little wider
      // the first point sits inside the foot, about 12px in from its end (a little deeper where the page is too narrow for the first bend)
      const inset = Math.min(40, Math.max(12, E.x + Rq - edge));
      const S = { x: E.x - inset * Math.cos(ang), y: E.y - inset * Math.sin(ang) };
      const al = -90 + a0 / deg, c1 = { x: S.x - Rq * Math.cos(al * deg), y: S.y - Rq * Math.sin(al * deg) };   // a circle that passes through the start, heading the way the foot points
      for (let a = al; a < -0.1; a += 30) add(c1.x + Rq * Math.cos(a * deg), c1.y + Rq * Math.sin(a * deg));
      add(c1.x + Rq, c1.y);
      const xDown = pts[pts.length - 1].x;
      // 2. down the right-hand side, clear of the text, then a quarter-turn west
      const yTop = bx.b + 14;                           // the loop's top: below the text block
      const yTurn = Math.max(pts[pts.length - 1].y + 24, yTop - Rt);
      add(xDown, (pts[pts.length - 1].y + yTurn) / 2, 0);
      for (let a = 0; a <= 90.1; a += 30) add(xDown - Rt + Rt * Math.cos(a * deg), yTurn + Rt * Math.sin(a * deg), 0.2);
      const yRun = yTurn + Rt;                          // the level the thread now runs west along
      // 3. west to the loop, which sits to the right of the text block where there is room
      const cx = Math.max(R + 12, Math.min(xDown - Rt - 30 - R, bx.r + R + 28));
      add((xDown - Rt + cx) / 2, yRun, 0.4);
      // the loop: round and open, anticlockwise, drifting down and left so the line crosses over itself once
      const drift = { x: -0.85 * R, y: 0.55 * R };
      const cy = yRun + R, turn = 410;
      for (let k = 0; k <= turn; k += 30) {
        const a = (-90 - k) * deg, f = k / 360;
        add(cx + drift.x * f + R * Math.cos(a), cy + drift.y * f + R * Math.sin(a), 0.7);
      }
      // 4. wander on, then out through the bottom edge
      const e = pts[pts.length - 1];
      const low = (y) => Math.max(y, bx.b + 30);
      if (W < 600) {
        // a phone has little height left: one wide sweep down and out through the bottom edge
        const p1 = { x: Math.max(30, e.x - 1.2 * R), y: e.y + 1.0 * R };
        const p2 = { x: Math.max(24, p1.x - 0.7 * R), y: p1.y + 1.9 * R };
        add(p1.x, p1.y, 1); add(p2.x, p2.y, 0.8);
      } else {
        add(e.x - 1.6 * R, low(Math.min(e.y + 0.7 * R, H - 0.9 * R)), 1);
        add(Math.max(W * 0.36, 40), low(Math.min(H * 0.93, e.y + 1.2 * R)), 1);
      }
      return pts;
    }
    const route = () => {
      fit();
      const gm = measure(), sp = pageRect(sec);
      const pts = guides(gm).map((q) => ({ x: q.x + sp.l, y: q.y + sp.t, amp: 4 * q.w, fixed: q.w === 0 }));
      // waypoints bunched closer than 9px make the spline pinch: keep the first of any such pair
      for (let i = pts.length - 1; i > 0; i -= 1) if (Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y) < 9) pts.splice(i, 1);
      return { pts, ang: gm.ang, bottom: sp.b };
    };
    return { fit, route };
  }

  /* the waypoints for the whole page, in page coordinates */
  function htWaypoints() {
    const W = document.documentElement.clientWidth, phone = W < 600;
    const gx = phone ? 10 : Math.max(20, 0.035 * W), minR = phone ? 24 : 40;
    const wp = [];
    const add = (x, y, amp, fixed, tag) => { const q = { x, y, amp: amp || 0, fixed: !!fixed }; if (tag) q.tag = tag; wp.push(q); return q; };
    HT.geo = { W, phone, gx, minR };
    // 1. the title screen: out of the L's foot, round the curve beside Start, then across to the gutter
    let ang = 0;
    if (HT.titleRoute) {
      const tr = HT.titleRoute.route();
      tr.pts.forEach((q) => add(q.x, q.y, q.amp, q.fixed));
      ang = tr.ang;
      const last = wp[wp.length - 1], Hs = tr.bottom;
      add(gx + (last.x - gx) * 0.5, Math.max(last.y + 70, Hs + 30), 5);
      add(gx, Hs + 240, 5);
    } else add(gx, 0, 0, true);
    HT.geo.startDir = { x: Math.cos(ang), y: Math.sin(ang) };
    const gutterTo = (y) => {   // straight down the gutter; a point every 260px so the wave has something to move
      let cy = wp[wp.length - 1].y;
      if (y <= cy) return;
      while (cy + 300 < y) { cy += 260; add(gx, cy, 5); }
      add(gx, y, 5);
    };
    // 2. everything the thread meets on the way down, in page order
    const events = [];
    document.querySelectorAll('main .sec').forEach((sec, si) => {
      if (si === 0) return;
      const opener = sec.querySelector('.opener');
      if (opener) {
        const o = pageRect(opener), kids = [...opener.querySelectorAll('.okick, .otitle, .oline')].map(pageRect);
        const tb = kids.length ? Math.max(...kids.map((k) => k.b)) : o.t + o.h * 0.4;
        events.push({ type: 'loop', y: tb + 44, bottom: o.b - 30 });
      }
      const stage = sec.querySelector('.stage');
      if (stage) { const st = pageRect(stage); events.push({ type: 'stage', y: st.t - 110, rect: st }); }
      if (HT.knotsAt) HT.knotsAt(sec, events);
    });
    events.sort((a, b) => a.y - b.y);
    events.forEach((ev) => {
      if (ev.type === 'loop') {
        // one loose, wide loop: a prolate trochoid, which crosses itself once and never bends tighter than the minimum radius
        const avail = ev.bottom - ev.y;
        let r = phone ? 62 : Math.min(110, W * 0.085);
        const pOf = (rr) => Math.max(2, rr - Math.sqrt(1.06 * minR * rr));
        while (r > minR * 1.5 && 2 * Math.PI * pOf(r) > avail) r -= 4;
        const p = pOf(r), y0 = Math.max(ev.y, wp[wp.length - 1].y + 40);
        gutterTo(y0);
        for (let th = Math.PI + Math.PI / 9; th <= 3 * Math.PI + 1e-6; th += Math.PI / 9) add(gx + r * (1 + Math.cos(th)), y0 + p * (th - Math.PI) - r * Math.sin(th), 10);
      } else if (ev.type === 'stage') {
        const st = ev.rect, xs = st.l + 2, y0 = Math.max(st.t - 110, wp[wp.length - 1].y + 40), dx = xs - gx;
        gutterTo(y0);
        add(gx + dx * 0.35, st.t - 62, 3); add(xs, st.t + 14, 2);
        for (let y = st.t + 260; y < st.b - 120; y += 260) add(xs, y, 3);
        add(xs, st.b - 14, 2); add(gx + dx * 0.35, st.b + 50, 3); add(gx, st.b + 110, 3);
      } else if (ev.type === 'knot' && HT.knotWaypoints) HT.knotWaypoints(ev, wp, add, gutterTo);
    });
    // 3. the footer: down the gutter and a small loose coil
    const credits = document.getElementById('credits');
    if (credits) {
      const c = pageRect(credits), y0 = c.t + 40, rc = phone ? 38 : 62;   // the coil's tightest part comes out at about 0.7 of this radius
      gutterTo(y0);
      for (let th = Math.PI + Math.PI / 9; th <= 3.3 * Math.PI; th += Math.PI / 9) add(gx + rc * (1 + Math.cos(th)), y0 + 0.16 * rc * (th - Math.PI) - rc * Math.sin(th), 6);
      HT.geo.footerBottom = c.b;
    }
    // arc position of each waypoint (for the travelling wave)
    let cum = 0;
    wp.forEach((q, i) => { if (i) cum += Math.hypot(q.x - wp[i - 1].x, q.y - wp[i - 1].y); q.cum = cum; q.x0 = q.x; q.y0 = q.y; });
    // the wave is damped where the line already turns, so it can never pinch a bend below the minimum radius
    wp.forEach((q, i) => {
      if (!q.amp || i === 0 || i === wp.length - 1) return;
      const a0 = wp[i - 1], b0 = wp[i + 1];
      const u = Math.atan2(q.y - a0.y, q.x - a0.x), v = Math.atan2(b0.y - q.y, b0.x - q.x);
      let turn = Math.abs(v - u); if (turn > Math.PI) turn = 2 * Math.PI - turn;
      const near = Math.min(Math.hypot(q.x - a0.x, q.y - a0.y), Math.hypot(b0.x - q.x, b0.y - q.y));
      const rad = turn > 1e-3 ? near / turn : 1e9;                 // the radius this corner already has
      q.amp = Math.min(q.amp, Math.max(0, (rad - HT.geo.minR) / 3));
    });
    // and the damping is spread to its neighbours, so the wave eases out of a bend instead of stopping at one point
    for (let pass = 0; pass < 3; pass += 1) {
      const prev = wp.map((q) => q.amp);
      wp.forEach((q, i) => { q.amp = Math.min(prev[i], 0.55 * (prev[i - 1] == null ? prev[i] : prev[i - 1]) + 0.45 * prev[i], 0.55 * (prev[i + 1] == null ? prev[i] : prev[i + 1]) + 0.45 * prev[i]); });
    }
    return wp;
  }

  // the path for one frame: the waypoints moved by the wave (and the pointer lean at the title), then one spline through them
  function htFrame(now, still0) {
    const wp = HT.wp, vh = window.innerHeight, sy = window.scrollY, t = now / 1000;
    const lo = sy - vh, hi = sy + 2 * vh, edge = 0.5 * vh;
    const P = wp.map((q) => {
      if (still0 || q.fixed || !q.amp) return { x: q.x0, y: q.y0 };
      const outside = q.y0 < lo ? lo - q.y0 : q.y0 > hi ? q.y0 - hi : 0;
      const w = outside >= edge ? 0 : 1 - (outside / edge) * (outside / edge) * (3 - 2 * outside / edge);   // 1 inside, easing to 0 half a screen outside
      if (!w) return { x: q.x0, y: q.y0 };
      const ph = 2 * Math.PI * (t / HT_WAVE_PERIOD - q.cum / HT_WAVE_LENGTH);
      const lean = q.y0 < (HT.geo.titleBottom || 0) ? 1 : 0;
      return { x: q.x0 + q.amp * w * Math.sin(ph) + HT.lean.x * lean, y: q.y0 + q.amp * 0.5 * w * Math.cos(ph + 1) + HT.lean.y * lean };
    });
    return HT.knotsFrame ? HT.knotsFrame(P, now, still0) : P;
  }
  // the static table: segment and t at every sample, with the running maximum of y, so a y-position maps to a place on the thread
  function htTable(segs) {
    const rows = []; let env = -1e9;
    segs.forEach((g, i) => { for (let k = 0; k < 8; k += 1) { const q = bez(g, k / 8); env = Math.max(env, q.y); rows.push({ i, t: k / 8, env }); } });
    return rows;
  }
  const htAt = (rows, y) => { if (!rows.length) return { i: 0, t: 0 }; if (y >= rows[rows.length - 1].env) return { i: 1e9, t: 1 }; let lo = 0, hi = rows.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (rows[m].env >= y) hi = m; else lo = m + 1; } return { i: rows[lo].i, t: rows[lo].t }; };

  function htLayout() {
    HT.pending = 0;
    if (!HT.on || !HT.svg) return;
    const secs = document.querySelectorAll('main .sec');
    if (!secs.length) return;
    fitOpeners();
    HT.wp = htWaypoints();
    const sp = HT.title ? pageRect(HT.title.sec) : null;
    HT.geo.titleBottom = sp ? sp.b : 0;
    const P0 = HT.wp.map((q) => ({ x: q.x0, y: q.y0 }));
    HT.segs0 = htSpline(HT.knotsStatic ? HT.knotsStatic(P0) : P0, HT.geo.startDir);
    HT.table = htTable(HT.segs0);
    const h = Math.max(document.documentElement.scrollHeight, HT.geo.footerBottom || 0);
    HT.svg.setAttribute('width', HT.geo.W); HT.svg.setAttribute('height', h); HT.svg.style.height = h + 'px';
    HT.svg.setAttribute('viewBox', `0 0 ${HT.geo.W} ${h}`);
    if (HT.drawnY === 0 && HT.wp.length) HT.drawnY = HT.wp[0].y0;
    htPaint(performance.now());
  }
  function htPaint(now) {
    if (!HT.on || !HT.wp.length) return;
    const reduce = still();
    const P = htFrame(now, reduce);
    const segs = htSpline(P, HT.geo.startDir);
    HT.segs = segs; HT.P = P;
    const full = reduce || HT.drawnY >= (HT.table.length ? HT.table[HT.table.length - 1].env : 0) - 0.5;
    const upTo = full ? null : htAt(HT.table, HT.drawnY);
    HT.upTo = upTo;
    const d = htPathD(segs, upTo);
    if (d !== HT.lastD) { HT.path.setAttribute('d', d); HT.lastD = d; }
    // the bead rides the thread at the reading position
    const yb = Math.min(window.scrollY + 0.5 * window.innerHeight, full ? 1e9 : HT.drawnY), at = htAt(HT.table, yb), g = segs[Math.min(at.i, segs.length - 1)];
    if (g) { const q = bez(g, at.i >= segs.length ? 1 : at.t); HT.bead.setAttribute('cx', f2(q.x)); HT.bead.setAttribute('cy', f2(q.y)); }
    if (HT.knotsPaint) HT.knotsPaint(now);
    if (HT.log) HT.log.push({ t: now, drawnY: HT.drawnY, len: HT.path.getTotalLength ? HT.path.getTotalLength() : 0 });
  }
  function htTick(now) {
    HT.raf = 0;
    if (!HT.on) return;
    const vh = window.innerHeight;
    if (now >= HT.startAt) {
      // it unspools as you scroll: the tip leads the bottom of the viewport by about 15% of the screen, eased, and never goes back
      HT.tipY = Math.max(HT.tipY, window.scrollY + vh * 1.15);
      HT.drawnY = Math.max(HT.drawnY, HT.drawnY + (HT.tipY - HT.drawnY) * 0.07);
      if (HT.tipY - HT.drawnY < 0.6) HT.drawnY = HT.tipY;
    }
    HT.lean.x += (HT.aim.x - HT.lean.x) * 0.04; HT.lean.y += (HT.aim.y - HT.lean.y) * 0.04;
    htPaint(now);
    if (!still() && !document.hidden) HT.raf = requestAnimationFrame(htTick);
  }
  const htSchedule = () => { if (!HT.on || HT.pending) return; HT.pending = requestAnimationFrame(() => htLayout()); };
  function threadStart() {
    if (state.tab !== 'home') return;
    threadStop();
    HT.on = true;
    const NS = SVG_NS;
    HT.svg = document.createElementNS(NS, 'svg'); HT.svg.id = 'homethread'; HT.svg.setAttribute('aria-hidden', 'true'); HT.svg.setAttribute('focusable', 'false');
    HT.path = document.createElementNS(NS, 'path'); HT.path.setAttribute('class', 'thread');
    HT.gaps = document.createElementNS(NS, 'g'); HT.gaps.setAttribute('class', 'gaps');
    HT.bead = document.createElementNS(NS, 'circle'); HT.bead.setAttribute('class', 'bead'); HT.bead.setAttribute('r', '6');
    HT.svg.append(HT.path, HT.gaps, HT.bead);
    document.body.append(HT.svg);
    HT.drawnY = 0; HT.tipY = 0; HT.lastD = '';
    HT.startAt = performance.now() + (still() ? 0 : 1100);   // the letters land first
    const first = document.querySelector('main .titlescreen');
    const title = first && first.querySelector('.title');
    HT.title = first && title ? { sec: first, title } : null;
    HT.titleRoute = HT.title ? makeTitleRoute(first, title) : null;
    if ('ResizeObserver' in window) {
      HT.ro = new ResizeObserver(() => htSchedule());
      const view = document.querySelector('main .view');
      if (view) { HT.ro.observe(view); view.querySelectorAll('.sec').forEach((x) => HT.ro.observe(x)); }
      HT.ro.observe(document.documentElement);
    }
    window.addEventListener('resize', htSchedule);
    if (document.fonts) { document.fonts.ready.then(htSchedule); document.fonts.load('200px "Bagel Fat One"').then(htSchedule); }
    if (window.matchMedia && matchMedia('(hover: hover) and (pointer: fine)').matches) window.addEventListener('pointermove', htPointer, { passive: true });
    document.addEventListener('visibilitychange', htVis);
    htLayout();
    if (still()) { HT.drawnY = 1e9; htPaint(0); } else HT.raf = requestAnimationFrame(htTick);
  }
  function htPointer(e) { const s0 = HT.title && HT.title.sec.getBoundingClientRect(); if (!s0 || s0.bottom < 0) return; HT.aim = { x: (e.clientX / window.innerWidth - 0.5) * 12, y: (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 12 }; }
  function htVis() { if (!document.hidden && HT.on && !HT.raf && !still()) HT.raf = requestAnimationFrame(htTick); }
  /* ---------- part B: "Unravel this" is a real overhand knot tied in the thread, and it unties ----------
     Closed: the thread curls round, crosses itself three times and passes through its own loop (an open trefoil), with a 6px gap in the
     under strand at each crossing. Open: the same length of thread is paid out as a long rounded bight that runs down the left edge of the
     explainer panel and under its bottom edge. Both are waypoint sets with the same number of points; each frame interpolates between them,
     rebuilds the spline and rescales the sideways offsets so the length between the two anchors stays the same. */
  const KNOT_BODY = [[-1.76, -1.26], [0.42, -0.91], [1.92, 0.75], [1.83, 2.29], [0.49, 2.64], [-0.8, 1.16], [-0.8, -1.16], [0.49, -2.64], [1.83, -2.29], [1.92, -0.75], [0.42, 0.91], [-1.76, 1.26]];
  const KN = { reg: [], map: new Map() };
  window.__thread.KN = KN; window.__thread.paint = (now) => htPaint(now == null ? performance.now() : now); window.__thread.toggle = (k, open) => knotToggle(k, open);   // read by the checks
  function knotRegister(o) { KN.reg.push(o); KN.map.set(o.btn, o); o.e = 0; o.from = 0; o.to = 0; o.t0 = 0; o.dur = 0; return o; }
  function localLen(pts, d0) {   // spline length through pts (anchors included), leaving and arriving vertically like the gutter around it
    const segs = htSpline(pts, d0 || { x: 0, y: 1 }); let L = 0; segs.forEach((g) => { L += bezLen(g); }); return L;
  }
  // the bight: down from A, out to the panel's left edge, down it, under the panel's bottom edge as a rounded hairpin of run w, back to B
  function bightPoly(k, w) {
    const { gx, A, dx, r, y1, B } = k.g, out = [];
    const arc = (cx, cy, a0, a1) => { const n = 8; for (let i = 1; i <= n; i += 1) { const a = a0 + (a1 - a0) * i / n; out.push({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) }); } };
    const H = Math.PI / 2;
    out.push({ x: gx, y: A.y }); out.push({ x: gx, y: A.y + 18 });
    arc(gx + r, A.y + 18, Math.PI, H);                     // south to east
    out.push({ x: gx + dx - r, y: A.y + 18 + r });
    arc(gx + dx - r, A.y + 18 + 2 * r, -H, 0);             // east to south: now on the panel's left edge
    out.push({ x: gx + dx, y: y1 - r });
    arc(gx + dx + r, y1 - r, Math.PI, H);                  // south to east: under the panel's bottom edge
    out.push({ x: gx + dx + r + w, y: y1 });
    arc(gx + dx + r + w, y1 + r, -H, H);                   // the hairpin: east, round, west
    out.push({ x: gx + r, y: y1 + 2 * r });
    arc(gx + r, B.y, -H, -Math.PI);                         // west to south into B
    out.push({ x: gx, y: B.y });
    return out;
  }
  const polyLen = (p) => { let L = 0; for (let i = 1; i < p.length; i += 1) L += Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y); return L; };
  const atFrac = (p, f) => { const L = polyLen(p) * f; let acc = 0; for (let i = 1; i < p.length; i += 1) { const d = Math.hypot(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y); if (acc + d >= L) { const t = (L - acc) / (d || 1); return { x: p[i - 1].x + (p[i].x - p[i - 1].x) * t, y: p[i - 1].y + (p[i].y - p[i - 1].y) * t }; } acc += d; } return p[p.length - 1]; };

  function knotGeometry(k) {
    const phone = HT.geo.phone, u = phone ? 12 : 17, gx = HT.geo.gx, r = phone ? 26 : 42;
    const br = pageRect(k.btn), C = { x: gx + 5 * u, y: br.t + br.h / 2 };
    // the label sits to the right of the knot; the knot itself is part of the same button
    const want = Math.max(0, Math.round(C.x + 1.92 * u + 16 - br.l));
    if (k.lbl.style.marginLeft !== want + 'px') k.lbl.style.marginLeft = want + 'px';
    Object.assign(k.hit.style, { left: Math.round(C.x - 2.6 * u - br.l) + 'px', top: Math.round(C.y - 3.1 * u - br.t) + 'px', width: Math.round(5 * u) + 'px', height: Math.round(6.2 * u) + 'px' });
    // the panel sits in the text column, below the knot: the thread's bight runs down its left edge and under its bottom
    const dx = 2 * r + 8;
    const pr = k.panel.classList.contains('open') ? pageRect(k.panel) : null;
    const pb = pr ? pr.b : C.y + 150;
    const S = KNOT_BODY[0], E = KNOT_BODY[KNOT_BODY.length - 1], P = (x, y) => ({ x: C.x + x * u, y: C.y + y * u });
    const A = P(-5, S[1] - 6.5);
    const closed = [P(-5, S[1] - 3.6), P(-4.35, S[1] - 1.8), P(-3.4, S[1] - 0.5), P(-2.6, S[1] - 0.05), ...KNOT_BODY.map(([x, y]) => P(x, y)), P(-2.6, E[1] + 0.05), P(-3.4, E[1] + 0.5), P(-4.35, E[1] + 1.8), P(-5, E[1] + 3.6), P(-5, E[1] + 6.5)];
    const y1 = pb + 26 + r, Bv = { x: gx, y: y1 + 3 * r + 10 };
    for (let y = closed[closed.length - 1].y + 110; y < Bv.y - 60; y += 110) closed.push({ x: gx, y });
    k.g = { gx, A, B: Bv, dx, r, y1, C, u };
    k.closed = closed;
    k.L0 = localLen([A, ...closed, Bv]);
    // the same number of points as the closed set, at the same fractions of the way along
    const cum = [0]; const all = [A, ...closed, Bv];
    for (let i = 1; i < all.length; i += 1) cum.push(cum[i - 1] + Math.hypot(all[i].x - all[i - 1].x, all[i].y - all[i - 1].y));
    const sample = (w) => { const poly = bightPoly(k, w); return closed.map((_, j) => atFrac(poly, cum[j + 1] / cum[cum.length - 1])); };
    // the hairpin run that makes the open spline exactly as long as the knot's thread
    let lo = 0, hi = 2000;
    for (let it = 0; it < 30; it += 1) { const m = (lo + hi) / 2; if (localLen([A, ...sample(m), Bv]) < k.L0) lo = m; else hi = m; }
    k.w = lo;
    k.open = sample(k.w);
  }
  HT.knotsAt = (sec, events) => { sec.querySelectorAll('.knotbtn').forEach((btn) => { const k = KN.map.get(btn); if (!k || !btn.isConnected) return; knotGeometry(k); events.push({ type: 'knot', y: k.g.A.y, k }); }); };
  HT.knotWaypoints = (ev, wp, add, gutterTo) => {
    const k = ev.k;
    gutterTo(k.g.A.y - 90);   // the last moving gutter point stays well clear of the fixed anchor, so the wave cannot kink the line
    k.iA = wp.length; add(k.g.A.x, k.g.A.y, 0, true);
    k.closed.forEach((q) => add(q.x, q.y, 0, true));
    k.iB = wp.length; add(k.g.B.x, k.g.B.y, 0, true);
  };
  // one frame: each knot's points between its anchors, interpolated, then rescaled sideways to hold the length
  HT.knotsFrame = (P, now, still0) => {
    KN.reg.forEach((k) => {
      if (k.iA == null || !k.btn.isConnected || k.iB >= P.length) return;
      if (k.t0) { const t = still0 ? 1 : Math.min(1, (now - k.t0) / k.dur); k.e = k.from + (k.to - k.from) * easeIO(t); if (t >= 1) k.t0 = 0; }
      const e = k.e, n = k.closed.length, gx = k.g.gx;
      const breathe = (e === 0 && !still0) ? 1 + 0.03 * Math.sin(2 * Math.PI * now / 4000) : 1;   // idle: tightens and loosens by 3% over 4 seconds
      const pts = k.closed.map((c, j) => {
        let x = c.x, y = c.y;
        if (breathe !== 1 && j >= 4 && j < 4 + KNOT_BODY.length) { x = k.g.C.x + (x - k.g.C.x) * breathe; y = k.g.C.y + (y - k.g.C.y) * breathe; }
        return { x: x + (k.open[j].x - x) * e, y: y + (k.open[j].y - y) * e };
      });
      let s = 1;
      if (e > 0.0005) {
        const lenAt = (sc) => localLen([k.g.A, ...pts.map((q) => ({ x: gx + (q.x - gx) * sc, y: q.y })), k.g.B]);
        let lo = 0.2, hi = 4;
        for (let it = 0; it < 22; it += 1) { const m = (lo + hi) / 2; if (lenAt(m) < k.L0) lo = m; else hi = m; }
        s = (lo + hi) / 2;
      }
      for (let j = 0; j < n; j += 1) P[k.iA + 1 + j] = { x: gx + (pts[j].x - gx) * s, y: pts[j].y };
      k.s = s;
      if (HT.knotLog) HT.knotLog.push({ i: KN.reg.indexOf(k), e, s, len: localLen(P.slice(k.iA, k.iB + 1)), L0: k.L0 });
    });
    return P;
  };
  // the crossings: at each one the strand passing underneath gets a 6px gap in the background colour; they fade out by 40% of the untying
  HT.knotsPaint = () => {
    const bg = css('--bg', '#17171B'), cream = css('--cream', '#FBE9CF'), NS = SVG_NS;
    HT.gaps.replaceChildren();
    KN.reg.forEach((k) => {
      if (k.iA == null || !HT.segs || k.iB > HT.segs.length) return;
      const op = Math.max(0, 1 - k.e / 0.4);
      if (op <= 0) return;
      const r0 = k.g.C, vy = window.scrollY, vh = window.innerHeight;
      if (r0.y < vy - vh || r0.y > vy + 2 * vh) return;
      const poly = [];
      for (let i = k.iA; i < k.iB; i += 1) { const g = HT.segs[i]; for (let q = 0; q < 12; q += 1) poly.push(bez(g, q / 12)); }
      const cum = [0]; for (let i = 1; i < poly.length; i += 1) cum.push(cum[i - 1] + Math.hypot(poly[i].x - poly[i - 1].x, poly[i].y - poly[i - 1].y));
      const ccw = (a, b, c) => (c.y - a.y) * (b.x - a.x) - (b.y - a.y) * (c.x - a.x);
      const ev = [];
      for (let i = 0; i < poly.length - 1; i += 1) for (let j = i + 3; j < poly.length - 1; j += 1) {
        const a = poly[i], b = poly[i + 1], c = poly[j], d = poly[j + 1];
        if (ccw(a, c, d) * ccw(b, c, d) < 0 && ccw(a, b, c) * ccw(a, b, d) < 0) { ev.push({ at: i, x: j, id: ev.length }); ev.push({ at: j, x: i, id: ev.length - 1 }); }
      }
      ev.sort((p, q) => p.at - q.at);
      const g = document.createElementNS(NS, 'g'); g.setAttribute('opacity', op.toFixed(3));
      // along the rope, crossings alternate over and under; draw a background halo along each over strand, then the strand again on top
      ev.forEach((x, n) => {
        if (n % 2) return;
        let a = x.at, b = x.at; while (a > 0 && cum[x.at] - cum[a] < 13) a -= 1; while (b < poly.length - 1 && cum[b] - cum[x.at] < 13) b += 1;
        const pts = poly.slice(a, b + 1).map((p) => `${f2(p.x)},${f2(p.y)}`).join(' ');
        const halo = document.createElementNS(NS, 'polyline'); halo.setAttribute('points', pts); halo.setAttribute('fill', 'none'); halo.setAttribute('stroke', bg); halo.setAttribute('stroke-width', '15'); halo.setAttribute('stroke-linecap', 'butt');
        const over = document.createElementNS(NS, 'polyline'); over.setAttribute('points', pts); over.setAttribute('fill', 'none'); over.setAttribute('stroke', cream); over.setAttribute('stroke-width', '3'); over.setAttribute('stroke-linecap', 'butt');
        g.append(halo, over);
      });
      HT.gaps.append(g);
    });
  };
  function knotToggle(k, open) {
    k.isOpen = open == null ? !k.isOpen : open;
    k.btn.setAttribute('aria-expanded', String(k.isOpen));
    clearTimeout(k.pt);
    // the panel takes its place in the column first, so the thread knows where its bight has to reach
    k.panel.classList.toggle('open', k.isOpen);
    if (!still() && k.isOpen) { k.panel.classList.add('veiled'); k.pt = setTimeout(() => k.panel.classList.remove('veiled'), 560); }
    else k.panel.classList.remove('veiled');
    htLayout();
    const now = performance.now();
    k.from = k.e; k.to = k.isOpen ? 1 : 0; k.t0 = now; k.dur = k.isOpen ? 900 : 700;
    if (still()) { k.e = k.to; k.t0 = 0; htPaint(now); }
    if (k.onToggle) k.onToggle(k.isOpen);
  }

  function threadStop() {
    HT.on = false;
    if (HT.raf) cancelAnimationFrame(HT.raf); HT.raf = 0;
    if (HT.pending) cancelAnimationFrame(HT.pending); HT.pending = 0;
    if (HT.ro) { HT.ro.disconnect(); HT.ro = null; }
    window.removeEventListener('resize', htSchedule); window.removeEventListener('pointermove', htPointer); document.removeEventListener('visibilitychange', htVis);
    if (HT.svg) { HT.svg.remove(); HT.svg = null; }
    HT.wp = [];
  }

  /* 004 · the data: a five-step drawn explainer on the left, a decorative looping film beside it (below it on a phone).
     One drawing morphs from step to step: the dots made in step 3 are the same dots in steps 4 and 5. */
  const ICON = { play: 'M7 4.5v15l12-7.5z', pause: 'M6.5 4.5h4v15h-4zM13.5 4.5h4v15h-4z' };
  const icon = (name) => { const svg = s('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true', focusable: 'false' }); svg.append(s('path', { d: ICON[name], fill: 'currentColor' })); return svg; };

  // The brain, as a left lateral view: points in a 100 x 85 box (x: 0 front, 100 back; y: 0 top), smoothed by the same spline as the thread.
  const BRAIN = {"CEREBRUM":[[8,34],[10,22],[18,12],[30,5],[45,2],[60,3],[74,8],[86,17],[94,28],[97,40],[96,48],[91,55],[84,58],[77,59],[69,59],[60,61],[50,63],[40,62],[31,58],[24,52],[20,45],[19,39],[15,36],[11,35]],"SULCUS":[[21,41],[31,44],[43,45],[55,43],[64,39],[69,34]],"TEMPORAL":[[21,41],[31,44],[43,45],[55,43],[64,39],[69,34],[72,43],[71,52],[69,59],[60,61],[50,63],[40,62],[31,58],[24,52],[20,45]],"CBL":[[70,52],[79,50],[88,53],[93,59],[92,66],[85,70],[76,69],[70,63],[68,57]],"FOLIA":[[[72,57],[80,54],[89,57]],[[71,62],[80,58],[90,61]],[[73,66],[81,63],[88,65]],[[77,69],[83,67],[86,68]]],"STEM":[[65,58],[68,64],[68,71],[64,77],[59,81],[54,82],[56,74],[56,66],[54,60],[57,56]],"FOLDS":[[[14,25],[22,18],[31,17],[37,12]],[[32,9],[39,15],[47,13],[54,15]],[[57,8],[63,15],[73,13],[81,17]],[[85,15],[90,21],[94,24],[97,30]],[[12,33],[20,27],[28,30],[35,27]],[[40,23],[48,18],[54,24],[62,21]],[[66,18],[74,14],[82,21],[89,20]],[[91,30],[95,27],[97,33]],[[28,52],[36,56],[46,57],[57,55]],[[61,53],[66,49],[70,44]],[[34,50],[44,51],[54,50],[62,47]],[[32,58],[42,60],[52,60],[60,57]]],"BAND":[[37,49],[43,51],[49,51],[54,49],[53,55],[50,59],[45,61],[40,60],[37,57],[37,53]]};
  // one closed or open spline through points, in the brain's own coordinates
  function brainPath(pts, closed, sx, sy, ox, oy) {
    const P = pts.map(([x, y]) => ({ x: ox + x * sx, y: oy + y * sy }));
    const n = P.length, dist = (a, b) => Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const u = P.map((q, i) => {
      const a = closed ? P[(i - 1 + n) % n] : P[Math.max(i - 1, 0)], b = closed ? P[(i + 1) % n] : P[Math.min(i + 1, n - 1)];
      const dx = b.x - a.x, dy = b.y - a.y, m = Math.hypot(dx, dy) || 1;
      return { x: dx / m, y: dy / m };
    });
    let d = `M${P[0].x.toFixed(1)} ${P[0].y.toFixed(1)}`;
    const last = closed ? n : n - 1;
    for (let i = 0; i < last; i += 1) {
      const j = (i + 1) % n, k = dist(P[i], P[j]) / 3;
      d += `C${(P[i].x + u[i].x * k).toFixed(1)} ${(P[i].y + u[i].y * k).toFixed(1)} ${(P[j].x - u[j].x * k).toFixed(1)} ${(P[j].y - u[j].y * k).toFixed(1)} ${P[j].x.toFixed(1)} ${P[j].y.toFixed(1)}`;
    }
    return d + (closed ? 'Z' : '');
  }
  // the brain drawing: outline with its folds, the lateral sulcus, a soft tint on the temporal lobe, the cerebellum and the brainstem
  function brainGroup(sx, sy, ox, oy, labels) {
    const cream = css('--cream', '#FBE9CF'), coral = css('--coral', '#F28B74'), bg = css('--bg', '#17171B');
    const g = s('g', { class: 'brain' });
    const P = (pts, closed) => brainPath(pts, closed, sx, sy, ox, oy);
    const at = (x, y) => ({ x: ox + x * sx, y: oy + y * sy });
    const line = (d, o, w, fill) => s('path', { d, fill: fill || 'none', stroke: cream, 'stroke-opacity': o, 'stroke-width': w, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
    g.append(line(P(BRAIN.CBL, true), 1, 2.2, bg));
    BRAIN.FOLIA.forEach((f) => g.append(line(P(f, false), 0.5, 1.3)));
    g.append(line(P(BRAIN.STEM, true), 1, 2.2, bg));
    g.append(s('path', { d: P(BRAIN.TEMPORAL, true), fill: coral, 'fill-opacity': 0.09, stroke: 'none' }));
    g.append(line(P(BRAIN.CEREBRUM, true), 1, 2.6));
    BRAIN.FOLDS.forEach((f) => g.append(line(P(f, false), 0.42, 1.8)));
    g.append(line(P(BRAIN.SULCUS, false), 0.95, 3.4));
    const band = s('path', { d: P(BRAIN.BAND, true), fill: coral, 'fill-opacity': 0.5, stroke: coral, 'stroke-width': 2 });
    g.append(band);
    if (labels) {
      const a = at(30, 62), b = at(45, 55);
      g.append(line(`M${(a.x - 40).toFixed(0)} ${(a.y + 70).toFixed(0)} L${(a.x - 26).toFixed(0)} ${(a.y + 44).toFixed(0)} L${a.x.toFixed(0)} ${a.y.toFixed(0)}`, 0.55, 1.4));
      g.append(gfxText(a.x - 40, a.y + 86, labels.lobe, { 'text-anchor': 'middle' }));
      g.append(line(`M${(b.x + 150).toFixed(0)} ${(b.y - 190).toFixed(0)} L${(b.x + 96).toFixed(0)} ${(b.y - 190).toFixed(0)} L${b.x.toFixed(0)} ${b.y.toFixed(0)}`, 0.55, 1.4));
      g.append(gfxText(b.x + 156, b.y - 185, labels.sample));
    }
    return { g, band };
  }
  /* The data scene: six steps in one drawing. The brain, the pathologists' grading, the block of tissue,
     the nuclei, one nucleus opened, and one dot per donor landing on a chart. */
  function dataScene() {
    const cream = css('--cream', '#FBE9CF'), coral = css('--coral', '#F28B74'), peri = css('--peri', '#8F92E6'), muted = css('--muted', '#B2ABA0');
    const svg = s('svg', { class: 'dscene', viewBox: '0 0 520 340', role: 'img' });
    const labels = (data.video || {}).brainLabels || {};
    const B = brainGroup(2.5, 2.5, 96, 24, labels);
    const brain = B.g;
    svg.append(brain);
    // 2: the four pathology levels, as columns that fill with the real number of donors
    const grading = s('g', { opacity: 0 });
    const gr = groupingOf('adnc'), counts = list(gr && gr.order).map((name) => ({ name, n: list(data.donors).filter((d) => String(d.adnc) === String(name)).length }));
    const maxN = Math.max(1, ...counts.map((c) => c.n));
    const colW = 96, colH = 150, gx0 = 72, gy0 = 56;
    const bars = counts.map((c, i) => {
      const x = gx0 + i * colW, full = colH * (c.n / maxN);
      grading.append(s('rect', { x, y: gy0, width: colW - 24, height: colH, fill: 'none', stroke: cream, 'stroke-opacity': 0.3, 'stroke-width': 1.5, 'stroke-dasharray': '2 6' }));
      const bar = s('rect', { x, y: gy0 + colH, width: colW - 24, height: 0, fill: coral, 'fill-opacity': 0.5, stroke: coral, 'stroke-width': 1.5 });
      const num = s('text', { x: x + (colW - 24) / 2, y: gy0 + colH + 26, 'text-anchor': 'middle', fill: cream, 'font-size': 17, 'font-family': css('--dot', 'monospace'), 'font-weight': 700 }, '0');
      grading.append(bar, num, gfxMono(x + (colW - 24) / 2, gy0 + colH + 46, c.name, { 'text-anchor': 'middle', 'font-size': 11 }));
      return { bar, num, c, full, top: gy0 + colH };
    });
    svg.append(grading);
    // the tissue block, the nuclei, the opened nucleus and the chart
    const block = s('g', { opacity: 0 });
    block.append(s('rect', { x: -26, y: -22, width: 52, height: 44, rx: 8, fill: peri, 'fill-opacity': 0.5, stroke: cream, 'stroke-width': 2, 'vector-effect': 'non-scaling-stroke' }));
    svg.append(block);
    const rnd = seeded(5), cells = list(data.cellTypes), N = 26, dots = [];
    for (let i = 0; i < N; i += 1) {
      const c = cells.length ? colourOf(cells[i % cells.length]) : peri;
      const el = s('circle', { cx: 0, cy: 0, r: 1, fill: c, opacity: 0 });
      let p3; do { p3 = { x: 70 + rnd() * 380, y: 60 + rnd() * 220 }; } while (i > 0 && Math.hypot(p3.x - 260, p3.y - 170) < 76);
      dots.push({ el, home: { x: (rnd() - 0.5) * 38, y: (rnd() - 0.5) * 32 }, p3: i === 0 ? { x: 150, y: 130 } : p3 });
      svg.append(el);
    }
    const hero = dots[0].el;
    hero.setAttribute('stroke', cream); hero.setAttribute('stroke-width', 1.6); hero.setAttribute('vector-effect', 'non-scaling-stroke'); hero.setAttribute('stroke-opacity', 0);
    const strands = s('g', { transform: 'translate(260 170)', opacity: 0 });
    const strandPaths = [];
    for (let i = 0; i < 7; i += 1) {
      const a = (i / 7) * Math.PI * 2 - Math.PI / 2, r0 = 24 + (i % 2) * 11, x = Math.cos(a) * r0, y = Math.sin(a) * r0;
      const p = s('path', { d: `M${x - 11} ${y - 4} q6 -9 11 0 t11 0 t9 -2`, fill: 'none', stroke: cream, 'stroke-width': 3, 'stroke-linecap': 'round', transform: `rotate(${(a * 180 / Math.PI) + 90} ${x} ${y})` });
      strands.append(p); strandPaths.push(p);
    }
    svg.append(strands);
    const chart = s('g', { opacity: 0 });
    const cx0 = 150, cy0 = 44, cw = 300, ch = 230;
    chart.append(s('line', { x1: cx0, y1: cy0, x2: cx0, y2: cy0 + ch, stroke: cream, 'stroke-opacity': 0.7, 'stroke-width': 2 }), s('line', { x1: cx0, y1: cy0 + ch, x2: cx0 + cw, y2: cy0 + ch, stroke: cream, 'stroke-opacity': 0.7, 'stroke-width': 2 }));
    [0, 1, 2, 3].forEach((k) => { chart.append(s('rect', { x: cx0 + 24 + k * 68, y: cy0 + 10, width: 44, height: ch - 10, rx: 3, fill: 'none', stroke: cream, 'stroke-opacity': 0.25, 'stroke-width': 1.5, 'stroke-dasharray': '1 5' })); chart.append(gfxMono(cx0 + 46 + k * 68, cy0 + ch + 20, counts[k] ? counts[k].name : '', { 'text-anchor': 'middle', 'font-size': 10 })); });
    svg.append(chart);

    const tf = (x, y, k) => `translate(${x}px, ${y}px) scale(${k})`;
    const ease = 'cubic-bezier(.2,.8,.2,1)';
    const put = (el, st, animate) => {
      el.style.transition = animate ? `transform ${st.d || 900}ms ${ease} ${st.delay || 0}ms, opacity ${st.od || 500}ms ease ${st.odelay != null ? st.odelay : (st.delay || 0)}ms` : 'none';
      if (st.x != null) el.style.transform = tf(st.x, st.y, st.k);
      el.style.opacity = st.o;
    };
    let token = 0;
    function set(step, animate) {
      const t = ++token, A = animate && !still();
      brain.style.transition = A ? 'opacity 700ms ease' : 'none';
      brain.style.opacity = [1, 0.12, 1, 0.12, 0.08, 0][step];
      B.band.style.transition = A ? 'opacity 500ms ease' : 'none';
      B.band.style.opacity = step === 0 || step === 2 ? 1 : 0;
      grading.style.transition = A ? 'opacity 600ms ease' : 'none';
      grading.style.opacity = step === 1 ? 1 : 0;
      bars.forEach((b, i) => {
        const on = step === 1;
        b.bar.style.transition = A ? `height 900ms ${ease} ${i * 160}ms, y 900ms ${ease} ${i * 160}ms` : 'none';
        b.bar.setAttribute('height', on ? b.full : 0); b.bar.setAttribute('y', on ? b.top - b.full : b.top);
        if (!on) { b.num.textContent = '0'; return; }
        if (!A) { b.num.textContent = String(b.c.n); return; }
        const t0 = performance.now() + i * 160, run = (now) => { if (token !== t) return; const k = Math.max(0, Math.min(1, (now - t0) / 900)); b.num.textContent = String(Math.round(b.c.n * easeIO(k))); if (k < 1) requestAnimationFrame(run); };
        requestAnimationFrame(run);
      });
      // the block lifts out of the temporal lobe, then breaks into nuclei
      const bandBox = B.band.getBBox ? B.band.getBBox() : { x: 190, y: 160, width: 30, height: 30 };
      const bx = bandBox.x + bandBox.width / 2, by = bandBox.y + bandBox.height / 2;
      put(block, step < 2 ? { x: bx, y: by, k: 0.25, o: 0 } : step === 2 ? { x: 150, y: 170, k: 2.1, o: 1, delay: 0, odelay: 0, od: 300 } : { x: 150, y: 170, k: 2.1, o: 0, od: 500 }, A);
      if (step === 2 && A) block.style.transition = `transform 1100ms ${ease} 350ms, opacity 300ms ease 0ms`;
      dots.forEach((d, i) => {
        const el = d.el, inBlock = { x: 150 + d.home.x * 2.1, y: 170 + d.home.y * 2.1, k: 2.8, o: 0.9 };
        if (step < 2) put(el, { x: bx, y: by, k: 0.1, o: 0 }, A);
        else if (step === 2) put(el, Object.assign({ delay: 350, od: 400, odelay: 350, d: 1100 }, inBlock), A);
        else if (step === 3) put(el, { x: d.p3.x, y: d.p3.y, k: i === 0 ? 7 : 6, o: 1, d: 1100, delay: i * 26, od: 500 }, A);
        else if (step === 4) put(el, i === 0 ? { x: 260, y: 170, k: 58, o: 1, d: 900 } : { x: d.p3.x, y: d.p3.y, k: 4, o: 0.3, d: 700 }, A);
        else put(el, i === 0 ? { x: 260, y: 90, k: 9, o: 1, d: 800 } : { x: 260, y: 90, k: 9, o: 0, d: 800, delay: i * 12, odelay: 520, od: 300 }, A);
      });
      hero.style.transition = A ? 'fill-opacity 600ms ease, stroke-opacity 600ms ease, fill 500ms ease' : 'none';
      hero.setAttribute('fill-opacity', step === 4 ? 0.14 : 1);
      hero.style.strokeOpacity = step === 4 ? 0.9 : 0;
      hero.style.fill = step === 5 ? coral : (cells.length ? colourOf(cells[0]) : peri);
      strands.style.transition = A ? 'opacity 400ms ease' : 'none';
      strands.style.opacity = step === 4 ? 1 : 0;
      strandPaths.forEach((p, i) => {
        const L = p.getTotalLength ? p.getTotalLength() : 40;
        p.style.strokeDasharray = L;
        p.style.transition = A ? `stroke-dashoffset 500ms ease ${600 + i * 130}ms, stroke 300ms ease ${1500 + i * 260}ms` : 'none';
        p.style.strokeDashoffset = step === 4 ? 0 : L;
        p.style.stroke = step === 4 ? coral : cream;
      });
      chart.style.transition = A ? 'opacity 700ms ease 450ms' : 'none';
      chart.style.opacity = step === 5 ? 1 : 0;
      if (step === 5) {
        const drop = { x: 218, y: 180, k: 9, o: 1, d: 750, ease: 'cubic-bezier(.3,1.6,.5,1)' };
        if (A) setTimeout(() => { if (token === t) put(hero, drop, true); }, 900); else put(hero, drop, false);
      }
    }
    set(0, false);
    return { svg, set };
  }
  function secVideo(def, n) {
    const v = data.video || {};
    const steps = list(data.dataSteps);
    const last = steps.length - 1;
    let step = 0;
    const scene = dataScene();
    const caption = h('p', { class: 'dcap', 'aria-live': 'polite' });
    const stepNote = h('span', { class: 'sr' });
    const dots = h('ol', { class: 'ddots', 'aria-hidden': 'true' }, steps.map(() => h('li')));
    const foot = h('p', { class: 'soft dfoot' }, fillNodes(v.footnote));
    const goLab = () => go($('lab') ? 'lab' : nextId(def));
    const next = pill(v.nextLabel, () => { if (step < last) { step += 1; render(true); } else goLab(); }, { 'data-k': 'next' });
    function render(animate) {
      scene.set(step, animate);
      scene.svg.setAttribute('aria-label', (steps[step] || {}).alt || '');
      richScreen();
      caption.replaceChildren(...richNodes((steps[step] || {}).caption || ''));
      stepNote.textContent = fill(v.stepLabel, { n: step + 1, total: steps.length });
      [...dots.children].forEach((li, i) => { li.classList.toggle('on', i <= step); li.classList.toggle('cur', i === step); });
      foot.hidden = step !== last;
      next.textContent = step === last ? v.finalLabel : v.nextLabel;
    }
    render(false);

    // the film: decoration only. Muted, looping, no controls but a small pause button. If the file is missing the panel simply is not there.
    const video = h('video', { muted: true, loop: true, playsinline: true, preload: 'metadata', tabindex: '-1' });
    video.muted = true;
    const pauseBtn = h('button', { type: 'button', class: 'round vpause', 'data-k': 'pause' });
    const panel = h('div', { class: 'vpanel', hidden: true }, h('div', { class: 'vframe', 'aria-hidden': 'true' }, video), pauseBtn);
    let userPaused = false;
    const setPause = () => { const playing = !video.paused; pauseBtn.replaceChildren(icon(playing ? 'pause' : 'play')); pauseBtn.setAttribute('aria-label', (playing ? v.pauseLabel : v.playLabel) || ''); };
    const tryPlay = () => { if (still() || userPaused) return; const p = video.play(); if (p && p.catch) p.catch(() => {}); };
    video.addEventListener('play', setPause); video.addEventListener('pause', setPause);
    pauseBtn.addEventListener('click', () => { if (video.paused) { userPaused = false; const p = video.play(); if (p && p.catch) p.catch(() => {}); } else { userPaused = true; video.pause(); } });
    setPause();
    const grid = h('div', { class: 'dgrid nofilm' });
    const missing = () => { panel.hidden = true; grid.classList.add('nofilm'); checkIssues.add(fill(ui('checkVideoMissing'), { src: v.src })); if (checkMode) markPlaceholders(); };
    if (isText(v.src)) {
      fetch(v.src, { method: 'HEAD', cache: 'no-store' }).then((res) => {
        if (!res.ok) { missing(); return; }
        if (isText(v.poster)) video.setAttribute('poster', v.poster);
        video.setAttribute('src', v.src);
        panel.hidden = false; grid.classList.remove('nofilm');
        if ('IntersectionObserver' in window) new IntersectionObserver((es) => es.forEach((e) => { if (e.intersectionRatio >= 0.4) tryPlay(); else if (!video.paused) video.pause(); }), { threshold: [0, 0.4, 1] }).observe(panel);
      }, missing);
    }
    api.video = { el: video };

    const explainer = h('div', { class: 'dexplain' },
      scene.svg, caption, stepNote, foot,
      h('div', { class: 'dbar' }, dots, next));
    return sectionEl(def, 'datasec', head(n, def, v.heading, null), (grid.append(explainer, panel), grid), null);
  }

  /* 002 · what do you already know: one statement at a time, three answers, then the score and a plain reason for each */
  function secPoll(def, n) {
    const poll = data.poll;
    const items = list(poll.items);
    const keys = ['true', 'false', 'dk'];
    const names = poll.options || {};
    const endpoint = isUrl((data.config || {}).pollEndpoint) ? data.config.pollEndpoint : null;
    const P = state.poll;
    const box = h('div', { class: 'pollbox' });
    let timer = 0;
    const answered = () => items.filter((i) => P.answers[i.id]).length;
    const syncRetake = () => { const el = $('retake'); if (el) el.hidden = !P.submitted; };
    const paint = (focus) => keepScroll(box, () => { box.replaceChildren(...view().flat(Infinity).filter(Boolean)); focusIn(box, focus); });
    // choosing an answer shows it at once, then moves on after 400ms (after the last statement: to the end screen)
    const choose = (k) => {
      if (P.phase !== 'ask') return;
      clearTimeout(timer);
      P.answers[items[P.index].id] = k;
      paint('c-' + k);
      timer = setTimeout(() => {
        if (P.index < items.length - 1) { P.index += 1; paint('c-true'); }
        else { P.phase = 'end'; paint('submit'); }
      }, 400);
    };
    const askPanel = () => {
      const it = items[P.index];
      const mine = P.answers[it.id];
      return panel(null, 'pollpanel', [
        monoLabel(fill(poll.ofLabel, { n: P.index + 1, total: items.length }), 'p'),
        h('p', { class: 'stmt', id: 'stmt' }, `“${it.statement}”`),
        h('div', { class: 'opts', role: 'group', 'aria-labelledby': 'stmt' }, keys.map((k) => h('button', { type: 'button', class: 'opt', 'aria-pressed': mine === k ? 'true' : 'false', 'data-k': 'c-' + k, onclick: () => choose(k) }, names[k] || k))),
        P.index > 0 ? link(poll.backLabel, () => { clearTimeout(timer); P.index -= 1; paint('c-true'); }) : null]);
    };
    const submit = (ev) => {
      ev.preventDefault();
      const score = items.filter((i) => P.answers[i.id] === i.correct).length;
      P.submitted = { at: new Date().toISOString(), classCode: P.classCode.trim().slice(0, 24), answers: Object.assign({}, P.answers), score };
      P.phase = 'result';
      store.set('poll', P.submitted);
      if (endpoint) { try { fetch(endpoint, { method: 'POST', mode: 'no-cors', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(P.submitted) }).catch(() => {}); } catch (e) { /* offline: the result is still shown */ } }
      syncRetake();
      paint('result');
      if (hooks.pivot) hooks.pivot();
    };
    // after statement six: one big pill. The class code stays out of sight until asked for.
    const endPanel = () => h('form', { class: 'card pollpanel pollend', novalidate: true, onsubmit: submit },
      h('button', { type: 'submit', class: 'pill block', 'data-k': 'submit' }, poll.submitLabel || ''),
      !P.codeOpen && isText(poll.classCodeLink) ? link(poll.classCodeLink, () => { P.codeOpen = true; paint('code'); }, { class: 'link quiet', 'data-k': 'codelink' }) : null,
      P.codeOpen && h('div', { class: 'field' },
        h('label', { for: 'classcode', class: 'label', text: poll.classCodeLabel || '' }),
        h('input', { id: 'classcode', 'data-k': 'code', type: 'text', maxlength: '24', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', value: P.classCode, 'aria-describedby': isText(poll.classCodeHint) ? 'classcode-hint' : null, oninput: (ev) => { P.classCode = ev.target.value; } }),
        isText(poll.classCodeHint) && h('p', { id: 'classcode-hint', class: 'soft', text: poll.classCodeHint })),
      endpoint ? para(poll.privacyShared, 'soft') : null,
      link(poll.backLabel, () => { P.phase = 'ask'; P.index = items.length - 1; paint('c-true'); }, { 'data-k': 'back' }));
    const resultView = () => {
      const done = P.submitted;
      return [
        h('div', { class: 'stat score', tabindex: '-1', 'data-k': 'result' }, h('p', { class: 'num' }, fill(poll.scoreText, { score: done.score, total: items.length }))),
        panel(null, 'pollresult', [h('ol', { class: 'whyrows' }, items.map((item) => {
          const mine = done.answers[item.id];
          const unsure = !mine || mine === 'dk';
          const right = mine === item.correct;
          const verdict = unsure ? names.dk : right ? poll.rightLabel : poll.wrongLabel;
          return h('li', {},
            h('span', { class: 'mark ' + (unsure ? 'na' : right ? 'yes' : 'no'), role: 'img', 'aria-label': verdict || '' }, unsure ? '–' : right ? '✓' : '✗'),
            h('div', { class: 'whybody' },
              h('p', { class: 'wstmt' }, `“${item.statement}”`),
              h('p', { class: 'label' }, `${poll.correctAnswer || ''}: ${names[item.correct] || item.correct}`),
              isText(item.why) && h('p', { class: 'soft' }, item.why)));
        }))]),
        h('div', { class: 'actions' }, nextPill(def, poll.resultCta))];
    };
    function view() {
      if (P.phase === 'result' && P.submitted) return resultView();
      if (P.phase === 'end' && answered() === items.length) return [endPanel()];
      P.phase = 'ask';
      return [askPanel()];
    }
    // "Take the poll again" lives in the footer
    hooks.retake = () => {
      clearTimeout(timer); store.del('poll');
      P.submitted = null; P.answers = {}; P.classCode = ''; P.index = 0; P.phase = 'ask'; P.codeOpen = false;
      syncRetake(); paint(null); if (hooks.pivot) hooks.pivot(); go('poll');
    };
    paint(null);
    syncRetake();
    api.poll = {
      key(ev) {
        if (P.phase !== 'ask') return false;
        const k = { 1: 'true', 2: 'false', 3: 'dk' }[ev.key];
        if (k) { choose(k); return true; }
        return false;
      },
    };
    return sectionEl(def, 'poll', head(n, def, poll.heading || (data.hero || {}).question, poll.framing), box, null);
  }

  /* 003 · what dementia is: four full-height screens, one thread down the left, a knot to unravel on three of them.
     Each screen: a headline, a two-line body, one hand-drawn graphic and one Next pill. A graphic plays once when its screen is 60% in view, then stays still. */
  const lerp = (a, b, t) => a + (b - a) * t;
  const easeIO = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const hexMix = (a, b, t) => '#' + [1, 3, 5].map((i) => Math.round(lerp(parseInt(a.slice(i, i + 2), 16), parseInt(b.slice(i, i + 2), 16), t)).toString(16).padStart(2, '0')).join('');
  // a smooth curve through points: cubic segments whose handles share one direction at every join
  function smoothPath(p, startDir) {
    const n = p.length, dist = (a, b) => Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const unit = (a, b) => ({ x: (b.x - a.x) / dist(a, b), y: (b.y - a.y) / dist(a, b) });
    const dir = p.map((q, i) => {
      if (i === 0) return startDir;
      if (i === n - 1) return unit(p[i - 1], q);
      const a = unit(p[i - 1], q), b = unit(q, p[i + 1]), u = { x: a.x + b.x, y: a.y + b.y }, m = Math.hypot(u.x, u.y) || 1;
      return { x: u.x / m, y: u.y / m };
    });
    let d = `M${p[0].x.toFixed(2)} ${p[0].y.toFixed(2)}`;
    for (let i = 0; i < n - 1; i += 1) {
      const k = dist(p[i], p[i + 1]) / 3;
      d += `C${(p[i].x + dir[i].x * k).toFixed(2)} ${(p[i].y + dir[i].y * k).toFixed(2)} ${(p[i + 1].x - dir[i + 1].x * k).toFixed(2)} ${(p[i + 1].y - dir[i + 1].y * k).toFixed(2)} ${p[i + 1].x.toFixed(2)} ${p[i + 1].y.toFixed(2)}`;
    }
    return d;
  }
  // a seeded scatter, so every visit draws the same dots
  const seeded = (seed) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const settle = (el, ms) => { el.style.transition = `transform ${ms}ms cubic-bezier(.2,.8,.2,1), opacity ${ms}ms ease`; };

  // each graphic returns { el, play(), final() }: play() runs once, final() shows the finished picture straight away
  /* ---------- Part 2 drawings (round 2, part B). Every shape that appears carries a visible label. ---------- */
  const gfxSvg = (it, vb) => s('svg', { class: 'gfx', viewBox: vb, preserveAspectRatio: 'xMidYMid meet', role: 'img', 'aria-label': it.alt || '' });
  const gfxText = (x, y, str, o) => s('text', Object.assign({ x, y, fill: css('--cream', '#FBE9CF'), 'font-size': 15, 'font-family': css('--sans', 'sans-serif') }, o || {}), str);
  const gfxMono = (x, y, str, o) => s('text', Object.assign({ x, y, fill: css('--muted', '#B2ABA0'), 'font-size': 12, 'letter-spacing': 1.2, 'font-family': css('--mono', 'monospace') }, o || {}), String(str).toUpperCase());

  /* Screen 1: one ring labelled outside, four labelled discs inside; tapping a disc shows its line under the ring. */
  function gfxSymptoms(it) {
    const g0 = it.graphic || {}, cream = css('--cream', '#FBE9CF'), coral = css('--coral', '#F28B74');
    const svg = gfxSvg(it, '0 0 640 520');
    const CX = 330, CY = 290, R = 196;
    // the ring's label sits outside, top left, joined by a short leader line
    svg.append(s('path', { d: `M150 96 L150 118 L${CX - R * 0.78} ${CY - R * 0.74}`, fill: 'none', stroke: cream, 'stroke-opacity': 0.6, 'stroke-width': 1.5 }));
    svg.append(gfxText(150, 86, g0.ringLabel, { 'font-size': 16, 'font-weight': 600 }));
    svg.append(s('circle', { cx: CX, cy: CY, r: R, fill: 'none', stroke: cream, 'stroke-opacity': 0.55, 'stroke-width': 2 }));
    const strip = h('p', { class: 'discline', 'aria-live': 'polite' });
    const at = [{ x: CX - 66, y: CY + 8, r: 96, big: true }, { x: CX + 96, y: CY - 92, r: 52 }, { x: CX + 112, y: CY + 56, r: 46 }, { x: CX - 6, y: CY + 134, r: 40 }];
    const discs = list(g0.discs).slice(0, 4).map((d, i) => {
      const p = at[i] || at[3];
      const grp = s('g', { class: 'disc', tabindex: '0', role: 'button', 'aria-label': `${d.name}. ${d.line}` });
      grp.append(s('circle', { cx: p.x, cy: p.y, r: p.r, fill: p.big ? coral : cream, 'fill-opacity': p.big ? 0.42 : 0.1, stroke: p.big ? coral : cream, 'stroke-opacity': p.big ? 1 : 0.5, 'stroke-width': 2 }));
      // the name goes inside the disc if it fits, otherwise on a short leader beside it
      const words = String(d.name).split(' ');
      if (p.r >= 60) {
        const t = s('text', { x: p.x, y: p.y - (words.length - 1) * 9 + 5, 'text-anchor': 'middle', fill: cream, 'font-size': 16, 'font-weight': 600, 'font-family': css('--sans', 'sans-serif') });
        words.forEach((w, k) => t.append(s('tspan', { x: p.x, dy: k ? 19 : 0 }, w)));
        grp.append(t);
      } else {
        const right = p.x >= CX, lx = right ? p.x + p.r + 10 : p.x - p.r - 10;
        const t = s('text', { x: lx, y: p.y - (words.length - 1) * 8 + 4, 'text-anchor': right ? 'start' : 'end', fill: cream, 'font-size': 14, 'font-family': css('--sans', 'sans-serif') });
        words.forEach((w, k) => t.append(s('tspan', { x: lx, dy: k ? 17 : 0 }, w)));
        grp.append(t);
      }
      const pick = () => { discs.forEach((x) => x.grp.classList.toggle('on', x.grp === grp)); strip.replaceChildren(h('strong', { text: d.name + ': ' }), d.line); };
      grp.addEventListener('click', pick);
      grp.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); pick(); } });
      svg.append(grp);
      return { grp, d };
    });
    svg.append(gfxMono(CX, CY + R + 30, g0.note, { 'text-anchor': 'middle' }));
    const wrap = h('div', { class: 'gstack' }, svg, strip);
    const anim = discs.map(({ grp }) => grp);
    const set = (on, ms) => anim.forEach((e, i) => { e.style.transformBox = 'fill-box'; e.style.transformOrigin = 'center'; e.style.transition = ms ? `transform 600ms cubic-bezier(.2,.8,.2,1) ${i * 110}ms, opacity 400ms ease ${i * 110}ms` : 'none'; e.style.transform = on ? 'none' : 'scale(0.4)'; e.style.opacity = on ? 1 : 0; });
    set(false, 0);
    return { el: wrap, play: () => requestAnimationFrame(() => requestAnimationFrame(() => set(true, 1))), final: () => set(true, 0) };
  }

  /* Screen 2: a network of neurons; the four-segment control is the four pathology levels every chart in the lab uses. */
  function gfxCellsDisease(it) {
    const g0 = it.graphic || {}, cream = css('--cream', '#FBE9CF'), peri = css('--peri', '#8F92E6'), coral = css('--coral', '#F28B74');
    const svg = gfxSvg(it, '0 0 640 430');
    const rnd = seeded(31);
    const N = 14, nodes = [];
    for (let i = 0; i < N; i += 1) {
      const col = i % 5, row = Math.floor(i / 5);
      nodes.push({ x: 70 + col * 125 + (rnd() - 0.5) * 48, y: 70 + row * 140 + (rnd() - 0.5) * 48 });
    }
    const links = [];
    nodes.forEach((a, i) => nodes.forEach((b, j) => {
      if (j <= i) return;
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (d < 185) links.push({ a, b, el: s('line', { x1: a.x, y1: a.y, x2: b.x, y2: b.y, stroke: peri, 'stroke-opacity': 0.75, 'stroke-width': 2 }), r: rnd() });
    }));
    links.forEach((l) => svg.append(l.el));
    const cells = nodes.map((p, i) => { const c = s('circle', { cx: p.x, cy: p.y, r: 13, fill: peri, 'fill-opacity': 0.45, stroke: peri, 'stroke-width': 2.5 }); c._r = rnd(); svg.append(c); return c; });
    // immune cells drift toward the damage as the level rises
    const immune = [0, 1, 2, 3].map((k) => {
      const g = s('g', { opacity: 0 });
      [0, 1, 2, 3, 4].forEach((a) => { const th = a * 1.257; g.append(s('line', { x1: 0, y1: 0, x2: 17 * Math.cos(th), y2: 17 * Math.sin(th), stroke: coral, 'stroke-width': 2, 'stroke-linecap': 'round' })); });
      g.append(s('circle', { cx: 0, cy: 0, r: 6, fill: coral }));
      svg.append(g); return g;
    });
    // a legend, so neither shape is unlabelled
    const leg = s('g');
    leg.append(s('line', { x1: 16, y1: 414, x2: 40, y2: 414, stroke: peri, 'stroke-width': 2.5 }), s('circle', { cx: 28, cy: 414, r: 7, fill: peri, 'fill-opacity': 0.45, stroke: peri, 'stroke-width': 2 }), gfxMono(50, 419, 'Neurons', {}));
    leg.append(s('circle', { cx: 186, cy: 414, r: 5, fill: coral }), gfxMono(200, 419, 'Immune cells', {}));
    svg.append(leg);
    let lv = 0;
    const paint = (animate) => {
      const f = lv / 3;
      links.forEach((l) => { l.el.style.transition = animate ? 'stroke-opacity 600ms ease' : 'none'; l.el.setAttribute('stroke-opacity', (l.r < f * 0.8 ? 0.06 : 0.75)); });
      cells.forEach((c) => { c.style.transition = animate ? 'opacity 600ms ease' : 'none'; c.style.opacity = c._r < f * 0.55 ? 0.28 : 1; });
      immune.forEach((g, k) => {
        const p = nodes[(k * 4 + 2) % nodes.length], sx = p.x + (k % 2 ? 150 : -150), sy = p.y + (k < 2 ? -130 : 130);
        const on = k < Math.round(f * 4);
        g.style.transition = animate ? 'transform 700ms cubic-bezier(.2,.8,.2,1), opacity 500ms ease' : 'none';
        g.style.transform = `translate(${on ? p.x + 26 : sx}px, ${on ? p.y + 20 : sy}px)`;
        g.style.opacity = on ? 1 : 0;
      });
    };
    const seg = segmented({ name: 'lvl', label: null, aria: (data.groupings.find((x) => x.id === 'adnc') || {}).plainLabel, value: list(g0.levels)[0], options: list(g0.levels).map((x) => ({ id: x, label: x })), onChange: (id) => { lv = list(g0.levels).indexOf(id); paint(true); } });
    paint(false);
    return { el: svg, ctrl: seg.el, note: g0.note, play: () => { lv = 0; seg.set(list(g0.levels)[0]); paint(false); }, final: () => paint(false) };
  }

  /* Screen 3: four labelled groups, each in its chart colour and drawn with its own shape; tapping one shows its job. */
  function gfxCellGroups(it) {
    const g0 = it.graphic || {}, cream = css('--cream', '#FBE9CF');
    const svg = gfxSvg(it, '0 0 640 500');
    const strip = h('p', { class: 'discline', 'aria-live': 'polite' });
    const at = [[164, 118], [476, 118], [164, 330], [476, 330]];
    const groups = list(g0.groups).slice(0, 4).map((gr, i) => {
      const [cx, cy] = at[i], col = colourOf(cellOf(gr.cellType));
      const g = s('g', { class: 'cgroup', tabindex: '0', role: 'button', 'aria-label': `${gr.plain}, ${gr.sci}. ${gr.job}` });
      const hit = s('rect', { x: cx - 150, y: cy - 96, width: 300, height: 196, fill: 'transparent' });
      const body = s('g');
      const soma = (x, y, r) => s('circle', { cx: x, cy: y, r, fill: col, 'fill-opacity': 0.5, stroke: col, 'stroke-width': 2.5 });
      const line = (d, w) => s('path', { d, fill: 'none', stroke: col, 'stroke-width': w || 2.5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
      if (gr.cellType === 'l2-3-it') {           // excitatory: long links
        [[-96, -34], [-96, 28]].forEach(([dx, dy]) => { body.append(line(`M${cx + dx} ${cy + dy} C${cx - 20} ${cy + dy - 18} ${cx + 30} ${cy + dy + 18} ${cx + 98} ${cy + dy}`)); });
        body.append(soma(cx - 96, cy - 34, 13), soma(cx - 96, cy + 28, 13), soma(cx + 98, cy - 34, 10), soma(cx + 98, cy + 28, 10));
      } else if (gr.cellType === 'sst') {        // inhibitory: short links ending in a blunt bar
        [[-58, -30], [-58, 34], [62, 2]].forEach(([dx, dy]) => { body.append(line(`M${cx} ${cy} L${cx + dx * 0.72} ${cy + dy * 0.72}`), line(`M${cx + dx * 0.72 - dy * 0.14} ${cy + dy * 0.72 + dx * 0.14} L${cx + dx * 0.72 + dy * 0.14} ${cy + dy * 0.72 - dx * 0.14}`, 4)); });
        body.append(soma(cx, cy, 16));
      } else if (gr.cellType === 'microglia-pvm') {   // immune: branching
        [0, 1, 2, 3, 4, 5].forEach((k) => { const a = k * 1.047 + 0.3, x = cx + 74 * Math.cos(a), y = cy + 56 * Math.sin(a); body.append(line(`M${cx} ${cy} Q${cx + 40 * Math.cos(a)} ${cy + 24 * Math.sin(a) - 12} ${x} ${y} M${x} ${y} l${12 * Math.cos(a - 0.7)} ${12 * Math.sin(a - 0.7)} M${x} ${y} l${12 * Math.cos(a + 0.7)} ${12 * Math.sin(a + 0.7)}`, 2.2)); });
        body.append(soma(cx, cy, 13));
      } else {                                    // support: one wraps a fibre, one is star-shaped
        body.append(line(`M${cx - 110} ${cy + 36} L${cx + 110} ${cy + 36}`, 3));
        [-46, 10, 66].forEach((dx) => body.append(s('ellipse', { cx: cx + dx, cy: cy + 36, rx: 20, ry: 11, fill: col, 'fill-opacity': 0.45, stroke: col, 'stroke-width': 2.5 })));
        [0, 1, 2, 3, 4, 5, 6, 7].forEach((k) => { const a = k * 0.785; body.append(line(`M${cx - 30} ${cy - 34} l${34 * Math.cos(a)} ${26 * Math.sin(a)}`, 2.2)); });
        body.append(soma(cx - 30, cy - 34, 11));
      }
      const t1 = gfxText(cx, cy + 74, gr.plain, { 'text-anchor': 'middle', 'font-size': 16, 'font-weight': 600 });
      const t2 = gfxMono(cx, cy + 93, gr.sci, { 'text-anchor': 'middle', 'font-size': 11 });
      g.append(hit, body, t1, t2);
      const pick = () => { groups.forEach((x) => x.g.classList.toggle('on', x.g === g)); strip.replaceChildren(h('strong', { text: gr.plain + ': ' }), gr.job); };
      g.addEventListener('click', pick);
      g.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); pick(); } });
      svg.append(g);
      return { g, body };
    });
    const set = (on, ms) => groups.forEach(({ g }, i) => { g.style.transformBox = 'fill-box'; g.style.transformOrigin = 'center'; g.style.transition = ms ? `transform 650ms cubic-bezier(.2,.8,.2,1) ${i * 130}ms, opacity 450ms ease ${i * 130}ms` : 'none'; g.style.transform = on ? 'none' : 'scale(0.5)'; g.style.opacity = on ? 1 : 0; });
    set(false, 0);
    return { el: h('div', { class: 'gstack' }, svg, strip), play: () => requestAnimationFrame(() => requestAnimationFrame(() => set(true, 1))), final: () => set(true, 0) };
  }

  /* Screen 4: the same cells blurred into one average, or separated into their types. The control switches between the two. */
  function gfxOneAtATime(it) {
    const g0 = it.graphic || {}, grey = css('--muted', '#B2ABA0'), cream = css('--cream', '#FBE9CF');
    const svg = gfxSvg(it, '0 0 640 420');
    const defs = s('defs'), filt = s('filter', { id: 'smudge2', x: '-40%', y: '-40%', width: '180%', height: '180%' });
    const blur = s('feGaussianBlur', { stdDeviation: 0 }); filt.append(blur); defs.append(filt); svg.append(defs);
    const field = s('g', { filter: 'url(#smudge2)' });
    const rnd = seeded(23);
    const cells = list(data.cellTypes).slice(0, 4);
    const centres = [[160, 128], [470, 128], [160, 300], [470, 300]];
    const clusters = cells.map((c, i) => {
      const g = s('g'), colour = colourOf(c), dots = [];
      for (let k = 0; k < 20; k += 1) { const a = rnd() * Math.PI * 2, rr = 52 * Math.sqrt(rnd()); const d = s('circle', { cx: centres[i][0] + rr * Math.cos(a), cy: centres[i][1] + rr * Math.sin(a), r: 6, fill: colour, 'fill-opacity': 0.92 }); dots.push(d); g.append(d); }
      field.append(g);
      return { g, dots, colour, cx: centres[i][0], cy: centres[i][1], label: gfxText(centres[i][0], centres[i][1] + 76, label(c), { 'text-anchor': 'middle', 'font-size': 13 }) };
    });
    svg.append(field);
    const labs = s('g'); clusters.forEach((k) => labs.append(k.label)); svg.append(labs);
    const cap = gfxText(320, 400, '', { 'text-anchor': 'middle', 'font-size': 15, 'font-weight': 600 });
    svg.append(cap);
    const frame = (m) => {    // m: 0 = four clear types, 1 = one grey average
      blur.setAttribute('stdDeviation', (m * 10).toFixed(2));
      clusters.forEach((k) => {
        k.g.setAttribute('transform', `translate(${lerp(0, 315 - k.cx, m).toFixed(1)} ${lerp(0, 214 - k.cy, m).toFixed(1)})`);
        const col = hexMix(k.colour.length === 7 ? k.colour : '#FBE9CF', grey, m);
        k.dots.forEach((d) => d.setAttribute('fill', col));
        k.label.style.opacity = 1 - m;
      });
      cap.textContent = m > 0.5 ? list(g0.labels)[0] : list(g0.labels)[1];
      cap.style.opacity = Math.abs(m - 0.5) * 2;
    };
    let cur = 1, raf = 0;
    const to = (target, ms) => {
      cancelAnimationFrame(raf);
      if (still() || !ms) { cur = target; frame(cur); return; }
      const from = cur, t0 = performance.now();
      const step = (now) => { const t = Math.min(1, (now - t0) / ms); cur = lerp(from, target, easeIO(t)); frame(cur); if (t < 1) raf = requestAnimationFrame(step); };
      raf = requestAnimationFrame(step);
    };
    const seg = segmented({ name: 'view', label: null, aria: list(g0.labels).join(' / '), value: list(g0.controls)[0], options: list(g0.controls).map((x, i) => ({ id: String(i), label: x })), onChange: (id) => to(id === '0' ? 1 : 0, 900) });
    frame(1);
    return { el: svg, ctrl: seg.el, play: () => { cur = 1; frame(1); setTimeout(() => to(0, 1200), 900); }, final: () => { cur = 0; frame(0); seg.set('1'); } };
  }

  function neuronScene(alt, opts) {
    const o = opts || { plaque: true, tangle: true };
    const svg = s('svg', { class: 'gfx', viewBox: '0 0 400 300', role: alt ? 'img' : null, 'aria-label': alt || null, 'aria-hidden': alt ? null : 'true' });
    const lilac = css('--lilac', '#C9C2F2'), peri = css('--peri', '#8F92E6'), coral = css('--coral', '#F28B74'), rose = css('--rose', '#E9A3A0'), cream = css('--cream', '#FBE9CF');
    const branch = (d) => s('path', { d, fill: 'none', stroke: peri, 'stroke-width': 3, 'stroke-linecap': 'round', opacity: 0.8 });
    const left = s('g'), right = s('g');
    left.append(branch('M92 140 C130 110 150 100 178 112'), branch('M96 150 C132 150 152 150 182 150'), branch('M92 162 C126 190 150 200 178 190'), branch('M70 128 C50 100 40 84 28 70'), branch('M70 172 C50 200 40 216 28 232'),
      s('circle', { cx: 80, cy: 150, r: 28, fill: peri, 'fill-opacity': 0.35, stroke: peri, 'stroke-width': 3 }));
    right.append(branch('M308 140 C270 110 250 100 222 112'), branch('M304 150 C268 150 248 150 218 150'), branch('M308 162 C274 190 250 200 222 190'), branch('M330 128 C350 100 360 84 372 70'), branch('M330 172 C350 200 360 216 372 232'),
      s('circle', { cx: 320, cy: 150, r: 28, fill: peri, 'fill-opacity': 0.35, stroke: peri, 'stroke-width': 3 }));
    const rnd = seeded(11);
    const plaques = s('g');
    const dots = [];
    for (let i = 0; i < 9; i += 1) { const c = s('circle', { cx: 200 + (rnd() - 0.5) * 34, cy: 150 + (rnd() - 0.5) * 70, r: 4 + rnd() * 5, fill: coral }); dots.push(c); plaques.append(c); }
    const tangles = s('g');
    const strands = ['M304 142 C312 128 322 158 332 144 S340 132 336 150', 'M303 154 C314 166 324 138 334 156 S338 168 332 162', 'M308 148 C316 140 320 162 330 150'].map((d) => { const p = s('path', { d, fill: 'none', stroke: rose, 'stroke-width': 3.2, 'stroke-linecap': 'round' }); tangles.append(p); return p; });
    svg.append(left, right);
    if (o.plaque) svg.append(plaques);
    if (o.tangle) svg.append(tangles);
    const reveal = (stage, ms) => {   // stage 0: nothing, 1: plaques, 2: plaques and tangles
      dots.forEach((c, i) => { c.style.transformBox = 'fill-box'; c.style.transformOrigin = 'center'; c.style.transition = ms ? `transform 500ms ease ${i * 70}ms, opacity 500ms ease ${i * 70}ms` : 'none'; c.style.transform = stage >= 1 || !o.tangle || !o.plaque ? (o.plaque && stage >= 1 ? 'none' : 'scale(0)') : 'scale(0)'; c.style.opacity = o.plaque && stage >= 1 ? 1 : 0; });
      strands.forEach((p, i) => { const len = p.getTotalLength ? p.getTotalLength() : 60; p.style.strokeDasharray = len; p.style.transition = ms ? `stroke-dashoffset ${ms}ms ease ${i * 250}ms` : 'none'; p.style.strokeDashoffset = o.tangle && stage >= 2 || (o.tangle && !o.plaque && stage >= 1) ? 0 : len; });
    };
    reveal(0, 0);
    return { el: svg, reveal };
  }
  const LPV = () => data.pivot || {};
  function secPivot(def, n) {
    const items = list(data.insights);
    const pv = data.pivot || {};
    const cells = list(data.cellTypes);
    const sec = h('section', { class: 'sec insights', id: def.id, 'data-id': def.id, 'aria-label': def.title || def.name, 'data-tint': def.tint || 'coral', 'data-glow-x': isNum(def.glowX) ? def.glowX : 50, 'data-glow-y': isNum(def.glowY) ? def.glowY : 100 });
    const K = items.map(() => ({ open: false }));   // which knots are open
    KN.reg.length = 0; KN.map.clear();
    const seen = new Set();
    const screens = [];
    const gfxOf = { symptoms: gfxSymptoms, 'cells-disease': gfxCellsDisease, cells: gfxCellGroups, 'one-at-a-time': gfxOneAtATime };
    const knotAnim = [];

    items.forEach((it, i) => {
      richScreen();
      const g = (gfxOf[it.id] || gfxCellGroups)(it);
      const knot = it.knot;
      const kid = `knot-${i}`;
      const panel = knot ? h('div', { class: 'card kpanel', id: kid, role: 'region', 'aria-label': knot.title || '' }, knotBody(knot, i)) : null;
      // the knot drawn in the thread and the label beside it are one button
      const hit = knot ? h('span', { class: 'knothit', 'aria-hidden': 'true' }) : null;
      const lbl = knot ? h('span', { class: 'knotlbl', text: knot.label }) : null;
      const btn = knot ? h('button', { type: 'button', class: 'knotbtn', 'aria-expanded': 'false', 'aria-controls': kid, 'data-k': 'knot-' + i, onclick: () => toggleKnot(i) }, hit, lbl) : null;
      const isLast = i === items.length - 1;
      const next = pill(it.nextLabel || pv.nextLabel, () => (isLast ? go(nextId(def)) : goScreen(i + 1)), { 'data-k': 'next-' + i });
      // the myth is struck through once the screen has been on show for 1.2 seconds
      const myth = h('p', { class: 'myth' }, monoLabel((LPV().mythLabel), 'span'), ' ', h('q', { class: 'mythq', text: it.myth }));
      const el = h('div', { class: 'screen', 'data-i': String(i) },
        h('div', { class: 'itext' },
          myth,
          h('h3', { class: 'sech', tabindex: '-1' }, it.headline),
          h('p', { class: 'ibody' }, richNodes(it.body)),
          knot ? h('div', { class: 'knotrow' }, btn) : null,
          panel,
          h('div', { class: 'inext' }, next)),
        h('div', { class: 'gfxwrap' }, h('div', { class: 'gfxbox' }, g.el), g.ctrl || null, isText(g.note) ? monoLabel(g.note, 'p', null, { class: 'label gnote' }) : null));
      el._myth = myth;
      screens.push({ el, g, panel, btn, it, kn: knot ? knotRegister({ btn, hit, lbl, panel, screen: el, onToggle: (open) => { K[i].open = open; el.classList.toggle('knot-open', open); if (open) playKnot(i); } }) : null });
    });
    const op = openerEl(def);
    sec.append(...(op ? [h('div', { class: 'openerwrap' }, op)] : []), ...screens.map((x) => x.el));
    sec._state = () => ({ seen: [...seen] });   // read by the checks

    // the panel for each knot: the title, then what the data file says; insight 2 also runs a short drawing of each protein
    function knotBody(knot, i) {
      const kids = [h('p', { class: 'label', text: knot.title })];
      if (knot.body) kids.push(h('p', { class: 'kbody' }, knot.body));
      if (knot.lines) kids.push(h('ul', { class: 'klines' }, knot.lines.map((ln) => { const c = byId(data.cellTypes, ln.cellType); return h('li', {}, h('span', { class: 'kdot', style: `background:${colourOf(c)}` }), h('strong', { text: label(c) }), h('span', { class: 'kt' }, ln.text)); })));
      if (knot.steps) {
        const scenes = knot.steps.map((st) => neuronScene('', { plaque: st.scene === 'plaque', tangle: st.scene === 'tangle' }));
        const caps = knot.steps.map((st) => h('p', { class: 'kcap' }, st.caption));
        const stage = h('div', { class: 'kscenes' }, scenes.map((sc) => h('div', { class: 'kscene' }, sc.el)));
        knotAnim[i] = { scenes, caps, stage };
        kids.push(stage, h('div', { class: 'kcaps' }, caps));
      }
      return kids;
    }
    function playKnot(i) {
      const a = knotAnim[i]; if (!a) return;
      const sceneEls = [...a.stage.children];
      const show = (k) => sceneEls.forEach((e, j) => { e.hidden = still() ? false : j !== k; }); const mark = (k) => a.caps.forEach((c, j) => c.classList.toggle('on', still() || j === k));
      a.scenes.forEach((sc) => sc.reveal(0, 0));
      if (still()) { a.scenes.forEach((sc) => sc.reveal(2, 0)); show(0); mark(0); return; }
      show(0); mark(0); a.scenes[0].reveal(1, 800);
      setTimeout(() => { if (!K[i].open) return; show(1); mark(1); a.scenes[1].reveal(2, 1100); }, 1700);
    }

    function goScreen(i) {
      const el = screens[i].el;
      scrollToY(topOf(el), () => { const hd = el.querySelector('h3'); if (hd) hd.focus({ preventScroll: true }); });
    }
    // the knot unties in the thread and the panel fades in as the thread reaches it; pressing again ties it back up
    function toggleKnot(i) { if (screens[i].kn) knotToggle(screens[i].kn); }
    sec.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') { const i = K.findIndex((k) => k.open); if (i >= 0) { toggleKnot(i); screens[i].btn.focus(); } } });

    /* ---------- each graphic plays once, when its screen is 60% in view ---------- */
    function seenScreen(i) {
      if (seen.has(i)) return;
      seen.add(i);
      if (still()) screens[i].g.final(); else screens[i].g.play();
      setTimeout(() => screens[i].el._myth.classList.add('struck'), still() ? 0 : 1200);
    }
    const inView = (el) => { const r = el.getBoundingClientRect(), vh = window.innerHeight || 800; const vis = Math.min(r.bottom, vh) - Math.max(r.top, 0); return vis >= 0.6 * Math.min(r.height, vh); };
    const check = () => { if (!sec.isConnected) return; screens.forEach((sc, i) => { if (!seen.has(i) && inView(sc.el)) seenScreen(i); }); };
    requestAnimationFrame(() => {
      if (still()) { screens.forEach((sc) => sc.g.final()); }
      screens.forEach((sc, i) => { sc.el.dataset.seen = ''; });
      if ('IntersectionObserver' in window) { const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) seenScreen(Number(e.target.dataset.i)); }), { threshold: 0.6 }); screens.forEach((sc) => io.observe(sc.el)); }
      window.addEventListener('scroll', check, { passive: true }); setTimeout(check, 1200);
      // a screen already filling the view when the page opens counts as seen
      check();
    });
    return sec;
  }

  /* ======================================================================================================
     005 · THE LAB. Three investigations, each run as a real study: introduction, aims, methods, results, discussion.
     The design language ("the instrument") is in notebook/specs/00_lab_design.md. The shared parts built here are reused by 006:
     DotMatrix, Segmented, DonorPlot, DonorCard, EvidenceMeter and the readout strip.
     ====================================================================================================== */
  const LABK = () => data.lab || {};
  const LUI = () => LABK().ui || {};
  const mulberry = (a) => () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const hashStr = (str) => { let x = 2166136261; for (const ch of String(str)) { x ^= ch.charCodeAt(0); x = Math.imul(x, 16777619); } return x >>> 0; };
  const medianOf = (arr) => { const v = arr.slice().sort((a, b) => a - b), k = v.length; return k ? (k % 2 ? v[(k - 1) / 2] : (v[k / 2 - 1] + v[k / 2]) / 2) : NaN; };
  const sig2 = (p) => (p === 0 ? '0' : String(Number(p.toPrecision(2))));
  const tween = (ms, step, done) => {
    if (still() || !ms) { step(1); if (done) done(); return; }
    const t0 = performance.now();
    const f = (now) => { const t = Math.min(1, (now - t0) / ms); step(easeIO(t)); if (t < 1) requestAnimationFrame(f); else if (done) done(); };
    requestAnimationFrame(f);
  };
  const buzz = () => { try { if (navigator.vibrate && (!navigator.userActivation || navigator.userActivation.hasBeenActive)) navigator.vibrate(10); } catch (e) { /* not supported */ } };

  // what is remembered about each investigation, so a refresh or a return visit resumes at the same step
  const LAB_NEW = () => ({ step: 0, max: 0, hyp: null, locked: false, methodsPick: null, methodsOk: false, check: 'none', pins: [], second: false, revealed: false, claim: {}, limits: { sel: [], checked: false }, finished: false, verdict: null, saved: false });
  const labMem = {};
  const labGet = (id) => (labMem[id] = labMem[id] || Object.assign(LAB_NEW(), store.get('lab.' + id) || {}));
  const labSave = (id) => store.set('lab.' + id, labMem[id]);

  /* ---------- the numbers for one investigation and one of its views ---------- */
  function labStats(cs, viewIdx) {
    const v = list(cs.views)[viewIdx || 0];
    const Q = buildQuestion({ metric: v.metric, cellType: v.cellType, grouping: cs.grouping });
    const first = Q.first, last = Q.last;
    const p = Q.mw ? Q.mw.p : 1;
    const dir = last.median > first.median ? 'up' : last.median < first.median ? 'down' : 'same';   // which way the medians moved
    const trendKey = !isNum(Q.fold) ? 'same' : Q.fold > 1.1 ? 'up' : Q.fold < 0.9 ? 'down' : 'same';    // in words: the same cut-offs as the headline fold change
    const enough = enoughDonors(Q);
    const evidence = !enough ? 'tooFew' : p < 0.05 ? 'detected' : p < 0.1 ? 'suggestive' : 'none';
    return { Q, v, first, last, p, dir, trendKey, enough, evidence, pText: sig2(p), dec: Q.dec, unit: Q.unit, cell: Q.cell };
  }
  // Which verdict the locked hypothesis earns. Rules: notebook/specs/05_lab.md, part F, point 23.
  function labVerdictKey(hyp, p, dir) {
    if (p < 0.05) return hyp === 'same' ? 'differenceFound' : hyp === dir ? 'supported' : 'contradicted';
    return hyp === 'same' ? 'consistentNotProven' : 'notSupported';
  }
  // 200 redraws with replacement inside each end group, with a fixed seed: the share of them that keep the observed direction
  function labResample(cs, S) {
    const rnd = mulberry(20240 + hashStr(cs.id + (S.v.metric || '')) % 997);
    const a = S.first.rows.map((r) => r.value), b = S.last.rows.map((r) => r.value);
    const sign = Math.sign(medianOf(b) - medianOf(a));
    const draw = (arr) => arr.map(() => arr[Math.floor(rnd() * arr.length)]);
    let held = 0; const first5 = [];
    for (let k = 0; k < 200; k += 1) {
      const d = medianOf(draw(b)) - medianOf(draw(a));
      if (Math.sign(d) === sign) held += 1;
      if (k < 5) first5.push(d);
    }
    return { held, first5 };
  }
  function labVars(cs, S, hyp, extra) {
    const ui = LUI();
    const short = (x) => qty(x, shortUnit(S.unit), S.dec);
    return Object.assign({
      firstGroup: S.first.name, lastGroup: S.last.name, nFirst: String(S.first.n), nLast: String(S.last.n),
      medianFirst: short(S.first.median), medianLast: short(S.last.median),
      trend: (ui.trend || {})[S.trendKey], foldWords: foldWords(S.Q.fold), pValue: S.pText, held: String(labResample(cs, S).held),
      hypothesis: hyp ? (ui.hypothesis || {})[hyp] : '', measurePhrase: cs.measurePhrase,
    }, extra || {});
  }

  /* ---------- DotMatrix: every headline figure is drawn in the Doto dot-matrix face and lights up left to right when it changes ---------- */
  // The font's own full stop has a tail and reads as a comma, so every decimal point is drawn here as a square dot on the baseline.
  function dmText(el, text) {
    const parts = String(text).split('.');
    el.replaceChildren();
    parts.forEach((part, i) => { if (i) el.append(h('span', { class: 'pt', 'aria-hidden': 'true' }, '.')); if (part) el.append(part); });
    el.dataset.v = String(text);
  }
  function dm(text, cls) { const el = h('span', { class: 'dm' + (cls ? ' ' + cls : '') }); dmText(el, text); return el; }
  function dmSet(el, text, animate) {
    if (el.dataset.v === String(text)) return;
    dmText(el, text);
    if (animate && !still()) { el.classList.remove('lit'); void el.offsetWidth; el.classList.add('lit'); }
  }

  /* ---------- Segmented: a row of equal segments, never a dropdown; the chosen one is filled cream ---------- */
  function segmented(o) {
    const root = h(o.inline ? 'span' : 'div', { class: 'sgm' + (o.locked ? ' locked' : '') + (o.inline ? ' inl' : '') });
    const row = h('div', { class: 'sgmrow', role: 'radiogroup', 'aria-label': o.aria || o.label || '' });
    let value = o.value;
    const btns = o.options.map((op) => h('button', { type: 'button', class: 'sgmb', role: 'radio', 'aria-checked': String(op.id === value), tabindex: op.id === value || (value == null && op === o.options[0]) ? '0' : '-1', disabled: o.locked ? true : null, 'data-k': `${o.name || 'sg'}-${op.id}`, onclick: () => choose(op.id) }, op.label));
    const paint = () => btns.forEach((b, i) => { const on = o.options[i].id === value; b.setAttribute('aria-checked', String(on)); b.tabIndex = on || (value == null && i === 0) ? 0 : -1; });
    function choose(id) { if (o.locked || id === value) return; value = id; paint(); buzz(); if (o.onChange) o.onChange(id); }
    row.addEventListener('keydown', (ev) => {
      if (o.locked || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(ev.key)) return;
      ev.preventDefault();
      const i = Math.max(0, o.options.findIndex((x) => x.id === value));
      const j = (i + (ev.key === 'ArrowLeft' || ev.key === 'ArrowUp' ? -1 : 1) + o.options.length) % o.options.length;
      choose(o.options[j].id); btns[j].focus();
    });
    row.append(...btns);
    if (o.label) root.append(monoLabel(o.label, 'p'));
    root.append(row);
    return { el: root, get: () => value, set: (id) => { value = id; paint(); } };
  }

  /* ---------- EvidenceMeter: three segments, a three-word verdict and the p-value ---------- */
  function evidenceMeter() {
    const ev = LUI().evidence || {};
    const segs = [0, 1, 2].map(() => h('span', { class: 'evs' }));
    const word = h('span', { class: 'evword' });
    const pv = dm('');
    const el = h('div', { class: 'evm' }, monoLabel(ev.label, 'p'), h('div', { class: 'evrow' }, h('div', { class: 'evsegs', role: 'img' }, segs), h('span', { class: 'evp' }, monoLabel('p', 'span'), pv)), word);
    return {
      el,
      update(S, animate) {
        const lit = { tooFew: 0, none: 1, suggestive: 2, detected: 3 }[S.evidence];
        segs.forEach((sg, i) => { sg.style.transitionDelay = animate && !still() ? `${i * 120}ms` : '0ms'; sg.classList.toggle('on', i < lit); });
        word.textContent = ev[S.evidence] || '';
        el.querySelector('.evsegs').setAttribute('aria-label', ev[S.evidence] || '');
        dmSet(pv, S.evidence === 'tooFew' ? '-' : S.pText, animate);
      },
    };
  }

  /* ---------- readout strip: the two medians, the change in plain words, the donors compared, and the meter ---------- */
  function readoutStrip() {
    const ui = LUI().readout || {};
    const mk = (label) => { const fig = dm(''); const unit = h('span', { class: 'rdunit' }); return { box: h('div', { class: 'rd' }, monoLabel(label, 'p'), h('div', { class: 'rdv' }, fig, unit)), fig, unit, label }; };
    const a = mk(ui.first), b = mk(ui.last), c = mk(ui.change), d = mk(ui.donors);
    const meter = evidenceMeter();
    const el = h('div', { class: 'readouts' }, a.box, b.box, c.box, d.box, meter.el);
    return {
      el,
      update(S, animate) {
        const set = (cell, text, unit, i) => { const go = () => { dmSet(cell.fig, text, animate); cell.unit.textContent = unit || ''; cell.box.classList.add('on'); }; if (animate && !still()) setTimeout(go, i * 260); else go(); };
        a.box.firstChild.textContent = fill(ui.first, { firstGroup: S.first.name, lastGroup: S.last.name });
        b.box.firstChild.textContent = fill(ui.last, { firstGroup: S.first.name, lastGroup: S.last.name });
        const unit = shortUnit(S.unit) === '%' ? '%' : S.unit;
        set(a, num(S.first.median, S.dec), unit, 0); set(b, num(S.last.median, S.dec), unit, 1);
        set(c, foldWords(S.Q.fold), '', 2);
        set(d, String(S.first.n + S.last.n), '', 3);
        setTimeout(() => meter.update(S, animate), animate && !still() ? 4 * 260 : 0);
      },
      reset() { [a, b, c, d].forEach((x) => { x.box.classList.remove('on'); }); },
    };
  }

  /* ---------- DonorCard: who this dot is. Never an exact age. ---------- */
  function donorCard() {
    const el = h('div', { class: 'dcard', 'aria-live': 'polite' });
    const labelOf = (kind, id) => { const x = kind === 'g' ? byId(data.groupings, id) : byId(data.confounders, id); return x ? label(x) : id; };
    const fields = [['donor', null], ['age', 'age'], ['sex', 'sex'], ['apoe4', 'apoe4'], ['adnc', 'adnc'], ['braakBand', 'braak'], ['cognitive', 'cognitive']];
    return {
      el,
      set(donor) {
        el.replaceChildren();
        if (!donor) { el.classList.add('empty'); return; }
        el.classList.remove('empty');
        fields.forEach(([key, ref]) => {
          const lab = key === 'donor' ? donor.id : (ref === 'age' || ref === 'sex' || ref === 'apoe4') ? labelOf('c', ref) : labelOf('g', ref);
          if (key === 'donor') { el.append(h('div', { class: 'dch' }, monoLabel(LUI().donorCard, 'span'), ' ', h('span', { class: 'dcv', text: donor.id }))); return; }
          el.append(h('div', { class: 'dcf' }, monoLabel(lab, 'span'), h('span', { class: 'dcv', text: String(donor[key]) })));
        });
      },
    };
  }

  /* ---------- DonorPlot: one circle per donor, keyed by donor id so the same circle can travel between layouts ---------- */
  function donorPlot(cs, id) {
    const views = list(cs.views).map((_, i) => labStats(cs, i));
    const base = views[0];
    const groups = base.Q.groups.map((g) => g.name);
    const cellCol = colourOf(base.cell);
    const cream = css('--cream', '#FBE9CF'), coral = css('--coral', '#F28B74'), muted = css('--muted', '#B2ABA0');
    const root = h('div', { class: 'dplotwrap' });
    const svg = s('svg', { class: 'dplot', role: 'group', tabindex: '0', 'aria-label': questionText(base.Q) });
    const defs = s('defs');
    const frame = s('g'), outlines = s('g', { class: 'outlines' }), meds = s('g'), dotsG = s('g');
    const fring = s('circle', { r: 9, fill: 'none', stroke: cream, 'stroke-width': 2, opacity: 0, class: 'fring' });
    svg.append(defs, frame, outlines, meds, dotsG, fring);
    const tableBox = h('div', { class: 'dtable', hidden: true });
    root.append(svg, tableBox);
    // donors: one entry each, in group order then by value
    const byDonor = new Map();
    base.Q.groups.forEach((g, gi) => g.rows.forEach((r) => byDonor.set(r.donor.id, { id: r.donor.id, donor: r.donor, gi, vals: [r.value] })));
    views.slice(1).forEach((V, k) => V.Q.groups.forEach((g) => g.rows.forEach((r) => { const e = byDonor.get(r.donor.id); if (e) e.vals[k + 1] = r.value; })));
    const D = [...byDonor.values()];
    D.forEach((d, i) => { d.jit = ((i * 0.61803398875) % 1); d.el = s('circle', { cx: 0, cy: 0, r: 5, fill: cellCol, 'fill-opacity': 0.85, 'data-id': d.id, class: 'dd' }); d.shown = false; dotsG.append(d.el); });
    const order = D.slice().sort((a, b) => a.gi - b.gi || a.vals[0] - b.vals[0]);
    let W = 0, H = 0, vi = 0, focusId = null, tint = null, medShown = false;
    const pins = new Set(list(labGet(id).pins));
    const hooks2 = { hover: null, pins: null };
    const M = { l: 54, r: 12, t: 18, b: 56 };
    const axisOf = (i) => niceAxis(views[i].Q.max * 1.05);
    const band = () => (W - M.l - M.r) / groups.length;
    const Yv = (v, i) => M.t + (1 - v / axisOf(i).max) * (H - M.t - M.b);
    const Xd = (d) => M.l + d.gi * band() + band() * (0.16 + 0.68 * d.jit);
    const topY = () => M.t - 34;
    const place = (d, animate) => {
      const e = d.el, v = d.vals[vi];
      e.style.transition = animate && !still() ? 'transform 600ms ease-in-out, fill 300ms ease' : 'none';
      const x = Xd(d), y = d.shown && isNum(v) ? Yv(v, vi) : topY();
      e.style.transform = `translate(${x}px, ${y}px)`;
      e.style.opacity = d.shown && isNum(v) ? 1 : 0;
      e.setAttribute('fill', tint ? tint.get(d.id) || cellCol : cellCol);
      e.classList.toggle('pinned', pins.has(d.id));
      e.setAttribute('r', window.innerWidth < 480 ? 3.5 : 5);
    };
    const ringPlace = (animate) => { const d = D.find((x) => x.id === focusId); if (!d || !d.shown) { fring.style.opacity = 0; return; } fring.style.transition = animate && !still() ? 'transform 200ms ease' : 'none'; fring.style.transform = `translate(${Xd(d)}px, ${Yv(d.vals[vi], vi)}px)`; fring.style.opacity = 1; };
    function drawFrame() {
      frame.replaceChildren(); outlines.replaceChildren(); meds.replaceChildren();
      const ax = axisOf(vi), base0 = H - M.b;
      const line = (x1, y1, x2, y2, o, w) => s('line', { x1, y1, x2, y2, stroke: cream, 'stroke-opacity': o, 'stroke-width': w || 1 });
      frame.append(line(M.l, M.t, M.l, base0, 0.5, 1.5), line(M.l, base0, W - M.r, base0, 0.5, 1.5));
      const tx = (x, y, t, a) => s('text', { x, y, 'text-anchor': a || 'end', fill: muted, 'font-size': 11, 'font-family': css('--mono', 'monospace'), 'letter-spacing': 0.8 }, String(t).toUpperCase());
      frame.append(tx(M.l - 8, base0 + 4, '0'));
      ax.ticks.forEach((t) => { const y = Yv(t, vi); frame.append(line(M.l - 4, y, M.l + 5, y, 0.5, 1.5), line(M.l + 5, y, W - M.r, y, 0.08, 1), tx(M.l - 8, y + 4, num(t, 2))); });
      frame.append(s('text', { x: 10, y: 11, fill: cream, 'font-size': 12, 'font-family': css('--mono', 'monospace'), 'letter-spacing': 0.8 }, (W < 520 && yTitle(views[vi].Q).length > 28 ? label(views[vi].Q.metric) : yTitle(views[vi].Q)).toUpperCase()));
      groups.forEach((g, gi) => {
        const x0 = M.l + gi * band();
        frame.append(tx(x0 + band() / 2, base0 + 22, g, 'middle'));
        const gq = views[0].Q.groups[gi];
        frame.append(tx(x0 + band() / 2, base0 + 38, fill((LABK().nLabel) || '{{n}}', { n: gq.n }), 'middle'));
        outlines.append(s('rect', { x: x0 + band() * 0.12, y: M.t + 4, width: band() * 0.76, height: base0 - M.t - 4, rx: 3, fill: 'none', stroke: cream, 'stroke-opacity': 0.28, 'stroke-width': 1.5, 'stroke-dasharray': '1 6', 'stroke-linecap': 'round' }));
        const m = views[vi].Q.groups[gi];
        if (m && m.n > 0) { const ml = s('line', { x1: x0 + band() * 0.1, x2: x0 + band() * 0.9, y1: 0, y2: 0, stroke: cream, 'stroke-width': 3, 'stroke-linecap': 'round', class: 'med', 'data-gi': gi }); ml.style.transform = `translate(0px, ${Yv(m.median, vi)}px)`; ml.style.opacity = medShown ? 1 : 0; meds.append(ml); }
      });
      outlines.style.opacity = D.some((d) => d.shown) ? 0 : 1;
    }
    function layout(animate) {
      const r = root.getBoundingClientRect(); W = Math.max(240, Math.round(r.width)); H = Math.max(200, Math.round(r.height));
      svg.setAttribute('width', W); svg.setAttribute('height', H); svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
      drawFrame(); D.forEach((d) => place(d, animate)); ringPlace(false);
    }
    const ro = 'ResizeObserver' in window ? new ResizeObserver(() => { if (root.isConnected && root.clientWidth > 0) layout(false); }) : null;
    if (ro) ro.observe(root);
    function setPinned(idv, on) { if (on) pins.add(idv); else pins.delete(idv); const d = D.find((x) => x.id === idv); if (d) d.el.classList.toggle('pinned', pins.has(idv)); if (hooks2.pins) hooks2.pins([...pins]); }
    function togglePin(idv) { setPinned(idv, !pins.has(idv)); }
    const focusDonor = (idv) => { focusId = idv; ringPlace(true); if (hooks2.hover) hooks2.hover((D.find((x) => x.id === idv) || {}).donor || null); };
    // Selection is by the nearest dot, not by hitting a small circle: any point within 22px (a 44px target) of a dot picks the closest one.
    const nearest = (ev) => {
      const r = svg.getBoundingClientRect(), x = ev.clientX - r.left, y = ev.clientY - r.top;
      let best = null, bd = 22 * 22;
      D.forEach((d) => { if (!d.shown || !isNum(d.vals[vi])) return; const dx = Xd(d) - x, dy = Yv(d.vals[vi], vi) - y, k = dx * dx + dy * dy; if (k <= bd) { bd = k; best = d; } });
      return best;
    };
    const backToFocus = () => { if (hooks2.hover) hooks2.hover(focusId ? (D.find((x) => x.id === focusId) || {}).donor || null : null); };
    svg.addEventListener('pointermove', (ev) => { const d = nearest(ev); svg.style.cursor = d ? 'pointer' : ''; if (d) { if (hooks2.hover) hooks2.hover(d.donor); } else backToFocus(); });
    svg.addEventListener('pointerleave', backToFocus);
    svg.addEventListener('click', (ev) => { const d = nearest(ev); if (d) { focusDonor(d.id); togglePin(d.id); } });
    svg.addEventListener('keydown', (ev) => {
      const shown = order.filter((d) => d.shown);
      if (!shown.length) return;
      const i = Math.max(0, shown.findIndex((d) => d.id === focusId));
      const go = (j) => { ev.preventDefault(); focusDonor(shown[(j + shown.length) % shown.length].id); };
      if (ev.key === 'ArrowRight') go(focusId ? i + 1 : 0);
      else if (ev.key === 'ArrowLeft') go(focusId ? i - 1 : 0);
      else if (ev.key === 'ArrowUp' || ev.key === 'ArrowDown') { const cur = shown[i], mates = shown.filter((d) => d.gi === cur.gi); const k = mates.findIndex((d) => d.id === cur.id); const n2 = mates[Math.max(0, Math.min(mates.length - 1, k + (ev.key === 'ArrowUp' ? 1 : -1)))]; ev.preventDefault(); focusDonor(n2.id); }
      else if ((ev.key === 'Enter' || ev.key === ' ') && focusId) { ev.preventDefault(); togglePin(focusId); }
      else if (ev.key === 'Escape') { focusId = null; ringPlace(false); if (hooks2.hover) hooks2.hover(null); }
    });
    svg.addEventListener('focus', () => { if (!focusId) { const first = order.find((d) => d.shown); if (first) focusDonor(first.id); } });
    return {
      el: root, svg, donors: D, pins: () => [...pins], views,
      onHover(fn) { hooks2.hover = fn; }, onPins(fn) { hooks2.pins = fn; },
      layout, togglePin, setPinned, focusDonor,
      view: () => vi,
      // the donors drop in one group at a time, then the medians draw (everything at once under reduced motion)
      reveal(done) {
        const groupsN = groups.length;
        if (still()) { D.forEach((d) => { d.shown = true; }); medShown = true; outlines.style.opacity = 0; layout(false); meds.querySelectorAll('.med').forEach((m) => { m.style.opacity = 1; }); if (done) done(); return; }
        D.forEach((d) => { d.shown = false; place(d, false); });
        outlines.style.transition = 'opacity 400ms ease'; outlines.style.opacity = 0;
        groups.forEach((g, gi) => setTimeout(() => { D.filter((d) => d.gi === gi).forEach((d) => { d.shown = true; d.el.getBoundingClientRect(); place(d, true); }); }, gi * 600));
        setTimeout(() => { medShown = true; meds.querySelectorAll('.med').forEach((m, k) => { m.style.transition = 'opacity 500ms ease'; setTimeout(() => { m.style.opacity = 1; }, k * 120); }); }, groupsN * 600 + 500);
        setTimeout(() => { if (done) done(); }, groupsN * 600 + 1300);
      },
      settle() { D.forEach((d) => { d.shown = true; }); medShown = true; outlines.style.opacity = 0; layout(false); meds.querySelectorAll('.med').forEach((m) => { m.style.opacity = 1; }); },
      empty() { D.forEach((d) => { d.shown = false; }); medShown = false; layout(false); outlines.style.opacity = 1; },
      // the same circles travel to their positions in another measure
      setView(i, animate) { vi = i; drawFrame(); D.forEach((d) => place(d, animate !== false)); ringPlace(true); meds.querySelectorAll('.med').forEach((m) => { m.style.opacity = medShown ? 1 : 0; }); },
      colourBy(map) { tint = map; D.forEach((d) => place(d, true)); },
      table(on) { tableBox.hidden = !on; svg.style.visibility = on ? 'hidden' : 'visible'; if (on) { tableBox.replaceChildren(statsTable(views[vi].Q)); } },
      cellColour: cellCol, stats: (i) => views[i || 0],
    };
  }

  /* ---------- the indicator: what you predicted and what was observed, two small glyph boxes above the plot (never arrows over the data) ---------- */
  function arrowGlyph(dir) {
    const sv = s('svg', { viewBox: '0 0 28 28', width: 28, height: 28, 'aria-hidden': 'true' });
    if (!dir) return sv;
    const [x1, y1, x2, y2] = dir === 'up' ? [6, 21, 22, 7] : dir === 'down' ? [6, 7, 22, 21] : [5, 14, 23, 14];
    const a = Math.atan2(y2 - y1, x2 - x1), hd = 7, p = (k) => `${(x2 - hd * Math.cos(a + k)).toFixed(1)} ${(y2 - hd * Math.sin(a + k)).toFixed(1)}`;
    sv.append(s('path', { d: `M${x1} ${y1} L${x2} ${y2} M${p(0.55)} L${x2} ${y2} L${p(-0.55)}`, fill: 'none', stroke: 'currentColor', 'stroke-width': 2.4, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
    return sv;
  }
  function arrowIndicator() {
    const ui = LUI().arrows || {}, words = LUI().hypothesis || {};
    const box = (labelText) => { const g = h('span', { class: 'abglyph' }); const el = h('div', { class: 'abox' }, monoLabel(labelText, 'p'), g); return { el, g }; };
    const a = box(ui.predicted), b = box(ui.observed);
    const el = h('div', { class: 'arrowind' }, a.el, b.el);
    const put = (slot, dir) => { slot.g.replaceChildren(arrowGlyph(dir)); slot.el.classList.toggle('filled', !!dir); slot.el.setAttribute('aria-label', dir ? `${slot.el.firstChild.textContent}: ${dir === 'same' ? words.same : words[dir]}` : ''); };
    return { el, set(pred, obs) { put(a, pred || null); put(b, obs || null); el.classList.toggle('match', !!pred && !!obs && pred === obs); } };
  }

  /* ---------- the picker and the stage ---------- */
  const pad2 = (k) => String(k).padStart(2, '0');
  const tickSvg = () => { const sv = s('svg', { viewBox: '0 0 16 16', width: 14, height: 14, 'aria-hidden': 'true' }); sv.append(s('path', { d: 'M3 8.5 L6.5 12 L13 4.5', fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })); return sv; };
  const labRT = { host: null, def: null, ctx: null };
  const LABSTEP = [];   // the five step builders; each takes the investigation's context and returns { vis, read, pill }

  function labPicker() {
    const cases = list(data.caseStudies), ui = LUI();
    return h('ul', { class: 'tiles labpick' }, cases.map((cs, i) => {
      const st = labGet(cs.id);
      const cell = cellOf(((list(cs.views)[0]) || {}).cellType);
      return h('li', {}, h('button', { type: 'button', class: 'card tile pick', 'data-k': 'inv-' + cs.id, onclick: () => labOpen(cs.id) },
        h('span', { class: 'pickhead' }, dm(pad2(i + 1)), h('span', { class: 'pdotc', style: `background:${colourOf(cell)}`, 'aria-hidden': 'true' })),
        h('span', { class: 't', text: cs.plainTitle }), h('span', { class: 's', text: cs.pickerLine }),
        st.finished ? h('span', { class: 'pickdone' }, tickSvg(), h('span', { text: (ui.verdictWords || {})[st.verdict] || '' })) : null));
    }));
  }

  function labOpen(id, opts) {
    const cs = byId(data.caseStudies, id);
    store.set('lab.last', id);
    setTimeout(() => window.dispatchEvent(new Event('scroll')), 60);
    const ctx = labMakeCtx(cs);
    labRT.ctx = ctx;
    labRT.host.replaceChildren(ctx.stage);
    ctx.render();
    if (!(opts && opts.quiet)) requestAnimationFrame(() => scrollToY(topOf(ctx.stage) - 64));
  }
  function labClose() {
    store.del('lab.last'); labRT.ctx = null;
    labRT.host.replaceChildren(labPicker());
    requestAnimationFrame(() => { const el = labRT.host.closest('.sec'); if (el) scrollToY(topOf(el)); });
  }

  function labMakeCtx(cs) {
    const id = cs.id, st = labGet(id), ui = LUI(), names = list(LABK().stepNames);
    const S = labStats(cs, 0);
    const plot = donorPlot(cs, id);
    const dcard = donorCard(); dcard.set(null);
    const strip = readoutStrip();
    plot.onHover((d) => dcard.set(d));
    plot.onPins((p) => { st.pins = p; labSave(id); });
    const tableBtn = h('button', { type: 'button', class: 'link vtable', 'aria-pressed': 'false', 'data-k': 'table', onclick: () => { const on = tableBtn.getAttribute('aria-pressed') !== 'true'; tableBtn.setAttribute('aria-pressed', String(on)); plot.table(on); } }, LUI().common.showTable);
    const plotArea = h('div', { class: 'vplotarea' }, plot.el, tableBtn);
    const ind = arrowIndicator(); ind.set(null, null);
    const plotPanel = h('div', { class: 'vplot' }, ind.el, plotArea, dcard.el);
    const cases = list(data.caseStudies);
    // the slim bar: three numbered investigations on the left, the five steps as a progress rule on the right
    const invSeg = h('div', { class: 'stinv', role: 'group', 'aria-label': LABK().heading || '' }, cases.map((c, i) => h('button', { type: 'button', class: 'sgmb', 'aria-pressed': String(c.id === id), 'data-k': 'seg-' + c.id, onclick: () => { if (c.id !== id) labOpen(c.id, { quiet: true }); } }, dm(pad2(i + 1)))));
    const ruleBtns = names.map((nm, k) => h('button', { type: 'button', class: 'strule', 'data-k': 'rule-' + k, onclick: () => ctx.goStep(k) }, h('span', { class: 'sru' }, pad2(k + 1)), h('span', { class: 'srn', text: nm })));
    const ruleScroll = ruleBtns[0] ? ruleBtns[0].parentElement : null;
    const rhead = h('div', { class: 'rhead' });
    const rbody = h('div', { class: 'rbody' });
    const rfoot = h('div', { class: 'rfoot' });
    const vis = h('section', { class: 'vis', 'aria-label': cs.plainTitle });
    const read = h('section', { class: 'read' }, rhead, rbody, rfoot);
    const stage = h('div', { class: 'stage', 'data-inv': id, 'data-step': '0' },
      h('div', { class: 'stbar' }, invSeg, h('div', { class: 'strules' }, ruleBtns)),
      h('div', { class: 'stbody' }, vis, read));
    const ctx = {
      cs, id, st, S, plot, dcard, strip, ind, plotPanel, plotArea, stage, vis, read, rbody, cache: {},
      vars: (hyp, S2) => labVars(cs, S2 || S, hyp === undefined ? st.hyp : hyp),
      save: () => labSave(id),
      goStep(k) { if (k < 0 || k > st.max || k >= names.length) return; st.step = k; ctx.save(); ctx.render(); },
      next() { st.step = Math.min(names.length - 1, st.step + 1); st.max = Math.max(st.max, st.step); ctx.save(); ctx.render(); },
      back() { if (st.step === 0) labClose(); else { st.step -= 1; ctx.save(); ctx.render(); } },
      render() {
        const i = st.step;
        stage.dataset.step = String(i);
        ruleBtns.forEach((b, k) => { b.disabled = k > st.max; b.classList.toggle('on', k === i); b.classList.toggle('done', k < i || (k <= st.max && k !== i)); if (k === i) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current'); });
        invSeg.querySelectorAll('.sgmb').forEach((b, k) => b.setAttribute('aria-pressed', String(cases[k].id === id)));
        requestAnimationFrame(() => { const strip = ruleBtns[i] && ruleBtns[i].parentElement; if (strip && strip.scrollWidth > strip.clientWidth) { const sb = strip.getBoundingClientRect(), bb = ruleBtns[i].getBoundingClientRect(); const left = bb.left - sb.left + strip.scrollLeft - (strip.clientWidth - bb.width) / 2; strip.scrollTo({ left: Math.max(0, left), behavior: still() ? 'auto' : 'smooth' }); } });
        rhead.replaceChildren(dm(pad2(i + 1), 'rnum'), h('span', { class: 'rstep', text: names[i] }));
        (ctx.cache.pipeTimers || []).forEach(clearTimeout); ctx.cache.pipeTimers = [];
        richScreen();
        ctx.wantStrip = false;
        const r = (LABSTEP[i] || labStub)(ctx, i);
        vis.replaceChildren(r.vis);
        rbody.replaceChildren(...list(r.read).flat(Infinity).filter(Boolean));
        // the readout strip sits under the plot on a wide screen and at the top of the reading panel on a phone
        strip.el.remove(); if (ctx.captionEl) ctx.captionEl.remove();
        ctx.captionEl = r.caption || null;
        const phone = window.innerWidth < 900;
        if (ctx.wantStrip) { if (phone) rbody.prepend(strip.el); else plotPanel.insertBefore(strip.el, dcard.el); }
        if (ctx.captionEl) { if (phone) rbody.insertBefore(ctx.captionEl, ctx.wantStrip ? strip.el.nextSibling : rbody.firstChild); else plotPanel.insertBefore(ctx.captionEl, ctx.wantStrip ? strip.el : dcard.el); }
        tableBtn.setAttribute('aria-pressed', 'false'); plot.table(false);
        rbody.scrollTop = 0;
        const p = r.pill || {};
        const pillEl = pill(p.label, p.onclick, { 'data-k': 'pill', 'aria-disabled': p.dim ? 'true' : null, class: 'pill' + (p.dim ? ' dim' : '') });
        rfoot.replaceChildren(link(ui.common.back, () => ctx.back(), { 'data-k': 'back' }), pillEl);
        ctx.pillEl = pillEl;
        if (r.after) r.after();
        ctx.watchFade(); ctx.fade(); requestAnimationFrame(() => ctx.fade());
      },
      // a 24px fade at the bottom edge of the reading panel while there is more below it
      fade() { const more = rbody.scrollHeight - rbody.scrollTop - rbody.clientHeight > 2; rbody.classList.toggle('more', more); },
    };
    rbody.addEventListener('scroll', () => ctx.fade(), { passive: true });
    // the fade follows the content: it is recomputed when the panel or anything inside it changes size or is replaced
    const fadeRO = 'ResizeObserver' in window ? new ResizeObserver(() => ctx.fade()) : null;
    ctx.watchFade = () => { if (!fadeRO) return; fadeRO.disconnect(); fadeRO.observe(rbody); [...rbody.children].forEach((k) => fadeRO.observe(k)); };
    if ('MutationObserver' in window) new MutationObserver(() => ctx.fade()).observe(rbody, { childList: true, subtree: true, attributes: true, characterData: true });
    return ctx;
  }
  // until a step is built, it shows its plot (or an empty frame) and its pill
  function labStub(ctx, i) {
    const pills = LUI().pills || {};
    const label = [pills.setAim, pills.lock, pills.run, pills.discuss, pills.next][i];
    ctx.wantStrip = i === 3;
    return { vis: i === 0 || i === 2 ? h('div', { class: 'vdiagram' }) : ctx.plotPanel, read: [], pill: { label, onclick: () => ctx.next() } };
  }

  /* ---------- glossary terms inside lab text: a dotted underline that opens a one-line definition on tap or focus ---------- */
  const glossNodes = (text, vars) => richNodes(text, vars);
  // a block of reading in a lab step: a step marker where the blocks are read in order, otherwise a mono label
  const labBlock = (name, kids, n) => h('div', { class: 'rblock' }, isNum(n) ? stepMark(n, name) : monoLabel(name, 'p'), kids);

  /* ---------- step 01: the cell type in context, drawn once on the monochrome grid ---------- */
  function drawIn(paths, step) {   // lines draw themselves in, one after another
    const items = paths.map((p, i) => { const L = p.getTotalLength ? p.getTotalLength() : 100; p.style.strokeDasharray = L; p.style.strokeDashoffset = L; return { p, L, i }; });
    return {
      play() { items.forEach(({ p, i }) => { p.style.transition = `stroke-dashoffset ${still() ? 0 : 900}ms ease-in-out ${still() ? 0 : i * (step || 160)}ms`; p.style.strokeDashoffset = 0; }); },
      final() { items.forEach(({ p }) => { p.style.transition = 'none'; p.style.strokeDashoffset = 0; }); },
    };
  }
  function introVisual(cs) {
    const cream = css('--cream', '#FBE9CF'), muted = css('--muted', '#B2ABA0');
    const cell = cellOf(list(cs.views)[0].cellType), col = colourOf(cell);
    const svg = s('svg', { class: 'vdiagram', viewBox: '0 0 600 480', preserveAspectRatio: 'xMidYMid meet', role: 'img', 'aria-label': cs.plainTitle });
    const grid = s('g');
    for (let x = 40; x < 600; x += 40) grid.append(s('line', { x1: x, y1: 0, x2: x, y2: 480, stroke: cream, 'stroke-opacity': 0.06 }));
    for (let y = 40; y < 480; y += 40) grid.append(s('line', { x1: 0, y1: y, x2: 600, y2: y, stroke: cream, 'stroke-opacity': 0.06 }));
    svg.append(grid);
    const line = (d, o, w, c) => s('path', { d, fill: 'none', stroke: c || cream, 'stroke-opacity': o, 'stroke-width': w || 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
    const soma = (x, y, r, filled, c) => s('circle', { cx: x, cy: y, r, fill: filled ? (c || col) : 'none', stroke: filled ? (c || col) : cream, 'stroke-opacity': filled ? 1 : 0.5, 'stroke-width': 2 });
    const anim = [];
    if (cs.id === 'sst') {
      // a small network. Two Sst cells (filled) send short "stop" links (a line ending in a bar) to other neurons (outlines).
      const N = [[120, 110], [300, 70], [470, 120], [90, 290], [250, 250], [400, 270], [520, 330], [180, 410], [360, 410]];
      const sstAt = [[250, 250], [400, 270]];
      const edges = [[0, 4], [1, 4], [4, 7], [2, 5], [5, 8], [3, 4], [6, 5]];
      const base = s('g');
      edges.forEach(([a, b]) => base.append(line(`M${N[a][0]} ${N[a][1]} L${N[b][0]} ${N[b][1]}`, 0.18, 1.5)));
      N.forEach((p) => { if (!sstAt.some((q) => q[0] === p[0] && q[1] === p[1])) base.append(soma(p[0], p[1], 13, false)); });
      svg.append(base);
      const stops = [];
      const targets = { 0: [[300, 70], [90, 290], [180, 410]], 1: [[470, 120], [520, 330], [360, 410]] };
      sstAt.forEach((sp, k) => targets[k].forEach(([tx, ty]) => {
        const a = Math.atan2(ty - sp[1], tx - sp[0]), ex = tx - Math.cos(a) * 20, ey = ty - Math.sin(a) * 20, nx = -Math.sin(a) * 9, ny = Math.cos(a) * 9;
        const l1 = line(`M${sp[0] + Math.cos(a) * 16} ${sp[1] + Math.sin(a) * 16} L${ex} ${ey}`, 1, 2.5, col); const bar = line(`M${ex - nx} ${ey - ny} L${ex + nx} ${ey + ny}`, 1, 3.5, col);
        svg.append(l1, bar); stops.push(l1, bar);
      }));
      sstAt.forEach((p) => svg.append(soma(p[0], p[1], 16, true)));
      anim.push(drawIn(stops, 110));
    } else if (cs.id === 'microglia') {
      // branching immune cells among neurons, their branches extending
      [[110, 120], [480, 100], [300, 250], [120, 380], [500, 350]].forEach((p) => svg.append(soma(p[0], p[1], 14, false)));
      const branches = [];
      [[190, 130, 0.2], [420, 300, 2.9], [150, 400, -0.7]].forEach(([x, y, rot]) => {
        const g = s('g', { transform: `translate(${x} ${y}) rotate(${rot * 57.3})` });
        const arms = [['M0 0 C30 -20 60 -30 95 -28 M60 -30 C75 -50 95 -62 118 -66 M95 -28 C115 -26 128 -14 140 -2', 2.4], ['M0 0 C-30 -18 -60 -26 -92 -22 M-60 -26 C-78 -44 -98 -50 -120 -54', 2.4], ['M0 0 C10 34 -4 64 -22 92 M-6 60 C-26 70 -44 84 -58 104', 2.4], ['M0 0 C40 24 72 28 104 20 M72 28 C86 44 98 62 102 84', 2.4]];
        arms.forEach(([d, w]) => { const p = line(d, 1, w, col); g.append(p); branches.push(p); });
        g.append(s('circle', { cx: 0, cy: 0, r: 11, fill: col }));
        svg.append(g);
      });
      anim.push(drawIn(branches, 260));
    } else {
      // a slice of cortex in layers; upper-layer neurons send long links sideways
      const names6 = 6, top = 70, bandH = 62;
      for (let i = 0; i <= names6; i += 1) svg.append(s('line', { x1: 40, y1: top + i * bandH, x2: 560, y2: top + i * bandH, stroke: cream, 'stroke-opacity': 0.22, 'stroke-dasharray': '2 6' }));
      const lower = [[110, 255], [200, 300], [300, 270], [400, 320], [500, 280], [160, 360], [330, 395], [450, 410]];
      lower.forEach((p) => svg.append(soma(p[0], p[1], 10, false)));
      const links = [];
      [[70, 100], [250, 100], [110, 156], [320, 156]].forEach(([x, y]) => {
        const l = line(`M${x} ${y} L${x + 16} ${y} C${x + 70} ${y - 12} ${x + 120} ${y + 12} ${x + 190} ${y}`, 1, 2.5, col); links.push(l); svg.append(l);
      });
      [[70, 100], [250, 100], [110, 156], [320, 156]].forEach((p) => svg.append(soma(p[0], p[1], 12, true)));
      anim.push(drawIn(links, 300));
    }
    return { el: svg, play: () => anim.forEach((a) => a.play()), final: () => anim.forEach((a) => a.final()) };
  }
  LABSTEP[0] = function labStep1(ctx) {
    const { cs, st } = ctx, ui = LUI(), vars = ctx.vars();
    if (!ctx.cache.intro) { ctx.cache.intro = introVisual(cs); if (still()) ctx.cache.intro.final(); }
    const after = () => { if (!ctx.cache.introPlayed) { ctx.cache.introPlayed = true; if (!still()) requestAnimationFrame(() => requestAnimationFrame(() => ctx.cache.intro.play())); } };
    const I = cs.intro;
    return {
      vis: ctx.cache.intro.el, after,
      read: [labBlock(ui.intro.background, h('p', {}, richNodes(I.background, vars)), 1), labBlock(ui.intro.known, h('p', {}, richNodes(I.known, vars)), 2), labBlock(ui.intro.gap, h('p', {}, richNodes(I.gap, vars)), 3)],
      pill: { label: ui.pills.setAim, onclick: () => ctx.next() },
    };
  };

  /* ---------- step 02: the aim, the null hypothesis, and the student's own hypothesis, committed before any data is seen ---------- */
  LABSTEP[1] = function labStep2(ctx) {
    const { cs, st } = ctx, ui = LUI(), L = LABK(), vars = ctx.vars(null);
    ctx.plot.empty(); ctx.plotPanel.dataset.mode = 'empty';
    const hypLine = h('p', { class: 'hypline' });
    const nullLine = h('p', { class: 'soft' });
    const warn = h('p', { class: 'lockwarn', role: 'alert', hidden: true, text: L.lockWarning });
    const refresh = () => {
      hypLine.replaceChildren(...(st.hyp ? richNodes(cs.aims.h1[st.hyp], vars) : []));
      nullLine.textContent = st.hyp === 'same' ? L.predictingNull : '';
      if (ctx.pillEl) ctx.pillEl.classList.toggle('dim', !st.hyp && !st.locked);
    };
    const seg = segmented({
      name: 'hyp', aria: cs.aims.question, value: st.hyp, locked: st.locked,
      options: [{ id: 'up', label: ui.aims.up }, { id: 'same', label: ui.aims.same }, { id: 'down', label: ui.aims.down }],
      onChange: (k) => { st.hyp = k; ctx.save(); warn.hidden = true; refresh(); ctx.ind.set(k, null); },
    });
    const after = () => { refresh(); ctx.ind.set(st.hyp, null); };
    return {
      vis: ctx.plotPanel, after,
      read: [
        labBlock(ui.aims.aim, h('p', {}, richNodes(cs.aims.aim, vars)), 1),
        labBlock(ui.aims.h0, [h('p', {}, richNodes(cs.aims.h0, vars)), h('p', { class: 'soft' }, L.h0Explainer)], 2),
        labBlock(ui.aims.h1, [h('p', {}, richNodes(cs.aims.question, vars)), seg.el, hypLine, nullLine, warn, st.locked ? h('p', { class: 'soft' }, L.lockedNote) : null], 3),
      ],
      pill: {
        label: ui.pills.lock, dim: !st.hyp && !st.locked,
        onclick: () => { if (!st.hyp) { warn.hidden = false; return; } st.locked = true; ctx.next(); },
      },
    };
  };

  /* ---------- step 03: who was studied, what was measured, how it is compared. A pipeline builds as the student reads. ---------- */
  function methodsPipeline(ctx) {
    const { cs } = ctx, S = ctx.S, ui = LUI().methods;
    const cream = css('--cream', '#FBE9CF'), muted = css('--muted', '#B2ABA0');
    const cell = S.cell, col = colourOf(cell);
    // drawn in an 830 x 510 box so it fills the visual panel's width and about 60% of its height
    const svg = s('svg', { class: 'vpipe', viewBox: '0 0 830 510', preserveAspectRatio: 'xMidYMid meet', role: 'img', 'aria-label': (ui.pipeline || []).join(', ') });
    const grid = s('g');
    for (let x = 40; x < 830; x += 40) grid.append(s('line', { x1: x, y1: 0, x2: x, y2: 510, stroke: cream, 'stroke-opacity': 0.05 }));
    for (let y = 40; y < 510; y += 40) grid.append(s('line', { x1: 0, y1: y, x2: 830, y2: y, stroke: cream, 'stroke-opacity': 0.05 }));
    svg.append(grid);
    const mono = css('--mono', 'monospace');
    const parts = [0, 1, 2, 3].map(() => { const g = s('g', { class: 'pipepart' }); g.style.opacity = 0; svg.append(g); return g; });
    const label = (g, x, text, anchor) => {
      const words = String(text).toUpperCase().split(' '), cut = words.length > 2 ? Math.ceil(words.length / 2) : words.length;
      const lines = [words.slice(0, cut).join(' '), words.slice(cut).join(' ')].filter(Boolean);
      const t = s('text', { x, y: lines.length > 1 ? 470 : 482, 'text-anchor': anchor || 'middle', fill: cream, 'font-size': 14, 'letter-spacing': 1.6, 'font-family': mono });
      lines.forEach((ln, i) => t.append(s('tspan', { x, dy: i ? 18 : 0 }, ln)));
      g.append(t);
    };
    const chevron = (x) => s('path', { d: `M${x - 9} 225 L${x + 9} 245 L${x - 9} 265`, fill: 'none', stroke: cream, 'stroke-opacity': 0.55, 'stroke-width': 3, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
    // 1 DONORS: one small figure per donor, counted into their groups
    const g0 = parts[0]; let y = 44;
    S.Q.groups.forEach((gr) => {
      g0.append(s('text', { x: 14, y, fill: muted, 'font-size': 13, 'letter-spacing': 1.4, 'font-family': mono }, `${gr.name} · ${gr.n}`.toUpperCase()));
      y += 12;
      const per = 12;
      for (let k = 0; k < gr.n; k += 1) {
        const x = 20 + (k % per) * 19, yy = y + Math.floor(k / per) * 26;
        g0.append(s('circle', { cx: x, cy: yy + 4, r: 4.2, fill: cream, 'fill-opacity': 0.85 }), s('rect', { x: x - 4.2, y: yy + 10, width: 8.4, height: 8, rx: 3, fill: cream, 'fill-opacity': 0.85 }));
      }
      y += Math.ceil(gr.n / per) * 26 + 22;
    });
    label(g0, 125, ui.pipeline[0]);
    // 2 TISSUE: one small block
    const g1 = parts[1];
    g1.append(chevron(262), s('rect', { x: 306, y: 196, width: 112, height: 90, rx: 10, fill: cream, 'fill-opacity': 0.1, stroke: cream, 'stroke-opacity': 0.85, 'stroke-width': 3 }));
    label(g1, 362, ui.pipeline[1]);
    // 3 NUCLEI: the block becomes many dots; this case's cell type picked out in colour
    const g2 = parts[2]; g2.append(chevron(466));
    const rnd = seeded(9), nuc = [];
    for (let r = 0; r < 9; r += 1) for (let c = 0; c < 8; c += 1) {
      const hit = rnd() < 0.2;
      const dot = s('circle', { cx: 0, cy: 0, r: hit ? 8 : 6, fill: hit ? col : cream, 'fill-opacity': hit ? 1 : 0.4, class: hit ? 'hit' : '' });
      dot.dataset.tx = String(500 + c * 24); dot.dataset.ty = String(156 + r * 24);
      nuc.push(dot); g2.append(dot);
    }
    label(g2, 592, ui.pipeline[2]);
    // 4 ONE VALUE PER DONOR: the coloured dots collapse to one dot that lands in the empty plot
    const g3 = parts[3]; g3.append(chevron(702));
    g3.append(s('line', { x1: 726, y1: 100, x2: 726, y2: 420, stroke: cream, 'stroke-opacity': 0.6, 'stroke-width': 3 }), s('line', { x1: 726, y1: 420, x2: 820, y2: 420, stroke: cream, 'stroke-opacity': 0.6, 'stroke-width': 3 }));
    for (let k = 0; k < 4; k += 1) g3.append(s('rect', { x: 732 + k * 22, y: 108, width: 16, height: 304, rx: 3, fill: 'none', stroke: cream, 'stroke-opacity': 0.28, 'stroke-width': 1.5, 'stroke-dasharray': '1 5', 'stroke-linecap': 'round' }));
    const one = s('circle', { cx: 0, cy: 0, r: 10, fill: col }); one.style.opacity = 0; g3.append(one);
    label(g3, 824, ui.pipeline[3], 'end');
    const hits = nuc.filter((d) => d.classList.contains('hit'));
    const put = (el, x, y2, k, ms, delay, o) => { el.style.transition = still() ? 'none' : `transform ${ms}ms ease-in-out ${delay || 0}ms, opacity 300ms ease ${delay || 0}ms`; el.style.transform = `translate(${x}px, ${y2}px) scale(${k})`; el.style.opacity = o == null ? 1 : o; };
    nuc.forEach((d) => put(d, 362, 241, 0.3, 0, 0, 0));
    put(one, 592, 241, 0.3, 0, 0, 0);
    const land = { x: 780, y: 330 };
    const api = {
      el: svg,
      show(i, animate) {
        const g = parts[i]; g.style.transition = animate && !still() ? 'opacity 600ms ease' : 'none'; g.style.opacity = 1;
        if (i === 2) nuc.forEach((d, k) => put(d, +d.dataset.tx, +d.dataset.ty, 1, animate ? 700 : 0, animate ? k * 8 : 0, 1));
        if (i === 3) {
          const go = () => {
            hits.forEach((d, k) => { d.style.transition = still() ? 'none' : `transform 700ms ease-in-out ${k * 40}ms, opacity 300ms ease ${700 + k * 40}ms`; d.style.transform = 'translate(776px, 241px) scale(0.6)'; });
            put(one, 776, 241, 0.3, 0, 0, 0);
            setTimeout(() => { hits.forEach((d) => { d.style.opacity = 0; }); put(one, 776, 241, 1, 0, 0, 1); setTimeout(() => put(one, land.x, land.y, 1, 700, 0, 1), 60); }, animate && !still() ? 1100 : 0);
          };
          if (animate && !still()) setTimeout(go, 900); else { hits.forEach((d) => { d.style.transition = 'none'; d.style.opacity = 0; }); put(one, land.x, land.y, 1, 0, 0, 1); }
        }
      },
      showAll() { [0, 1, 2, 3].forEach((i) => api.show(i, false)); },
    };
    return api;
  }
  LABSTEP[2] = function labStep3(ctx) {
    const { cs, st } = ctx, ui = LUI(), vars = ctx.vars();
    if (!ctx.cache.pipe) ctx.cache.pipe = methodsPipeline(ctx);
    const M = cs.methods, ck = M.check;
    const keys = ['participants', 'tissue', 'measure', 'analysis'];
    const blocks = keys.map((k, i) => { const b = labBlock(ui.methods[k], h('p', {}, richNodes(M[k], vars)), i + 1); b.classList.add('reveal'); return b; });
    const feedback = h('p', { class: 'mfeed', 'aria-live': 'polite' });
    const showFeed = () => { const ok = st.methodsPick === ck.correct; feedback.textContent = st.methodsPick ? (ok ? ck.right : ck.wrong) : ''; feedback.classList.toggle('good', ok); };
    const seg = segmented({
      name: 'meth', aria: ck.question, value: st.methodsPick, options: list(ck.options).map((o) => ({ id: o, label: o })),
      onChange: (id) => { st.methodsPick = id; if (id === ck.correct) st.methodsOk = true; ctx.save(); showFeed(); if (ctx.pillEl) ctx.pillEl.classList.toggle('dim', !st.methodsOk); },
    });
    const checkBlock = h('div', { class: 'mcheck reveal' }, h('p', { class: 'mq' }, ck.question), seg.el, feedback);
    const methVis = h('div', { class: 'vmeth' }, ctx.cache.pipe.el, checkBlock);
    const all = !!st.methodsSeen || still();
    if (all) { blocks.concat([checkBlock]).forEach((b) => b.classList.add('in')); ctx.cache.pipe.showAll(); }
    ctx.methodsCheck = checkBlock;
    const after = () => {
      showFeed();
      if (all) return;
      const T = [0, 1700, 3400, 5200];
      const tms = blocks.map((b, i) => setTimeout(() => { b.classList.add('in'); ctx.cache.pipe.show(i, true); }, T[i]));
      tms.push(setTimeout(() => { checkBlock.classList.add('in'); st.methodsSeen = true; ctx.save(); }, T[3] + 2200));
      ctx.cache.pipeTimers = tms;
    };
    return {
      vis: methVis, after,
      read: [blocks],
      pill: { label: ui.pills.run, dim: !st.methodsOk, onclick: () => { if (!st.methodsOk) { const b = seg.el.querySelector('button'); if (b) b.focus(); return; } ctx.next(); } },
    };
  };

  /* ---------- step 04: the data, the test, and the verdict on the student's own hypothesis ---------- */
  const labTints = (base) => { const bg = css('--bg', '#17171B'); return [base, hexMix(base.length === 7 ? base : '#FBE9CF', bg.length === 7 ? bg : '#17171B', 0.38), hexMix(base.length === 7 ? base : '#FBE9CF', bg.length === 7 ? bg : '#17171B', 0.62)]; };
  LABSTEP[3] = function labStep4(ctx) {
    const { cs, st, plot, strip } = ctx, ui = LUI(), L = LABK();
    const S = ctx.S;
    const two = list(cs.views).length > 1;
    const S2 = two ? (ctx.cache.S2 = ctx.cache.S2 || labStats(cs, 1)) : null;
    const cur = () => (st.second && S2 ? S2 : S);
    const key = labVerdictKey(st.hyp, S.p, S.dir);
    const vars = ctx.vars(st.hyp, S);
    const V = (L.verdicts || {})[key] || {};
    const verdict = h('div', { class: 'rblock reveal verdict' },
      h('p', { class: 'vline1' }, h('mark', { class: 'marker' }, V.decision)), h('p', {}, richNodes(V.body, vars)),
      key === 'notSupported' && S.p < 0.1 ? h('p', {}, richNodes(L.verdicts.notSupportedTrend, vars)) : null);
    const caption = h('div', { class: 'vcap' }, h('p', {}, richNodes(cs.results.look, vars)), h('p', {}, richNodes(cs.results.shows, vars)));
    // CHECK: try to break the result
    const checkOut = h('div', { class: 'chkout', 'aria-live': 'polite' });
    const flickTimers = [];
    const kindsOf = (mode) => { const k = { age: 'age', sex: 'sex', apoe: 'apoe4' }[mode]; return { k, kinds: [...new Set(data.donors.map((d) => String(d[k])))].sort() }; };
    function renderCheck(mode) {
      flickTimers.splice(0).forEach(clearTimeout);
      checkOut.replaceChildren();
      st.check = mode; ctx.save();
      if (mode === 'none') { plot.colourBy(null); return; }
      const V2 = cur();
      if (mode === 'resample') {
        plot.colourBy(null);
        const R = labResample(cs, V2), v2 = ctx.vars(st.second ? null : st.hyp, V2);
        const fig = dm('', 'rsfig');
        const line = h('div', { class: 'rsline' }, h('p', {}, richNodes(L.resample, v2)), h('p', { class: 'soft' }, L.resampleExplain));
        const sign = (x) => (x > 0 ? '+' : x < 0 ? '-' : '') + num(Math.abs(x), V2.dec + 1);
        if (still()) { checkOut.append(line); return; }
        line.hidden = true;
        checkOut.append(h('div', { class: 'rsflick' }, fig), line);
        R.first5.forEach((x, i) => flickTimers.push(setTimeout(() => dmSet(fig, sign(x), true), i * 260)));
        flickTimers.push(setTimeout(() => { line.hidden = false; }, 5 * 260 + 200));
        return;
      }
      const { k, kinds } = kindsOf(mode);
      const tints = labTints(plot.cellColour);
      const tintOf = new Map(kinds.map((x, i) => [x, tints[Math.min(i, tints.length - 1)]]));
      plot.colourBy(new Map(data.donors.map((d) => [d.id, tintOf.get(String(d[k]))])));
      const legend = h('p', { class: 'legend' }, kinds.map((x) => h('span', {}, h('i', { class: 'ldot', style: `background:${tintOf.get(x)}` }), x)));
      const groups = V2.Q.groups;
      const table = h('table', { class: 'cnt' }, h('thead', {}, h('tr', {}, h('th', { scope: 'col', text: (L.tableColumns || {}).n }), kinds.map((x) => h('th', { scope: 'col', text: x })))),
        h('tbody', {}, groups.map((g) => h('tr', {}, h('th', { scope: 'row', text: g.name }), kinds.map((x) => h('td', { text: String(g.rows.filter((r) => String(r.donor[k]) === x).length) }))))));
      const lines = [V2.first, V2.last].map((g) => { const counts = kinds.map((x) => ({ x, n: g.rows.filter((r) => String(r.donor[k]) === x).length })).sort((a, b) => b.n - a.n)[0]; return g.n && counts.n / g.n > 0.7 ? h('p', { class: 'lop' }, fill(L.lopsided, { group: g.name, kind: counts.x, variable: ui.check[mode] })) : null; });
      checkOut.append(legend, table, ...lines.filter(Boolean));
    }
    const chk = segmented({ label: ui.check.label, name: 'chk', value: st.check || 'none', options: ['none', 'age', 'sex', 'apoe', 'resample'].map((id) => ({ id, label: ui.check[id] })), onChange: (id) => renderCheck(id) });
    const expl = h('div', { class: 'rblock reveal expl', hidden: true });
    const buildExpl = () => { const v2 = ctx.vars(null, S2); expl.replaceChildren(monoLabel(L.exploratoryLabel, 'p'), h('p', {}, richNodes(cs.results.exploratory, v2)), h('p', {}, richNodes(cs.results.exploratoryShows, v2))); expl.hidden = false; expl.classList.add('in'); };
    function showSecond(animate) {
      ctx.ind.set(null, S2.trendKey); plot.setView(1, animate); strip.update(S2, animate); buildExpl(); caption.hidden = true;   // the caption describes the first gene; the exploratory text takes over
      if (ctx.pillEl) ctx.pillEl.textContent = ui.pills.discuss;
    }
    const after = () => {
      ctx.ind.set(st.hyp, null);
      const finish = () => { ctx.ind.set(st.hyp, S.trendKey); verdict.classList.add('in'); st.revealed = true; st.verdict = key; ctx.save(); };
      if (st.revealed || still()) {
        plot.settle(); strip.update(st.second && S2 ? S2 : S, false); finish();
        if (st.second && S2) { plot.setView(1, false); ctx.ind.set(null, S2.trendKey); buildExpl(); }
      } else {
        strip.reset(); plot.reveal(() => { strip.update(S, true); setTimeout(finish, 1800); });
      }
      if (st.check && st.check !== 'none') renderCheck(st.check);
    };
    ctx.wantStrip = true;
    return {
      vis: ctx.plotPanel, caption, after,
      read: [verdict, expl, h('div', { class: 'rblock chk' }, chk.el, h('p', { class: 'soft' }, L.checkInvite), checkOut)],
      pill: {
        label: two && !st.second ? ui.pills.second : ui.pills.discuss,
        onclick: () => { if (two && !st.second) { st.second = true; ctx.save(); showSecond(true); return; } ctx.next(); },
      },
    };
  };

  /* ---------- step 05: what it means, its limits, how it compares with the published study, and a short abstract to keep ---------- */
  function labAbstract(ctx) {
    const { cs, st } = ctx, S = ctx.S, A = cs.abstract, vars = ctx.vars(st.hyp, S);
    const key = st.verdict || labVerdictKey(st.hyp, S.p, S.dir);
    return [A.background, A.aim, A.result, A.conclusion[key]].map((t) => fill(t, vars)).join(' ');
  }
  LABSTEP[4] = function labStep5(ctx) {
    const { cs, st, plot, strip } = ctx, ui = LUI(), L = LABK(), D = cs.discussion;
    const S = ctx.S, vars = ctx.vars(st.hyp, S);
    const cases = list(data.caseStudies), at = cases.findIndex((c) => c.id === cs.id), isLast = at === cases.length - 1;
    // the finished plot stays, with its pins; the indicator above it holds both glyphs
    const after = () => { plot.settle(); plot.setView(0, false); ctx.ind.set(st.hyp, S.trendKey); strip.update(S, false); };
    ctx.wantStrip = true;
    // your conclusion: the claim, with each blank an inline Segmented choice and one line of feedback
    const feeds = {};
    const claim = h('p', { class: 'claim' }, list(D.claim.parts).map((part) => {
      if (typeof part === 'string') return fillNodes(part, vars);
      const feed = h('p', { class: 'cfeed', 'aria-live': 'polite' });
      const show = () => { const v = st.claim[part.blank]; feed.textContent = v ? (v === part.correct ? part.right : part.wrong) : ''; feed.classList.toggle('good', v === part.correct); };
      feeds[part.blank] = { feed, show };
      const seg = segmented({ name: 'cl-' + part.blank, aria: part.blank, value: st.claim[part.blank], inline: true, options: part.options.map((o) => ({ id: o, label: o })), onChange: (id) => { st.claim[part.blank] = id; ctx.save(); show(); } });
      show();
      return seg.el;
    }));
    const conclusion = labBlock(ui.discussion.conclusion, [claim, Object.values(feeds).map((f) => f.feed)], 1);
    // limitations: select the ones that apply; Check marks each with its reason (no score)
    const lim = D.limits, sel = new Set(list(st.limits.sel));
    const limEls = lim.options.map((o, i) => {
      const reason = h('span', { class: 'limr', hidden: true }); const stat = h('span', { class: 'lims', hidden: true });
      const btn = h('button', { type: 'button', class: 'lim', 'aria-pressed': String(sel.has(i)), 'data-k': 'lim-' + i, onclick: () => { if (st.limits.checked) return; if (sel.has(i)) sel.delete(i); else sel.add(i); btn.setAttribute('aria-pressed', String(sel.has(i))); st.limits.sel = [...sel]; ctx.save(); } },
        h('span', { class: 'limt' }, fillNodes(o.statement, vars)), stat, reason);
      return { btn, stat, reason, o };
    });
    const mark = () => limEls.forEach(({ btn, stat, reason, o }) => { stat.hidden = false; stat.textContent = o.applies ? ui.discussion.applies : ui.discussion.notApplies; reason.hidden = false; reason.replaceChildren(...fillNodes(o.reason, vars)); btn.classList.add('marked'); btn.classList.toggle('yes', o.applies); btn.disabled = true; });
    if (st.limits.checked) mark();
    const checkLink = link(ui.discussion.checkButton, () => { st.limits.checked = true; ctx.save(); mark(); checkLink.disabled = true; }, { 'data-k': 'limcheck' });
    if (st.limits.checked) checkLink.disabled = true;
    const limits = labBlock(ui.discussion.limitations, [h('div', { class: 'lims' }, limEls.map((x) => x.btn)), checkLink], 2);
    // the published study
    const published = labBlock(ui.discussion.published, [h('p', {}, richNodes(D.published, vars)), h('p', {}, linkOut(D.publishedUrl, D.publishedUrl)), h('p', { class: 'soft' }, L.teachingNote)], 3);
    // next question: opens Solo explore with the dials set for it
    const nextQ = labBlock(ui.discussion.next, h('p', {}, link(D.next, () => { state.sandbox = Object.assign({}, D.nextPreset); state.snapshotMade = false; go('explore'); }, { 'data-k': 'nextq' })), 4);
    // the abstract: four sentences assembled from what the student did and the real numbers
    const text = labAbstract(ctx);
    const flash = (btn) => { const t = tickSvg(); btn.append(t); setTimeout(() => t.remove(), 1600); };
    const copyBtn = link(ui.abstract.copy, () => { try { navigator.clipboard.writeText(text).then(() => flash(copyBtn), () => {}); } catch (e) { /* clipboard blocked */ } }, { 'data-k': 'abscopy' });
    const saveBtn = link(ui.abstract.save, () => {
      const all = list(store.get('findings')).filter((f) => f.id !== 'lab:' + cs.id);
      all.push({ id: 'lab:' + cs.id, source: 'lab', investigation: cs.id, title: cs.plainTitle, hypothesis: st.hyp, verdict: st.verdict || labVerdictKey(st.hyp, S.p, S.dir), p: S.pText, text, savedAt: new Date().toISOString() });
      store.set('findings', all); st.saved = true; ctx.save(); flash(saveBtn);
    }, { 'data-k': 'abssave' });
    const abstract = h('div', { class: 'rblock abstract' }, monoLabel(L.abstractTitle, 'p'), h('p', { class: 'abstext', 'data-k': 'abstract' }, text), h('div', { class: 'links' }, copyBtn, saveBtn), h('p', { class: 'soft' }, L.abstractNote));
    return {
      vis: ctx.plotPanel, after,
      read: [conclusion, limits, published, nextQ, abstract],
      pill: {
        label: isLast ? ui.pills.own : ui.pills.next,
        onclick: () => { st.finished = true; st.verdict = st.verdict || labVerdictKey(st.hyp, S.p, S.dir); ctx.save(); if (isLast) go('explore'); else labOpen(cases[at + 1].id); },
      },
    };
  };

  function secLab(def, n) {
    const lab = LABK(), cases = list(data.caseStudies);
    const host = h('div', { class: 'labhost' });
    labRT.host = host; labRT.def = def;
    host.append(labPicker());
    const sec = sectionEl(def, 'labsec', head(n, def, lab.heading, lab.intro), host, null);
    // a return visit resumes where the student left off
    const last = store.get('lab.last');
    if (last && byId(cases, last)) { const m = labGet(last); if (m.step > 0 || m.max > 0 || m.locked) requestAnimationFrame(() => labOpen(last, { quiet: true })); }
    labRT.fns = {
      verdictKey: labVerdictKey, stats: labStats, resample: labResample,
      // the abstract for one investigation under one hypothesis, as the student would see it (used by the checks)
      abstractFor: (id, hyp) => { const c = byId(data.caseStudies, id), S = labStats(c, 0); const fake = { cs: c, S, st: { hyp, verdict: labVerdictKey(hyp, S.p, S.dir) }, vars: (hy, S2) => labVars(c, S2 || S, hy) }; return labAbstract(fake); },
      verdictFor: (id, hyp) => { const c = byId(data.caseStudies, id), S = labStats(c, 0); return { key: labVerdictKey(hyp, S.p, S.dir), p: S.p, pText: S.pText, dir: S.dir, evidence: S.evidence, n: [S.first.n, S.last.n], trend: S.trendKey }; },
    };
    sec._labRT = labRT;   // read by the checks
    return sec;
  }

  /* 006 · working solo: the next step after the guided questions */
  function secExplore(def, n) {
    const lab = data.lab;
    const ex = data.explore || {};
    const box = h('div', { style: 'display:flex;flex-direction:column;gap:28px' });
    const action = h('div', { style: 'display:contents' });
    const paint = (focus) => keepScroll(box, () => { const [b, a] = view(); box.replaceChildren(...b.flat(Infinity).filter(Boolean)); action.replaceChildren(...a.flat(Infinity).filter(Boolean)); focusIn(box, focus) || focusIn(action, focus); });
    hooks.explore = paint;
    function view() {
      if (!state.sandbox) { const first = list(lab.launchpads)[0] || list(data.series)[0] || {}; state.sandbox = { metric: first.metric, cellType: first.cellType, grouping: first.grouping || (list(data.groupings)[0] || {}).id }; }
      const sb = state.sandbox;
      const metricsWithData = list(data.metrics).filter((m) => list(data.series).some((x) => x.metric === m.id));
      const cellsFor = (metricId) => list(data.cellTypes).filter((c) => seriesOf(metricId, c.id));
      if (!metricsWithData.some((m) => m.id === sb.metric)) sb.metric = (metricsWithData[0] || {}).id;
      if (!cellsFor(sb.metric).some((c) => c.id === sb.cellType)) sb.cellType = (cellsFor(sb.metric)[0] || {}).id;
      if (!groupingOf(sb.grouping)) sb.grouping = (list(data.groupings)[0] || {}).id;
      const Q = buildQuestion(sb);
      const b = lab.builder || {};
      const select = (key, options, value, onchange, name) => h('select', { 'data-k': key, 'aria-label': name || key, onchange: (ev) => { onchange(ev.target.value); state.snapshotMade = false; paint(key); } }, options.map((o) => h('option', { value: o.id, selected: o.id === value }, label(o))));
      const pads = list(lab.launchpads);
      const tints = [css('--peri', '#8F92E6'), css('--rose', '#E9A3A0'), css('--coral', '#F28B74')];
      const pick = (id) => { sb.cellType = id; state.snapshotMade = false; paint('orb-' + id); };
      return [[
        pads.length > 0 && h('ul', { class: 'tiles' }, pads.map((p, i) => h('li', { style: 'display:flex' }, h('button', { type: 'button', class: tileClass(i), style: `--tint:${tints[i % 3]};width:100%`, 'aria-pressed': p.metric === sb.metric && p.cellType === sb.cellType && p.grouping === sb.grouping ? 'true' : 'false', 'data-k': 'pad-' + p.id,
          onclick: () => { state.sandbox = { metric: p.metric, cellType: p.cellType, grouping: p.grouping }; state.snapshotMade = false; paint('pad-' + p.id); } },
          monoLabel(label(cellOf(p.cellType))), h('span', { class: 't', text: p.title || '' }), isText(p.blurb) && h('span', { class: 's', text: p.blurb }))))),
        h('p', { class: 'builder' }, b.lead || '', ' ',
          select('metric', metricsWithData, sb.metric, (v) => { sb.metric = v; }, b.lead), ' ', b.mid1 || '', ' ',
          select('grouping', list(data.groupings), sb.grouping, (v) => { sb.grouping = v; }, b.mid1), ' ', b.mid2 || '', ' ',
          h('span', { text: label(cellOf(sb.cellType)) }), b.end || ''),
        h('div', { style: 'display:flex;flex-direction:column;gap:14px' }, monoLabel(ex.cellLabel, 'p', null, { id: 'orbs-label' }),
          orbGroup(cellsFor(sb.metric), sb.cellType, pick, ex.cellLabel, state.showAllCells, () => { state.showAllCells = true; paint('orb-' + sb.cellType); })),
        Q && panel(colourOf(cellOf(sb.cellType)), '', [chartBlock(Q, { explain: ex.explain, curious: null })]),
        state.snapshotMade && h('div', { class: 'bridge', role: 'status' }, para(lab.snapshotDone, 'soft'),
          data.prize && isText(lab.snapshotBridge) && h('a', { class: 'link', href: '#prize' }, fillNodes(lab.snapshotBridge), arrow('→')))],
      [Q && pill(lab.snapshotLabel, async () => { try { saveBlob(await composeCard(Q, true), fileStem(Q) + '-snapshot.png'); } catch (e) { /* the picture could not be made on this device */ } state.snapshotMade = true; state.didWork = true; if (hooks.further) hooks.further(); paint('snapshot'); }, { 'data-k': 'snapshot' })]];
    }
    paint(null);
    return sectionEl(def, 'explore', head(n, def, ex.heading || lab.heading, ex.intro), box, action);
  }

  /* 007 · take it further: the prize, then the three side pages as a tile row */
  function secFurther(def, n) {
    const f = data.further;
    const prize = f.prize || {};
    const body = h('p', {});
    const refresh = () => body.replaceChildren(...fillNodes(state.didWork && isText(prize.bodyAfterWork) ? prize.bodyAfterWork : prize.body));
    hooks.further = refresh;
    refresh();
    const lines = Object.fromEntries(list(f.doors).map((d) => [d.page, d.line]));
    if (data.prize && !lines.prize) lines.prize = data.prize.intro;
    const pages = TABS.filter((p) => data[p]);
    const tints = [css('--coral', '#F28B74'), css('--peri', '#8F92E6'), css('--rose', '#E9A3A0')];
    const visual = [
      data.prize && panel(css('--coral', '#F28B74'), 'prizepanel', [isText(prize.badge) && h('div', {}, chip(fill(prize.badge))), h('p', { class: 'lead' }, fillNodes(prize.heading)), body]),
      pages.length > 0 && h('div', { style: 'display:flex;flex-direction:column;gap:14px;margin-top:40px' }, monoLabel(f.tilesLabel, 'p'),
        h('ul', { class: 'tiles' }, pages.map((p, i) => h('li', { style: 'display:flex' }, h('a', { class: tileClass(i), style: `--tint:${tints[i % 3]};width:100%`, href: '#' + p },
          h('span', { class: 't', text: (data.nav || {})[p] || p }), isText(lines[p]) && h('span', { class: 's' }, fillNodes(lines[p])))))))];
    return sectionEl(def, 'further', head(n, def, f.heading, null), visual, data.prize ? pillLink(prize.cta, '#prize') : null);
  }

  function renderHome() {
    hooks = {};
    homeSecs = homeSections();
    const build = { question: secTitle, video: secVideo, poll: secPoll, pivot: secPivot, lab: secLab, explore: secExplore, further: secFurther };
    return h('div', { class: 'view home' }, homeSecs.map((d, i) => build[d.id](d, i + 1)));
  }

  /* ---------- the essay prize, UCAS and teachers pages ---------- */

  const countWords = (t) => (String(t).trim().match(/\S+/g) || []).length;
  const psec = (...kids) => h('section', { class: 'psec' }, kids.flat(Infinity).filter(Boolean));
  const h2 = (t) => (isText(t) ? h('h2', {}, fillNodes(t)) : null);
  const pageHead = (title, intro) => h('header', { class: 'psec' }, h('h1', { tabindex: '-1' }, fillNodes(title)), para(intro, 'lead'));
  const pTint = (i) => [css('--coral', '#F28B74'), css('--peri', '#8F92E6'), css('--rose', '#E9A3A0'), css('--cream', '#FBE9CF')][i % 4];

  function renderPrize() {
    const p = data.prize;
    const cfg = data.config || {};
    const draft = store.get('essay') || {};
    const sections = list(p.sections);
    const areas = [];
    let timer = 0;
    const totalText = h('span', { class: 'tt' });
    const fillBar = h('span', { class: 'fill' });
    const scale = (p.wordsMax || 500) * 1.2;
    const bar = h('div', { class: 'totalbar', role: 'status' }, totalText, h('div', { class: 'track2' }, h('span', { class: 'range', style: `left:${(p.wordsMin / scale) * 100}%;width:${((p.wordsMax - p.wordsMin) / scale) * 100}%` }), fillBar));
    const refresh = () => {
      let sum = 0;
      areas.forEach(({ sec, area, counter }) => {
        const c = countWords(area.value); sum += c;
        counter.textContent = fill(p.wordCount, { count: c, target: sec.target });
        counter.classList.toggle('near', c >= 0.85 * (sec.target || 0) && c <= 1.15 * (sec.target || 0));
      });
      totalText.textContent = fill(p.totalCount, { count: sum });
      fillBar.style.width = Math.min(100, (sum / scale) * 100) + '%';
    };
    const save = () => { clearTimeout(timer); timer = setTimeout(() => { const out = {}; areas.forEach(({ sec, area }) => { out[sec.id] = area.value; }); store.set('essay', out); }, 400); };
    const hasDeadline = isText(cfg.essayDeadline) && cfg.essayDeadline !== 'PLACEHOLDER';
    const boxes = sections.map((sec, i) => {
      const area = h('textarea', { id: 'essay-' + sec.id, rows: String(Math.max(4, Math.round((sec.target || 100) / 22))), 'aria-describedby': `essay-${sec.id}-hint essay-${sec.id}-count`, oninput: () => { refresh(); save(); } });
      area.value = draft[sec.id] || '';
      const counter = h('p', { class: 'count', id: `essay-${sec.id}-count` });
      areas.push({ sec, area, counter });
      return panel(pTint(i), 'field', [h('label', { for: 'essay-' + sec.id, class: 'label', text: sec.label || sec.id }), h('p', { class: 'soft', id: `essay-${sec.id}-hint`, text: sec.prompt || '' }), area, counter]);
    });
    const text = () => areas.map(({ sec, area }) => `${sec.label || sec.id}\n${area.value.trim()}`).join('\n\n');
    const copy = link(p.copyLabel, (ev) => {
      const btn = ev.currentTarget;
      const fallback = () => { const a = areas.find((x) => x.area.value) || areas[0]; if (a) { a.area.focus(); a.area.select(); } btn.textContent = ui('copySelected'); };
      try { if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text()).then(() => { btn.textContent = ui('copied'); }, fallback); else fallback(); } catch (e) { fallback(); }
    });
    const clear = link(p.clearLabel, () => { areas.forEach(({ area }) => { area.value = ''; }); store.del('essay'); refresh(); });
    refresh();
    const levels = list(p.rubricLevels);
    const view = h('div', { class: 'page' },
      pageHead(p.heading, p.intro),
      isText(p.submitLabel) && psec(h2(p.submitHeading), h('div', { class: 'actions' }, formButton(cfg.essayFormUrl, p.submitLabel, p.submitPending, 'essay-pending')), paras(p.submitPrivacy, 'soft')),
      sections.length > 0 && psec(h2(p.builderHeading), para(p.builderIntro), para(p.originalityNote, 'soft'), boxes,
        list(p.checklist).length > 0 && panel(pTint(3), '', [monoLabel(p.checklistHeading, 'p'), h('ul', { class: 'ticks' }, list(p.checklist).map((c) => h('li', { text: c })))]),
        h('div', { class: 'links' }, copy, clear)),
      list(p.rubric).length > 0 && levels.length > 0 && psec(h2(p.rubricHeading), para(p.rubricNote, 'soft'),
        panel(pTint(1), '', [h('div', { class: 'tablewrap' }, h('table', { class: 'rubric' },
          h('thead', {}, h('tr', {}, h('th', { scope: 'col', text: p.rubricCriterionLabel || '' }), levels.map((l) => h('th', { scope: 'col', text: l })))),
          h('tbody', {}, list(p.rubric).map((r) => h('tr', {}, h('th', { scope: 'row', text: r.criterion || '' }), levels.map((_, i) => h('td', { text: list(r.levels)[i] || '–' })))))))])),
      list(p.rules).length > 0 && psec(h2(p.rulesHeading), h('ul', { class: 'ticks' }, list(p.rules).map((r) => h('li', {}, fillNodes(r)))), hasDeadline && para(p.deadlineLabel)),
      bar);
    // the running total is on screen only while the four boxes are
    if (boxes.length) {
      const place = () => {
        const r = boxes.map((b) => b.getBoundingClientRect());
        bar.classList.toggle('show', Math.min(...r.map((x) => x.top)) < window.innerHeight * 0.9 && Math.max(...r.map((x) => x.bottom)) > 0);
      };
      window.addEventListener('scroll', place, { passive: true });
      window.addEventListener('resize', place);
      pageCleanup = () => { window.removeEventListener('scroll', place); window.removeEventListener('resize', place); };
      requestAnimationFrame(place);
    }
    return view;
  }

  function renderUcas() {
    const u = data.ucas;
    return h('div', { class: 'page' },
      pageHead(u.heading || (data.nav || {}).ucas, u.intro),
      (isText(u.weak) || isText(u.strong)) && psec(h2(u.statementHeading), para(u.statementIntro),
        h('div', { class: 'versus' },
          isText(u.weak) && panel(pTint(2), '', [monoLabel(u.weakLabel, 'p'), h('blockquote', { text: u.weak })]),
          isText(u.strong) && panel(pTint(1), '', [monoLabel(u.strongLabel, 'p'), h('blockquote', { text: u.strong })])),
        para(u.statementWarning, 'callout'),
        list(u.statementWhy).length > 0 && [monoLabel(u.statementWhyHeading, 'p'), h('ul', { class: 'ticks' }, list(u.statementWhy).map((x) => h('li', { text: x })))]),
      list(u.comp).length > 0 && psec(h2(u.compHeading), paras(u.comp),
        u.compLink && isUrl(u.compLink.url) && h('p', {}, linkOut(u.compLink.url, u.compLink.label || u.compLink.url))),
      list(u.founder).length > 0 && psec(h2(u.founderHeading),
        h('blockquote', { class: 'founder' }, paras(u.founder), isText(u.founderSign) && monoLabel(u.founderSign, 'footer'))));
  }

  function renderTeachers() {
    const t = data.teachers;
    const cfg = data.config || {};
    return h('div', { class: 'page' },
      pageHead(t.heading || (data.nav || {}).teachers, t.intro),
      list(t.value).length > 0 && psec(h2(t.valueHeading), h('ul', { class: 'ticks' }, list(t.value).map((x) => h('li', { text: x })))),
      list(t.curriculum).length > 0 && psec(h2(t.curriculumHeading),
        h('ul', { class: 'tiles' }, list(t.curriculum).map((c, i) => h('li', { class: 'card' },
          isUrl(c.url) ? h('p', {}, linkOut(c.url, c.spec || c.url)) : monoLabel(c.spec, 'p'), h('ul', { class: 'ticks' }, list(c.topics).map((x) => h('li', { text: x }))))))),
      isText(t.sensitivity) && psec(h2(t.sensitivityHeading), para(t.sensitivity)),
      isText(t.packLabel) && psec(h2(t.packHeading), para(t.packBody),
        h('div', { class: 'actions' }, formButton(cfg.teacherFormUrl, t.packLabel, t.packPending, 'pack-pending'),
          isUrl(cfg.teacherPackUrl) && isText(t.packDownloadLabel) && linkOut(cfg.teacherPackUrl, t.packDownloadLabel))),
      list(t.code).length > 0 && psec(h2(t.codeHeading), h('ol', { class: 'steps' }, list(t.code).map((x) => h('li', { text: x })))));
  }

  /* ---------- shell: top bar, rail, glow, footer, review mode, routing ---------- */

  const TABS = ['prize', 'ucas', 'teachers'];
  const availableTabs = () => TABS.filter((id) => data[id]);
  const parseHash = () => {
    const raw = location.hash;
    return { check: /#check$/.test(raw), key: decodeURIComponent(raw.replace(/#check$/, '').replace(/^#/, '')) };
  };
  const hashFor = (id) => '#' + id + (checkMode ? '#check' : '');
  // Move to a home section: a smooth, site-started scroll, and the address follows without adding a history entry.
  function go(id) {
    if (state.tab !== 'home') { location.hash = hashFor(id); return; }
    if (parseHash().key !== id) history.replaceState(null, '', hashFor(id));
    scrollToId(id);
  }

  function renderNav() {
    const nav = $('tabs');
    const bar = $('topbar');
    nav.setAttribute('aria-label', ui('site'));
    const first = homeSecs[0] ? homeSecs[0].id : 'question';
    const closeAll = () => { bar.classList.remove('open', 'parts-open'); menu.setAttribute('aria-expanded', 'false'); menu.textContent = ui('menu'); partsBtn.setAttribute('aria-expanded', 'false'); };
    const menu = h('button', { type: 'button', class: 'chip menu', 'aria-expanded': 'false', 'aria-controls': 'navlinks', text: ui('menu'), onclick: (ev) => { const open = !bar.classList.contains('open'); closeAll(); bar.classList.toggle('open', open); ev.currentTarget.setAttribute('aria-expanded', String(open)); ev.currentTarget.textContent = open ? ui('close') : ui('menu'); } });
    // the parts of the home page, named by their chapter openers
    const parts = homeSecs.filter((d) => isText(d.title));
    const partsBtn = h('button', { type: 'button', class: 'chip partsbtn', 'aria-expanded': 'false', 'aria-controls': 'partlinks', text: ui('sections'), onclick: (ev) => { const open = !bar.classList.contains('parts-open'); closeAll(); bar.classList.toggle('parts-open', open); ev.currentTarget.setAttribute('aria-expanded', String(open)); } });
    const partList = h('ul', { class: 'partlinks', id: 'partlinks' }, parts.map((d) => h('li', {}, h('a', { href: hashFor(d.id), 'data-k': 'part-' + d.id, onclick: (ev) => { closeAll(); if (state.tab === 'home') { ev.preventDefault(); go(d.id); } } }, h('span', { class: 'pk', text: d.kicker || '' }), ' ', d.title))));
    nav.replaceChildren(
      h('a', { class: 'brand', href: hashFor(first), onclick: (ev) => { if (state.tab === 'home') { ev.preventDefault(); go(first); } }, text: data.meta.title || '' }),
      h('div', { class: 'navright' },
        parts.length ? partsBtn : null, parts.length ? partList : null,
        h('ul', { class: 'navlinks', id: 'navlinks' }, availableTabs().map((id) => h('li', {}, h('a', { href: '#' + id, 'aria-current': state.tab === id ? 'page' : null, onclick: () => closeAll(), text: (data.nav || {})[id] || id })))),
        menu));
  }


  function renderCredits() {
    const m = data.meta;
    const f = data.footer || {};
    const line = (...kids) => { const real = kids.flat().filter(Boolean); return real.length ? h('p', {}, real) : null; };
    const lk = (text, url) => (isUrl(url) ? linkOut(url, text) : text);
    const source = [m.source, m.dataset].filter(isText).join(' — ');
    $('credits').replaceChildren(h('div', {},
      (source || isText(m.citation)) && line(isText(f.dataLabel) && f.dataLabel + ' ', source && lk(source, m.sourceUrl), source && isText(m.citation) && '. ', isText(m.citation) && lk(m.citation, m.citationUrl), '.'),
      isText(m.licence) && line(isText(f.licenceLabel) && f.licenceLabel + ' ', lk(m.licence, m.licenceUrl), '.'),
      isText(m.accessed) && line(isText(f.accessedLabel) && f.accessedLabel + ' ', fmtDate(m.accessed), '.'),
      isText(f.privacy) && line(f.privacy),
      data.poll && isText(data.poll.retakeLabel) && h('p', {}, h('button', { type: 'button', class: 'link', id: 'retake', hidden: !state.poll.submitted, onclick: () => { if (hooks.retake) hooks.retake(); else { store.del('poll'); Object.assign(state.poll, { submitted: null, answers: {}, classCode: '', index: 0, phase: 'ask', codeOpen: false }); location.hash = hashFor('poll'); } } }, data.poll.retakeLabel)),
      m.PLACEHOLDER && isText(f.buildNote) && line(f.buildNote)));
  }

  /* Review mode: open any page with #check on the end of the address. Every piece of text that still says PLACEHOLDER is
     outlined and counted in the corner, with any other failure (a missing video file). Nothing links to it. */
  let checkMode = false;
  let checkObserver = null;
  function markPlaceholders() {
    document.querySelectorAll('.ph').forEach((n) => n.classList.remove('ph'));
    const found = new Set();
    for (const root of [main, $('credits')]) {
      const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let t = walk.nextNode(); t; t = walk.nextNode()) if (t.nodeValue.includes('PLACEHOLDER') && t.parentElement) found.add(t.parentElement);
    }
    found.forEach((el) => el.classList.add('ph'));
    const box = $('phcount');
    if (box) box.replaceChildren(h('span', { text: fill(ui('checkCount'), { count: found.size }) }), ...[...checkIssues].map((x) => h('span', { class: 'issue', text: x })));
  }
  function syncCheck() {
    const want = parseHash().check;
    if (want === checkMode && (!want || checkObserver)) return;
    checkMode = want;
    const old = $('phcount');
    if (checkObserver) { checkObserver.disconnect(); checkObserver = null; }
    document.querySelectorAll('.ph').forEach((n) => n.classList.remove('ph'));
    if (old) old.remove();
    if (!checkMode) return;
    document.body.append(h('div', { id: 'phcount', role: 'status' }));
    let queued = false;
    checkObserver = new MutationObserver(() => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; markPlaceholders(); }); });
    [main, $('credits')].forEach((r) => checkObserver.observe(r, { childList: true, subtree: true, characterData: true }));
    markPlaceholders();
  }

  /* The ambient glow: one fixed layer. Its tint and position ease towards what the current section declares, 6% a frame. */
  const glow = { cur: null, target: null, frame: 0, io: null, ratios: new Map() };
  const tintRgb = (name) => rgbOf(css('--' + name, '#F28B74'));
  function glowLoop() {
    glow.frame = 0;
    const c = glow.cur;
    const t = glow.target;
    let moving = false;
    for (let i = 0; i < 5; i += 1) { const d = t[i] - c[i]; if (Math.abs(d) > 0.2) { c[i] += d * 0.06; moving = true; } else c[i] = t[i]; }
    const el = $('ambient');
    el.style.setProperty('--gx', c[0].toFixed(2) + '%'); el.style.setProperty('--gy', c[1].toFixed(2) + '%');
    el.style.setProperty('--tr', Math.round(c[2])); el.style.setProperty('--tg', Math.round(c[3])); el.style.setProperty('--tb', Math.round(c[4]));
    if (moving) glow.frame = requestAnimationFrame(glowLoop);
  }
  function glowTo(sec) {
    const [r, g, b] = tintRgb(sec.dataset.tint || 'coral');
    glow.target = [Number(sec.dataset.glowX) || 50, Number(sec.dataset.glowY) || 0, r, g, b];
    if (!glow.cur || still()) glow.cur = glow.target.slice();
    if (!glow.frame) glow.frame = requestAnimationFrame(glowLoop);
  }

  /* The rail, the section tracker and the reveal */
  let revealIO = null;
  let trackFrame = 0;
  function sectionAtMid() {
    const mid = window.innerHeight * 0.4;
    let idx = 0; let frac = 0;
    homeSecs.forEach((d, i) => { const el = $(d.id); if (!el) return; const r = el.getBoundingClientRect(); if (r.top <= mid) { idx = i; frac = Math.min(1, Math.max(0, (mid - r.top) / (r.height || 1))); } });
    return { idx, frac };
  }
  function trackScroll() {
    if (trackFrame) return;
    trackFrame = requestAnimationFrame(() => {
      trackFrame = 0;
      if (state.tab !== 'home' || !homeSecs.length) { document.body.classList.remove('past-title'); return; }
      const titleEl = $(homeSecs[0].id);
      document.body.classList.toggle('past-title', !!titleEl && titleEl.getBoundingClientRect().bottom < 64);
      const { idx, frac } = sectionAtMid();
      const cur = homeSecs[idx];
      if (cur.id !== state.cur) {
        state.cur = cur.id;
        if (parseHash().key !== cur.id) history.replaceState(null, '', hashFor(cur.id));
      }
    });
  }
  function setupHome() {
    teardownHome();
    state.cur = null;
    const secs = [...main.querySelectorAll('.sec')];
    if (secs[0]) glowTo(secs[0]);
    if (!('IntersectionObserver' in window)) { secs.forEach((x) => x.classList.add('in')); trackScroll(); threadStart(); return; }
    // reveal once, as each section arrives
    revealIO = new IntersectionObserver((entries) => entries.forEach((e) => {
      if (!e.isIntersecting) return;
      e.target.classList.add('in');
      revealIO.unobserve(e.target);
    }), { threshold: 0.15 });
    secs.forEach((x) => revealIO.observe(x));
    // the glow follows whichever section fills most of the screen
    glow.ratios.clear();
    glow.io = new IntersectionObserver((entries) => {
      entries.forEach((e) => glow.ratios.set(e.target, e.intersectionRatio));
      let best = null; let bestR = 0;
      glow.ratios.forEach((r, el) => { const vis = r * el.offsetHeight; if (vis > bestR) { bestR = vis; best = el; } });
      if (best) glowTo(best);
    }, { threshold: [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1] });
    secs.forEach((x) => glow.io.observe(x));
    trackScroll();
    threadStart();
  }
  function teardownHome() {
    if (revealIO) { revealIO.disconnect(); revealIO = null; }
    if (glow.io) { glow.io.disconnect(); glow.io = null; }
    threadStop();
  }
  function setupPage() {
    teardownHome();
    const [r, g, b] = tintRgb(state.tab === 'ucas' ? 'peri' : state.tab === 'teachers' ? 'rose' : 'coral');
    glow.target = [80, 0, r, g, b];
    if (!glow.cur) glow.cur = glow.target.slice();
    if (!glow.frame) glow.frame = requestAnimationFrame(glowLoop);
  }
  document.addEventListener('keydown', (ev) => {
    if (ev.altKey || ev.ctrlKey || ev.metaKey || state.tab !== 'home') return;
    const t = ev.target;
    if (t && t.closest && t.closest('input, textarea, select, [contenteditable], [role="radiogroup"]')) return;
    const here = homeSecs[sectionAtMid().idx];
    const own = here && api[here.id];
    if (own && own.key && own.key(ev)) ev.preventDefault();
  });
  window.addEventListener('scroll', trackScroll, { passive: true });
  window.addEventListener('resize', trackScroll);

  let pageCleanup = null;
  function show() {
    const first = state.tab === '';
    const { key } = parseHash();
    syncCheck();
    const sectionIds = homeSecs.length ? homeSecs.map((x) => x.id) : KNOWN;
    const isSection = sectionIds.includes(key);
    const tab = availableTabs().includes(key) ? key : 'home';
    const changed = tab !== state.tab;
    state.tab = tab;
    document.body.dataset.tab = tab;
    if (changed) {
      if (pageCleanup) { pageCleanup(); pageCleanup = null; }
      cancelScroll();
      main.replaceChildren(tab === 'prize' ? renderPrize() : tab === 'ucas' ? renderUcas() : tab === 'teachers' ? renderTeachers() : renderHome());
      if (tab === 'home') setupHome(); else setupPage();
    }
    renderNav();
    document.title = [tab === 'home' ? '' : (data.nav || {})[tab], data.meta.title].filter(isText).join(' — ');
    if (tab === 'home') {
      // #poll, #lab and the rest open at their section; a fresh load jumps, a link inside the site glides
      if (isSection && $(key) && key !== homeSecs[0].id) { requestAnimationFrame(() => scrollToId(key, first || changed)); return; }
      // A device that already holds a finished poll opens at the pivot instead of making the student do it twice.
      if (first && !key && state.poll.submitted && $('pivot')) { requestAnimationFrame(() => scrollToId('pivot', true)); return; }
      if (first) return;
      if (changed) window.scrollTo(0, 0);
      else if (isSection && $(key)) scrollToId(key);
      trackScroll();
      return;
    }
    window.scrollTo(0, 0);
    const h1 = main.querySelector('h1');
    if (h1) h1.focus({ preventScroll: true });
    trackScroll();
  }

  function fail(message) {
    main.replaceChildren(h('div', { class: 'page' }, h('h1', { text: LOAD_FAIL[0] }), h('p', { class: 'lead', text: message }), h('p', { text: LOAD_FAIL[1] })));
  }

  async function start() {
    try {
      const res = await fetch(DATA_URL, { cache: 'no-cache' });
      if (!res.ok) throw new Error(`${DATA_URL}: ${res.status}`);
      data = await res.json();
      if (!data || typeof data !== 'object') throw new Error(DATA_URL);
      data.meta = data.meta || {};
    } catch (err) {
      data = null;
      fail(err && err.message ? err.message : DATA_URL);
      return;
    }
    const saved = store.get('poll');
    if (saved && saved.answers && isNum(saved.score)) { state.poll.submitted = saved; state.poll.classCode = saved.classCode || ''; state.poll.answers = Object.assign({}, saved.answers); state.poll.phase = 'result'; }
    const skip = document.querySelector('.skip');
    if (skip) skip.textContent = ui('skip');
    homeSecs = homeSections();
    renderCredits();
    show();
    window.addEventListener('hashchange', show);
  }

  // Offline support: the site's own files are cached so it still opens with no network.
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    window.addEventListener('load', () => { navigator.serviceWorker.register('sw.js').catch(() => {}); });
  }
  start();
})();
