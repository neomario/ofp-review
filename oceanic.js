/* Oceanic (NAT-HLA) MT / distance check — per the OM Part B oceanic procedures. Same rules as Oceanic.swift. */
const rxCoord = /^(\d{4}[NSEW]|H\d{4}|[NS]\d{2,4}[EW]\d{3,5}|\d{2}[NS]\d{3}[EW]|\d{2}[NS]\d{2}[EW])$/;
const rxPseudo = /^(S\/C|S\/D|T\/C|T\/D|TOC|TOD|EEP\d*|EXP\d*|ETP\d*|EP\d+|CRP|FIR$|\*?FIR\b)|[(/]/;
const isCoord = r => rxCoord.test(r.raw);
const isReal = r => !rxPseudo.test(r.raw) && !/\/-\d+NM/.test(r.L2.text);
/* Oceanic boundary fixes, from the oceanic plotting charts (North Atlantic, West of North America, South Atlantic).
   NAT_EAST / NAT_WEST: "North Atlantic True Track/Distance Table" East / West Atlantic waypoints (oceanic entry
   and exit points on the Shanwick-Shannon and Gander-New York side). CHART_FIXES: other named fixes printed on
   the oceanic plotting charts (South Atlantic, west of North America), read by OCR. */
export const NAT_EAST = new Set('ADARA AGORI AMLAD APSOV ARMED BANAL BEDRA BEGAS BERUX BILTO BUNAV DETOX DINIM DIXIS DOGAL ERPES ETARI ETIKI GOMUP GONAN GUNTI HIDRA KESIX KOGAD KOMUT KOPAS LASNO LIMRI LUTAK LUTOV MALOT MIMKU MUDOS NEBIN NERTU NIBOG OMOKO PASAS PIKIL PITAX RESNO RETEN RODEL SEPAL SIVIR SOMAX SUNOT TOBOR UMLER VENER'.split(' '));
export const NAT_WEST = new Set('ALLRY AVPUT AVUTI BALOO BDA BERUS BOKTO BUDAR CLAVY CUDDY DORYY ELSIR EMBOK ENNSO GRIBS HOIST IBERG IKMAN IRBIM IRLOK JANJO JOOPY KAGLY KENKI KETLA KODIK LAZEY LIBOR LOMSI MAXAR MELDI MIBNO MOATT MUSAK MUSLO MUSVA NALDI NEEKO NIFTY OMSAT PELTU PIDSO PORTI RADUN RAFIN RELIC RIKAL SAVRY SAXAN SINGA SUPRY TOXIT TUDEP URTAK VESMI YAY YQX YYT'.split(' '));
const CHART_FIXES = 'ANETI ANRUP ANVER APTEI ARKIL ARSOL BADEG BEGID BERUM BOKPA CALVO CANEL DAYSE DEXES DOPHN ELCAL ERAKA ERLAM ERSER EVULO FORTE FOXXE GIGOM GRAYY GUNPA INUDO ISOBU JAROM JAVIK JEBBY KODOS KOKIB KOXAG KUGRO LOMID LUFWU LUSEN MARFA MIMOL MINIG MOGLO MUDSA NASBU NAVIK OLGON OSBOX OSKUM PEPRA PEVAR PIREX POVAS PRINS RATKA RILED ROSTI SEAVR SELIM SOVED SUTKO TAMUL TISEN TIXAL TODUM TOPLO UBSOD UPOKI VATZI'.split(' ');
export const OCEANIC_FIXES = new Set([...NAT_EAST, ...NAT_WEST, ...CHART_FIXES]);
const pad = (r, k = 1) => [r[0] - k, r[1] - k * 0.6, r[2] + k, r[3] + k * 0.4];

export function annotateOceanic(nav, pages, A, { spanRect, known = OCEANIC_FIXES }) {
  const copies = []; let cur = [];
  for (const r of nav.rows) { if (cur.length && r.accd < cur[cur.length - 1].accd) { copies.push(cur); cur = []; } cur.push(r); }
  if (cur.length) copies.push(cur);
  const colCache = {};
  const cols = n => {
    if (n in colCache) return colCache[n];
    const H = pages[n - 1].lines.find(L => /^AWY\s+WPT\s+FRQ/.test(L.text));
    let c = null;
    if (H) {
      const ctr = w => { const m = H.text.match(new RegExp('\\b' + w + '\\b')); if (!m) return null; const r = spanRect(H, m.index, m.index + w.length); return r ? [(r[0] + r[2]) / 2, r[2]] : null; };
      const mt = ctr('MT'), di = ctr('DIST'), ti = ctr('TIME');
      if (mt && di && ti) c = { mt: mt[0], dist: di[0], timeRight: ti[1] };
    }
    return (colCache[n] = c);
  };
  const tokenNear = (L, x, tol) => {
    let best = null;
    for (const m of L.text.matchAll(/\S+/g)) {
      if (!/^\d+$/.test(m[0])) continue;
      const r = spanRect(L, m.index, m.index + m[0].length); if (!r) continue;
      const d = Math.abs((r[0] + r[2]) / 2 - x);
      if (d <= tol && (!best || d < best.d)) best = { s: m[0], r, d };
    }
    return best;
  };
  const infos = [];
  for (const rows of copies) {
    const c0 = rows.findIndex(isCoord); if (c0 < 0) continue;
    let cN = -1; rows.forEach((r, i) => { if (isCoord(r)) cN = i; });
    let oep = c0; for (let k = c0 - 1; k >= 0; k--) if (isReal(rows[k]) && !isCoord(rows[k])) { oep = k; break; }
    let ex = cN; for (let k = cN + 1; k < rows.length; k++) if (isReal(rows[k]) && !isCoord(rows[k])) { ex = k; break; }
    // a charted oceanic entry / exit fix close to the coordinates wins over the plain "last named point" rule
    for (let k = c0 - 1, n = 0; k >= 0 && n < 4; k--) { if (!isReal(rows[k]) || isCoord(rows[k])) continue; n++; if (known.has(rows[k].raw)) { oep = k; break; } }
    for (let k = cN + 1, n = 0; k < rows.length && n < 4; k++) { if (!isReal(rows[k]) || isCoord(rows[k])) continue; n++; if (known.has(rows[k].raw)) { ex = k; break; } }
    const R = []; for (let i = oep; i <= ex; i++) if (isReal(rows[i])) R.push(i);
    if (R.length < 2) continue;
    for (const i of R) {
      const r = rows[i];
      const m = [...r.L1.text.matchAll(/\S+/g)].find(x => x[0] === r.raw);
      if (m) { const s = spanRect(r.L1, m.index, m.index + m[0].length); if (s) A.box(r.page, pad(s)); }
      const c = r.L3.text.match(/\S+/); if (c) { const s = spanRect(r.L3, c.index, c.index + c[0].length); if (s) A.box(r.page, pad(s)); }
    }
    const po = rows[R[0]], px = rows[R[R.length - 1]];
    A.btext(po.page, 6, po.L1.y, 'OEP >', 8); A.btext(px.page, 6, px.L1.y, 'EXIT >', 8);
    const legs = [];
    for (let j = 0; j < R.length - 1; j++) {
      const a = R[j], b = R[j + 1], legRows = rows.slice(a + 1, b + 1), first = legRows[0], cf = cols(first.page), from = rows[a];
      if (!cf) continue;
      const mt = tokenNear(first.L1, cf.mt, 14);
      if (mt) A.box(first.page, pad(mt.r));
      let sum = 0; const boxes = [];
      for (const lr of legRows) { const cl = cols(lr.page); const d = cl && tokenNear(lr.L1, cl.dist, 18); if (!d) continue; sum += +d.s; const br = pad(d.r); A.box(lr.page, br); boxes.push({ page: lr.page, r: br }); }
      if (mt) {
        const mR = pad(mt.r), cm = from.L3.text.match(/\S+/);
        if (from.page === first.page && cm) { const cr = spanRect(from.L3, cm.index, cm.index + cm[0].length); if (cr) A.bline(first.page, cr[2] + 1, (cr[1] + cr[3]) / 2, mR[0], (mR[1] + mR[3]) / 2); }
        for (const d of boxes) if (d.page === first.page) A.bline(first.page, mR[2], (mR[1] + mR[3]) / 2, d.r[0], (d.r[1] + d.r[3]) / 2);
      }
      const last = boxes[boxes.length - 1];
      if (last) {
        const same = boxes.filter(d => d.page === last.page), cl = cols(last.page);
        const top = Math.max(...same.map(d => d.r[3])), bot = Math.min(...same.map(d => d.r[1])), bx = cl.timeRight + 4;
        if (same.length > 1) { A.bline(last.page, bx - 3, top, bx, top); A.bline(last.page, bx, top, bx, bot); A.bline(last.page, bx - 3, bot, bx, bot); A.btext(last.page, bx + 4, (top + bot) / 2 - 3, `${sum}NM`, 10); }
        else A.btext(last.page, bx + 4, bot + 1, `${sum}NM`, 9);
      }
      legs.push({ from: from.raw, to: rows[b].raw, mt: mt?.s || '?', dist: sum, rows: legRows.length });
    }
    // NAT: entry and exit must be on opposite sides of the ocean
    const side = x => NAT_EAST.has(x) ? 'E' : NAT_WEST.has(x) ? 'W' : null;
    const so = side(po.raw), sx = side(px.raw);
    const check = so && sx ? (so !== sx ? 'OK' : 'SAME SIDE') : 'NOT IN NAT TABLE';
    if (check === 'SAME SIDE') A.text(po.page, 6, po.L1.y - 9, 'CHECK OEP/EXIT', 6.5);
    infos.push({ oep: po.raw, exit: px.raw, oepSide: so, exitSide: sx, check, legs });
  }
  return infos;
}
