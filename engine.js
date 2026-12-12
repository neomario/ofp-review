/* OFP Review engine — runs fully offline (browser or Node).
   Input: OFP PDF bytes + local library (MEL text, Jeppesen index) + optional OCR callback.
   Output: annotated PDF bytes + report object. */

import { annotateFpl } from './fpl.js';
import { lookupMel as lookupMelX, melSection, readRevision } from './mel.js';
import { annotateOceanic, OCEANIC_FIXES } from './oceanic.js';
import { drawBriefing1 } from './brief1.js';
import { firCrossings, buildFirReport, drawFirReport } from './firreport.js';
export { melSection, readRevision };

const RED = [0.85, 0, 0];
const HL_COLORS = { y: [1, 1, 0], o: [1, 0.55, 0], r: [1, 0.2, 0.2], g: [0.45, 0.95, 0.25], b: [0.6, 0.82, 0.98] };
const GREEN_TX = [0, 0.55, 0.15];
const MON = { JAN: 0, FEB: 1, MAR: 2, APR: 3, MAY: 4, JUN: 5, JUL: 6, AUG: 7, SEP: 8, OCT: 9, NOV: 10, DEC: 11 };
const MONN = Object.keys(MON);
const pad2 = n => String(n).padStart(2, '0');
const fmtZ = d => pad2(d.getUTCHours()) + pad2(d.getUTCMinutes()) + 'Z';
const fmtDZ = d => pad2(d.getUTCDate()) + MONN[d.getUTCMonth()] + ' ' + fmtZ(d);
const H = 3600e3;

export const DEFAULT_SETTINGS = {
  // WX limits (OM Part A wind table and planning minima)
  wind: { // RWYCC: [crosswind incl gust, tailwind]
    6: [30, 10], 5: [25, 10], 4: [20, 10], 3: [15, 10], 2: [10, 5], 1: [0, 0], 0: [0, 0]
  },
  maxWind: 50,
  // assumed approach capability when charts are not in the library
  assumedDA: 200, assumedRVR: 550,          // CAT I ILS
  planIncFt: 150, planIncM: 450,            // planning increment (one usable type B approach)
  sigwxHalfValidity: 3,                     // hours either side of chart VT
  mocaHl: 100,                              // highlight nav-log MOCA above this (hundreds of ft)
};

/* ---------------- text extraction ---------------- */
export async function extractPages(pdfjs, bytes, onProgress) {
  const doc = await pdfjs.getDocument({ data: bytes, disableFontFace: true, isEvalSupported: false }).promise;
  const pages = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const p = await doc.getPage(n);
    const tc = await p.getTextContent();
    const items = [];
    for (const i of tc.items) {
      if (!i.str || !i.str.trim()) continue;
      const h = Math.hypot(i.transform[2], i.transform[3]) || i.height || 8;
      const hd = Math.hypot(i.transform[0], i.transform[1]) || 1;
      items.push({ s: i.str, x: i.transform[4], y: i.transform[5], w: i.width, h, vert: Math.abs(i.transform[1]) > Math.abs(i.transform[0]), dx: i.transform[0] / hd, dy: i.transform[1] / hd });
    }
    pages.push({ n, rot: p.rotate || 0, view: p.view, items, lines: buildLines(items) });
    p.cleanup();
    if (onProgress && n % 5 === 0) onProgress(n / doc.numPages);
  }
  return { doc, pages };
}

function buildLines(items) {
  const hor = items.filter(i => !i.vert).sort((a, b) => b.y - a.y || a.x - b.x);
  const lines = [];
  for (const it of hor) {
    let L = null;
    for (let k = lines.length - 1; k >= 0 && k >= lines.length - 3; k--) if (Math.abs(lines[k].y - it.y) < 2) { L = lines[k]; break; }
    if (!L) { L = { y: it.y, items: [] }; lines.push(L); }
    L.items.push(it);
  }
  for (const L of lines) {
    L.items.sort((a, b) => a.x - b.x);
    let s = '', end = null; L.map = [];
    for (const it of L.items) {
      if (end !== null) {
        const cw = it.w / Math.max(1, it.s.length);
        const gap = it.x - end;
        if (gap > cw * 0.6) s += ' '.repeat(Math.max(1, Math.round(gap / Math.max(cw, 1))));
      }
      L.map.push({ c0: s.length, c1: s.length + it.s.length, it });
      s += it.s; end = it.x + it.w;
    }
    L.text = s; L.h = Math.max(...L.items.map(i => i.h));
  }
  return lines;
}

/* rect (PDF user space) covering characters [c0,c1) of a line */
function spanRect(L, c0, c1) {
  let x0 = null, x1 = null;
  for (const m of L.map) {
    if (m.c1 <= c0 || m.c0 >= c1) continue;
    const len = Math.max(1, m.c1 - m.c0), cw = m.it.w / len;
    const a = m.it.x + Math.max(0, c0 - m.c0) * cw;
    const b = m.it.x + (Math.min(c1, m.c1) - m.c0) * cw;
    x0 = x0 === null ? a : Math.min(x0, a); x1 = x1 === null ? b : Math.max(x1, b);
  }
  if (x0 === null) return null;
  return [x0 - 0.5, L.y - L.h * 0.25, x1 + 0.5, L.y + L.h * 0.85];
}
const lineRect = L => spanRect(L, 0, L.text.length);
/* rect (PDF user space) of a whole text item in any direction (rotated pages) */
function itemRect(it) {
  const dx = it.dx ?? 1, dy = it.dy ?? 0, ux = -dy, uy = dx;       // run direction and glyph "up"
  const len = it.vert && !it.dx ? it.w : it.w;                       // pdf.js width is along the run
  const pts = [[0, -0.25], [len, -0.25], [0, 0.85], [len, 0.85]].map(([a, u]) => [it.x + dx * a + ux * u * it.h, it.y + dy * a + uy * u * it.h]);
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  return [Math.min(...xs) - 0.5, Math.min(...ys) - 0.5, Math.max(...xs) + 0.5, Math.max(...ys) + 0.5];
}
/* annotation text placed horizontally for the reader, at the bottom-left of the page as displayed */
function noteBottomLeft(A, p, s, size = 8) {
  const [, , W, H] = p.view, r = ((p.rot || 0) % 360 + 360) % 360;
  if (r === 90) A.text(p.n, W - 22, 30, s, size, true, 90);
  else if (r === 270) A.text(p.n, 22, H - 30, s, size, true, -90);
  else if (r === 180) A.text(p.n, W - 30, H - 22, s, size, true, 180);
  else A.text(p.n, 30, 22, s, size);
}
const pageText = p => p.lines.map(l => l.text).join('\n');

/* ---------------- annotation collector ---------------- */
class Ann {
  constructor() { this.list = []; this.hlKeys = new Set(); }
  // c: highlight colour key (HL_COLORS): y yellow (default), o orange, r red, g green, b light blue
  hl(page, r, c = 'y') {
    if (!r) return; const k = page + ':' + c + ':' + r.map(v => Math.round(v)).join(',');
    if (this.hlKeys.has(k)) return; this.hlKeys.add(k);
    this.list.push({ t: 'hl', page, r, c });
  }
  hlMatch(p, L, rx) {
    const g = new RegExp(rx.source, rx.flags.includes('g') ? rx.flags : rx.flags + 'g');
    let m, n = 0;
    while ((m = g.exec(L.text)) && n < 20) { if (!m[0]) { g.lastIndex++; continue; } this.hl(p.n, spanRect(L, m.index, m.index + m[0].length)); n++; }
    return n;
  }
  text(page, x, y, s, size = 7, bold = true, rot = 0) { this.list.push({ t: 'tx', page, x, y, s, size, bold, rot }); }
  ctext(page, x, y, s, size, color, bold = true) { this.list.push({ t: 'tx', page, x, y, s, size, bold, rot: 0, color }); }
  // filled / outlined rectangle (MEL buttons); colours are rgb arrays
  rect(page, r, fill, stroke, lw = 1) { this.list.push({ t: 'rc', page, r, fill, stroke, lw }); }
  rightOf(p, r, s, size = 7, bold = true) {
    // r in user space (rot 0 pages)
    const w = s.length * size * 0.56;
    const pw = p.view[2];
    let x = r[2] + 4, y = r[1] + 1;
    if (x + w > pw - 4) { x = Math.max(4, pw - 6 - w); y = r[3] + 1.5; }
    this.text(p.n, x, y, s, size, bold);
  }
  ellipse(page, cx, cy, rx, ry, rotDeg) { this.list.push({ t: 'el', page, cx, cy, rx, ry, rotDeg }); }
  box(page, r) { if (r) this.list.push({ t: 'bx', page, r }); }
  bline(page, x1, y1, x2, y2) { this.list.push({ t: 'bl', page, x1, y1, x2, y2 }); }
  btext(page, x, y, s, size = 8) { this.list.push({ t: 'bt', page, x, y, s, size }); }
  link(page, r, key) { this.list.push({ t: 'ln', page, r, key }); }
  line(page, x1, y1, x2, y2, w = 0.5) { this.list.push({ t: 'li', page, x1, y1, x2, y2, w }); }
  arrow(page, x1, y1, x2, y2, w = 0.5) {
    this.line(page, x1, y1, x2, y2, w);
    const a = Math.atan2(y2 - y1, x2 - x1), L = 2.2;
    for (const d of [0.45, -0.45]) this.line(page, x2, y2, x2 - L * Math.cos(a + d), y2 - L * Math.sin(a + d), w);
  }
}

/* displayed (top-left origin) -> user space, and text rotation for upright display */
function dispToUser(p, X, Y) {
  const W = p.view[2], Hh = p.view[3];
  switch (p.rot) {
    case 90: return [Y, X];
    case 180: return [W - X, Y];
    case 270: return [W - Y, Hh - X];
    default: return [X, Hh - Y];
  }
}
function userToDisp(p, x, y) {
  const W = p.view[2], Hh = p.view[3];
  switch (p.rot) {
    case 90: return [y, x];
    case 180: return [W - x, y];
    case 270: return [Hh - y, W - x];
    default: return [x, Hh - y];
  }
}
const dispSize = p => (p.rot % 180 ? [p.view[3], p.view[2]] : [p.view[2], p.view[3]]);

/* ---------------- time helpers ---------------- */
function absFromDDHHMM(dd, hh, mm, ref) {
  // choose the month so that the date is closest to ref
  let best = null;
  for (const dm of [-1, 0, 1]) {
    const d = new Date(Date.UTC(ref.getUTCFullYear(), ref.getUTCMonth() + dm, dd, hh, mm));
    if (d.getUTCDate() !== dd) continue;
    if (!best || Math.abs(d - ref) < Math.abs(best - ref)) best = d;
  }
  return best;
}
function absFromHHMM(hhmm, ref) {
  const h = +hhmm.slice(0, 2), m = +hhmm.slice(2, 4);
  let best = null;
  for (const dd of [-1, 0, 1]) {
    const d = new Date(Date.UTC(ref.getUTCFullYear(), ref.getUTCMonth(), ref.getUTCDate() + dd, h, m));
    if (!best || Math.abs(d - ref) < Math.abs(best - ref)) best = d;
  }
  return best;
}
const overlap = (a0, a1, b0, b1) => a0 <= b1 && a1 >= b0;

/* ---------------- STEP 1: core flight data ---------------- */
function parseCore(pages) {
  const p1 = pages.find(p => /OPERATIONAL FLIGHT PLAN PAGE 1\//.test(pageText(p)));
  if (!p1) throw new Error('OFP page 1 not found (format not recognised)');
  const t = pageText(p1);
  const g = (rx, i = 1) => { const m = t.match(rx); return m ? m[i] : null; };
  const date = g(/\b(\d{2}[A-Z]{3}\d{2})\(S\)/);
  const fy = 2000 + +date.slice(5, 7), fmo = MON[date.slice(2, 5)], fd = +date.slice(0, 2);
  const stdS = g(/[A-Z]{4}\/[A-Z]{3}\s+(\d{4})\/[PM]/);       // "1235/P03.00", "2135/M06.00": UTC time / local offset
  // local time offsets of departure and destination (minutes), for local times in the tools
  const offs = [...t.matchAll(/[A-Z]{4}\/[A-Z]{3}\s+\d{4}\/([PM])(\d{2})\.(\d{2})/g)].map(m => (m[1] === 'M' ? -1 : 1) * (+m[2] * 60 + +m[3]));
  const apm = [...t.matchAll(/\b([A-Z]{4})\/([A-Z]{3})\b/g)];
  const ap = apm.map(m => m[1]), iata = apm.map(m => m[2]);
  const std = new Date(Date.UTC(fy, fmo, fd, +stdS.slice(0, 2), +stdS.slice(2)));
  const staS = (t.match(/[A-Z]{4}\/[A-Z]{3}\s+(\d{4})\/[PM]/g) || [])[1];
  const sta = staS ? absFromHHMM(staS.match(/(\d{4})\/[PM]/)[1], new Date(+std + 6 * H)) : null;
  const ed = t.match(/ETD:(\d{2})([A-Z]{3})\/(\d{4})/), ea = t.match(/ETA:(\d{2})([A-Z]{3})\/(\d{4})/);
  const etd = ed ? new Date(Date.UTC(fy, MON[ed[2]], +ed[1], +ed[3].slice(0, 2), +ed[3].slice(2))) : std;
  const eta = ea ? new Date(Date.UTC(fy, MON[ea[2]], +ea[1], +ea[3].slice(0, 2), +ea[3].slice(2))) : sta;
  if (eta && eta < etd) eta.setUTCFullYear(eta.getUTCFullYear() + 1);
  const fuel = {};
  for (const k of ['TRIP', 'CONT%?\\d*', 'FINAL RESERVE', 'ETOPS\\/ADDNL', 'DISP\\.EXT\\.', 'TAXI', 'APU', 'DISCRETIONARY FUEL', 'REQUIRED FOB', 'TANKERING', 'TOTAL RAMP FOB']) {
    const m = t.match(new RegExp('^' + k + '\\s+(\\d+)\\s+(\\d{2}:\\d{2})', 'm'));
    if (m) fuel[k.replace(/\\/g, '').replace('%?d*', '')] = { kg: +m[1], t: m[2] };
  }
  // contingency is printed as CONT%3, CONT ACF95, ... (label varies)
  const cm = t.match(/^(CONT\S*(?: [A-Z]+\d+)?)\s+(\d+)\s+(\d{2}:\d{2})/m);
  if (cm) fuel.CONT = { kg: +cm[2], t: cm[3], label: cm[1] };
  const altn = t.match(/^ALTN \(([A-Z]{4})\)\s+(\d+)\s+(\d{2}:\d{2})/m);
  const trip = fuel.TRIP;
  const tripMin = trip ? (+trip.t.slice(0, 2)) * 60 + (+trip.t.slice(3)) : null;
  const gd = +g(/\bGD (\d+)/) || null;
  const regm = t.match(/PLN ID \d+\s+([A-Z0-9]{4,6})\/[A-Z]{4}/);
  const typm = t.match(/CS:\S+\s+(\S+)/);
  const destAlts = [...t.matchAll(/DEST ALTN2? ROUTE\s+[A-Z]{4}\b.*?\b([A-Z]{4})\s*$/gm)].map(m => m[1]);
  const toAltRoute = g(/T\/O ALTN ROUTE .*?\b([A-Z]{4})\s*$/m);
  const toAltLabel = g(/^([A-Z]{4})\/[A-Z]{3}\s+\d+\s+\d+\s+\d{2}:\d{2}/m);
  return {
    p1: p1.n, flt: g(/^(TK\d+)/m) || g(/^(\S+)/), date, dep: ap[0], dest: ap[1], std, sta, etd, eta,
    reg: regm ? regm[1] : null, type: typm ? typm[1] : null,
    gd, tripMin, gcd: +g(/GCD (\d+)/) || null, wc: g(/W\/C ([PM]\d+)/), maxs: g(/MAXS (\S+)/),
    era: g(/^ERA ([A-Z]{4})/m), fuel, altn: altn ? altn[1] : null, destAlts, toAltRoute, toAltLabel,
    discExt: g(/DISP\.EXT1:(.*?)\s{2,}(\d+)\s+(\d+M)/, 2),
    altnKg: altn ? +altn[2] : null, dispReason: (g(/DISP\.EXT1:(.*?)\s{2,}\d+\s+\d+M/) || '').trim(),
    remf: +g(/REMF:\s+(\d+)/) || null, minDiv: +g(/MIN DIV:\s+(\d+)/) || null,
    plnId: g(/PLN ID (\d+)/), terrain: g(/TERRAIN-CRITICAL DECISION POINT\(S\) - (.*?)\s*$/m), etopsRule: g(/\b(?:ETOPS|EDTO) (\d+) MIN\b/), depI: iata[0], destI: iata[1], depOff: offs[0] ?? null, destOff: offs[1] ?? null, blk: (g(/BLK:(\d{4})/) || '').replace(/(\d\d)(\d\d)/, '$1:$2'),
  };
}

/* ---------------- Plan page highlights ---------------- */
// Page 1 follows the marked-up sample OFP: values yellow, labels light blue, MAXS / RT orange,
// ERA green, highest flight level red, extra-fuel rows orange when > 0; red notes for FC validity, TAXI+APU
// and REMF - MIN DIV. Each rule: [regex with groups, colour per group ('' = skip)].
const P1_RULES = [
  [/^(TK\d+)\s+(\d{2}[A-Z]{3}\d{2})\(S\)/, ['y', 'y']],
  [/[A-Z]{4}\/[A-Z]{3}\s+(\d{4})\/[PM]/, ['y']],
  [/(FC VALID \d{6} TO \d{6})/, ['y']],
  [/^CS:(\S+\s+\S+)/, ['y']],
  [/^(PLN ID) (\d+)\s+([A-Z0-9]{4,6})\//, ['b', 'y', 'y']],
  [/(BLK:)(\d{4})/, ['b', 'y']],
  [/^CI (\d+)/, ['y']],
  [/ETD:\d{2}[A-Z]{3}\/(\d{4})(?:\s+(\d+))?/, ['y', 'y']],
  [/ETA:\d{2}[A-Z]{3}\/(\d{4})/, ['y']],
  [/^(MEL\/CDL ITEMS:)\s*(\S.*\S)?/, ['b', 'y']],
  [/^(DEST ALTN2?)\b.*?\s([A-Z]{4})\s*$/, ['y', 'y']],
  [/^(DEST ALTN2?)\b/, ['y']],
  [/^(T\/O ALTN)\b.*?\s([A-Z]{4})\s*$/, ['y', 'y']],
  [/(GD \d+)/, ['y']], [/(W\/C [PM]\d+)/, ['y']], [/(MNPS MACH M?[\d.]+)/, ['y']],
  [/MAXS (\S+)/, ['o']], [/\b(RT \S+ VIA .*\S)/, ['o']],
  [/^(ERA [A-Z]{4})/, ['g']],
  [/^(TRIP)\s+(\d+)\s+(\d{2}:\d{2})/, ['y', 'y', 'y']],
  [/^(CONT\S*(?: \S+)?)\s+(\d+)\s+(\d{2}:\d{2})/, ['y', 'y', 'y']],
  [/^(TOTAL RAMP FOB)\s+(\d+)\s+(\d{2}:\d{2})/, ['b', 'y', 'y']],
  [/PAYLOAD:\s+(\d+)/, ['y']], [/(EZFW:)\s+(\d+)/, ['b', 'y']], [/ETOW:\s+(\d+)/, ['y']], [/ELDW:\s+(\d+)/, ['y']],
  [/MZFW:\(S\)\s+(\d+)/, ['y']], [/MTOW:\(S\)\s+(\d+)/, ['y']], [/MLDW:\(S\)\s+(\d+)/, ['y']],
  [/REMF:\s+(\d+)/, ['y']], [/MIN DIV:\s+(\d+)/, ['y']],
  [/LDG ELEV:(\S+)/, ['y']], [/(PRF FACTOR%:\S+)/, ['y']], [/(CI: \d+)/, ['y']], [/(TROPO:\d+)/, ['y']],
  [/\s([A-Z]{4}(?: \([A-Z]\))?)\s+\d+\s+\d{2}:\d{2}\s+\d+\s+\d+\s*$/, ['y']],
  [/(?:DISP\.EXT\d:|DISC\.EXT:)(\S.*\S)\s*$/, ['y']],
  [/(DISP\.:)\s*\d+/, ['b']],
];
// highlight capture groups of rx on line L with the given colours
function hlGroups(A, p, L, rx, colors) {
  const m = new RegExp(rx.source, rx.flags.replace('g', '') + 'd').exec(L.text);
  if (!m) return null;
  colors.forEach((c, i) => { const ix = m.indices[i + 1]; if (c && ix) A.hl(p.n, spanRect(L, ix[0], ix[1]), c); });
  return m;
}
const FL_TOK = /^F\d{3}$/, SPD_TOK = /^(?:S\d{4}|M\d{3}|N\d{4}|K\d{4})$/;
function markPage1(p, A, core) {
  let block = null;
  const routeLines = [];
  for (const L of p.lines) {
    const t = L.text;
    if (/^ADD INFO\/REMARKS:/.test(t)) { block = 'add'; continue; }
    if (/^DEST ROUTE TEXT:/.test(t)) { block = 'route'; continue; }
    if (/^(?:T\/O ALTN ROUTE|DEST ALTN|RTNG:)/.test(t)) block = null;
    if (/^MEL\/CDL ITEMS:/.test(t)) block = 'mel';
    else if (block === 'mel' && t.trim()) A.hl(p.n, lineRect(L));          // MEL / CDL items listed on page 1
    if (block === 'route' && t.trim()) routeLines.push(L);
    // ETOPS / EDTO statement anywhere on the page (not the fuel row)
    if (/\b(?:ETOPS|EDTO)\b/.test(t) && !/^ETOPS\/ADDNL/.test(t)) A.hl(p.n, lineRect(L));
    for (const [rx, cols] of P1_RULES) hlGroups(A, p, L, rx, cols);
    // extra fuel rows: whole row orange when > 0
    const xf = t.match(/^(ETOPS\/ADDNL|DISP\.EXT\.|DISCRETIONARY FUEL|TANKERING)\s+(\d+)\s+(\d{2}:\d{2})/);
    if (xf && +xf[2] > 0) A.hl(p.n, spanRect(L, 0, xf[0].length), 'o');
    // TAXI + APU
    if (/^APU\s+\d+/.test(t) && core.fuel.TAXI && core.fuel.APU) A.ctext(p.n, spanRect(L, 0, 3)[2] + 8, L.y, `TAXI+APU ${core.fuel.TAXI.kg + core.fuel.APU.kg} KG`, 6.5, RED);
    // REMF - MIN DIV, and how many minutes of fuel that is (final reserve rate, rounded down)
    if (/FMS INIT LOAD:/.test(t)) {
      const all = pageText(p), remf = +(all.match(/REMF:\s+(\d+)/) || [])[1], md = +(all.match(/MIN DIV:\s+(\d+)/) || [])[1];
      const fr = core.fuel['FINAL RESERVE'];
      if (remf && md) {
        const d = remf - md, frMin = fr ? (+fr.t.slice(0, 2)) * 60 + (+fr.t.slice(3)) : 30;
        const min = fr?.kg ? Math.floor(frMin * d / fr.kg) : null;
        const k = t.indexOf('FMS INIT LOAD:'), r = spanRect(L, k, k + 14);
        A.ctext(p.n, r[2] + 6, L.y, d >= 0 ? `REMAINING FUEL ${d} KG${min != null ? ` (${min} MIN)` : ''}` : `REMF BELOW MIN DIV BY ${-d} KG`, 6.5, RED);
      }
    }
    // FC VALID must cover the whole flight
    const fc = t.match(/FC VALID (\d{2})(\d{2})(\d{2}) TO (\d{2})(\d{2})(\d{2})/);
    if (fc && core.std) {
      const ref = core.std;
      const mk = (d, h, m) => { const x = new Date(Date.UTC(ref.getUTCFullYear(), ref.getUTCMonth(), +d, +h, +m)); if (x - ref > 15 * 24 * H) x.setUTCMonth(x.getUTCMonth() - 1); if (ref - x > 15 * 24 * H) x.setUTCMonth(x.getUTCMonth() + 1); return x; };
      const f0 = mk(fc[1], fc[2], fc[3]), f1 = mk(fc[4], fc[5], fc[6]);
      const s0 = new Date(Math.min(+core.std, +(core.etd || core.std))), s1 = new Date(Math.max(+(core.sta || 0), +(core.eta || 0)));
      const ok = f0 <= s0 && f1 >= s1;
      core.fc = { f0, f1, ok, s0, s1 };
      const k = t.indexOf('FC VALID'), r = spanRect(L, k, k + 8);
      const dz = d => pad2(d.getUTCDate()) + '/' + fmtZ(d);
      const why = f0 > s0 ? `STARTS ${Math.round((f0 - s0) / 60000)} MIN AFTER DEP` : `ENDS ${Math.round((s1 - f1) / 60000)} MIN BEFORE ARR`;
      A.ctext(p.n, r[0], L.y - 9, ok ? 'VALID' : `INVALID - FC ${why}`, 6.5, ok ? GREEN_TX : RED);
      if (!ok) A.ctext(p.n, r[0], L.y - 16, `FLT ${dz(s0)}-${dz(s1)}`, 6, RED);
    }
    if (/^T\/O ALTN ROUTE/.test(t) && core.toAltLabel && core.toAltRoute && core.toAltLabel !== core.toAltRoute)
      A.text(p.n, L.items[0].x, L.y - 31, `T/O ALTN MISMATCH: ROUTE TO ${core.toAltRoute} vs LABEL ${core.toAltLabel} - MANUAL CHECK`, 6.5);
    if (/ETA:/.test(t) && core.std && +core.etd !== +core.std) {
      // ETD later than STD = delay; earlier = early departure. Written on the ETA line: the ETD line runs into the PAX box
      const dm = Math.round((core.etd - core.std) / 60000), m = t.indexOf('ETA:');
      A.rightOf(p, spanRect(L, m, m + 14), dm > 0 ? `DELAY ${dm} MIN (STD ${fmtZ(core.std)} / ETD ${fmtZ(core.etd)})` : `ETD ${-dm} MIN BEFORE STD (${fmtZ(core.std)} / ${fmtZ(core.etd)})`, 6.5);
    }
  }
  // route text: runway+SID, STAR+runway, levels (first FL yellow, highest FL red), speeds
  const toks = [];
  for (const L of routeLines) for (const m of L.text.matchAll(/[^\s\/]+/g)) toks.push({ L, s: m[0], c0: m.index, c1: m.index + m[0].length });
  const lvl = toks.filter(x => /^F\d{3}\b/.test(x.L.text));
  const rte = toks.filter(x => !/^F\d{3}\b/.test(x.L.text));
  for (const x of [...rte.slice(0, 2), ...rte.slice(-2)]) A.hl(p.n, spanRect(x.L, x.c0, x.c1));
  const fls = lvl.filter(x => FL_TOK.test(x.s));
  if (fls.length) {
    const max = Math.max(...fls.map(x => +x.s.slice(1)));
    A.hl(p.n, spanRect(fls[0].L, fls[0].c0, fls[0].c1), +fls[0].s.slice(1) === max ? 'r' : 'y');
    for (const x of fls) if (+x.s.slice(1) === max) A.hl(p.n, spanRect(x.L, x.c0, x.c1), 'r');
  }
  for (const x of lvl) if (SPD_TOK.test(x.s)) A.hl(p.n, spanRect(x.L, x.c0, x.c1));
  return rte;
}
// oceanic crossing on page 1: every point from the oceanic entry to the exit, orange
const COORD_TOK = /^(?:\d{2,4}[NS]\d{0,5}[EW]?|\d{4}[NS]|H\d{3}|[NS]\d{2,4}[EW]\d{3,5}|NAT[A-Z])$/;
function markRouteOceanic(p, rte, oceanic, A, known = new Set()) {
  if (!rte?.length) return;
  const names = rte.map(x => x.s);
  let i0 = -1, i1 = -1;
  const oc = oceanic?.[0];
  if (oc) { i0 = names.indexOf(oc.oep); i1 = names.lastIndexOf(oc.exit); }
  if (i0 < 0 || i1 < i0) {
    const ci = names.map((s, i) => COORD_TOK.test(s) ? i : -1).filter(i => i >= 0);
    if (!ci.length) return;
    i0 = ci[0]; i1 = ci[ci.length - 1];
    // widen to the named entry / exit fixes next to the first and last coordinates
    const fix = s => /^[A-Z]{5}$/.test(s) || known.has(s);
    for (let k = i0 - 1; k >= Math.max(0, i0 - 3); k--) if (fix(names[k])) { i0 = k; break; }
    for (let k = i1 + 1; k <= Math.min(names.length - 1, i1 + 3); k++) if (fix(names[k])) { i1 = k; break; }
  }
  for (let k = i0; k <= i1; k++) { const x = rte[k]; if (/^(?:DCT|[A-Z]{1,2}\d{1,4}[A-Z]?)$/.test(x.s) && !COORD_TOK.test(x.s)) continue; A.hl(p.n, spanRect(x.L, x.c0, x.c1), 'o'); }
}
function highlightPlanPages(pages, A, core) {
  let rte = null, p1 = null;
  const copies = [];                                    // some OFPs carry page 1 twice: mark every copy
  for (const p of pages) {
    const t = pageText(p);
    if (/OPERATIONAL FLIGHT PLAN PAGE 1\//.test(t)) { const r = markPage1(p, A, core); copies.push({ p, rte: r }); if (!p1) { p1 = p; rte = r; } }
    if (/\(FPL-/.test(t)) for (const L of p.lines)
      if (/^\*FILED\*|^-[A-Z0-9]{4}\/[A-Z]-|^-PBN\/|^-STD-|^-[A-Z]{4}\d{4}\b/.test(L.text)) A.hl(p.n, lineRect(L));
    if (/AIRPORT LIST - SUITABILITY TIMES/.test(t)) for (const L of p.lines) A.hlMatch(p, L, /\b\d{4}-\d{4}\b/);
    if (/WX WINDOW|SUITABILITY/.test(t) && !/AIRPORT LIST/.test(t)) for (const L of p.lines) if (/WX WINDOW|ETP|EEP|EXP|TERRAIN/.test(t)) A.hlMatch(p, L, /\b\d{4}-\d{4}\b/);
    if (/^Plan ID \d/m.test(t)) for (const L of p.lines) A.hlMatch(p, L, /^Plan ID \d+/);
  }
  return { p1, rte, copies };
}

/* ---------------- nav log ---------------- */
function parseNavlog(pages) {
  const wpts = []; const firs = []; const moca = []; const rows = [];
  for (const p of pages) {
    if (!p.lines.some(l => /^AWY\s+WPT\s+FRQ/.test(l.text))) continue;
    const L = p.lines;
    for (let i = 0; i < L.length - 2; i++) {
      const a = L[i].text, b = L[i + 1].text, c = L[i + 2].text;
      if (!/^N\d{5}E\d{6}|^[NS]\d{5}[EW]\d{6}/.test(c.trim())) continue;
      const m1 = a.trim().split(/\s+/);
      const nums = c.trim().split(/\s+/).filter(x => /^\d+$/.test(x));
      if (nums.length < 2) continue;
      const accd = +nums[nums.length - 2];
      const wpt = m1[1] || m1[0];
      const firM = b.match(/([A-Z ]+?) FIR\b/);
      const firCode = a.match(/\b[A-Z0-9\/(). -]+?\s{2,}([A-Z]{4})\s{3,}/);
      const gsM = c.trim().split(/\s+/);
      wpts.push({ name: wpt.replace(/\/.*$/, ''), accd, page: p.n, line: i });
      rows.push({ page: p.n, L1: L[i], L2: L[i + 1], L3: L[i + 2], raw: wpt, accd });
      const mm = b.match(/^(\s*)(\d{3})(?=\s|$)/);
      if (mm) moca.push({ v: +mm[2], page: p.n, L: L[i + 1], c0: mm[1].length, c1: mm[1].length + 3, wpt: wpt.replace(/\/.*$/, ''), awy: m1[0], accd });
      if (firM) {
        const code = (a.match(/\s([A-Z]{4})[FU]?\s+(?:\d{3}|CLB|DSC)/) || [])[1] || '';   // OBBBF / OMAEU: FIR / UIR suffix
        firs.push({ code, name: firM[1].trim().split(/\s{2,}/).pop(), accd, page: p.n, L1: L[i], L2: L[i + 1] });
      }
    }
  }
  // dedupe (plan printed twice)
  const seen = new Set(); const W = [];
  for (const w of wpts) { const k = w.name + w.accd; if (!seen.has(k)) { seen.add(k); W.push(w); } }
  const fs = new Set(); const F = [];
  for (const f of firs) { if (!fs.has(f.code + f.name)) { fs.add(f.code + f.name); F.push(f); } }
  return { wpts: W.sort((a, b) => a.accd - b.accd), firs: F, firRows: firs, moca, rows };
}

/* ---------------- airport list ---------------- */
function parseAirportList(pages, core) {
  const ap = {};
  for (const p of pages) {
    const t = pageText(p);
    const isList = /AIRPORT LIST - SUITABILITY TIMES/.test(t);
    const isScen = /CRITICAL (?:FUEL|TERRAIN) SCENARIO|WX WI?NDO?W/.test(t) && /OPERATIONAL FLIGHT PLAN/.test(t);
    if (!isList && !isScen) continue;
    const scenRole = /CRITICAL FUEL SCENARIO|ETOPS/.test(t) ? 'ETOPS ALTN' : 'TERRAIN ALTN';
    for (const L of p.lines) {
      let m = isList ? L.text.match(/^([A-Z]{4})\s+(.+?)\s+(\d{4})-(\d{4})\s*$/) : null;
      if (!m && isScen) { const k = L.text.match(/^([A-Z]{4})\s+\d.*?\b(\d{4})-(\d{4})\s*$/); if (k) m = [k[0], k[1], scenRole, k[2], k[3]]; }
      if (!m) continue;
      const a = absFromHHMM(m[3], core.etd), b0 = absFromHHMM(m[4], core.etd);
      let b = b0 < a ? new Date(+b0 + 24 * H) : b0;
      const e = (ap[m[1]] ??= { roles: new Set(), from: a, to: b });
      let role = m[2].trim();
      if (/\d/.test(role)) role = (role.match(/([A-Z][A-Z ]*)$/) || [])[1]?.trim() || 'IA';   // wrapped nav text before the role
      e.roles.add(role); if (a < e.from) e.from = a; if (b > e.to) e.to = b;
    }
  }
  return ap;
}

/* ---------------- WX ---------------- */
function parseWxToken(tok, st) {
  let m;
  if (st.stop || /^(SA|FT|METAR|TAF|SPECI|NOSIG|AMD|COR|AUTO)$/.test(tok)) return;
  if (tok === 'RMK') { st.stop = true; return; }
  if (/^(TX|TN)M?\d/.test(tok)) return;
  if ((m = tok.match(/^(\d{3}|VRB)(\d{2,3})(?:G(\d{2,3}))?(KT|MPS)$/))) {
    const f = m[4] === 'MPS' ? 1.944 : 1;
    st.wind = { dir: m[1] === 'VRB' ? null : +m[1], spd: Math.round(+m[2] * f), gust: m[3] ? Math.round(+m[3] * f) : null };
  } else if (tok === 'CAVOK') { st.vis = 10000; st.ceil = 99999; }
  else if (/^\d{4}$/.test(tok) && st.vis == null) st.vis = +tok;
  else if ((m = tok.match(/^([PM])?(\d{1,2})?(?:(\d)\/(\d{1,2}))?SM$/)) && (m[2] || m[3]) && st.vis == null) {
    // statute miles (US / Canada): P6SM and 6SM or more = 10 km+, fractions kept (1/2SM = 800 m)
    const v = (m[2] ? +m[2] : 0) + (m[3] ? +m[3] / +m[4] : 0);
    st.vis = m[1] === 'P' || v >= 6 ? 10000 : Math.round(v * 1609);
  }
  else if ((m = tok.match(/^(BKN|OVC|VV)(\d{3})/))) { const c = +m[2] * 100; st.ceil = Math.min(st.ceil ?? 99999, c); }
  else if (/^(?:[-+]|VC)?(?:MI|BC|PR|DR|BL|SH|TS|FZ)?(?:DZ|RA|SN|SG|IC|PL|GR|GS|UP|BR|FG|FU|VA|DU|SA|HZ|PO|SQ|FC|SS|DS)+$/.test(tok)) st.wx.push(tok);
}
const RWY_RX = /\b(\d{2})([LRC]?)\/(\d{2})([LRC]?)\s+\d{4,5}/g;

function windCheck(w, rwys, rwycc, S) {
  if (!w) return null;
  const lim = S.wind[rwycc] || S.wind[6];
  const sp = Math.max(w.spd, w.gust || 0);
  if (w.spd > S.maxWind) return { st: 'OUT', msg: `WIND ${w.spd}KT > ${S.maxWind}KT` };
  if (!rwys.length || w.dir == null) {
    if (sp > lim[0]) return { st: 'MARGINAL', msg: `VRB/RWY UNKNOWN ${sp}KT` };
    return { st: 'IN', xw: w.dir == null ? sp : null };
  }
  let best = null;
  for (const r of rwys) {
    const d = ((w.dir - r * 10) % 360 + 540) % 360 - 180;
    const xw = Math.abs(sp * Math.sin(d * Math.PI / 180));
    const tw = -sp * Math.cos(d * Math.PI / 180);
    const cand = { r, xw: Math.round(xw), tw: Math.round(Math.max(0, tw)) };
    if (!best || (cand.tw <= lim[1] && (best.tw > lim[1] || cand.xw < best.xw))) best = cand;
  }
  if (rwycc <= 1) return { st: 'OUT', msg: `RWYCC ${rwycc} OPS NOT PERMITTED` };
  if (best.xw > lim[0]) return { st: 'OUT', msg: `XWIND ${best.xw}KT > ${lim[0]}KT (RWYCC ${rwycc})`, ...best };
  if (best.tw > lim[1]) return { st: 'OUT', msg: `TWIND ${best.tw}KT > ${lim[1]}KT`, ...best };
  if (best.xw > lim[0] - 5) return { st: 'MARGINAL', msg: `XWIND ${best.xw}KT (LIM ${lim[0]})`, ...best };
  return { st: 'IN', ...best };
}

// weather groups that can stand alone on a wrapped TAF line and look like an ICAO code
const WX_WORD = /^(?:SHSN|SHRA|SHGS|SHGR|SHPL|TSRA|TSGR|TSSN|TSGS|FZRA|FZDZ|FZFG|BCFG|MIFG|PRFG|BLSN|DRSN|BLDU|DRDU|BLSA|DRSA|VCSH|VCTS|VCFG|VCBL|RASN|SNRA|DZRA|RADZ|SNSG|NOSIG|BECMG|TEMPO|CAVOK|NSC|NCD|NSW|PROB|AUTO|SPECI|METAR|TAF|RMK|NIL)$/;
function parseMet(pages, core, apList, A, rwyccMap, S) {
  const blocks = {}; let cur = null;
  const metPages = pages.filter(p => /^Dispatch MET/.test(p.lines[0]?.text || '') || p.lines.filter(l => /^(SA|FT|METAR|TAF) \d{6}Z/.test(l.text)).length >= 2);
  for (const p of metPages) {
    for (const [li, L] of p.lines.entries()) {
      // airport header: "LKPR -PRG - NAME", or a bare ICAO code followed by a report line (not a SIGMET word such as STNR)
      const bare = !WX_WORD.test(L.text.trim()) && L.text.match(/^([A-Z]{4})()\s*$/);
      const h = L.text.match(/^([A-Z]{4}) -[A-Z0-9]{3} - (.+)$/) || (bare && (apList[bare[1]] || /^(?:SA|FT|METAR|TAF|SPECI)\s+\d{6}Z/.test((p.lines[li + 1]?.text || '').trim())) ? bare : null);
      if (h) {
        const key = h[1];
        cur = (blocks[key] ??= { icao: key, name: (h[2] || '').trim(), rwys: [], reports: [], headers: [] });
        cur.headers.push({ p, L });
        cur.last = null; continue;
      }
      if (!cur) continue;
      if (/^\$B|^Dispatch MET|^\d{2}[A-Z]{3}\d{2} [A-Z]{3}\d*\b|^_{5}|^[A-Z]{3}\d+ \d{2}[A-Z]{3}\d{2}/.test(L.text)) continue;
      let m; RWY_RX.lastIndex = 0;
      if (!cur.reports.length && (m = [...L.text.matchAll(RWY_RX)]).length) { for (const x of m) cur.rwys.push(+x[1], +x[3]); continue; }
      if (/^(METAR|SPECI|SA|TAF|FT)\b/.test(L.text)) { cur.last = { kind: /^(TAF|FT)/.test(L.text) ? 'TAF' : 'OBS', segs: [] }; cur.reports.push(cur.last); }
      if (cur.last) cur.last.segs.push({ p, L });
    }
  }
  const results = [];
  for (const b of Object.values(blocks)) {
    const ap = apList[b.icao];
    const role = ap ? [...ap.roles].sort((x, y) => (y === 'DEP') - (x === 'DEP') || (y === 'DEST') - (x === 'DEST')).join('/') : (b.icao === core.dep ? 'DEP' : b.icao === core.dest ? 'DEST' : (core.destAlts.includes(b.icao) ? 'DEST ALTN' : (b.icao === core.toAltRoute ? 'T/O ALTN (ROUTE)' : '')));
    let win = ap ? [ap.from, ap.to] : null;
    if (!win && b.icao === core.dep) win = [new Date(+core.etd - H), new Date(+core.etd + H)];
    if (!win && (b.icao === core.dest || core.destAlts.includes(b.icao))) win = [new Date(+core.eta - H), new Date(+core.eta + H)];
    const winTxt = win ? `${fmtZ(win[0]).slice(0, 4)}-${fmtZ(win[1])}` : 'NOT FOUND IN DOC';
    for (const h of b.headers) A.rightOf(h.p, lineRect(h.L), `WX WIN: ${winTxt}`, 7);
    // tokenise reports, keep char refs
    const obs = [], tafs = [];
    for (const r of b.reports) {
      const toks = [];
      for (const sg of r.segs) for (const m of sg.L.text.matchAll(/\S+/g)) toks.push({ s: m[0].replace(/=$/, ''), sg, c0: m.index, c1: m.index + m[0].length });
      r.toks = toks; (r.kind === 'TAF' ? tafs : obs).push(r);
      const tm = toks.find(t => /^\d{6}Z$/.test(t.s));
      r.time = tm ? absFromDDHHMM(+tm.s.slice(0, 2), +tm.s.slice(2, 4), +tm.s.slice(4, 6), core.etd) : null;
    }
    const pg0 = r => r.segs[0].p.n;
    const latestObs = obs.filter(o => o.time).sort((a, b) => b.time - a.time || pg0(b) - pg0(a))[0];
    const latestTaf = tafs.filter(o => o.time).sort((a, b) => b.time - a.time || pg0(b) - pg0(a))[0];
    const rwycc = rwyccMap[b.icao] ?? 6;
    const evals = [];
    const roles = role.split('/');
    const hasDep = roles.includes('DEP');
    const hasAlt = roles.some(r => /ALTN|IA|ERA|DEST/.test(r));
    const evalState = (st, label, transient) => [...(hasDep ? evalMode(st, label, transient, true) : []), ...(hasAlt || !hasDep ? evalMode(st, (hasDep ? 'AS ALTN: ' : '') + label, transient, false) : [])];
    const evalMode = (st, label, transient, isDep) => {
      const out = [];
      const wc = windCheck(st.wind, b.rwys, rwycc, S); if (wc && wc.st !== 'IN') out.push(wc);
      const dmin = S.assumedDA, vmin = S.assumedRVR, pf = S.assumedDA + S.planIncFt, pv = S.assumedRVR + S.planIncM;
      if (st.vis != null || st.ceil != null) {
        const v = st.vis ?? 99999, c = st.ceil ?? 99999;
        const vc = `${v < 9999 ? 'VIS ' + v + 'M' : ''}${c < 99999 ? (v < 9999 ? '/' : '') + 'CIG ' + c + 'FT' : ''}`;
        if (isDep) { if (v < vmin || c < dmin) out.push({ st: 'MARGINAL', msg: `DEP ${label}${vc} < CAT I RETURN MIN - T/O ALTN REQ; T/O MINIMA NOT FOUND IN DOC` }); }
        else if (v < vmin || c < dmin) out.push({ st: transient ? 'MARGINAL' : 'OUT', msg: `${label}${vc} < ${dmin}FT/${vmin}M` });
        else if (v < pv || c < pf) out.push({ st: 'MARGINAL', msg: `${label}${vc} < PLN MIN ${pf}FT/${pv}M (ASSUMED CAT I)` });
      }
      if (st.wx.some(x => /TS|FZ|\+|GR|SQ/.test(x))) out.push({ st: 'MARGINAL', msg: `${label}${st.wx.filter(x => /TS|FZ|\+|GR|SQ/.test(x)).join(' ')}` });
      return out;
    };
    if (latestObs) {
      const st = { wx: [] }; latestObs.toks.forEach(t => parseWxToken(t.s, st));
      for (const sg of latestObs.segs) A.hl(sg.p.n, lineRect(sg.L));
      const last = latestObs.segs[0];
      evals.push(...evalState(st, 'OBS ', false));
      b.obsState = st; b.obsSeg = last;
    }
    if (latestTaf && win) {
      // split into groups
      const groups = []; let g = { type: 'BASE', toks: [] };
      for (const t of latestTaf.toks) {
        if (/^(TEMPO|BECMG|PROB\d0|FM\d{6})$/.test(t.s)) {
          if (g.type === 'PROB' && t.s === 'TEMPO') { g.toks.push(t); g.type = 'PROB TEMPO'; continue; }
          groups.push(g); g = { type: t.s.startsWith('FM') ? 'FM' : t.s.replace(/\d+/, ''), toks: [t] };
        } else g.toks.push(t);
      }
      groups.push(g);
      const base = groups[0];
      const vm = base.toks.find(t => /^\d{4}\/\d{4}$/.test(t.s));
      const tafFrom = vm ? absFromDDHHMM(+vm.s.slice(0, 2), +vm.s.slice(2, 4), 0, core.etd) : core.etd;
      const tafTo = vm ? absFromDDHHMM(+vm.s.slice(5, 7), +vm.s.slice(7, 9) % 24, 0, core.etd) : core.eta;
      let baseEnd = tafTo;
      const gs = groups.map(G => {
        let a = tafFrom, z = tafTo;
        const per = G.toks.find(t => /^\d{4}\/\d{4}$/.test(t.s));
        const fm = G.toks.find(t => /^FM\d{6}$/.test(t.s));
        if (G !== base && per) { a = absFromDDHHMM(+per.s.slice(0, 2), +per.s.slice(2, 4) % 24, 0, core.etd); z = absFromDDHHMM(+per.s.slice(5, 7), +per.s.slice(7, 9) % 24, 0, core.etd); if (+per.s.slice(7, 9) === 24) z = new Date(+z + 24 * H); }
        if (fm) { a = absFromDDHHMM(+fm.s.slice(2, 4), +fm.s.slice(4, 6), +fm.s.slice(6, 8), core.etd); z = tafTo; }
        return { ...G, a, z, own: z };
      });
      // prevailing conditions: BASE -> FM / BECMG chain. An FM group lasts until the next FM; the conditions before a
      // BECMG last until the end of its change period; a BECMG's conditions apply from its start until superseded.
      const chain = gs.filter(G => G.type === 'BASE' || G.type === 'FM' || G.type === 'BECMG');
      chain.forEach((G, k) => { const n = chain[k + 1]; G.z = n ? (n.type === 'FM' ? n.a : n.own) : tafTo; });
      baseEnd = gs[0].z;
      // a BECMG changes only the elements it gives: merge with the conditions before it
      let prevSt = null;
      for (const G of gs) {
        const own = { wx: [] }; G.toks.forEach(t => parseWxToken(t.s, own));
        if (G.type === 'BECMG' && prevSt) {
          const cloud = G.toks.some(t => /^(?:FEW|SCT|BKN|OVC|VV)\d{3}|^(?:NSC|SKC|CLR|NCD|CAVOK)$/.test(t.s));
          G.st = { wind: own.wind ?? prevSt.wind, vis: own.vis ?? prevSt.vis, ceil: cloud ? (own.ceil ?? 99999) : prevSt.ceil, wx: own.wx.length || G.toks.some(t => /^(?:NSW|CAVOK)$/.test(t.s)) ? own.wx : prevSt.wx };
        } else G.st = own;
        if (G.type === 'BASE' || G.type === 'FM' || G.type === 'BECMG') prevSt = G.st;
      }
      for (const G of gs) {
        if (!overlap(+G.a, +G.z, +win[0], +win[1]) || +G.z === +win[0]) continue;
        const st = G.st;
        const transient = /TEMPO|PROB/.test(G.type) && st.wx.length && st.wx.every(x => /SH|TS/.test(x));
        // highlight tokens of this group (merge contiguous per line)
        const byLine = new Map();
        for (const t of G.toks) { const k = t.sg; const r = byLine.get(k) || [1e9, -1]; byLine.set(k, [Math.min(r[0], t.c0), Math.max(r[1], t.c1)]); }
        for (const [sg, [c0, c1]] of byLine) A.hl(sg.p.n, spanRect(sg.L, c0, c1));
        evals.push(...evalState(st, (G.type === 'BASE' ? '' : G.type + ' '), transient));
      }
    }
    const worst = evals.some(e => e.st === 'OUT') ? 'OUT' : evals.some(e => e.st === 'MARGINAL') ? 'MARGINAL' : 'IN';
    const msgs = [...new Set(evals.map(e => e.msg).filter(Boolean))];
    const status = worst === 'IN' ? 'WITHIN LIMITS' : worst + ' - ' + msgs.slice(0, 2).join('; ');
    if (b.obsSeg) {
      const L = b.obsSeg.L, p = b.obsSeg.p;
      const s = status.length > 95 ? status.slice(0, 95) + '...' : status;
      A.text(p.n, Math.max(4, p.view[2] - 8 - s.length * 6.2 * 0.55), L.y + L.h + 1, s, 6.2, true);
    }
    const o = b.obsState || {};
    results.push({
      icao: b.icao, role: role || '-', win: winTxt, status: worst, msgs,
      key: `${o.wind ? (o.wind.dir == null ? 'VRB' : pad2(o.wind.dir).padStart(3, '0')) + '/' + o.wind.spd + (o.wind.gust ? 'G' + o.wind.gust : '') + 'KT' : '-'} ${o.vis != null ? (o.vis >= 9999 ? '10KM+' : o.vis + 'M') : '-'} ${o.ceil != null && o.ceil < 99999 ? 'CIG' + o.ceil : 'NSC'} ${(o.wx || []).join(' ')}`.trim(),
      rwycc,
    });
  }
  // SIGMET text messages
  for (const p of metPages) for (const L of p.lines) {
    const m = L.text.match(/\bWS\s+(\d{6})Z.*VALID (\d{6})\/(\d{6})/);
    if (m) {
      const z = absFromDDHHMM(+m[3].slice(0, 2), +m[3].slice(2, 4), +m[3].slice(4, 6), core.etd);
      const a = absFromDDHHMM(+m[2].slice(0, 2), +m[2].slice(2, 4), +m[2].slice(4, 6), core.etd);
      const valid = overlap(+a, +z, +core.etd - H, +core.eta + H);
      A.rightOf(p, lineRect(L), valid ? 'SIGMET IN VALIDITY' : `SIGMET OUT OF VALIDITY (${fmtZ(z)})`, 7);
      if (valid) A.hl(p.n, lineRect(L));
    }
  }
  return results;
}

/* ---------------- NOTAMs ---------------- */
function parseNotams(pages) {
  const out = []; let ap = null, cur = null;
  const brief = pages.filter(p => /Official Pilot Briefing/.test(p.lines[0]?.text || '') || /Official Pilot Briefing/.test(p.lines[1]?.text || ''));
  for (const p of brief) {
    const Ls = p.lines;
    for (let i = 0; i < Ls.length; i++) {
      const s = Ls[i].text.trim();
      const a = s.match(/^([A-Z]{4}) \/ ([A-Z0-9]{3}|[A-Z][A-Z .()-]+)$/); if (a) { ap = a[1]; cur = null; continue; }
      if (/^[A-Z][A-Z ]+ INFORMATION$/.test(s) || /^COMPANY NOTAM/.test(s)) { ap = null; cur = null; continue; }
      const h = s.match(/(\b[A-Z]{3,4}\s?[A-Z]?\d{3,5}\/\d{2}) \((\d{2} [A-Z]{3} \d{2})\)$/);
      if (h && Ls[i + 1] && /^\*.*\*$/.test(Ls[i + 1].text.trim())) {
        const v = Ls[i + 1].text.trim().replace(/^\*|\*$/g, '');
        const [s0, e0] = v.split(/-(?=\d{2} [A-Z]{3} \d{4}|PERM|UFN|EST)/);
        const pd = x => { const m = (x || '').match(/(\d{2}) ([A-Z]{3}) (\d{4}) (\d{2}):(\d{2})/); return m ? new Date(Date.UTC(+m[3], MON[m[2]], +m[1], +m[4], +m[5])) : null; };
        const idx = Ls[i].text.lastIndexOf(h[1]);
        cur = { id: h[1], ap, page: p.n, hdr: spanRect(Ls[i], idx, idx + h[0].length), start: pd(s0), end: pd(e0), lines: [], p };
        out.push(cur); i++; continue;
      }
      if (cur && !/^(Official Pilot Briefing|Trans ID|[A-Z]{3}\d+ \d{2}[A-Z]{3}\d{2}|Page \d)/.test(s)) cur.lines.push({ p, L: Ls[i] });
    }
  }
  for (const n of out) {
    n.text = n.lines.map(l => l.L.text.trim()).join('\n');
    const d = n.text.match(/\bD\)(.*?)(?:\n[E-G]\)|$)/s); n.D = d ? d[1].replace(/\s+/g, ' ').trim() : '';
    const e = n.text.split(/\bE\)/); n.body = e.length > 1 ? e.slice(1).join('E)') : n.text;
    n.bodyLines = n.lines.filter(l => n.body.includes(l.L.text.trim().replace(/^E\)/, '').slice(0, 25)) || /^E\)/.test(l.L.text.trim()));
  }
  return out;
}
const WD = { MON: 1, TUE: 2, WED: 3, THU: 4, FRI: 5, SAT: 6, SUN: 0 };
function schedOk(D, w0, w1) {
  if (!D) return true;
  const days = []; for (let t = +w0 - 24 * H; t <= +w1; t += 24 * H) days.push(new Date(t));
  let parsed = false, ok = false;
  for (const seg of D.split(',')) {
    const rng = [...seg.matchAll(/(\d{4})-(\d{4})/g)]; if (!rng.length) continue; parsed = true;
    const pre = seg.split(/\d{4}-\d{4}/)[0];
    let dn = [...pre.matchAll(/\b(\d{1,2})\b/g)].map(m => +m[1]);
    const mr = pre.match(/\b(\d{1,2})-(\d{1,2})\b/); if (mr) { dn = []; for (let k = +mr[1]; k <= +mr[2]; k++) dn.push(k); }
    let cand = days.filter(d => !dn.length || dn.includes(d.getUTCDate()));
    const wr = pre.match(/(MON|TUE|WED|THU|FRI|SAT|SUN)-(MON|TUE|WED|THU|FRI|SAT|SUN)/);
    const wl = [...pre.matchAll(/MON|TUE|WED|THU|FRI|SAT|SUN/g)].map(m => WD[m[0]]);
    if (wr) { const s = WD[wr[1]], e = WD[wr[2]]; cand = days.filter(d => { const x = d.getUTCDay(); return s <= e ? x >= s && x <= e : x >= s || x <= e; }); }
    else if (wl.length) cand = days.filter(d => wl.includes(d.getUTCDay()));
    for (const [, a, b] of rng) for (const d of cand) {
      const s = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), +a.slice(0, 2), +a.slice(2));
      let e = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), +b.slice(0, 2), +b.slice(2)); if (e <= s) e += 24 * H;
      if (overlap(s, e, +w0, +w1)) ok = true;
    }
  }
  return parsed ? ok : true;
}
const N_RWY = /\bRWY ?\d{2}[LRC]?(?:\/\d{2}[LRC]?)?\b.{0,40}\b(?:CLSD|CLOSED)\b|\bRWY\b.*\bNOT AVBL FOR (?:LDG|LANDING|TKOF|TAKE-?OFF)|\bSNOWTAM\b|\bRWYCC\b|BRAKING (?:ACTION|COEFFICIENT)|\d\/\d\/\d \d+\/\d+\/\d+/;
const N_APP = /\b(?:ILS|LOC|LLZ|GP|DME|VOR|NDB|PAPI|VASIS?|ALS|APCH LGT|APPROACH LIGHT\w*|TDZ|RCLL|RVR|RNP|RNAV|GLS|IAP)\b.{0,80}\b(?:U\/S|INOP|DOWNGRADED|FLTCK|FLIGHT CHECK|NOT AVBL|UNAVBL|UNSERVICEABLE|SUSPENDED|WITHDRAWN|LIMITED|CHANGED)\b|\bDOWNGRADED TO CAT/;
const N_PERF = /\b(?:TORA|TODA|ASDA|LDA|DECLARED DIST\w*|OBST(?:ACLE)?S?|CRANE|EXCAVATION|DISPLACED THR|THR DISPLACED|TAKE-?OFF PERFORMANCE|TAKEOFF PERFORMANCE)\b|\bRWY\s?\d{2}[LRC]?\b[^.]{0,60}\bWIP\b|\bWIP\b[^.]{0,60}\bRWY\b/;

function tagNotams(notams, core, apList, A) {
  const relevant = new Set([core.dep, core.dest, ...core.destAlts, core.altn, core.toAltRoute, core.toAltLabel, ...Object.keys(apList)].filter(Boolean));
  const depW = [new Date(+core.etd - H), new Date(+core.etd + H)];
  const arrW = [new Date(+core.eta - H), new Date(+core.eta + H)];
  const enrW = [new Date(+core.etd - H), new Date(+core.eta + H)];
  const role = a => a === core.dep || a === core.toAltRoute || a === core.toAltLabel ? depW
    : (a === core.dest || core.destAlts.includes(a) || a === core.altn) ? arrW : enrW;
  const crit = []; let nin = 0, nout = 0; const rwycc = {};
  for (const n of notams) {
    const w = role(n.ap);
    const eff = overlap(+(n.start || 0), +(n.end || 8.64e15), +w[0], +w[1]) && schedOk(n.D, w[0], w[1]);
    n.eff = eff;
    const p = n.p;
    if (n.hdr) { eff ? (nin++, A.rightOf(p, n.hdr, 'IN EFFECT', 7.5, true)) : (nout++, A.rightOf(p, n.hdr, 'OUT OF PERIOD', 7.5, false)); }
    if (!eff || !relevant.has(n.ap)) continue;
    const flat = n.body.replace(/\s+/g, ' ');
    if (/\bBIRD|STAND|APRON|PARKING|TWY [A-Z0-9]+ CLSD/.test(flat) && !/\bRWY\b/.test(flat)) continue;
    const cats = [];
    if (N_RWY.test(flat)) cats.push('RWY');
    if (N_APP.test(flat)) cats.push('APPROACH');
    if (N_PERF.test(flat)) cats.push('PERFORMANCE');
    const sn = flat.match(/\b(\d{2}[LRC]?) ([0-6])\/([0-6])\/([0-6])\b/);
    if (sn) rwycc[n.ap] = Math.min(rwycc[n.ap] ?? 6, +sn[2], +sn[3], +sn[4]);
    if (!cats.length) continue;
    crit.push({ ap: n.ap, id: n.id, cats, page: n.page, txt: flat.slice(0, 160) });
    for (const l of n.lines.slice(0, 40)) {
      const t = l.L.text.trim();
      if (/^[A-D]\)|^Q\)|^[A-Z]\d{4}\/\d{2} NOTAM/.test(t)) continue;
      A.hl(l.p.n, lineRect(l.L));
    }
  }
  const pri = a => a === core.dep ? 0 : a === core.dest ? 1 : (a === core.altn || core.destAlts.includes(a)) ? 2 : (a === core.toAltLabel || a === core.toAltRoute) ? 3 : 4;
  const cpri = c => c.cats.includes('RWY') ? 0 : c.cats.includes('APPROACH') ? 1 : 2;
  crit.sort((x, y) => pri(x.ap) - pri(y.ap) || cpri(x) - cpri(y));
  return { crit, nin, nout, rwycc };
}

/* ---------------- MEL ---------------- */
function parseMel(pages) {
  const items = [];
  for (const p of pages) {
    if ((p.lines[0]?.text || '').trim() !== 'MEL') continue;
    for (const L of p.lines) {
      const m = L.text.match(/^(\d{2}-\d{2}-\d{2}(?:-\d{2})?[A-Z]?)\s+(.+?)\s*$/);   // 25-25-02-02B: sub-item letter
      if (m) items.push({ ref: m[1], desc: m[2].replace(/\s{2,}/g, ' '), p, L });
    }
  }
  return items;
}
function melType(type) {
  if (!type) return null;
  if (/787|789|B78/.test(type)) return '787';
  if (/777|77W|77F|77L|773|B77/.test(type)) return '777';
  return null;
}
function lookupMel(item, melLib) {
  if (!melLib) return null;
  const esc = s => s.replace(/[-]/g, '\\-');
  const rx = new RegExp('(^|[^0-9-])' + esc(item.ref) + '(?![0-9])');
  let hits = melLib.pages.map((t, i) => rx.test(t) ? i : -1).filter(i => i >= 0);
  let exact = true;
  if (!hits.length && item.ref.split('-').length > 3) {
    exact = false;
    const r3 = item.ref.split('-').slice(0, 3).join('-');
    const rx3 = new RegExp('(^|[^0-9-])' + esc(r3) + '(?![0-9-])');
    hits = melLib.pages.map((t, i) => rx3.test(t) ? i : -1).filter(i => i >= 0);
  }
  if (!hits.length) return { pages: [], type: 'MEL', note: 'NOT FOUND IN DOC - MANUAL CHECK' };
  const ddg = hits.filter(i => /DISPATCH DEVIATION|\bDDG\b|MAINTENANCE PROCEDURE/i.test(melLib.pages[i]));
  const mel = hits.filter(i => !ddg.includes(i));
  const cdl = hits.filter(i => /CONFIGURATION DEVIATION|\bCDL\b/.test(melLib.pages[i]));
  const sel = [...mel.slice(0, 3), ...ddg.slice(0, 1)];
  const t = (melLib.pages[sel[0]] || '').replace(/\s+/g, ' ');
  const tail = item.ref.split('-').slice(1).join('-');
  const k = t.indexOf('-' + tail) >= 0 ? t.indexOf('-' + tail) : t.indexOf(item.ref);
  const seg = k >= 0 ? t.slice(k, k + 400) : t;
  const cm = seg.match(/^\S+\s+[A-Za-z][A-Za-z ,\/()&.-]{0,60}?\s([ABCD])\s+(?:-|\d+)\s+(?:-|\d+)\s+(.*)$/);
  const cat = cm ? cm[1] : null;
  const remark = cm ? cm[2].replace(/\(Continued\).*$/, '').replace(/MAINTENANCE PROCEDURES:.*$/, '').trim().slice(0, 170) : '';
  const ops = /\(O\)/.test(seg) ? '(O)' : '';
  const mnt = /\(M\)/.test(seg) ? '(M)' : '';
  return { pages: sel, type: cdl.length && !mel.length ? 'VL' : 'MEL', cat, remark, flags: [ops, mnt].filter(Boolean).join(' '), exact };
}

/* ---------------- FIR -> state ---------------- */
const PREFIX_STATE = [
  ['VHHK', 'HONG KONG'], ['VMMC', 'MACAO'], ['ZM', 'MONGOLIA'], ['ZK', 'KOREA, DEMOCRATIC'], ['Z', 'CHINA, P.R. OF'],
  ['UA', 'KAZAKHSTAN'], ['UC', 'KYRGYZSTAN'], ['UTD', 'TAJIKISTAN'], ['UTA', 'TURKMENISTAN'], ['UT', 'UZBEKISTAN'],
  ['UB', 'AZERBAIJAN'], ['UG', 'GEORGIA'], ['UD', 'ARMENIA'], ['UK', 'UKRAINE'], ['UM', 'BELARUS'], ['U', 'RUSSIA'],
  ['LT', 'TURKIYE|TURKEY'], ['LC', 'CYPRUS'], ['LG', 'GREECE'], ['LB', 'BULGARIA'], ['LR', 'ROMANIA'], ['LU', 'MOLDOVA'],
  ['LH', 'HUNGARY'], ['LZ', 'SLOVAKIA'], ['LK', 'CZECH'], ['LO', 'AUSTRIA'], ['LI', 'ITALY'], ['LF', 'FRANCE'], ['LE', 'SPAIN'],
  ['LP', 'PORTUGAL'], ['LS', 'SWITZERLAND'], ['LJ', 'SLOVENIA'], ['LD', 'CROATIA'], ['LY', 'SERBIA'], ['LW', 'NORTH MACEDONIA'],
  ['LA', 'ALBANIA'], ['LQ', 'BOSNIA'], ['LM', 'MALTA'], ['ED', 'GERMANY'], ['EP', 'POLAND'], ['EH', 'NETHERLANDS'], ['EB', 'BELGIUM'],
  ['EG', 'UNITED KINGDOM'], ['EI', 'IRELAND'], ['EK', 'DENMARK'], ['EN', 'NORWAY'], ['ES', 'SWEDEN'], ['EF', 'FINLAND'],
  ['EE', 'ESTONIA'], ['EV', 'LATVIA'], ['EY', 'LITHUANIA'], ['OI', 'IRAN'], ['OR', 'IRAQ'], ['OJ', 'JORDAN'], ['OS', 'SYRIA'],
  ['OL', 'LEBANON'], ['OE', 'SAUDI ARABIA'], ['OK', 'KUWAIT'], ['OB', 'BAHRAIN'], ['OT', 'QATAR'], ['OM', 'UNITED ARAB EMIRATES'],
  ['OO', 'OMAN'], ['OY', 'YEMEN'], ['OA', 'AFGHANISTAN'], ['OP', 'PAKISTAN'], ['V', 'INDIA'], ['VG', 'BANGLADESH'], ['VN', 'NEPAL'],
  ['VC', 'SRI LANKA'], ['VY', 'MYANMAR'], ['VT', 'THAILAND'], ['VV', 'VIETNAM|VIET NAM'], ['VL', 'LAOS|LAO'], ['VD', 'CAMBODIA'],
  ['RJ', 'JAPAN'], ['RK', 'KOREA'], ['RC', 'TAIWAN'], ['RP', 'PHILIPPINES'], ['WS', 'SINGAPORE'], ['WM', 'MALAYSIA'], ['WI', 'INDONESIA'],
  ['HE', 'EGYPT'], ['HL', 'LIBYA'], ['DT', 'TUNISIA'], ['DA', 'ALGERIA'], ['GM', 'MOROCCO'], ['HS', 'SUDAN'], ['HA', 'ETHIOPIA'],
  ['HK', 'KENYA'], ['FA', 'SOUTH AFRICA'], ['DN', 'NIGERIA'], ['K', 'UNITED STATES'], ['C', 'CANADA'], ['MM', 'MEXICO'], ['SB', 'BRAZIL'],
  ['BI', 'ICELAND'], ['BG', 'GREENLAND'], ['BK', 'KOSOVO'], ['TX', 'BERMUDA'], ['LL', 'ISRAEL'], ['EL', 'LUXEMBOURG'], ['MU', 'CUBA'], ['MK', 'JAMAICA'], ['MY', 'BAHAMAS'], ['MD', 'DOMINICAN REPUBLIC'], ['MT', 'HAITI'], ['MZ', 'BELIZE'], ['MG', 'GUATEMALA'], ['MH', 'HONDURAS'], ['MR', 'COSTA RICA'], ['MP', 'PANAMA'], ['MN', 'NICARAGUA'], ['MS', 'EL SALVADOR'], ['TT', 'TRINIDAD'], ['TB', 'BARBADOS'], ['SA', 'ARGENTINA'], ['SC', 'CHILE'], ['SK', 'COLOMBIA'], ['SP', 'PERU'], ['SV', 'VENEZUELA'], ['SE', 'ECUADOR'], ['SU', 'URUGUAY'], ['SL', 'BOLIVIA'], ['SG', 'PARAGUAY'], ['SY', 'GUYANA'], ['SM', 'SURINAME'], ['GV', 'CAPE VERDE'], ['GO', 'SENEGAL'], ['GU', 'GUINEA'], ['GL', 'LIBERIA'], ['GF', 'SIERRA LEONE'], ['GQ', 'MAURITANIA'], ['GA', 'MALI'], ['DF', 'BURKINA FASO'], ['DG', 'GHANA'], ['DI', "COTE D'IVOIRE"], ['DR', 'NIGER'], ['FT', 'CHAD'], ['HD', 'DJIBOUTI'], ['HC', 'SOMALIA'], ['HH', 'ERITREA'], ['HR', 'RWANDA'], ['HB', 'BURUNDI'], ['HT', 'TANZANIA'], ['HU', 'UGANDA'], ['FK', 'CAMEROON'], ['FO', 'GABON'], ['FN', 'ANGOLA'], ['FZ', 'CONGO'], ['FQ', 'MOZAMBIQUE'], ['FV', 'ZIMBABWE'], ['FL', 'ZAMBIA'], ['FB', 'BOTSWANA'], ['FY', 'NAMIBIA'], ['FM', 'MADAGASCAR'], ['FIMM', 'MAURITIUS'], ['VQ', 'BHUTAN'], ['VR', 'MALDIVES'], ['WBSB', 'BRUNEI'], ['WB', 'MALAYSIA'], ['RO', 'JAPAN'], ['Y', 'AUSTRALIA'], ['NZ', 'NEW ZEALAND'], ['AY', 'PAPUA NEW GUINEA'], ['AG', 'SOLOMON'], ['NV', 'VANUATU'], ['NT', 'FRENCH POLYNESIA'], ['NW', 'NEW CALEDONIA'], ['NS', 'SAMOA'], ['NFT', 'TONGA'], ['NF', 'FIJI'], ['PA', 'UNITED STATES'], ['PH', 'UNITED STATES'], ['PG', 'UNITED STATES'], ['TJ', 'UNITED STATES'],
];
// FIRs printed without an ICAO code in the nav log (oceanic / ARTCC), matched by name
const NAME_STATE = [['REYKJAVIK', 'ICELAND'], ['BODO', 'NORWAY'], ['SHANWICK', 'UNITED KINGDOM'], ['SCOTTISH', 'UNITED KINGDOM'], ['SANTA MARIA', 'PORTUGAL'], ['GANDER', 'CANADA'], ['MONTREAL', 'CANADA'], ['MONCTON', 'CANADA'], ['EDMONTON', 'CANADA'], ['NEW YORK', 'UNITED STATES'], ['OAKLAND', 'UNITED STATES'], ['ANCHORAGE', 'UNITED STATES'], ['ARTCC', 'UNITED STATES'], ['SONDRESTROM', 'GREENLAND'], ['NUUK', 'GREENLAND']];
const VN_IN = ['VA', 'VI', 'VO', 'VE'];
function stateOf(code, name = '') {
  if (!code) { const n = (name || '').toUpperCase(); const h = NAME_STATE.find(([k]) => n.includes(k)); return h ? h[1] : null; }
  if (VN_IN.some(x => code.startsWith(x))) return 'INDIA';
  let best = null;
  for (const [p, s] of PREFIX_STATE) if (code.startsWith(p) && (!best || p.length > best[0].length)) best = [p, s];
  return best ? best[1] : null;
}
function jeppLookup(state, jlib) {
  if (!state) return null;
  const rx = new RegExp('^(?:' + state + ')', 'i');
  for (const reg of jlib || []) {
    const R = [], E = [], D = [], heads = new Set();
    reg.idx.forEach((pg, i) => {
      if (!pg || !pg.c || !rx.test(pg.c)) return;
      if (pg.k === 'R') { R.push(i); if (pg.d) D.push(i); }
      if (pg.k === 'E') { E.push(i); (pg.h || []).forEach(h => heads.add(h)); }
    });
    if (R.length || E.length) {
      const first = R.length ? reg.idx[R[0]] : null;
      return { region: reg.name, slot: reg.slot, rules: R, emerg: E, diff: D, heads: [...heads], icaoConform: first ? !!first.g : null };
    }
  }
  return null;
}
const rng = a => { if (!a.length) return '-'; const s = [...a].sort((x, y) => x - y).map(x => x + 1), o = []; for (let i = 0; i < s.length; i++) { let j = i; while (j + 1 < s.length && s[j + 1] === s[j] + 1) j++; o.push(i === j ? '' + s[i] : s[i] + '-' + s[j]); i = j; } return o.join(','); };

/* ---------------- Jeppesen region index (used at import) ---------------- */
export function indexJeppPage(text) {
  const t = text.replace(/\s+/g, ' ').trim();
  const tail = t.slice(-260);
  const m = tail.match(/STATE RULES AND PROCEDURES - [A-Z .\/&-]+? \d+ (.+?) (RULES AND PROCEDURES|ICAO DIFFERENCES OR STATE SPECIAL PROCEDURES)\s*$/);
  if (!m) return null;
  const o = { c: m[1].trim(), k: m[2] === 'RULES AND PROCEDURES' ? 'R' : 'E' };
  if (/DIFFERENCES FROM ICAO STANDARDS/.test(t)) o.d = 1;
  if (/^GENERAL In general,? .{0,120}conformity with ICAO/i.test(t)) o.g = 1;
  if (o.k === 'E') {
    const h = []; for (const kw of ['COMMUNICATIONS FAILURE', 'INTERCEPTION', 'CHANGE OF FLIGHT LEVEL', 'EMERGENCY DESCENT', 'FORCED LANDING', 'UNLAWFUL INTERFERENCE', 'DISTRESS AND URGENCY', 'SEARCH AND RESCUE', 'CONTINGENCY'])
      if (t.toUpperCase().includes(kw)) h.push(kw);
    o.h = h;
  }
  return o;
}

/* ---------------- RAIM / fuel stats ---------------- */
function checkRaim(pages, A) {
  const alerts = []; let found = false;
  for (const p of pages) {
    const t = pageText(p);
    if (!/RAIM PREDICTION/.test(t)) continue; found = true;
    for (const L of p.lines) {
      if (/\b(FAIL|FAILED|OUTAGE|LOSS|UNAVAIL\w*|NOT AVAIL\w*|RESTRICT\w*|NO PASS)\b/.test(L.text) && !/PASS\s*$/.test(L.text)) {
        A.hl(p.n, lineRect(L)); A.rightOf(p, lineRect(L), 'RAIM ALERT', 7.5); alerts.push(L.text.trim().replace(/\s+/g, ' '));
      }
    }
    const top = p.lines[0];
    if (top) A.text(p.n, p.view[2] - 190, top.y - 2, alerts.length ? `${alerts.length} RAIM ALERT(S)` : 'ALL RAIM PASS', 9);
  }
  return { found, alerts };
}
function checkFuelStats(pages, A) {
  const kg = v => +String(v).replace(/[',\s]/g, '');
  for (const p of pages) {
    // rotated (landscape) pages have no horizontal lines: fall back to the raw text items
    const t = pageText(p) || p.items.map(i => i.s).join('\n');
    // OFP "Fuel Efficiency Briefing Page": delta burn (actual - plan) per flight segment
    if (/Fuel Efficiency Briefing|DELTA FUEL BURN/i.test(t)) {
      if (!/DELTA FUEL BURN|FLIGHT SEGMENTS/i.test(t)) continue;          // the map-only second page
      const rxV = /^\(?[+-]?\d[\d']*(?:\.\d+)?\s?(?:kg|NM|min|%)\)?$/i;
      for (const it of p.items) if (rxV.test(it.s.trim())) A.hl(p.n, itemRect(it));
      const mean = t.match(/Mean \(last (\d+) days\):\s*([+-]?[\d']+)\s*kg/i);
      const tot = t.match(/([+-]?[\d']+)\s?kg\s*\(([+-]?[\d.]+)%\)/i);
      const extra = t.match(/Average Extra Fuel at Departure:\s*([\d']+)\s*kg/i);
      const touched = (t.match(/Touched Discretionary Fuel:\s*(\d+(?:\.\d+)?)\s*%/i) || [])[1];
      const m30 = mean ? kg(mean[2]) : null, tv = tot ? kg(tot[1]) : null;
      const parts = [];
      if (m30 != null) parts.push(`DELTA BURN (ACT-PLN) ${mean[1]}D MEAN ${m30 >= 0 ? '+' : ''}${m30} KG`);
      if (tv != null) parts.push(`SEGMENT TOTAL ${tv >= 0 ? '+' : ''}${tv} KG (${tot[2]}%)`);
      if (extra) parts.push(`AVG EXTRA AT DEP ${kg(extra[1])} KG${touched != null ? `, DISC FUEL USED ${touched}%` : ''}`);
      const ref = m30 ?? tv ?? 0;
      const verdict = ref > 300 ? 'BURN ABOVE PLAN - CONSIDER EXTRA FUEL' : ref < -300 ? 'BURN BELOW PLAN - NO EXTRA FUEL INDICATED' : 'BURN CLOSE TO PLAN';
      const note = (parts.length ? parts.join(' | ') + ' -> ' : '') + verdict;
      noteBottomLeft(A, p, note, 8);
      return { found: true, avg: ref, n: 0, note, page: p.n };
    }
    if (!/FUEL STATISTIC|HISTORICAL FUEL|FUEL HISTORY|BURN STATISTIC/i.test(t)) continue;
    const vals = [];
    for (const L of p.lines) for (const m of L.text.matchAll(/(?<![\w\/])[+-]\d{2,5}\b/g)) { vals.push(+m[0]); A.hl(p.n, spanRect(L, m.index, m.index + m[0].length)); }
    const avg = vals.length ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) : 0;
    const note = vals.length ? `HIST BURN ${avg >= 0 ? '+' : ''}${avg} KG AVG (${vals.length} FLTS)${avg > 300 ? ' - CONSIDER EXTRA FUEL' : ''}` : 'NO VARIANCE VALUES FOUND';
    A.text(p.n, 30, p.view[3] - 30, note, 8);
    return { found: true, avg, n: vals.length, note, page: p.n };
  }
  return { found: false };
}

/* ---------------- SIGWX charts ---------------- */
function findCharts(pages, nav, core) {
  const names = new Set(nav.wpts.map(w => w.name));
  names.add(core.dep); names.add(core.dest);
  const charts = [];
  for (const p of pages) {
    if (!p.rot && p.items.length > 60) continue;
    const t = p.items.map(i => i.s).join(' ');
    if (/Route Chart|Projection/i.test(t)) continue;
    const pts = [];
    for (const it of p.items) {
      const parts = it.s.trim().split(/\s+/);
      const cw = it.w / Math.max(1, it.s.length);
      let off = 0;
      for (const part of parts) {
        const idx = it.s.indexOf(part, off); off = idx + part.length;
        for (const nm of names) {
          if (nm && part.includes(nm) && nm.length >= 3) {
            const j = part.indexOf(nm);
            const cx = it.vert ? it.x : it.x + (idx + j + nm.length / 2) * cw;
            const cy = it.vert ? it.y + (idx + j + nm.length / 2) * cw : it.y + it.h * 0.3;
            pts.push({ name: nm, x: cx, y: cy });
          }
        }
      }
    }
    const uniq = new Set(pts.map(q => q.name));
    if (uniq.size >= 4 && p.items.length < 200) charts.push({ page: p.n, p, pts });
  }
  return charts;
}
function chartRouteMap(chart, nav, core) {
  // ordered (accd, x, y)
  const acc = new Map(nav.wpts.map(w => [w.name, w.accd]));
  acc.set(core.dep, 0); acc.set(core.dest, core.gd);
  const seen = new Set(); const arr = [];
  for (const q of chart.pts) { const d = acc.get(q.name); if (d == null || seen.has(q.name)) continue; seen.add(q.name); arr.push({ d, x: q.x, y: q.y, name: q.name }); }
  arr.sort((a, b) => a.d - b.d);
  return arr;
}
function interp(arr, d) {
  if (!arr.length) return null;
  if (d <= arr[0].d) return arr[0];
  for (let i = 1; i < arr.length; i++) if (d <= arr[i].d) {
    const a = arr[i - 1], b = arr[i], f = (d - a.d) / Math.max(1e-6, b.d - a.d);
    return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
  }
  return arr[arr.length - 1];
}
export function parseVT(ocrText, ref) {
  const t = (ocrText || '').toUpperCase().replace(/\s+/g, ' ');
  const m = t.match(/VALID AT (\d{1,2}) ?UTC ON (\d{1,2}) ([A-Z]{3}) (\d{4})/) || t.match(/VALID\s*AT\s*(\d{1,2})\s*U?T?C?\s*ON\s*(\d{1,2})\s*([A-Z]{3})\s*(\d{4})/);
  const a = m && MON[m[3]] != null ? new Date(Date.UTC(+m[4], MON[m[3]], +m[2], +m[1])) : null;
  // second reading: chart header "EGRR 071800" (issue) + "T+24" -> VT; both must agree when both are read
  const h = t.match(/EGRR\s*(\d{2})(\d{2})00\b/), tp = t.match(/T\s*\+\s*(\d{2})\b/);
  let b = null;
  if (h && tp && ref) {
    const r = new Date(ref); let d = new Date(Date.UTC(r.getUTCFullYear(), r.getUTCMonth(), +h[1], +h[2]));
    if (d - r > 15 * 86400e3) d = new Date(Date.UTC(r.getUTCFullYear(), r.getUTCMonth() - 1, +h[1], +h[2]));
    if (r - d > 15 * 86400e3) d = new Date(Date.UTC(r.getUTCFullYear(), r.getUTCMonth() + 1, +h[1], +h[2]));
    b = new Date(+d + +tp[1] * H);
  }
  if (a && b) return +a === +b ? a : null;
  return a || b;
}
/* chart valid times from the OFP's own bookmarks ("SIG - PGAE05 18:00 08DEC26"): page (1-based) -> Date */
function chartVTFromOutline(items, out = {}) {
  for (const it of items || []) {
    const m = /^\s*SIG\b/i.test(it.title || '') && (it.title || '').match(/\b(\d{2}):(\d{2})\s+(\d{2})([A-Z]{3})(\d{2})\b/i);
    if (m && it.page != null && MON[m[4].toUpperCase()] != null) out[it.page + 1] = new Date(Date.UTC(2000 + +m[5], MON[m[4].toUpperCase()], +m[3], +m[1], +m[2]));
    chartVTFromOutline(it.children, out);
  }
  return out;
}
function drawCharts(charts, core, nav, A, S, vtOverride) {
  const res = [];
  const gs = core.gd && core.tripMin ? core.gd / (core.tripMin / 60) : null;
  const tko = core.tripMin ? new Date(+core.eta - core.tripMin * 60e3) : core.etd;   // airborne from here (taxi excluded)
  for (const c of charts) {
    const vt = vtOverride[c.page] ? new Date(vtOverride[c.page]) : c.vt;
    const [DW, DH] = dispSize(c.p);
    const stampAt = (s, size = 12) => { const [ux, uy] = dispToUser(c.p, DW - 14 - s.length * size * 0.56, 26); A.text(c.page, ux, uy, s, size, true, c.p.rot); };
    if (!vt) { stampAt('VALID TIME NOT READ - SET IN APP'); res.push({ page: c.page, vt: null, status: 'UNKNOWN' }); continue; }
    const v0 = new Date(+vt - S.sigwxHalfValidity * H), v1 = new Date(+vt + S.sigwxHalfValidity * H);
    const f0 = new Date(Math.max(+v0, +tko)), f1 = new Date(Math.min(+v1, +core.eta));
    if (f1 <= f0 || !gs) { stampAt(`OUT OF VALIDITY (VT ${fmtDZ(vt)})`); res.push({ page: c.page, vt, status: 'OUT' }); continue; }
    const d0 = Math.max(0, gs * (f0 - tko) / H), d1 = Math.min(core.gd, gs * (f1 - tko) / H);
    const arr = chartRouteMap(c, nav, core);
    const src = vtOverride[c.page] ? 'SET IN APP' : c.vtSrc || 'OCR - VERIFY';
    const label = `VT ${fmtDZ(vt)} (${src}) +/-${S.sigwxHalfValidity}H: ${fmtZ(f0)}-${fmtZ(f1)} = ${Math.round(d0)}-${Math.round(d1)}NM FROM T/O (${(d0 / core.gd).toFixed(2)}-${(d1 / core.gd).toFixed(2)} OF ROUTE)`;
    stampAt(`IN VALIDITY ${fmtZ(f0)}-${fmtZ(f1)}`);
    if (arr.length < 2) { const [ux, uy] = dispToUser(c.p, 20, 46); A.text(c.page, ux, uy, 'ROUTE NOT DETECTED ON CHART - ' + label, 8, true, c.p.rot); res.push({ page: c.page, vt, status: 'IN', d0, d1, f0, f1, drawn: false }); continue; }
    const P0 = interp(arr, d0), P1 = interp(arr, d1);
    const pts = [P0, ...arr.filter(a => a.d > d0 && a.d < d1), P1];
    let ang = Math.atan2(P1.y - P0.y, P1.x - P0.x);
    if (Math.hypot(P1.x - P0.x, P1.y - P0.y) < 5) ang = 0;
    const ca = Math.cos(ang), sa = Math.sin(ang);
    const pr = pts.map(q => [(q.x - P0.x) * ca + (q.y - P0.y) * sa, -(q.x - P0.x) * sa + (q.y - P0.y) * ca]);
    const u0 = Math.min(...pr.map(v => v[0])), u1 = Math.max(...pr.map(v => v[0]));
    const w0 = Math.min(...pr.map(v => v[1])), w1 = Math.max(...pr.map(v => v[1]));
    const padU = 18, padW = 22;
    const cu = (u0 + u1) / 2, cw = (w0 + w1) / 2;
    const cx = P0.x + cu * ca - cw * sa, cy = P0.y + cu * sa + cw * ca;
    A.ellipse(c.page, cx, cy, (u1 - u0) / 2 + padU, (w1 - w0) / 2 + padW, ang * 180 / Math.PI);
    const [ux, uy] = dispToUser(c.p, 20, 46); A.text(c.page, ux, uy, label, 8, true, c.p.rot);
    res.push({ page: c.page, vt, status: 'IN', d0, d1, f0, f1, drawn: true });
  }
  return { gs, res };
}

/* ---------------- PDF building ---------------- */
const WIN = s => String(s).replace(/[–—]/g, '-').replace(/[^\x20-\x7E]/g, '?');

/* outline of the source OFP (pdf.js) -> [{title, page, children}] */
async function readOutline(doc) {
  const ol = await doc.getOutline();
  if (!ol) return [];
  const conv = async (items, depth) => {
    const out = [];
    for (const it of items) {
      let page = null;
      try {
        let dest = it.dest;
        if (typeof dest === 'string') dest = await doc.getDestination(dest);
        if (Array.isArray(dest) && dest[0] != null) page = typeof dest[0] === 'object' ? await doc.getPageIndex(dest[0]) : dest[0];
      } catch (e) { }
      out.push({ title: it.title || '-', page, children: depth < 3 && it.items?.length ? await conv(it.items, depth + 1) : [] });
    }
    return out;
  };
  return conv(ol, 0);
}

function writeOutline(PDFLib, out, items) {
  const { PDFName, PDFHexString, PDFNumber, PDFNull } = PDFLib;
  const ctx = out.context;
  const n = out.getPageCount();
  const build = (list, parentRef) => {
    const refs = list.map(() => ctx.nextRef());
    list.forEach((it, i) => {
      const d = { Title: PDFHexString.fromText(it.title), Parent: parentRef };
      if (i > 0) d.Prev = refs[i - 1];
      if (i < refs.length - 1) d.Next = refs[i + 1];
      if (it.page != null && it.page >= 0 && it.page < n) d.Dest = [out.getPage(it.page).ref, PDFName.of('XYZ'), PDFNull, PDFNull, PDFNull];
      if (it.children?.length) { const c = build(it.children, refs[i]); d.First = c.first; d.Last = c.last; d.Count = PDFNumber.of(-it.children.length); }
      ctx.assign(refs[i], ctx.obj(d));
    });
    return { first: refs[0], last: refs[refs.length - 1] };
  };
  if (!items.length) return;
  const rootRef = ctx.nextRef();
  const top = build(items, rootRef);
  ctx.assign(rootRef, ctx.obj({ Type: 'Outlines', First: top.first, Last: top.last, Count: PDFNumber.of(items.length) }));
  out.catalog.set(PDFName.of('Outlines'), rootRef);
}

async function buildPdf(PDFLib, ofpBytes, pages, A, brief, appendix, srcOutline = []) {
  const { PDFDocument, rgb, degrees, StandardFonts, BlendMode, PDFName } = PDFLib;
  const src = await PDFDocument.load(ofpBytes, { ignoreEncryption: true });
  const out = await PDFDocument.create();
  const fB = await out.embedFont(StandardFonts.HelveticaBold), fR = await out.embedFont(StandardFonts.Helvetica);
  const fC = await out.embedFont(StandardFonts.CourierBold);
  const briefPages = brief(out, fB, fR, rgb, fC, PDFLib);
  const NB = briefPages.length;
  const copied = await out.copyPages(src, src.getPageIndices());
  copied.forEach(pg => out.addPage(pg));
  const red = rgb(...RED), blue = rgb(0.13, 0.36, 0.75);
  for (const a of A.list) {
    const pg = out.getPage(NB + a.page - 1);
    if (a.t === 'hl') pg.drawRectangle({ x: a.r[0], y: a.r[1], width: a.r[2] - a.r[0], height: a.r[3] - a.r[1], color: rgb(...(HL_COLORS[a.c] || HL_COLORS.y)), opacity: a.c && a.c !== 'y' ? 0.5 : 0.35, blendMode: BlendMode.Multiply });
    else if (a.t === 'tx') pg.drawText(WIN(a.s), { x: a.x, y: a.y, size: a.size, font: a.bold ? fB : fR, color: a.color ? rgb(...a.color) : red, rotate: degrees(a.rot || 0) });
    else if (a.t === 'rc') pg.drawRectangle({ x: a.r[0], y: a.r[1], width: a.r[2] - a.r[0], height: a.r[3] - a.r[1], ...(a.fill ? { color: rgb(...a.fill) } : {}), ...(a.stroke ? { borderColor: rgb(...a.stroke), borderWidth: a.lw } : {}) });
    else if (a.t === 'li') pg.drawLine({ start: { x: a.x1, y: a.y1 }, end: { x: a.x2, y: a.y2 }, thickness: a.w, color: red });
    else if (a.t === 'el') pg.drawEllipse({ x: a.cx, y: a.cy, xScale: a.rx, yScale: a.ry, rotate: degrees(a.rotDeg || 0), borderColor: red, borderWidth: 2.5, opacity: 0, borderOpacity: 1 });
    else if (a.t === 'bx') pg.drawRectangle({ x: a.r[0], y: a.r[1], width: a.r[2] - a.r[0], height: a.r[3] - a.r[1], borderColor: blue, borderWidth: 1.3 });
    else if (a.t === 'bl') pg.drawLine({ start: { x: a.x1, y: a.y1 }, end: { x: a.x2, y: a.y2 }, thickness: 0.9, color: blue });
    else if (a.t === 'bt') pg.drawText(WIN(a.s), { x: a.x, y: a.y, size: a.size, font: fB, color: blue });
  }
  // appendix (pages pulled from library documents, possibly stored in parts)
  const targets = {}, secPages = [];
  // resolve every appendix page first, so each source document is parsed once and released after its last page
  // (library parts can be 20 MB / 2,800 pages; keeping several parsed at once runs mobile browsers out of memory)
  const jobs = new Map(), left = {};
  for (const sec of appendix) for (const it of sec.items) for (const pi of it.pages) {
    const s = await it.src(pi);
    jobs.set(it.key + '#' + pi, s);
    if (s) left[s.key] = (left[s.key] || 0) + 1;
  }
  const docCache = {}, backLinks = [];
  for (const sec of appendix) {
    if (!sec.items.length) continue;
    const dv = out.addPage([595, 842]);
    const divIdx = out.getPageCount() - 1;
    dv.drawText(WIN(sec.title), { x: 50, y: 760, size: 20, font: fB, color: red });
    let y = 720;
    for (const it of sec.items) { dv.drawText(WIN(it.label), { x: 50, y, size: 9.5, font: fR, color: rgb(0, 0, 0) }); y -= 15; if (y < 60) break; }
    const oItems = [];
    for (const it of sec.items) {
      targets[it.key] = out.getPageCount();
      oItems.push({ title: it.outline || it.tag, page: out.getPageCount(), children: [] });
      for (const pi of it.pages) {
        const s = jobs.get(it.key + '#' + pi);
        if (!s) continue;
        const lib = await (docCache[s.key] ??= (async () => PDFDocument.load(s.bytes || await s.load(), { ignoreEncryption: true }))());
        const [cp] = await out.copyPages(lib, [s.idx]);
        out.addPage(cp);
        if (--left[s.key] === 0) delete docCache[s.key];
        const P = out.getPage(out.getPageCount() - 1); const { width, height } = P.getSize();
        P.drawText(WIN(`${it.tag} - SRC P.${pi + 1}`), { x: 20, y: height - 14, size: 8, font: fB, color: red });
        if (it.back != null) {
          // large "back" button, top right, returns to the OFP page the item came from
          const bw = 120, bh = 24, bx = width - bw - 14, by = height - bh - 6;
          P.drawRectangle({ x: bx, y: by, width: bw, height: bh, color: rgb(0.13, 0.36, 0.75) });
          P.drawText(WIN(it.backLabel || '<< BACK TO OFP'), { x: bx + 10, y: by + 8, size: 9, font: fB, color: rgb(1, 1, 1) });
          backLinks.push({ pg: P, r: [bx, by, bx + bw, by + bh], to: NB + it.back - 1 });
        }
      }
    }
    secPages.push({ title: sec.outline || sec.title, page: divIdx, children: oItems });
  }
  // links
  const linkTo = (pg, r, idx) => {
    const target = out.getPage(idx);
    const annot = out.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: r, Border: [0, 0, 0], Dest: [target.ref, 'Fit'] });
    const ref = out.context.register(annot);
    let annots = pg.node.lookup(PDFName.of('Annots'));
    if (!annots) { annots = out.context.obj([]); pg.node.set(PDFName.of('Annots'), annots); }
    annots.push(ref);
  };
  const links = [];
  for (const a of A.list) if (a.t === 'ln' && targets[a.key] != null) { linkTo(out.getPage(NB + a.page - 1), a.r, targets[a.key]); links.push({ from: NB + a.page, to: targets[a.key] + 1, key: a.key }); }
  for (const l of brief.links || []) if (targets[l.key] != null) { linkTo(out.getPage(l.page), l.r, targets[l.key]); links.push({ from: l.page + 1, to: targets[l.key] + 1, key: l.key }); }
  for (const b of backLinks) { linkTo(b.pg, b.r, b.to); links.push({ from: 0, to: b.to + 1, key: 'BACK' }); }
  // bookmarks: briefing, the OFP's own bookmarks (kept, shifted), added sections
  const shift = list => list.map(o => ({ title: o.title, page: o.page != null ? NB + o.page : null, children: shift(o.children || []) }));
  let ofpItems = shift(srcOutline || []);
  if (!ofpItems.length) {
    const parts = [['OFP', p => pageText(p).includes('OPERATIONAL FLIGHT PLAN PAGE 1/')], ['FPL', p => pageText(p).includes('(FPL-')],
      ['NAV LOG', p => p.lines.some(l => /^AWY\s+WPT/.test(l.text))], ['MEL', p => (p.lines[0]?.text || '').trim() === 'MEL'],
      ['RAIM', p => pageText(p).includes('RAIM PREDICTION')], ['MET', p => (p.lines[0]?.text || '').startsWith('Dispatch MET')],
      ['NOTAM', p => p.lines.slice(0, 2).some(l => l.text.includes('Official Pilot Briefing'))]];
    for (const [t, f] of parts) { const p = pages.find(f); if (p) ofpItems.push({ title: t, page: NB + p.n - 1, children: [] }); }
  }
  const outline = [{ title: 'GENERAL BRIEFING', page: 0, children: [] }];
  outline.push(...(brief.outline || []));
  writeOutline(PDFLib, out, [...outline, ...ofpItems, ...secPages]);
  return { bytes: await out.save(), links, total: out.getPageCount(), nb: NB, nOrig: copied.length, targets };
}

/* simple text layout for briefing pages */
function makeBrief(R) {
  const fn = (out, fB, fR, rgb, fC, PDFLib) => {
    const black = rgb(0, 0, 0), red = rgb(...RED), yel = rgb(1, 1, 0), grey = rgb(0.45, 0.45, 0.45);
    const pages = [];
    const render = (blocks, scale) => {
      const pg = out.insertPage(pages.length, [595, 842]);
      let y = 812; const X = 28, Wd = 539;
      const wrap = (s, f, size, w) => { const words = WIN(s).split(' '); const lines = []; let cur = ''; for (const wd of words) { const t = cur ? cur + ' ' + wd : wd; if (f.widthOfTextAtSize(t, size) > w && cur) { lines.push(cur); cur = wd; } else cur = t; } if (cur) lines.push(cur); return lines; };
      for (const b of blocks) {
        if (b.h) { y -= 4 * scale; pg.drawText(WIN(b.h), { x: X, y: y - 9 * scale, size: 9.5 * scale, font: fB, color: red }); y -= 13 * scale; pg.drawLine({ start: { x: X, y: y + 1 }, end: { x: X + Wd, y: y + 1 }, thickness: 0.6, color: red }); y -= 2; continue; }
        if (b.title) { pg.drawText(WIN(b.title), { x: X, y: y - 14, size: 15, font: fB, color: black }); y -= 20; continue; }
        if (b.row) { // table row
          const size = (b.size || 7) * scale; let maxL = 1; const cols = b.row.map((c, i) => { const L = wrap(c, b.bold ? fB : fR, size, b.w[i] - 4); maxL = Math.max(maxL, L.length); return L; });
          const hgt = maxL * (size + 1.6) + 2;
          if (b.hl) pg.drawRectangle({ x: X - 2, y: y - hgt + 1, width: Wd + 4, height: hgt, color: yel, opacity: 0.35 });
          if (b.link) R.links.push({ page: pages.length, r: [X - 2, y - hgt + 1, X + Wd + 2, y + 1], key: b.link });
          let x = X; cols.forEach((L, i) => { L.forEach((ln, k) => pg.drawText(ln, { x, y: y - size - k * (size + 1.6), size, font: b.bold ? fB : fR, color: b.color === 'red' ? red : black })); x += b.w[i]; });
          y -= hgt; continue;
        }
        if (b.p != null) {
          const size = (b.size || 7.2) * scale; const L = wrap(b.p, b.bold ? fB : fR, size, Wd - (b.indent || 0));
          const hgt = L.length * (size + 1.8) + 1.5;
          if (b.hl) pg.drawRectangle({ x: X - 2, y: y - hgt + 1, width: Wd + 4, height: hgt, color: yel, opacity: 0.35 });
          L.forEach((ln, k) => pg.drawText(ln, { x: X + (b.indent || 0), y: y - size - k * (size + 1.8), size, font: b.bold ? fB : fR, color: b.color === 'red' ? red : b.color === 'grey' ? grey : black }));
          y -= hgt; continue;
        }
      }
      return { pg, y };
    };
    if (R.page1) {
      // page 1: cockpit card + flight timeline (drawn directly); falls back to fewer rows until it fits
      const pg = out.insertPage(0, [595, 842]);
      const res = drawBriefing1(pg, { fB, fR, fC, rgb, PDFLib }, R.page1, R.links);
      pages.push(pg); R.fit.push({ scale: 1, ok: res.ok });
    }
    if (R.fir) {
      // FIR & contingency procedures: as many pages as the dry run counted, right after page 1
      const at = pages.length, res = drawFirReport(out, { fB, fR, fC, rgb }, R.fir, R.links, at);
      for (let k = 0; k < res.pages; k++) pages.push(out.getPage(at + k));
      R.fit.push({ scale: 1, ok: res.pages === R.fir.nPages });
      R.outline.push({ title: 'FIR & CONTINGENCY PROCEDURES', page: at, children: res.marks.filter((m, i, a) => a.findIndex(x => x.title === m.title) === i).map(m => ({ title: m.title, page: m.page, children: [] })) });
    }
    for (const blocks of R.briefPages) {
      let scale = 1, r;
      for (let k = 0; k < 8; k++) { const nl = R.links.length; r = render(blocks, scale); if (r.y > 24) break; out.removePage(pages.length); R.links.length = nl; scale -= 0.06; }
      pages.push(r.pg); R.fit.push({ scale, ok: r.y > 24 });
    }
    return pages;
  };
  return fn;
}

/* ---------------- main ---------------- */
/* MEL page: one row per item in the free space under the list, with large buttons to the appendix pages.
   Replaces the small [CLICK] tags that ran off the page and overlapped. */
function drawMelPanels(items, mtype, A) {
  const BLUE = [0.13, 0.36, 0.75], LBLUE = [0.92, 0.95, 1], GREY = [0.35, 0.35, 0.35], BLACK = [0, 0, 0], PINK = [1, 0.93, 0.93];
  const byPage = new Map();
  for (const it of items) { if (!byPage.has(it.p.n)) byPage.set(it.p.n, []); byPage.get(it.p.n).push(it); }
  for (const [n, list] of byPage) {
    const p = list[0].p, [, , W] = p.view;
    const lowest = Math.min(...p.lines.map(l => l.y));
    const top = lowest - 22, bottom = 30, X0 = 26, X1 = W - 26;
    const avail = top - bottom - 18;
    const rowH = Math.max(18, Math.min(40, avail / list.length));
    A.ctext(n, X0, top, `MEL / DDG / MMEL / CDL - TAP A BUTTON TO OPEN THE PAGE (${mtype || '?'} MEL)`, 9, RED);
    let y = top - 8;
    list.forEach((it, k) => {
      const y1 = y, y0 = y - rowH + 3;
      const found = it.btns.length > 0;
      A.rect(n, [X0, y0, X1, y1], found ? null : PINK, found ? [0.75, 0.75, 0.75] : RED, found ? 0.6 : 1.2);
      // item: index badge on the list line and in the row
      const fs = rowH >= 28 ? 9.5 : 8;
      A.ctext(n, X0 + 6, y1 - fs - 3, `${k + 1}. ${it.ref}`, fs, BLACK);
      const r0 = lineRect(it.L); if (r0) A.ctext(n, Math.min(r0[2] + 3, W - 16), it.L.y + 1, `${k + 1}`, 8, RED);
      const lk = it.lk;
      const info = found ? `${(it.desc || '').slice(0, 46)}${lk.cat ? '  CAT ' + lk.cat : ''} ${lk.flags || ''}`.trim() : it.missing ? `${mtype || ''} MEL NOT IN THE LIBRARY ON THIS DEVICE - MANUAL CHECK`.trim() : 'NOT FOUND IN MEL / DDG - MANUAL CHECK';
      if (rowH >= 24) A.ctext(n, X0 + 6, y0 + 4, info, 6.5, found ? GREY : RED, !found);
      else A.ctext(n, X0 + 92, y1 - fs - 3, info.slice(0, 40), 6.5, found ? GREY : RED, !found);
      // buttons, right aligned
      const bw = 66, gap = 5, bh = rowH - 9;
      let bx = X1 - 4 - bw;
      const btns = it.btns.slice(0, 4);
      for (let j = btns.length - 1; j >= 0; j--) {
        const b = btns[j], r = [bx, y0 + 3, bx + bw, y0 + 3 + bh];
        A.rect(n, r, LBLUE, BLUE, 1.2);
        if (bh >= 18) { A.ctext(n, bx + 6, r[3] - 10, b.label, 8.5, BLUE); A.ctext(n, bx + 6, r[1] + 4, b.sub.slice(0, 14), 6.5, BLUE); }
        else A.ctext(n, bx + 4, r[1] + (bh - 6) / 2, `${b.label} ${b.sub}`.slice(0, 16), 6.5, BLUE);
        A.link(n, r, b.key);
        bx -= bw + gap;
      }
      // the item reference on the list line opens its main page too
      if (found && r0) A.link(n, [r0[0], r0[1], r0[0] + (r0[2] - r0[0]) * Math.min(1, (it.ref.length + 1) / Math.max(1, it.L.text.length)), r0[3]], it.btns[0].key);
      y -= rowH;
    });
  }
}

/* data for page 1 (cockpit card + timeline), drawn by brief1.js */
function buildPage1Data({ core, W, F, raim, wx, NT, melItems, mtype, T, sig, mocaU, mocaMax, S, fuelStats, fpl, nav, oceanic, lib, fir }) {
  const M = 60e3, hhmm = d => fmtZ(d).slice(0, 4), dz = d => pad2(d.getUTCDate()) + '/' + fmtZ(d);
  const reg = core.reg && /^TC[A-Z]{3}$/.test(core.reg) ? 'TC-' + core.reg.slice(2) : core.reg || '-';
  const altns = [core.altn, ...core.destAlts.filter(a => a !== core.altn)].filter(Boolean);
  const t0 = new Date(Math.min(+core.std, +core.etd)), t1 = core.eta;
  const trip = core.tripMin || 0, tko = new Date(+t1 - trip * M);
  const roleShort = r => !r ? '-' : r.startsWith('T/O') ? 'T/O ALTN' : r.split('/')[0];
  const sub = [`${core.dep}-${core.dest}`, reg, core.type || '-', altns.length ? 'ALTN ' + altns.join(', ') : null, core.toAltLabel ? 'T/O ALTN ' + core.toAltLabel : null, core.etopsRule ? 'ETOPS ' + core.etopsRule : null].filter(Boolean).join(' · ');
  const times = [[+core.etd !== +core.std ? 'ETD' : 'STD', fmtZ(core.etd)], ['T/O ~', fmtZ(tko)], ['ETA', fmtZ(t1)], ['TRIP', F.TRIP?.t || '-']];

  // tiles
  const nIn = wx.filter(w => w.status === 'IN').length, wxBad = wx.filter(w => w.status !== 'IN');
  const cnt = k => NT.crit.filter(c => c.cats[0] === k).length;
  const melCats = {}; for (const m of melItems) { const k = m.lk?.all.length ? (m.lk.cat ? 'CAT ' + m.lk.cat : m.lk.flags || m.lk.type || 'MEL') : m.missing ? 'NOT IN LIBRARY' : 'NOT FOUND'; melCats[k] = (melCats[k] || 0) + 1; }
  const inC = sig.res.filter(r => r.status === 'IN'), outC = sig.res.filter(r => r.status === 'OUT'), unk = sig.res.filter(r => r.status === 'UNKNOWN');
  const fc = core.fc;
  const fcWhy = fc && !fc.ok ? (fc.f0 > fc.s0 ? `starts ${Math.round((fc.f0 - fc.s0) / M)} min after DEP` : `ends ${Math.round((fc.s1 - fc.f1) / M)} min before ARR`) : '';
  const fs = fuelStats.found ? fuelStats.avg : null;
  const tiles = [
    raim.found ? (raim.alerts.length ? { k: 'RAIM', v: `${raim.alerts.length} ALERT`, d: raim.alerts[0].slice(0, 40), tone: 'r' } : { k: 'RAIM', v: 'ALL PASS', d: 'no outages on route', tone: 'g' }) : { k: 'RAIM', v: 'NOT FOUND', d: 'manual check', tone: 'a' },
    !wx.length ? { k: 'WEATHER', v: 'NO DATA', d: 'MET pages not found', tone: 'n' } : { k: 'WEATHER', v: `${nIn} / ${wx.length} IN`, d: wxBad.length ? wxBad.map(w => w.icao + ' ' + w.status).join(', ') : 'all airports within limits', tone: wxBad.some(w => w.status === 'OUT') ? 'r' : wxBad.length ? 'a' : 'g' },
    fc ? { k: 'FC VALID', v: fc.ok ? 'VALID' : 'INVALID', d: fc.ok ? 'covers the whole flight' : fcWhy, tone: fc.ok ? 'g' : 'r' } : { k: 'FC VALID', v: 'NOT FOUND', d: 'manual check', tone: 'a' },
    { k: 'NOTAM', v: NT.crit.length ? `${NT.crit.length} CRITICAL` : 'NONE CRITICAL', d: `RWY ${cnt('RWY')} · APP ${cnt('APPROACH')} · PERF ${cnt('PERFORMANCE')}`, tone: NT.crit.length ? 'a' : 'g' },
    { k: 'MEL', v: melItems.length ? `${melItems.length} ITEM${melItems.length > 1 ? 'S' : ''}` : 'NONE', d: Object.entries(melCats).map(([k, v]) => `${v} ${k}`).join(' · ') || 'no deferred items', tone: melCats['NOT FOUND'] || melCats['NOT IN LIBRARY'] ? 'r' : melItems.length ? 'a' : 'g' },
    !sig.res.length ? { k: 'SIGWX', v: 'NO CHARTS', d: 'no SIGWX chart pages found', tone: 'n' } : { k: 'SIGWX', v: `${inC.length} VALID`, d: `${outC.length} out of validity${unk.length ? `, ${unk.length} VT unread` : ''}`, tone: unk.length ? 'a' : 'b' },
    mocaMax ? { k: 'MOCA', v: `${(mocaMax.v * 100).toLocaleString('en-US')} FT`, d: `${mocaMax.wpt} ${mocaMax.awy} · ${mocaU.length} leg${mocaU.length > 1 ? 's' : ''}`, tone: 'a' } : { k: 'MOCA', v: `< ${(S.mocaHl * 100).toLocaleString('en-US')} FT`, d: 'no leg above the limit', tone: 'g' },
    fs == null ? { k: 'FUEL TREND', v: 'NO DATA', d: 'statistics page not found', tone: 'n' } : { k: 'FUEL TREND', v: `${fs > 0 ? '+' : ''}${fs} KG`, d: fs > 300 ? 'burn above plan - consider extra' : fs < -300 ? '30-day burn below plan' : 'burn close to plan', tone: fs > 300 ? 'a' : 'g' },
  ];

  // timeline
  const span = +t1 - +t0, step = span > 10 * 3600e3 ? 2 : 1;
  const ticks = []; { const d = new Date(+t0); d.setUTCMinutes(0, 0, 0); d.setUTCHours(d.getUTCHours() + 1); for (; d < t1; d.setUTCHours(d.getUTCHours() + step)) if (d - t0 > 8 * M && t1 - d > 8 * M) ticks.push({ d: new Date(+d), l: hhmm(d) }); }
  const firs = [];
  const ef = (fpl.firs || []).map(f => ({ fir: f.fir, at: new Date(+tko + (+f.eet.slice(0, 2) * 60 + +f.eet.slice(2)) * M) })).filter(f => f.at < t1);
  const depFir = core.dep;                      // FIR of departure (until the first FPL EET boundary)
  if (ef.length) { let a = tko, l = depFir; for (const f of ef) { firs.push({ a, b: f.at, l }); a = f.at; l = f.fir; } firs.push({ a, b: t1, l }); }
  else if (core.gd) nav.firs.forEach((f, i) => { const at = d => new Date(+tko + Math.min(1, d / core.gd) * trip * M); firs.push({ a: at(f.accd), b: i + 1 < nav.firs.length ? at(nav.firs[i + 1].accd) : t1, l: f.code || f.name.slice(0, 5) }); });
  const atD = d => new Date(+tko + Math.min(1, Math.max(0, d) / (core.gd || 1)) * trip * M);
  const moca = mocaU.map(m => ({ a: atD(m.accd - 60), b: atD(m.accd) }));
  const fcSegs = [];
  if (fc) {
    if (fc.f0 > t0) fcSegs.push({ a: t0, b: fc.f0, l: 'NO FC', ok: false });
    fcSegs.push({ a: new Date(Math.max(+t0, +fc.f0)), b: new Date(Math.min(+t1, +fc.f1)), l: `FC ${dz(fc.f0)} - ${dz(fc.f1)}`, ok: true });
    if (fc.f1 < t1) fcSegs.push({ a: fc.f1, b: t1, l: 'NO FC', ok: false });
  }
  const nb = fir ? 1 + fir.nPages : 2;                 // briefing pages before the OFP
  const sigSegs = inC.map(r => ({ a: r.f0, b: r.f1, l: `P.${r.page + nb} VT ${fmtZ(r.vt)}` }));
  const airports = wx.map(w => {
    const m = (w.win || '').match(/(\d{4})-(\d{4})/);
    const tone = w.status === 'IN' ? 'g' : w.status === 'OUT' ? 'r' : 'a', l = `${w.icao} ${roleShort(w.role)}`;
    if (!m) return { l, tone };
    const a = absFromHHMM(m[1], tko); let b = absFromHHMM(m[2], a); if (b <= a) b = new Date(+b + 24 * 3600e3);
    return { a, b, l, tone };
  });
  const note = `Amber marks under the FIRs = MOCA above ${(S.mocaHl * 100).toLocaleString('en-US')} ft${mocaMax ? ` (max ${(mocaMax.v * 100).toLocaleString('en-US')} ft at ${mocaMax.wpt}, ${mocaMax.awy})` : ''}. Airport bars = WX window from the OFP (green IN, amber MARGINAL, red OUT).`;

  // alerts, most severe first
  const alerts = [];
  if (raim.found && raim.alerts.length) alerts.push({ tone: 'r', h: 'RAIM:', t: raim.alerts.slice(0, 2).join('; ') });
  if (!raim.found) alerts.push({ tone: 'a', h: 'RAIM:', t: 'prediction not found in the plan - manual check.' });
  if (fc && !fc.ok) alerts.push({ tone: 'r', h: `FC VALID ${dz(fc.f0)}-${dz(fc.f1)}:`, t: `forecast ${fcWhy} (flight ${dz(fc.s0)}-${dz(fc.s1)}).` });
  for (const w of wxBad) alerts.push({ tone: w.status === 'OUT' ? 'r' : 'a', h: `${w.icao} ${roleShort(w.role)} WX ${w.status}:`, t: w.msgs.slice(0, 2).join('; ') });
  if (!(lib.sources || []).length) alerts.push({ tone: 'r', h: 'LIBRARY:', t: 'no MEL / Jeppesen loaded on this device - MEL items and FIR rules not checked (upload in Library).' });
  for (const m of melItems) if (!(m.lk && m.lk.all.length)) alerts.push({ tone: 'r', h: `MEL ${m.ref}:`, t: m.missing ? `${mtype || ''} MEL not in the library - manual check.`.trim() : 'not found in MEL / DDG - manual check.' });
  if (core.toAltLabel && core.toAltRoute && core.toAltLabel !== core.toAltRoute) alerts.push({ tone: 'a', h: 'T/O ALTN:', t: `label ${core.toAltLabel}, route to ${core.toAltRoute} - check.` });
  for (const m of melItems) {
    const lk = m.lk; if (!lk?.all.length || !lk.cat) continue;
    let r = (lk.remark || '').replace(/^[\d\s.-]+/, '');
    if (/provided/i.test(r)) r = r.split(/provided:?/i)[1].trim();
    if (!r && !lk.flags) continue;
    alerts.push({ tone: 'a', h: `MEL ${m.ref} ${m.desc.split(/\s{2,}| INOP/)[0].slice(0, 26)} CAT ${lk.cat}${lk.flags ? ' ' + lk.flags : ''}:`, t: (r || 'see MEL page').slice(0, 110) });
  }
  const apOrder = [core.dest, ...altns, core.dep, core.toAltLabel].filter(Boolean);
  for (const ap of [...new Set(apOrder)]) {
    const xs = NT.crit.filter(c => c.ap === ap && (c.cats.includes('RWY') || c.cats.includes('APPROACH')));
    if (xs.length) alerts.push({ tone: 'a', h: `${ap}:`, t: xs.slice(0, 2).map(c => c.txt.replace(/^[A-Z]{4}\s+/, '').slice(0, 70)).join('; ') });
  }
  if (core.terrain) alerts.push({ tone: 'a', h: 'TERRAIN:', t: `critical decision point(s), ${core.terrain}.` });
  if (fir) {
    for (const r of fir.rev.filter(r => r.status === 'DIFF')) alerts.push({ tone: 'r', h: 'JEPPESEN REV:', t: `${r.name} library ${r.lib}, FIR rules curated from ${r.issue} - verify (page 2).` });
    if (fir.events.length) { const e = fir.events[0]; alerts.push({ tone: 'a', h: 'FIR CALLS:', t: `${fir.events.length} before boundaries - first ${e.time} ${e.state} ${e.label.toLowerCase()} (page 2).` }); }
  }
  const oc = oceanic?.[0];
  if (oc) alerts.push({ tone: oc.check === 'SAME SIDE' ? 'r' : 'a', h: 'OCEANIC:', t: `OEP ${oc.exit ? oc.oep + ' -> EXIT ' + oc.exit : oc.oep}${oc.check === 'SAME SIDE' ? ' - entry and exit on the same side, check' : ''}; MT/DIST boxed on the nav log.` });
  alerts.sort((x, y) => (x.tone === 'r' ? 0 : 1) - (y.tone === 'r' ? 0 : 1));

  // fuel
  const fuel = [];
  const add = (k, v, tone) => { if (v != null) fuel.push({ k, v: String(v), tone }); };
  add('TRIP', F.TRIP?.kg); add(F.CONT?.label || 'CONTINGENCY', F.CONT?.kg); add(`ALTN ${core.altn || ''}`.trim(), core.altnKg); add('FINAL RESERVE', F['FINAL RESERVE']?.kg);
  for (const [k, lbl] of [['ETOPS/ADDNL', 'ETOPS / ADDNL'], ['DISP.EXT.', `DISP.EXT${core.dispReason ? ' (' + core.dispReason + ')' : ''}`], ['DISCRETIONARY FUEL', 'DISCRETIONARY'], ['TANKERING', 'TANKERING']]) if (F[k]?.kg > 0) add(lbl, F[k].kg, 'a');
  if (F.TAXI || F.APU) add('TAXI + APU', (F.TAXI?.kg || 0) + (F.APU?.kg || 0));
  add('RAMP FOB', F['TOTAL RAMP FOB']?.kg, 'b');
  let remaining = null;
  if (core.remf && core.minDiv) {
    const d = core.remf - core.minDiv, fr = F['FINAL RESERVE'], frMin = fr ? +fr.t.slice(0, 2) * 60 + +fr.t.slice(3) : 30;
    remaining = d >= 0 ? { t: `REMAINING ${d} KG${fr?.kg ? ` (${Math.floor(frMin * d / fr.kg)} MIN)` : ''} OVER MIN DIV`, tone: 'r' } : { t: `REMF BELOW MIN DIV BY ${-d} KG`, tone: 'r' };
  }

  // weather, MEL, NOTAMs
  const wxRows = wx.map(w => ({ i: w.icao, r: roleShort(w.role), k: w.key, s: w.status === 'MARGINAL' ? 'MARG' : w.status, tone: w.status === 'IN' ? 'g' : w.status === 'OUT' ? 'r' : 'a' }));
  const mel = melItems.map(m => ({
    ref: m.ref, found: !!(m.lk && m.lk.all.length), desc: m.desc.split(/\s{2,}/)[0], note: m.missing ? 'MEL NOT IN LIBRARY - MANUAL CHECK' : null,
    btns: (m.btns || []).map(b => ({ label: `${b.label} ${T[b.key] ? 'P.' + T[b.key] : ''}`.trim(), key: b.key })),
  }));
  const roleOf = ap => roleShort(wx.find(w => w.icao === ap)?.role);
  const byAp = new Map(); for (const c of NT.crit) { if (!byAp.has(c.ap)) byAp.set(c.ap, []); byAp.get(c.ap).push(c); }
  const short = { RWY: 'RWY', APPROACH: 'APP', PERFORMANCE: 'PERF' };
  const notams = [...byAp].map(([ap, xs]) => {
    const cats = [...new Set(xs.flatMap(c => c.cats))].map(k => short[k] || k).join(' / ');
    const first = xs.filter(c => !c.cats.every(k => k === 'PERFORMANCE')).concat(xs.filter(c => c.cats.every(k => k === 'PERFORMANCE')));
    const txt = first.slice(0, 2).map(c => c.txt.replace(/^[A-Z]{4}\s+/, '').slice(0, 75)).join(' · ') + (xs.length > 2 ? ` (+${xs.length - 2} more)` : '');
    return { a: ap, r: `${roleOf(ap)} · ${cats}`, t: txt };
  });
  return {
    title: `GENERAL BRIEFING · ${core.date}`, flt: core.flt, from: core.depI || core.dep, to: core.destI || core.dest, sub, times, tiles,
    tl: { t0, t1, ticks, taxi: +tko - +t0 > 3 * M ? [t0, tko, `TAXI ${F.TAXI?.t || ''}`.trim()] : null, firs, moca, fc: fcSegs, sig: sigSegs, airports, note },
    alerts, fuel, remaining, wx: wxRows, mel, notams,
    notamNote: `${NT.nin} in effect / ${NT.nout} out of period · all critical ones highlighted in the NOTAM pages`,
    footL: lib.sources?.length ? 'SOURCES: ' + lib.sources.join(' | ') : 'SOURCES: library not loaded', footR: 'Page 2: FIR & contingency procedures',
  };
}

export async function reviewOFP({ ofpBytes, pdfjs, PDFLib, lib = {}, ocr, settings = {}, overrides = {}, onProgress = () => { } }) {
  const S = { ...DEFAULT_SETTINGS, ...settings, wind: { ...DEFAULT_SETTINGS.wind, ...(settings.wind || {}) } };
  onProgress('Reading OFP', 0.02);
  const { pages, doc } = await extractPages(pdfjs, ofpBytes.slice(0), f => onProgress('Reading OFP', 0.02 + f * 0.3));
  const A = new Ann();
  const core = parseCore(pages);
  const nav = parseNavlog(pages);
  const apList = parseAirportList(pages, core);
  onProgress('Highlighting plan', 0.35);
  const P1 = highlightPlanPages(pages, A, core);
  for (const f of nav.firRows) {
    const p = pages[f.page - 1];
    const ci = f.code ? f.L1.text.search(new RegExp('\\b' + f.code + '\\b')) : -1;
    if (ci >= 0) A.hl(f.page, spanRect(f.L1, ci, ci + 4));
    const fm = f.L2.text.match(/[A-Z][A-Z .'-]*? FIR\b/);
    if (fm) A.hl(f.page, spanRect(f.L2, fm.index, fm.index + fm[0].length));
    const fx = Math.min(p.view[2] - 38, Math.max(lineRect(f.L1)[2], lineRect(f.L2)[2]) + 3);
    A.text(f.page, fx, f.L1.y - 1, '< FIR', 6.5); if (f.code) A.text(f.page, fx, f.L2.y - 1, f.code, 6.5);
  }
  const mocaHi = nav.moca.filter(m => m.v > S.mocaHl);
  for (const m of mocaHi) A.hl(m.page, spanRect(m.L, m.c0, m.c1));
  const mocaU = []; { const seen = new Set(); for (const m of mocaHi) { const k = m.wpt + m.accd; if (!seen.has(k)) { seen.add(k); mocaU.push(m); } } }
  const mocaMax = mocaU.reduce((a, m) => (!a || m.v > a.v ? m : a), null);
  const fplRef = lib.fplRef?.pages?.length ? lib.fplRef : null;
  const fpl = annotateFpl(pages, A, { lineRect, spanRect, refKey: fplRef ? 'FPL:GEN' : null });
  const oceanic = annotateOceanic(nav, pages, A, { spanRect, known: OCEANIC_FIXES });
  for (const c of P1.copies || []) markRouteOceanic(c.p, c.rte, oceanic, A, OCEANIC_FIXES);
  for (const p of pages) for (const L of p.lines) if (/^\S+\s+(?:EEP|ETP|EXP)\d/.test(L.text) && p.lines.some(l => /^AWY\s+WPT/.test(l.text))) A.hl(p.n, lineRect(L));

  onProgress('NOTAMs', 0.45);
  const notams = parseNotams(pages);
  const NT = tagNotams(notams, core, apList, A);
  onProgress('Weather', 0.55);
  const wx = parseMet(pages, core, apList, A, NT.rwycc, S);

  onProgress('MEL', 0.6);
  const mtype = melType(core.type);
  if (mtype && lib.loadMel) await lib.loadMel(mtype);   // the host loads only the MEL this aircraft needs
  const melLib = mtype ? lib.mel?.[mtype] : null;
  const melMissing = !melLib;                                // no MEL for this type in the library on this device
  const melItems = parseMel(pages).map(it => ({ ...it, lk: lookupMelX(it.ref, melLib), missing: melMissing }));
  const melAppendix = [];
  for (const it of melItems) {
    A.hl(it.p.n, lineRect(it.L));
    const lk = it.lk;
    it.btns = [];
    if (!lk || !lk.all.length) continue;
    const add = (label, sub, key, pgs, outline, divLabel) => {
      if (!pgs.length) return;
      it.btns.push({ label, sub, key });
      melAppendix.push({ key, label: divLabel, tag: label + ' ' + it.ref, pages: pgs, src: melLib.src, outline, back: it.p.n, backLabel: '<< BACK TO MEL' });
    };
    const main = lk.type || 'MEL';
    const mainPgs = lk.refs.mel.length ? lk.refs.mel : lk.refs.ddg.length ? lk.refs.ddg : lk.refs.cdl;
    add(main === 'MMEL' ? 'DDG' : main, 'P.' + rng(mainPgs), 'MEL:' + it.ref, mainPgs, `${it.ref} ${it.desc} - ${main}`, `${it.ref}  ${it.desc}  -> ${mtype} ${main} p.${rng(mainPgs)}`);
    if (lk.refs.mel.length) add('DDG', 'P.' + rng([...lk.refs.ddg, ...lk.refs.sup]), 'DDG:' + it.ref, [...lk.refs.ddg, ...lk.refs.sup], `${it.ref} - DDG (MMEL SECTION 2)`, `${it.ref}  DDG / MMEL procedures p.${rng([...lk.refs.ddg, ...lk.refs.sup])}`);
    if (lk.refs.cdl.length && (lk.refs.mel.length || lk.refs.ddg.length)) add('CDL', 'P.' + rng(lk.refs.cdl), 'CDL:' + it.ref, lk.refs.cdl, `${it.ref} - CDL`, `${it.ref}  CDL p.${rng(lk.refs.cdl)}`);
    for (const x of lk.mmel) add('MMEL', x.ref, `MMEL:${it.ref}:${x.ref}`, x.pages, `${it.ref} - MMEL REF ${x.ref}`, `${it.ref}  ALSO DISPATCH UNDER MMEL ${x.ref} p.${rng(x.pages)}`);
  }
  drawMelPanels(melItems, mtype, A);
  onProgress('RAIM / fuel', 0.65);
  const raim = checkRaim(pages, A);
  const fuelStats = checkFuelStats(pages, A);

  onProgress('SIGWX charts', 0.68);
  const charts = findCharts(pages, nav, core);
  const srcOutline = await readOutline(doc).catch(() => []);
  const vtBook = chartVTFromOutline(srcOutline);
  for (const c of charts) {
    if (overrides.chartVT?.[c.page]) continue;
    if (vtBook[c.page]) { c.vt = vtBook[c.page]; c.vtSrc = 'OFP BOOKMARK'; continue; }   // text, not OCR
    if (ocr) { try { onProgress('Reading SIGWX chart p.' + c.page, 0.7); const txt = await ocr(c.page, c.p, doc); c.ocr = txt; c.vt = parseVT(txt, core.etd); } catch (e) { c.ocrErr = String(e); } }
  }
  const sig = drawCharts(charts, core, nav, A, S, overrides.chartVT || {});

  onProgress('FIR & contingency procedures', 0.8);
  // FIR crossings with UTC times (FPL EET, else nav log), States, Jeppesen appendix pages
  const tEta = core.eta, tTko = new Date(+tEta - (core.tripMin || 0) * 60e3);
  const cross = firCrossings({ core, fpl, nav, stateOf, tko: tTko, t1: tEta });
  const firSeq = cross.map(c => ({ code: c.code, name: c.dep ? '(DEP) ' + c.code : c.name, state: c.state, at: c.at.toISOString() }));
  const states = [];
  const jeppAppendix = [];
  for (const c of cross) {
    if (!c.state) continue;
    const prev = states.find(s => s.state === c.state);
    if (prev) { if (!c.dep && !prev.firs.includes(c.code)) prev.firs.push(c.code); continue; }
    const j = jeppLookup(c.stRaw, lib.jepp);
    const s = { state: c.state, firs: c.dep ? [] : [c.code], j };
    states.push(s);
    if (j) {
      const reg = lib.jepp.find(r => r.name === j.region);
      const pgs = [...j.diff.slice(0, 3), ...j.emerg.slice(0, 8)];
      if (pgs.length) {
        const key = 'JEPP:' + c.state;
        jeppAppendix.push({ key, label: `${c.state}: ${j.diff.length ? 'ICAO DIFFERENCES p.' + rng(j.diff) + ' + ' : ''}EMERGENCY p.${rng(j.emerg)} (${j.region})`, tag: `JEPP ${c.state}`, pages: [...new Set(pgs)], src: reg.src, outline: `${c.state} PROCEDURE` });
        s.key = key;
      }
    }
  }
  const FD = buildFirReport({ core, cross, nav, lookup: raw => jeppLookup(raw, lib.jepp), appendixKeys: new Set(jeppAppendix.map(a => a.key)), lib, tko: tTko, t1: tEta });
  {
    // dry run with the same standard fonts: the section's page count fixes every later page number
    const mdoc = await PDFLib.PDFDocument.create();
    const mf = { fB: await mdoc.embedFont(PDFLib.StandardFonts.HelveticaBold), fR: await mdoc.embedFont(PDFLib.StandardFonts.Helvetica), fC: await mdoc.embedFont(PDFLib.StandardFonts.CourierBold), rgb: PDFLib.rgb };
    FD.nPages = drawFirReport(null, mf, FD).pages;
  }

  /* ---------- appendix page numbers (1-based, after page 1 + the FIR & contingency section) ---------- */
  const fplAppendix = fplRef ? [{ key: 'FPL:GEN', label: `ICAO FPL ITEM 10/18/19 CODES - JEPPESEN GENERAL p.${fplRef.pages.map(x => x + 1).join(',')}`, tag: 'JEPP GENERAL FPL CODES', pages: fplRef.pages.slice(0, 8), src: fplRef.src, outline: 'ICAO FPL CODES (ITEM 10/18/19)' }] : [];
  const T = {}; { let n = 1 + FD.nPages + pages.length;
    for (const sec of [melAppendix, jeppAppendix, fplAppendix]) { if (!sec.length) continue; n += 1; for (const it of sec) { T[it.key] = n + 1; n += it.pages.length; } } }
  /* ---------- briefing content ---------- */
  const W = [new Date(+core.etd - H), new Date(+core.eta + H)];
  const F = core.fuel;
  const page1 = buildPage1Data({ core, W, F, raim, wx, NT, melItems, mtype, T, sig, mocaU, mocaMax, S, fuelStats, fpl, nav, oceanic, lib, apList, fir: FD });
  const R = { page1, fir: FD, briefPages: [], fit: [], links: [], outline: [] };
  const brief = makeBrief(R);
  brief.links = R.links;
  brief.outline = R.outline;

  onProgress('Building PDF', 0.88);
  const appendix = [
    { title: 'MEL / DDG / MMEL / CDL APPENDIX', outline: 'MEL / DDG / MMEL APPENDIX', items: melAppendix },
    { title: 'JEPPESEN STATE RULES / EMERGENCY APPENDIX', outline: 'JEPPESEN STATE RULES', items: jeppAppendix },
    { title: 'JEPPESEN GENERAL - ICAO FLIGHT PLAN CODES', outline: 'JEPPESEN GENERAL', items: fplAppendix },
  ];
  const built = await buildPdf(PDFLib, ofpBytes, pages, A, brief, appendix, srcOutline);
  try { await doc.destroy(); } catch (e) { }
  // verification
  const verify = {
    page1Fits: R.fit.every(f => f.ok), briefScale: R.fit.map(f => f.scale.toFixed(2)),
    origPreserved: built.nOrig === pages.length,
    total: built.total, expected: built.nb + pages.length + appendix.reduce((s, a) => s + (a.items.length ? 1 + a.items.reduce((t, i) => t + i.pages.length, 0) : 0), 0),
    linksValid: built.links.every(l => l.to >= 1 && l.to <= built.total),
    raimChecked: raim.found,
  };
  onProgress('Done', 1);
  return {
    pdf: built.bytes, fileName: `${core.flt}_${core.date}_REVIEWED.pdf`,
    report: { nb: 1 + FD.nPages, core: { ...core, std: core.std?.toISOString(), sta: core.sta?.toISOString(), etd: core.etd?.toISOString(), eta: core.eta?.toISOString() }, window: W.map(d => d.toISOString()), firSeq, states: states.map(s => ({ state: s.state, firs: s.firs, region: s.j?.region, diff: s.j ? rng(s.j.diff) : null, emerg: s.j ? rng(s.j.emerg) : null, rules: s.j ? rng(s.j.rules) : null, heads: s.j?.heads })), fir: { pages: FD.nPages, rev: FD.rev, missing: FD.missing, absent: FD.absent, auto: FD.auto, events: FD.events.map(e => ({ n: e.n, time: e.time, label: e.label, kind: e.kind, state: e.state, txt: e.txt })) }, wx, sigwx: sig.res.map(r => ({ ...r, vt: r.vt?.toISOString(), f0: r.f0?.toISOString(), f1: r.f1?.toISOString() })), gs: sig.gs, charts: charts.map(c => ({ page: c.page, vt: c.vt?.toISOString() || null, ocr: (c.ocr || '').slice(0, 300), wpts: chartRouteMap(c, nav, core).length })), mel: melItems.map(m => ({ ref: m.ref, desc: m.desc, type: m.lk?.type || null, cat: m.lk?.cat || null, remark: m.lk?.remark || '', flags: m.lk?.flags || '', melType: mtype, melPages: rng(m.lk?.refs.mel || []), ddgPages: rng([...(m.lk?.refs.ddg || []), ...(m.lk?.refs.sup || [])]), cdlPages: rng(m.lk?.refs.cdl || []), mmel: (m.lk?.mmel || []).map(x => x.ref), appendixPage: T['MEL:' + m.ref] || null })), oceanic: oceanic.slice(0, 1), sources: lib.sources || [], notams: { crit: NT.crit, nin: NT.nin, nout: NT.nout }, raim, fuelStats, links: built.links, verify, annCount: A.list.length, fpl: { found: fpl.found, item10: fpl.item10, firs: fpl.firs, ref: !!fplRef }, moca: { limit: S.mocaHl, legs: mocaU.length, max: mocaMax ? { v: mocaMax.v, wpt: mocaMax.wpt, awy: mocaMax.awy } : null } },
  };
}
