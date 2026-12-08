/* "FIR & CONTINGENCY PROCEDURES" section, placed right after the page-1 briefing.
   For every overflown State: the calls to make before entering (time / distance before the boundary, worked out as
   UTC clock times from the FPL EET), en-route rules that differ from ICAO, the in-flight contingency (turn / offset)
   procedure with a small diagram, communication-failure and ATS-disruption differences. "ICAO STD" where the State
   has no difference. Rules come from fir_rules.js (curated from the Jeppesen e-AWM); States not curated yet show the
   Jeppesen page references from the library index. A UTC crossing timeline and a crossing sequence lead the section.
   Drawn with pdf-lib primitives (Helvetica / Courier) - the same layout as FirReport.swift.
   drawFirReport(null, fonts, D) is a dry run that only counts pages (the engine needs the count for page numbers). */
import { FIR_RULES } from './fir_rules.js';

const C = {
  navy: [0.051, 0.169, 0.298], navySub: [0.62, 0.71, 0.82], navyTxt: [0.79, 0.84, 0.91],
  ink: [0.082, 0.098, 0.118], ink2: [0.24, 0.27, 0.3], grey: [0.35, 0.38, 0.42], line: [0.89, 0.9, 0.92], card: [0.84, 0.85, 0.87],
  lane: [0.957, 0.961, 0.969], white: [1, 1, 1], head: [0.918, 0.937, 0.965],
  g: [0.114, 0.478, 0.243], gBg: [0.918, 0.961, 0.933], gBar: [0.84, 0.93, 0.87], gTxt: [0.08, 0.35, 0.18],
  a: [0.72, 0.43, 0], aBg: [1, 0.957, 0.89], aBar: [0.96, 0.65, 0.14], aRow: [1, 0.914, 0.8],
  r: [0.753, 0.086, 0.114], rBg: [0.988, 0.922, 0.925],
  b: [0.043, 0.361, 0.678], bBg: [0.933, 0.953, 0.984], bBar: [0.88, 0.92, 0.97],
};
const W1 = s => String(s ?? '').replace(/[–—−]/g, '-').replace(/°/g, ' deg').replace(/[‘’´`]/g, "'").replace(/[“”]/g, '"').replace(/[•●]/g, '-').replace(/…/g, '...').replace(/\u00a0/g, ' ').replace(/[^\x20-\x7E\xB7]/g, '?');
const pad2 = n => String(n).padStart(2, '0');
const hhmm = d => pad2(d.getUTCHours()) + pad2(d.getUTCMinutes());
const MIN = 60e3;
const KIND = { call: { c: 'r', t: 'CALL' }, level: { c: 'a', t: 'LEVEL' }, cpdlc: { c: 'b', t: 'CPDLC' } };
const CAT = { diff: { fill: 'aRow', txt: 'a', dot: 'aBar' }, std: { fill: 'gBar', txt: 'gTxt', dot: 'g' }, none: { fill: 'lane', txt: 'grey', dot: 'card' } };
const ABBR = { 'UNITED STATES': 'USA', 'UNITED KINGDOM': 'GBR', CANADA: 'CAN', ICELAND: 'ISL', NORWAY: 'NOR', DENMARK: 'DNK', GREENLAND: 'GRL', GERMANY: 'DEU', CZECH: 'CZE', SLOVAKIA: 'SVK', HUNGARY: 'HUN', ROMANIA: 'ROU', BULGARIA: 'BGR', POLAND: 'POL', 'UNITED ARAB EMIRATES': 'UAE', 'SAUDI ARABIA': 'KSA', CYPRUS: 'CYP', SYRIA: 'SYR', JORDAN: 'JOR', BAHRAIN: 'BHR', QATAR: 'QAT', OMAN: 'OMN', LEBANON: 'LBN', IRAQ: 'IRQ', KUWAIT: 'KWT', EGYPT: 'EGY', TURKIYE: 'TUR', TURKMENISTAN: 'TKM', UZBEKISTAN: 'UZB', KAZAKHSTAN: 'KAZ', KYRGYZSTAN: 'KGZ', TAJIKISTAN: 'TJK', AZERBAIJAN: 'AZE', GEORGIA: 'GEO', ARMENIA: 'ARM', AFGHANISTAN: 'AFG', PAKISTAN: 'PAK', INDIA: 'IND', BANGLADESH: 'BGD', 'HONG KONG': 'HKG', 'CHINA, P.R. OF': 'CHN', MONGOLIA: 'MNG', IRAN: 'IRN', RUSSIA: 'RUS', UKRAINE: 'UKR', BELARUS: 'BLR', MYANMAR: 'MMR', MACAO: 'MAC' };
const hasDiff = r => ['calls', 'entry', 'enroute', 'contingency', 'commfail', 'ats'].some(k => r[k]?.length);
const rng = a => { if (!a?.length) return '-'; const s = [...a].sort((x, y) => x - y).map(x => x + 1); const out = []; let a0 = s[0], p = s[0]; for (const x of s.slice(1)) { if (x === p + 1) { p = x; continue; } out.push(a0 === p ? `${a0}` : `${a0}-${p}`); a0 = p = x; } out.push(a0 === p ? `${a0}` : `${a0}-${p}`); return out.join(','); };

/* FIR crossings with UTC entry times: FPL EET (preferred) or the nav-log FIR rows scaled to the trip time */
export function firCrossings({ core, fpl, nav, stateOf, tko, t1 }) {
  const names = new Map(nav.firs.filter(f => f.code).map(f => [f.code, f.name]));
  const trip = (+t1 - +tko) / MIN;
  const cr = [{ code: core.dep, name: '', at: tko, dep: true }];
  if (fpl?.firs?.length) {
    for (const f of fpl.firs) {
      const at = new Date(+tko + (+f.eet.slice(0, 2) * 60 + +f.eet.slice(2)) * MIN);
      if (at < t1 && at >= tko) cr.push({ code: f.fir, name: names.get(f.fir) || '', at });
    }
  } else if (nav.firs.length && core.gd) {
    for (const f of nav.firs) cr.push({ code: f.code || '', name: f.name, at: new Date(+tko + Math.min(1, f.accd / core.gd) * trip * MIN) });
  }
  const out = [];
  for (const c of cr) { const last = out[out.length - 1]; if (last && last.code && last.code === c.code) continue; out.push(c); }
  out.forEach((c, i) => {
    c.b = i + 1 < out.length ? out[i + 1].at : t1;
    const st = stateOf(c.code, c.name);
    c.stRaw = st; c.state = st ? st.split('|')[0] : null;
  });
  return out;
}

/* data for the section */
export function buildFirReport({ core, cross, nav, lookup, appendixKeys, lib, tko, t1 }) {
  const DB = FIR_RULES;
  const trip = (+t1 - +tko) / MIN;
  const gs = core.gd && trip ? core.gd / (trip / 60) : 480;
  const route = new Set((nav.wpts || []).map(w => w.name));
  // events (calls / logon / level) before entering or leaving a State
  const events = [];
  for (let i = 1; i < cross.length; i++) {
    const prev = cross[i - 1], cur = cross[i], change = cur.state !== prev.state;
    const add = (c, st, exit) => {
      const lead = c.min != null ? c.min : c.nm / gs * 60, lead2 = c.min2 != null ? c.min2 : c.nm2 != null ? c.nm2 / gs * 60 : null;
      const a = new Date(+cur.at - lead * MIN), b = lead2 != null ? new Date(+cur.at - lead2 * MIN) : null;
      const unit = c.min != null ? 'MIN' : 'NM', v1 = c.min != null ? c.min : c.nm, v2 = c.min != null ? c.min2 : c.nm2;
      const label = `${v1}${v2 != null ? '-' + v2 : ''} ${unit} BEFORE ${exit ? 'EXIT' : 'ENTRY'}`;
      const time = `${c.min == null ? '~' : ''}${hhmm(a)}${b ? '-' + hhmm(b) : ''}Z`;
      let txt = c.txt;
      if (c.pts) { const hit = Object.keys(c.pts).filter(p => route.has(p)); if (hit.length) txt += ` Route: ${hit.map(p => p + ' ' + c.pts[p]).join(', ')}.`; }
      events.push({ cross: i, at: a, kind: c.kind || 'call', label, time, txt: (DB.states[st]?.auto ? '[AUTO - VERIFY] ' : '') + txt, state: st, exit });
    };
    const PR = change && prev.state ? DB.states[prev.state] : null;
    if (PR) for (const c of PR.calls) if ((c.at === 'exit' || c.at === 'both') && !c.fir && (!PR.auto || c.ev)) add(c, prev.state, true);
    const R = cur.state && DB.states[cur.state];
    if (R) for (const c of R.calls) {
      if (c.at === 'exit' || (R.auto && !c.ev)) continue;
      if (c.fir ? !(cur.code || '').startsWith(c.fir) : !change) continue;
      if (c.frm && !c.frm.includes(prev.state)) continue;
      add(c, cur.state, false);
    }
  }
  events.sort((x, y) => x.at - y.at).forEach((e, k) => { e.n = k + 1; });
  // one card per State, in order of the first crossing
  const cards = [];
  for (const c of cross) {
    const key = c.state || c.code || '?';
    let card = cards.find(k => k.key === key);
    if (!card) {
      const R = c.state ? DB.states[c.state] : null;
      const j = !R && c.stRaw ? lookup(c.stRaw) : null;
      card = { key, state: c.state || `UNKNOWN STATE (${c.code})`, firs: [], R, j, cat: R ? (hasDiff(R) ? 'diff' : 'std') : 'none', jkey: appendixKeys.has('JEPP:' + c.state) ? 'JEPP:' + c.state : null };
      if (R) card.src = `${R.auto ? 'AUTO-EXTRACT - ' : ''}Jepp ${DB.regions[R.region]?.name || R.region} - rules p.${R.pages.rules}${R.pages.emerg ? ' - ICAO diff p.' + R.pages.emerg : ''}`;
      else if (j) card.src = `Jepp ${j.region} - rules p.${rng(j.rules)}${j.emerg.length ? ' - emergency p.' + rng(j.emerg) : ''}`;
      cards.push(card);
    }
    if (!c.dep && c.code && !card.firs.includes(c.code)) card.firs.push(c.code);
    c.cat = card.cat;
  }
  // Jeppesen revision: curated issue vs the issue in the library
  const regs = [...new Set(cards.filter(k => k.R).map(k => k.R.region))];
  const rev = regs.map(slot => {
    const cur = DB.regions[slot], L = (lib.jepp || []).find(r => r.slot === slot);
    const status = !L ? 'MISSING' : !L.rev ? 'UNKNOWN' : L.rev.replace(/\s+/g, ' ').toUpperCase() === cur.issue.toUpperCase() ? 'OK' : 'DIFF';
    return { slot, name: cur.name, issue: cur.issue, lib: L?.rev || null, status };
  });
  const missing = cards.filter(k => !k.R && k.j).map(k => k.state), absent = cards.filter(k => !k.R && !k.j).map(k => k.state), auto = cards.filter(k => k.R?.auto).map(k => k.state);
  return { flt: core.flt, route: `${core.dep}-${core.dest}`, date: core.date, tko, t1, gs: Math.round(gs), cross, events, cards, rev, missing, absent, auto, icao: DB.icao, nPages: 0 };
}

/* draws the section into out at index start; out = null -> dry run (page count only) */
export function drawFirReport(out, { fB, fR, fC, rgb }, D, links = [], start = 1) {
  const dry = !out;
  const DRY = { drawRectangle() { }, drawText() { }, drawLine() { }, drawCircle() { } };
  const PW = 595, PH = 842, M = 24, CW = PW - 2 * M, BOT = PH - 30;
  const col = c => rgb(...(Array.isArray(c) ? c : C[c]));
  const Y = t => PH - t;
  let pg = null, pi = -1, t = 0;
  const marks = [];
  const rect = (x, tt, w, h, fill, stroke, lw = 1) => pg.drawRectangle({ x, y: Y(tt + h), width: w, height: h, ...(fill ? { color: col(fill) } : {}), ...(stroke ? { borderColor: col(stroke), borderWidth: lw } : {}) });
  const text = (s, x, tt, size, font = fR, c = 'ink') => pg.drawText(W1(s), { x, y: Y(tt + size * 0.8), size, font, color: col(c) });
  const width = (s, size, font = fR) => font.widthOfTextAtSize(W1(s), size);
  const fit = (s, size, font, w) => { s = W1(s); if (width(s, size, font) <= w) return s; while (s.length > 1 && width(s + '..', size, font) > w) s = s.slice(0, -1); return s + '..'; };
  const rtext = (s, xr, tt, size, font = fR, c = 'ink') => text(s, xr - width(s, size, font), tt, size, font, c);
  const ctext = (s, xm, tt, size, font = fR, c = 'ink') => text(s, xm - width(s, size, font) / 2, tt, size, font, c);
  const line = (x0, t0, x1, t1, c = 'card', th = 0.6, dash) => pg.drawLine({ start: { x: x0, y: Y(t0) }, end: { x: x1, y: Y(t1) }, thickness: th, color: col(c), ...(dash ? { dashArray: dash } : {}) });
  const circle = (x, tt, r, fill, stroke) => pg.drawCircle({ x, y: Y(tt), size: r, ...(fill ? { color: col(fill) } : {}), ...(stroke ? { borderColor: col(stroke), borderWidth: 0.8 } : {}) });
  const wrap = (s, size, font, w) => { const outL = []; let cur = ''; for (const wd of W1(s).split(' ')) { const tt = cur ? cur + ' ' + wd : wd; if (width(tt, size, font) > w && cur) { outL.push(cur); cur = wd; } else cur = tt; } if (cur) outL.push(cur); return outL; };
  const link = (x, tt, w, h, key) => { if (!dry && key) links.push({ page: start + pi, r: [x, Y(tt + h), x + w, Y(tt)], key }); };
  const N = Math.max(1, D.nPages || 1);

  const newPage = () => {
    pi++;
    pg = dry ? DRY : out.insertPage(start + pi, [PW, PH]);
    if (pi === 0) {
      rect(0, 0, PW, 58, 'navy');
      text('FIR & CONTINGENCY PROCEDURES', M, 13, 15, fB, 'white');
      text('Calls before entry  -  en-route rules  -  in-flight contingency  -  comm failure  -  per overflown State', M, 35, 7.5, fR, 'navyTxt');
      rtext(D.flt || '', PW - M, 11, 15, fB, 'white');
      rtext(`${D.route}  ${D.date || ''}`, PW - M, 31, 8, fR, 'navySub');
      rtext(`avg GS ${D.gs} KT for NM -> time`, PW - M, 43, 6.5, fR, 'navySub');
      t = 66;
    } else {
      rect(0, 0, PW, 24, 'navy');
      text('FIR & CONTINGENCY PROCEDURES (cont.)', M, 8, 9, fB, 'white');
      rtext(`${D.flt || ''}  ${D.route}`, PW - M, 8.5, 8, fR, 'navySub');
      t = 32;
    }
    text('Extract of the Jeppesen e-AWM (curated, or AUTO = automatic, not reviewed) - always confirm against the current Jeppesen pages and NOTAMs.', M, PH - 20, 6, fR, 'grey');
    rtext(`FIR & CONTINGENCY  ${pi + 1} / ${N}`, PW - M, PH - 20, 6, fB, 'grey');
  };
  const need = h => { if (t + h > BOT) newPage(); };
  const section = s => { need(30); text(s, M, t, 8, fB, 'navy'); line(M, t + 11, M + CW, t + 11, 'navy', 0.6); t += 16; };

  newPage();

  // ---------- Jeppesen revision ----------
  const revRows = D.rev.length ? D.rev : [{ status: 'NONE' }];
  for (const r of revRows) {
    const tone = r.status === 'OK' ? 'g' : r.status === 'DIFF' ? 'r' : 'a';
    const msg = r.status === 'OK' ? `JEPPESEN ${r.name}: rules read from ${r.issue} - library holds the same issue.`
      : r.status === 'DIFF' ? `JEPPESEN ${r.name}: library ${r.lib} / curated ${r.issue} - REVISION CHANGED, verify the State pages.`
        : r.status === 'MISSING' ? `JEPPESEN ${r.name}: not in the library - curated rules (${r.issue}) shown, revision cannot be checked.`
          : r.status === 'UNKNOWN' ? `JEPPESEN ${r.name}: library issue not readable - curated from ${r.issue}, check manually.`
            : 'No State rules on this route - Jeppesen page references only.';
    rect(M, t, CW, 15, tone + 'Bg'); rect(M, t, 3, 15, tone);
    text(fit(msg, 7.2, fB, CW - 14), M + 9, t + 4, 7.2, fB, tone);
    t += 18;
  }
  const notes = [D.auto?.length ? `Automatic extract from the Jeppesen text, not reviewed - verify: ${D.auto.join(', ')}.` : '', D.missing.length ? `Not curated yet (Jeppesen page references shown): ${D.missing.join(', ')}.` : '', D.absent.length ? `Jeppesen volume not in the library: ${D.absent.join(', ')}.` : ''].filter(Boolean).join('  ');
  if (notes) {
    const L = wrap(notes, 6.8, fR, CW);
    L.forEach((ln, k) => text(ln, M, t + k * 8.4, 6.8, fR, 'grey')); t += L.length * 8.4 + 4;
  }
  t += 4;

  // ---------- crossing timeline ----------
  {
    const X0 = M + 10, XW = CW - 20, span = Math.max(1, +D.t1 - +D.tko);
    const X = d => X0 + Math.max(0, Math.min(1, (+d - +D.tko) / span)) * XW;
    const rows = []; for (const e of D.events) { const x = X(e.at); let r = rows.findIndex(last => last < x - 13); if (r < 0) { r = Math.min(rows.length, 3); if (r === 3) r = 2; } rows[r] = x; e.row = r; e.x = x; }
    const mk = Math.max(1, rows.length) * 12;
    const H = 14 + mk + 4 + 18 + 4 + 11 + 14 + 10;
    rect(M, t, CW, H, null, 'card', 1);
    text('CROSSING TIMELINE (UTC)', M + 9, t + 6, 7, fB, 'grey');
    let lx = M + CW - 9;
    for (const [lab, fill] of [['NOT CURATED', 'lane'], ['ICAO STD', 'gBar'], ['STATE RULES DIFFER', 'aRow']]) { const w = width(lab, 6, fB); rtext(lab, lx, t + 6.5, 6, fB, 'ink2'); rect(lx - w - 11, t + 6, 8, 6, fill, 'card', 0.4); lx -= w + 20; }
    for (const [lab, c] of [['CPDLC', 'b'], ['LEVEL', 'a'], ['CALL', 'r']]) { const w = width(lab, 6, fB); rtext(lab, lx, t + 6.5, 6, fB, c); circle(lx - w - 5, t + 9, 3, c); lx -= w + 17; }
    const tm = t + 16, tb = tm + mk + 4;
    // FIR bar
    D.cross.forEach((c, i) => {
      const x0 = X(c.at), x1 = X(c.b); if (x1 - x0 < 0.3) return;
      const k = CAT[c.cat || 'none'];
      rect(x0, tb, x1 - x0, 18, k.fill); line(x1, tb, x1, tb + 18, 'white', 0.9);
      const lab = c.dep ? 'DEP' : c.code || '?';
      if (width(lab, 6.2, fB) + 3 <= x1 - x0) ctext(lab, (x0 + x1) / 2, tb + 6, 6.2, fB, k.txt);
      if (i > 0 && c.state !== D.cross[i - 1].state) line(x0, tb - 2, x0, tb + 31, 'navy', 1.1);
    });
    // State spans
    let s0 = 0;
    for (let i = 1; i <= D.cross.length; i++) {
      if (i < D.cross.length && D.cross[i].state === D.cross[s0].state) continue;
      const x0 = X(D.cross[s0].at), x1 = X(D.cross[i - 1].b), nm = D.cross[s0].state || '?';
      const ab = ABBR[nm] || nm.slice(0, 3), lab = width(nm, 5.8, fB) + 4 <= x1 - x0 ? nm : width(ab, 5.8, fB) + 2 <= x1 - x0 ? ab : '';
      if (lab) ctext(lab, (x0 + x1) / 2, tb + 22, 5.8, fB, 'navy');
      s0 = i;
    }
    // markers
    for (const e of D.events) {
      const k = KIND[e.kind] || KIND.call, mt = tm + e.row * 12 + 5;
      line(e.x, mt + 4, e.x, tb, k.c, 0.6, [1.5, 1.5]);
      circle(e.x, mt, 5, k.c);
      ctext(String(e.n), e.x, mt - 2.7, 6, fB, 'white');
    }
    // hour ticks
    const tt = tb + 33;
    const step = span > 10 * 3600e3 ? 2 : 1;
    const d = new Date(+D.tko); d.setUTCMinutes(0, 0, 0); d.setUTCHours(d.getUTCHours() + 1);
    ctext(hhmm(D.tko), X0, tt, 6.5, fC, 'grey'); ctext(hhmm(D.t1), X0 + XW, tt, 6.5, fC, 'grey');
    for (; d < D.t1; d.setUTCHours(d.getUTCHours() + step)) { const x = X(d); if (x - X0 < 26 || X0 + XW - x < 26) continue; line(x, tb + 18, x, tt - 1, 'card', 0.5); ctext(hhmm(d), x, tt, 6.5, fC, 'ink'); }
    t += H + 10;
  }

  // ---------- crossing sequence ----------
  section('CROSSING SEQUENCE  -  CALLS BEFORE EACH BOUNDARY');
  const SX = M + 50, TX = M + 60, LX = M + 104, EX = M + 200;
  D.cross.forEach((c, i) => {
    const change = i > 0 && c.state !== D.cross[i - 1].state;
    const evs = D.events.filter(e => e.cross === i);
    // label column grows for a time window ("2013-2018Z") or a long label; the text starts after it
    const evX = evs.map(e => { const lx0 = Math.max(LX + 8, TX + 12 + width(e.time, 7, fC) + 6); return { lx0, ex: Math.max(EX, lx0 + width(e.label, 6.5, fB) + 8) }; });
    const evLines = evs.map((e, n) => wrap(e.txt, 7, fR, CW - (evX[n].ex - M)));
    const card = D.cards.find(k => k.state === c.state);
    let note = null;
    if ((change || c.dep) && !evs.length && !c.dep) note = card?.R ? { s: 'No call before entry - ICAO STD transfer and position report.', c: 'grey' } : card?.j ? { s: `Not curated - check the Jeppesen State pages (${card.src}).`, c: 'a' } : { s: 'State not in the library - NOT FOUND IN DOC - MANUAL CHECK.', c: 'r' };
    const h = 12 + evLines.reduce((s, L) => s + Math.max(1, L.length) * 8.6 + 2, 0) + (note ? 10 : 0) + 3;
    need(h);
    const t0 = t;
    // spine
    if (i < D.cross.length - 1) line(SX, t0 + 4, SX, t0 + h + 4, 'card', 1);
    const k = CAT[c.cat || 'none'];
    if (change || c.dep) circle(SX, t0 + 4.5, 4.2, k.dot, 'navy'); else circle(SX, t0 + 4.5, 2.6, 'white', 'grey');
    text(hhmm(c.at) + 'Z', M, t0, 8, fC, change || c.dep ? 'ink' : 'grey');
    const head = c.dep ? `TAKE-OFF  ${c.code}` : `${c.code || '?'}${c.name ? '  ' + c.name + ' FIR' : ''}`;
    text(fit(head, 8, change || c.dep ? fB : fR, 240), TX, t0, 8, change || c.dep ? fB : fR, 'ink');
    if (change || c.dep) { const x = TX + Math.min(240, width(head, 8, fB)) + 8; text(fit(`${c.dep ? 'IN' : 'ENTER'} ${c.state || 'UNKNOWN STATE'}`, 7.5, fB, CW - (x - M)), x, t0 + 0.5, 7.5, fB, 'navy'); }
    let y = t0 + 12;
    evs.forEach((e, n) => {
      const kk = KIND[e.kind] || KIND.call;
      circle(TX + 4, y + 3.2, 4.2, kk.c); ctext(String(e.n), TX + 4, y + 0.6, 5.6, fB, 'white');
      text(e.time, TX + 12, y, 7, fC, 'ink');
      text(e.label, evX[n].lx0, y + 0.4, 6.5, fB, kk.c);
      evLines[n].forEach((ln, q) => text(ln, evX[n].ex, y + q * 8.6, 7, fR, 'ink'));
      y += Math.max(1, evLines[n].length) * 8.6 + 2;
    });
    if (note) { text(fit(note.s, 6.8, fR, CW - (TX - M)), TX, y, 6.8, fR, note.c); y += 10; }
    t = t0 + h;
  });
  t += 6;

  // ---------- State cards ----------
  const LW = 76, BX = M + 8 + LW, DGW = 118;
  const rowsOf = card => {
    const R = card.R, rows = [];
    if (card.lostList) { rows.push({ h: 'NOT FOUND', c: 'r', items: [`No Jeppesen volume for ${card.lostList.map(k => `${k.state}${k.firs.length ? ' (' + k.firs.join(' ') + ')' : ''}`).join(', ')} - NOT FOUND IN DOC - MANUAL CHECK. Upload the region in the Library for page references.`] }); return rows; }
    if (!R) {
      rows.push(card.j ? { h: 'NOT CURATED', c: 'a', items: [`${card.j.diff.length ? 'Jeppesen ICAO-differences section p.' + rng(card.j.diff) : card.j.icaoConform ? 'Jeppesen states general ICAO conformity' : 'Jeppesen rules p.' + rng(card.j.rules)}${card.j.emerg.length ? '; emergency section p.' + rng(card.j.emerg) : ''}${card.j.heads?.length ? ' (' + card.j.heads.slice(0, 5).join(', ') + ')' : ''}. Open the pages and check entry calls and contingency procedures.`] }
        : { h: 'NOT FOUND', c: 'r', items: ['Jeppesen volume for this State is not in the library - NOT FOUND IN DOC - MANUAL CHECK.'] });
      return rows;
    }
    const AS = R.auto ? 'Nothing found by the automatic extract - ICAO STD assumed, verify.' : null;
    if (!hasDiff(R)) { rows.push({ h: 'ICAO STD', c: 'g', items: [R.auto ? `Automatic extract found no State difference${R.icao ? ' (Jeppesen: general ICAO conformity)' : ''} - verify the Jeppesen pages.` : 'No State difference for entry, en route, contingency or communication failure (general ICAO conformity).'] }); if (R.notes.length) rows.push({ h: 'NOTES', c: 'navy', items: R.notes }); return rows; }
    if (R.calls.length) rows.push({ h: 'CALLS / LOGON', c: 'r', items: R.calls.map(c => `[${(KIND[c.kind] || KIND.call).t}] ${c.txt}`) });
    rows.push({ h: 'ENTRY / EXIT', c: 'navy', items: R.entry, std: AS || D.icao.entry });
    rows.push({ h: 'EN ROUTE', c: 'navy', items: R.enroute, std: AS || 'ICAO STD.' });
    rows.push({ h: 'CONTINGENCY', c: 'navy', items: R.contingency, std: AS || 'ICAO STD - turn at least 30 deg, 5 NM parallel offset, then change level (see ICAO box).', off: R.offset });
    rows.push({ h: 'COMM FAILURE', c: 'navy', items: R.commfail, std: AS || 'ICAO STD.' });
    if (R.ats.length) rows.push({ h: 'ATS DISRUPTION', c: 'navy', items: R.ats });
    if (R.notes.length) rows.push({ h: 'NOTES', c: 'navy', items: R.notes });
    return rows;
  };
  const measure = rows => rows.map(r => {
    const w = CW - LW - 16 - (r.off ? DGW + 6 : 0);
    const lines = r.items.length ? r.items.flatMap(s => wrap('- ' + s, 7, fR, w)) : [r.std];
    return { ...r, lines, hh: Math.max(lines.length * 8.6 + 4, r.off ? 50 : 0) };
  });
  const offsetDiagram = (x, tt, o, label) => {
    // track (top), 30 deg turn to the side, parallel offset (bottom); right of an eastbound track drawn below it
    const x1 = x + DGW - 4, yT = tt + 9, yO = tt + 33, xt = x + 18, dx = (yO - yT) / Math.tan((o.deg || 30) * Math.PI / 180);
    line(x, yT, x1, yT, 'grey', 1.1); line(x1, yT, x1 - 4, yT - 2.5, 'grey', 1.1); line(x1, yT, x1 - 4, yT + 2.5, 'grey', 1.1);
    text('TRACK', x, yT - 8, 5.5, fB, 'grey');
    line(xt, yT, xt + dx, yO, 'r', 1.3); line(xt + dx, yO, x1, yO, 'r', 1.3); line(x1, yO, x1 - 4, yO - 2.5, 'r', 1.3); line(x1, yO, x1 - 4, yO + 2.5, 'r', 1.3);
    rtext(`${o.deg} deg ${o.side}`, xt + 10 / Math.tan((o.deg || 30) * Math.PI / 180) - 5, yT + 9, 5.8, fB, 'r');
    const xm = x1 - 14; line(xm, yT + 1.5, xm, yO - 1.5, 'navy', 0.6, [1.5, 1.2]);
    rtext(`${o.nm} NM`, xm - 2, (yT + yO) / 2 - 3, 6.3, fB, 'navy');
    text(label || 'then climb / descend', xt + dx + 2, yO + 3, 5.5, fR, 'ink2');
  };
  section('STATE PROCEDURES  -  ENTRY, EN ROUTE, CONTINGENCY, COMM FAILURE');
  // States without any Jeppesen volume in the library share one card at the end
  const lost = D.cards.filter(k => !k.R && !k.j);
  const shown = D.cards.filter(k => k.R || k.j);
  if (lost.length) shown.push({ state: 'NOT IN THE LIBRARY', lostList: lost, firs: [], cat: 'none', R: null, j: null });
  for (const card of shown) {
    const rows = measure(rowsOf(card));
    const h = 17 + rows.reduce((s, r) => s + r.hh, 0) + 4;
    need(h);
    const t0 = t;
    for (const st of card.lostList ? card.lostList.map(k => k.state) : [card.state]) marks.push({ title: st, page: start + pi });
    rect(M, t0, CW, h, null, 'card', 0.8);
    const k = CAT[card.cat];
    rect(M, t0, CW, 15, 'head'); rect(M, t0, 4, 15, card.lostList ? 'r' : k.dot);
    text(card.state, M + 9, t0 + 3.6, 8.8, fB, 'navy');
    const nx = M + 9 + width(card.state, 8.8, fB) + 8;
    const bw = card.jkey ? 58 : 0;
    const srcW = width(card.src || '', 6.2, fR);
    const firTxt = card.firs.length ? 'FIR ' + card.firs.join(' ') : '';
    text(fit(firTxt, 6.8, fB, Math.max(20, M + CW - 8 - bw - srcW - 10 - nx)), nx, t0 + 4.6, 6.8, fB, 'ink2');
    if (card.src) rtext(card.src, M + CW - 8 - bw, t0 + 4.8, 6.2, card.R?.auto ? fB : fR, card.R?.auto ? 'a' : 'grey');
    if (card.jkey) { const bx = M + CW - 4 - 54; rect(bx, t0 + 2, 54, 11, 'bBg', 'b', 0.9); ctext('OPEN JEPP', bx + 27, t0 + 4.3, 6.5, fB, 'b'); link(bx, t0 + 2, 54, 11, card.jkey); }
    let y = t0 + 17;
    for (const r of rows) {
      text(r.h, M + 8, y + 1, 6.6, fB, r.c === 'navy' ? 'navy' : r.c);
      r.lines.forEach((ln, q) => text(ln, BX, y + q * 8.6, 7, fR, r.items.length ? 'ink' : 'grey'));
      if (r.off) offsetDiagram(M + CW - DGW - 6, y, r.off);
      y += r.hh;
      if (r !== rows[rows.length - 1]) line(M + 6, y - 2, M + CW - 6, y - 2, 'line', 0.5);
    }
    t = t0 + h + 6;
  }

  // ---------- ICAO standard ----------
  {
    const rows = measure([
      { h: 'CONTINGENCY', c: 'navy', items: [D.icao.contingency], off: { deg: 30, side: 'L/R', nm: 5 } },
      { h: 'COMM FAILURE', c: 'navy', items: [D.icao.commfail] },
      { h: 'ENTRY', c: 'navy', items: [D.icao.entry] },
    ]);
    const h = 17 + rows.reduce((s, r) => s + r.hh, 0) + 4;
    need(h);
    const t0 = t;
    rect(M, t0, CW, h, null, 'card', 0.8); rect(M, t0, CW, 15, 'gBg'); rect(M, t0, 4, 15, 'g');
    text('ICAO STANDARD  -  applies wherever a card says ICAO STD', M + 9, t0 + 3.8, 8.4, fB, 'gTxt');
    let y = t0 + 17;
    for (const r of rows) {
      text(r.h, M + 8, y + 1, 6.6, fB, 'navy');
      r.lines.forEach((ln, q) => text(ln, BX, y + q * 8.6, 7, fR, 'ink'));
      if (r.off) offsetDiagram(M + CW - DGW - 6, y, r.off);
      y += r.hh;
    }
    t = t0 + h;
  }
  return { pages: pi + 1, marks };
}
