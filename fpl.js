/* ICAO FPL (Doc 4444 Appendix 2, as reproduced in Jeppesen General / ATC) decoder
   + on-page annotation: red fan arrows from Item 10 / Item 18 / Item 19 to decoded labels. */

export const ACFT = {
  B77W: 'B777-300ER', B77L: 'B777-200LR / 777F', B772: 'B777-200', B773: 'B777-300', B778: 'B777-8', B779: 'B777-9',
  B788: 'B787-8', B789: 'B787-9', B78X: 'B787-10', B744: 'B747-400', B748: 'B747-8', B763: 'B767-300', B764: 'B767-400',
  B738: 'B737-800', B739: 'B737-900', B38M: 'B737 MAX 8', B39M: 'B737 MAX 9', B3XM: 'B737 MAX 10',
  A332: 'A330-200', A333: 'A330-300', A339: 'A330-900', A359: 'A350-900', A35K: 'A350-1000', A388: 'A380-800',
  A319: 'A319', A320: 'A320', A321: 'A321', A20N: 'A320NEO', A21N: 'A321NEO',
};
export const WAKE = { L: 'LIGHT', M: 'MEDIUM', H: 'HEAVY', J: 'SUPER' };

export const COM = {
  N: 'NO COM/NAV/APCH EQPT', S: 'STD: VHF RTF, VOR, ILS', A: 'GBAS LANDING SYSTEM', B: 'LPV (APV WITH SBAS)', C: 'LORAN C',
  D: 'DME', E1: 'FMC WPR ACARS', E2: 'D-FIS ACARS', E3: 'PDC ACARS', F: 'ADF', G: 'GNSS', H: 'HF RTF', I: 'INERTIAL NAV',
  J1: 'CPDLC ATN VDL MODE 2', J2: 'CPDLC FANS 1/A HFDL', J3: 'CPDLC FANS 1/A VDL MODE A', J4: 'CPDLC FANS 1/A VDL MODE 2',
  J5: 'CPDLC FANS 1/A SATCOM (INMARSAT)', J6: 'CPDLC FANS 1/A SATCOM (MTSAT)', J7: 'CPDLC FANS 1/A SATCOM (IRIDIUM)',
  K: 'MLS', L: 'ILS', M1: 'ATC SATVOICE (INMARSAT)', M2: 'ATC SATVOICE (MTSAT)', M3: 'ATC SATVOICE (IRIDIUM)', O: 'VOR',
  P1: 'CPDLC RCP 400', P2: 'CPDLC RCP 240', P3: 'SATVOICE RCP 400', R: 'PBN APPROVED (SEE PBN/)', T: 'TACAN', U: 'UHF RTF',
  V: 'VHF RTF', W: 'RVSM APPROVED', X: 'MNPS / NAT HLA APPROVED', Y: 'VHF 8.33 KHZ', Z: 'OTHER EQPT (SEE COM/NAV/DAT)',
};
export const SUR = {
  N: 'NO SURVEILLANCE EQPT', A: 'XPDR MODE A', C: 'XPDR MODE A + C',
  E: 'MODE S: ACID, PA, ADS-B ES', H: 'MODE S: ACID, PA, ENHANCED SURV', I: 'MODE S: ACID, NO PA',
  L: 'MODE S: ACID, PA, ADS-B ES + ENH SURV', P: 'MODE S: PA, NO ACID', S: 'MODE S: ACID + PA', X: 'MODE S: NO ACID, NO PA',
  B1: 'ADS-B OUT 1090ES', B2: 'ADS-B OUT/IN 1090ES', U1: 'ADS-B OUT UAT', U2: 'ADS-B OUT/IN UAT',
  V1: 'ADS-B OUT VDL4', V2: 'ADS-B OUT/IN VDL4', D1: 'ADS-C FANS 1/A', G1: 'ADS-C ATN',
};
export const PBN = {
  A1: 'RNAV 10 (RNP 10)', B1: 'RNAV 5 ALL SENSORS', B2: 'RNAV 5 GNSS', B3: 'RNAV 5 DME/DME', B4: 'RNAV 5 VOR/DME', B5: 'RNAV 5 INS/IRS', B6: 'RNAV 5 LORAN C',
  C1: 'RNAV 2 ALL SENSORS', C2: 'RNAV 2 GNSS', C3: 'RNAV 2 DME/DME', C4: 'RNAV 2 DME/DME/IRU',
  D1: 'RNAV 1 ALL SENSORS', D2: 'RNAV 1 GNSS', D3: 'RNAV 1 DME/DME', D4: 'RNAV 1 DME/DME/IRU',
  L1: 'RNP 4', O1: 'BASIC RNP 1 ALL SENSORS', O2: 'BASIC RNP 1 GNSS', O3: 'BASIC RNP 1 DME/DME', O4: 'BASIC RNP 1 DME/DME/IRU',
  S1: 'RNP APCH', S2: 'RNP APCH WITH BARO-VNAV', T1: 'RNP AR APCH WITH RF', T2: 'RNP AR APCH WITHOUT RF',
};
const STS = { ALTRV: 'ALTITUDE RESERVATION', ATFMX: 'ATFM EXEMPT', FFR: 'FIRE FIGHTING', FLTCK: 'FLIGHT CHECK', HAZMAT: 'HAZARDOUS MATERIAL', HEAD: 'HEAD OF STATE', HOSP: 'MEDICAL (HOSP)', HUM: 'HUMANITARIAN', MARSA: 'MARSA', MEDEVAC: 'MEDEVAC', NONRVSM: 'NON-RVSM', SAR: 'SEARCH AND RESCUE', STATE: 'STATE FLIGHT' };
const DAT = { FANS: 'FANS 1/A CPDLC', FANSE: 'FANS 1/A CPDLC', FANSP: 'FANS 1/A+ CPDLC', PDC: 'ACARS PDC', CPDLCX: 'CPDLC ATN', ACARS: 'ACARS' };
const SUR18 = t => /^RSP(\d+)$/.test(t) ? 'RSP ' + t.slice(3) : /^260B$/.test(t) ? 'ADS-B DO-260B' : /^260$/.test(t) ? 'ADS-B DO-260' : /^282B$/.test(t) ? 'UAT DO-282B' : t === 'CANMANDATE' ? 'CAN ADS-B MANDATE' : null;
const R19 = { U: 'UHF 243.0', V: 'VHF 121.5', E: 'ELT' };
const S19 = { P: 'POLAR', D: 'DESERT', M: 'MARITIME', J: 'JUNGLE' };
const J19 = { L: 'LIGHT', F: 'FLUORESCEIN', U: 'UHF', V: 'VHF' };
const MONN = 'JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split(' ');
const codes = s => s.match(/[A-Z]\d?/g) || [];

/* Helvetica-Bold advance widths (per 1 pt) */
const WB = { ' ': .278, '.': .278, ',': .278, '/': .278, ':': .333, '(': .333, ')': .333, '-': .333, '=': .584, '|': .28, '+': .584, I: .278, J: .556, L: .611, F: .611, E: .667, P: .667, S: .667, T: .611, Z: .611, M: .833, W: .944, O: .778, Q: .778, G: .778, C: .722, D: .722, H: .722, N: .722, R: .722, U: .722, A: .722, B: .722, K: .722, V: .667, X: .667, Y: .667 };
export const textW = (s, size) => [...s].reduce((w, c) => w + (WB[c] ?? (/\d/.test(c) ? .556 : .7)), 0) * size;

/* ---- decoding ---- */
export function decodeItem10(type, wake, com, sur) {
  const out = [{ s: `${type}/${wake} = ${ACFT[type] || 'TYPE ' + type}, WAKE ${WAKE[wake] || wake}`, own: true }];
  for (const c of codes(com)) out.push({ s: `${c} ${COM[c] || '= ? (MANUAL CHECK)'}`, k: 'com' });
  for (const c of codes(sur)) out.push({ s: `${c} ${SUR[c] || '= ? (MANUAL CHECK)'}`, k: 'sur' });
  return out;
}
export function decodeItem18(fields) {
  const out = [];
  const get = k => fields.find(f => f.k === k)?.v;
  const pbn = get('PBN');
  if (pbn) for (const c of pbn.match(/[A-Z]\d/g) || []) out.push({ s: `${c} = ${PBN[c] || '? (MANUAL CHECK)'}`, own: true });
  for (const f of fields) {
    const v = f.v.trim();
    switch (f.k) {
      case 'PBN': break;
      case 'NAV': out.push({ s: `NAV/ ${v.replace(/\bRNP(\d+)\b/g, 'RNP $1').replace(/\bRNVD\d?\b/, m => m)}` }); break;
      case 'COM': out.push({ s: `COM/ ${v}` }); break;
      case 'DAT': { const t = [...v.matchAll(/(\d)([A-Z]+)/g)].map(m => `${m[1]}=${DAT[m[2]] || m[2]}`); out.push({ s: `DAT/ ${t.join(' ') || v}`, own: true }); break; }
      case 'SUR': {
        const t = v.split(/\s+/); const parts = []; let pend = [];
        for (const x of t) { const d = SUR18(x); if (d) { parts.push(`${[...pend, x].join(' ')}=${d}`); pend = []; } else pend.push(x); }
        if (pend.length) parts.push(pend.join(' '));
        for (const p of parts) out.push({ s: `SUR/ ${p}` }); break;
      }
      case 'STS': out.push({ s: `STS/ ${v.split(/\s+/).map(x => STS[x] || x).join(', ')}` }); break;
      case 'PER': out.push({ s: `PER/${v} = APCH CAT ${v}` }); break;
      case 'RVR': out.push({ s: `RVR/${v} = MIN RVR ${v} M` }); break;
      case 'DOF': { const m = v.match(/^(\d{2})(\d{2})(\d{2})$/); out.push({ s: `DOF = ${m ? m[3] + ' ' + MONN[+m[2] - 1] + ' 20' + m[1] : v}` }); break; }
      case 'REG': out.push({ s: `REG = ${v.replace(/^([A-Z]{2})([A-Z]{3})$/, '$1-$2')}` }); break;
      case 'EET': out.push({ s: `EET = FIR BDRY ELAPSED TIMES` }); break;
      case 'SEL': out.push({ s: `SEL = SELCAL ${v.replace(/^(..)(..)$/, '$1-$2')}` }); break;
      case 'CODE': out.push({ s: `CODE = 24-BIT ADDR ${v}` }); break;
      case 'OPR': out.push({ s: `OPR = OPERATOR ${v}` }); break;
      case 'ORGN': out.push({ s: `ORGN = FPL ORIGINATOR` }); break;
      case 'RALT': out.push({ s: `RALT = EN-ROUTE ALTN ${v}`, own: v.length > 14 }); break;
      case 'TALT': out.push({ s: `TALT = T/O ALTN ${v}` }); break;
      case 'DLE': out.push({ s: `DLE = EN-ROUTE DELAY ${v}` }); break;
      case 'RIF': out.push({ s: `RIF = REROUTE TO ${v}` }); break;
      case 'TYP': out.push({ s: `TYP = ${v}` }); break;
      case 'RMK': break;
      default: break;
    }
  }
  return out;
}
export function decodeItem19(fields) {
  const out = [];
  for (const f of fields) {
    const v = f.v.trim();
    switch (f.k) {
      case 'E': out.push({ s: `E/${v} = ENDURANCE ${v.slice(0, 2)}:${v.slice(2)}` }); break;
      case 'P': out.push({ s: `P/${v} = PERSONS ON BOARD` }); break;
      case 'R': out.push({ s: `R/${v} = ${[...v].map(c => R19[c] || c).join(', ')}` }); break;
      case 'S': out.push({ s: `S/${v} = SURVIVAL: ${[...v].map(c => S19[c] || c).join(', ')}` }); break;
      case 'J': out.push({ s: `J/${v} = JACKETS: ${[...v].map(c => J19[c] || c).join(', ')}` }); break;
      case 'D': out.push({ s: `D/ = DINGHIES ${v}` }); break;
      case 'A': out.push({ s: `A/${v} = COLOUR ${v.replace(/^W/, 'WHITE ').replace(/R$/, 'RED').trim()}` }); break;
      case 'N': out.push({ s: `N/ = REMARKS` }); break;
      case 'C': out.push({ s: `C/ = PILOT IN COMMAND` }); break;
    }
  }
  return out;
}

/* joined multi-line text with offsets back to lines */
function joinLines(Ls) {
  let s = ''; const seg = [];
  for (const L of Ls) { if (s) s += ' '; seg.push({ L, off: s.length, len: L.text.length }); s += L.text; }
  return { s, seg };
}
function locate(J, i0, i1) {
  const out = [];
  for (const g of J.seg) { const a = Math.max(i0, g.off), b = Math.min(i1, g.off + g.len); if (a < b) out.push({ L: g.L, c0: a - g.off, c1: b - g.off }); }
  return out;
}
function fieldsOf(J, rx) {
  const f = []; const re = new RegExp(rx.source, 'g'); let m; const hits = [];
  while ((m = re.exec(J.s))) hits.push({ k: m[1], at: m.index + m[0].length, start: m.index });
  for (let i = 0; i < hits.length; i++) f.push({ k: hits[i].k, v: J.s.slice(hits[i].at, i + 1 < hits.length ? hits[i + 1].start : J.s.length).replace(/\)\s*$/, ''), at: hits[i].at });
  return f;
}

/* ---- page annotation ---- */
export function annotateFpl(pages, A, { lineRect, spanRect, refKey }) {
  const res = { found: false, firs: [], item10: null };
  for (const p of pages) {
    if (p.rot) continue;
    const Ls = p.lines;
    const i0 = Ls.findIndex(L => /\(FPL-/.test(L.text));
    if (i0 < 0) continue;
    const i10 = Ls.findIndex((L, i) => i > i0 && /^-[A-Z][A-Z0-9]{1,3}\/[LMHJ]-[A-Z0-9]+\/[A-Z0-9]*/.test(L.text));
    if (i10 < 0) continue;
    let i18 = -1, i19 = -1, iEnd = -1;
    for (let i = i10 + 1; i < Ls.length && i < i10 + 30; i++) {
      const t = Ls[i].text;
      if (i18 < 0 && /^-[A-Z]{3,4}\//.test(t)) i18 = i;
      if (/^-[A-Z]\/\S/.test(t)) { i19 = i; }
      if (/\)\s*$/.test(t)) { iEnd = i; break; }
    }
    if (iEnd < 0) continue;
    res.found = true;
    const L10 = Ls[i10];
    const m10 = L10.text.match(/^-([A-Z][A-Z0-9]{1,3})\/([LMHJ])-([A-Z0-9]+)\/([A-Z0-9]*)/);
    res.item10 = m10[0].slice(1);
    const g1 = decodeItem10(m10[1], m10[2], m10[3], m10[4]);

    const L18 = i18 >= 0 ? Ls.slice(i18, (i19 >= 0 ? i19 : iEnd + 1)) : [];
    const J18 = joinLines(L18);
    const F18 = fieldsOf(J18, /(?:^-|\s)([A-Z]{3,4})\//);
    const g2 = decodeItem18(F18);
    // FIR estimates (EET/) and alternates: token highlights
    for (const f of F18) {
      if (f.k === 'EET') for (const m of f.v.matchAll(/\b([A-Z]{4})(\d{4})\b/g)) {
        if (!res.firs.some(x => x.fir === m[1] && x.eet === m[2])) res.firs.push({ fir: m[1], eet: m[2] });
        for (const s of locate(J18, f.at + m.index, f.at + m.index + m[0].length)) A.hl(p.n, spanRect(s.L, s.c0, s.c1));
      }
      if (f.k === 'RALT' || f.k === 'TALT') for (const m of f.v.matchAll(/\b[A-Z]{4}\b/g))
        for (const s of locate(J18, f.at + m.index, f.at + m.index + 4)) A.hl(p.n, spanRect(s.L, s.c0, s.c1));
    }
    let g3 = [];
    if (i19 >= 0) { const J19 = joinLines(Ls.slice(i19, iEnd + 1)); g3 = decodeItem19(fieldsOf(J19, /(?:^-|\s)([A-Z])\//)); }
    g3.push({ s: refKey ? 'SRC: JEPP GENERAL / ICAO 4444 - TAP' : 'SRC: ICAO DOC 4444 APP 2 (JEPP GENERAL)', own: true, noArrow: true, link: refKey });

    /* ---- geometry ---- */
    const top = (() => { const prev = Ls[Math.max(0, i0 - 2)]; const filed = Ls[i0 - 1] && /\*FILED\*/.test(Ls[i0 - 1].text) ? Ls[i0 - 2] : Ls[i0 - 1]; return (filed || prev).y - 2.5 - 4; })();
    const pageRight = Math.min(p.view[2] - 30, Math.max(...Ls.map(L => lineRect(L)[2]))) - 3;
    let iBot = Ls.findIndex((L, i) => i > iEnd && lineRect(L)[2] > pageRight - 60);
    const bot = iBot >= 0 ? Ls[iBot].y + Ls[iBot].h * 0.85 + 3 : 40;
    const inBand = Ls.filter(L => L.y < top + 6 && L.y > bot - 6);
    const maxEnd = Math.max(...inBand.map(L => lineRect(L)[2]));
    const spineX = maxEnd + 4, colX = maxEnd + 15, colW = pageRight - colX;
    if (colW < 60) continue;

    const groups = [
      { src: L10, items: g1 },
      { src: L18[0], items: g2 },
      { src: i19 >= 0 ? Ls[i19] : Ls[iEnd], items: g3 },
    ].filter(g => g.src && g.items.length);

    const layout = (size) => {
      const sep = '  |  ';
      return groups.map(g => {
        const rows = [];
        for (const it of g.items) {
          const last = rows[rows.length - 1];
          if (!it.own && last && !last.own && textW(last.s + sep + it.s, size) <= colW) { last.s += sep + it.s; continue; }
          rows.push({ ...it });
        }
        for (const r of rows) while (textW(r.s, size) > colW && r.s.length > 8) r.s = r.s.slice(0, -2).trimEnd() + '.';
        return rows;
      });
    };
    let size = 5, lh = 6.1, rowsG;
    for (; ; size -= 0.2, lh = size * 1.22) {
      rowsG = layout(size);
      const n = rowsG.reduce((s, r) => s + r.length, 0) + (groups.length - 1) * 0.6;
      if (n * lh <= top - bot || size <= 3.8) break;
    }
    // vertical placement: centre each group on its source line, keep order, then push up if overflow
    const gap = lh * 0.6, place = [];
    let prevBot = top;
    groups.forEach((g, k) => {
      const h = rowsG[k].length * lh, srcY = g.src.y + g.src.h * 0.3;
      let t = Math.min(srcY + h / 2, prevBot - (k ? gap : 0));
      place.push({ t, h, srcY }); prevBot = t - h;
    });
    for (let k = place.length - 1; k >= 0; k--) {
      const lim = k === place.length - 1 ? bot : place[k + 1].t + gap;
      if (place[k].t - place[k].h < lim) place[k].t = lim + place[k].h;
    }
    groups.forEach((g, k) => {
      const P = place[k];
      const r = lineRect(g.src);
      const sx = r[2] + 2.5;
      if (g.items.some(i => !i.noArrow)) A.line(p.n, sx, P.srcY, spineX, P.srcY, 0.6);
      rowsG[k].forEach((row, j) => {
        const by = P.t - (j + 1) * lh + (lh - size) * 0.5 + size * 0.2;
        A.text(p.n, colX, by, row.s, size, true);
        if (!row.noArrow) A.arrow(p.n, spineX, P.srcY, colX - 1.2, by + size * 0.33, 0.45);
        if (row.link) A.link(p.n, [colX - 1, by - 1.5, colX + textW(row.s, size) + 1, by + size], row.link);
      });
    });
  }
  return res;
}
