/* Page 1 of the reviewed PDF: "cockpit card + flight timeline" (design D, chosen 08DEC26).
   Navy header, 8 status tiles, a UTC timeline (FIR / MOCA, FC VALID, SIGWX, airport WX windows),
   critical alerts + fuel, weather + MEL buttons, critical NOTAMs by airport.
   Drawn with pdf-lib primitives only (Helvetica / Courier). Same layout as BriefPage1.swift.
   The data object D is assembled in engine.js (reviewOFP). */

const C = {
  navy: [0.051, 0.169, 0.298], navySub: [0.62, 0.71, 0.82], navyTxt: [0.79, 0.84, 0.91],
  ink: [0.082, 0.098, 0.118], ink2: [0.24, 0.27, 0.3], grey: [0.35, 0.38, 0.42], line: [0.89, 0.9, 0.92], card: [0.84, 0.85, 0.87],
  lane: [0.957, 0.961, 0.969], white: [1, 1, 1],
  g: [0.114, 0.478, 0.243], gBg: [0.918, 0.961, 0.933], gBar: [0.84, 0.93, 0.87], gTxt: [0.08, 0.35, 0.18],
  a: [0.72, 0.43, 0], aBg: [1, 0.957, 0.89], aBar: [0.96, 0.65, 0.14], aRow: [1, 0.914, 0.8],
  r: [0.753, 0.086, 0.114], rBg: [0.988, 0.922, 0.925],
  b: [0.043, 0.361, 0.678], bBg: [0.933, 0.953, 0.984], bBar: [0.88, 0.92, 0.97],
  fir1: [0.867, 0.902, 0.945], fir2: [0.79, 0.84, 0.91], taxi: [0.89, 0.9, 0.92],
};
const TONE = { g: ['g', 'gBg'], a: ['a', 'aBg'], r: ['r', 'rBg'], b: ['b', 'bBg'], n: ['grey', 'lane'] };
const W1 = s => String(s ?? '').replace(/[–—]/g, '-').replace(/[^\x20-\x7E\xB7]/g, '?');

export function drawBriefing1(page, { fB, fR, fC, rgb }, D, links) {
  const DRY = { drawRectangle() { }, drawText() { }, drawLine() { }, drawCircle() { } };
  let pg = page, dry = false;
  const PW = 595, PH = 842, M = 24, CW = PW - 2 * M;
  const col = c => rgb(...(Array.isArray(c) ? c : C[c]));
  const Y = t => PH - t;                                    // top-based layout
  const rect = (x, t, w, h, fill, stroke, lw = 1) => pg.drawRectangle({ x, y: Y(t + h), width: w, height: h, ...(fill ? { color: col(fill) } : {}), ...(stroke ? { borderColor: col(stroke), borderWidth: lw } : {}) });
  const text = (s, x, t, size, font = fR, c = 'ink') => pg.drawText(W1(s), { x, y: Y(t + size * 0.8), size, font, color: col(c) });
  const width = (s, size, font = fR) => font.widthOfTextAtSize(W1(s), size);
  const fit = (s, size, font, w) => { s = W1(s); if (width(s, size, font) <= w) return s; while (s.length > 1 && width(s + '..', size, font) > w) s = s.slice(0, -1); return s + '..'; };
  const rtext = (s, xr, t, size, font = fR, c = 'ink') => text(s, xr - width(s, size, font), t, size, font, c);
  const wrap = (s, size, font, w, max = 3) => { const out = []; let cur = ''; for (const wd of W1(s).split(' ')) { const t = cur ? cur + ' ' + wd : wd; if (width(t, size, font) > w && cur) { out.push(cur); cur = wd; } else cur = t; } if (cur) out.push(cur); if (out.length > max) { out.length = max; out[max - 1] = fit(out[max - 1] + ' ...', size, font, w); } return out; };
  const label = (s, x, t, c = 'navy') => text(s, x, t, 7.5, fB, c);

  const draw = lim => {
    // ---------- header band ----------
    rect(0, 0, PW, 76, 'navy');
    text(D.title, M, 12, 7.5, fB, 'navySub');
    text(D.flt, M, 24, 27, fB, 'white');
    let hx = M + width(D.flt, 27, fB) + 12;
    text(D.from, hx, 33, 16, fB, 'white'); hx += width(D.from, 16, fB) + 6;
    pg.drawLine({ start: { x: hx, y: Y(40) }, end: { x: hx + 16, y: Y(40) }, thickness: 1.6, color: col('white') });
    pg.drawLine({ start: { x: hx + 16, y: Y(40) }, end: { x: hx + 11, y: Y(36) }, thickness: 1.6, color: col('white') });
    pg.drawLine({ start: { x: hx + 16, y: Y(40) }, end: { x: hx + 11, y: Y(44) }, thickness: 1.6, color: col('white') });
    text(D.to, hx + 22, 33, 16, fB, 'white');
    text(fit(D.sub, 8.5, fR, 330), M, 58, 8.5, fR, 'navyTxt');
    let tx = PW - M;
    for (const [k, v] of [...D.times].reverse()) { const w = Math.max(width(v, 15, fC), width(k, 7.5, fB)); rtext(k, tx, 38, 7.5, fB, 'navySub'); rtext(v, tx, 50, 15, fC, 'white'); tx -= w + 14; }

    // ---------- status tiles ----------
    let t = 84;
    const tw = (CW - 3 * 5) / 4, th = 39;
    D.tiles.forEach((x, i) => {
      const [fg, bg] = TONE[x.tone] || TONE.n, cx = M + (i % 4) * (tw + 5), ct = t + Math.floor(i / 4) * (th + 5);
      rect(cx, ct, tw, th, bg, fg, 1.1);
      text(x.k, cx + 7, ct + 5, 6.5, fB, 'ink2');
      text(fit(x.v, 11, fB, tw - 14), cx + 7, ct + 14, 11, fB, fg);
      text(fit(x.d, 6.8, fR, tw - 14), cx + 7, ct + 28, 6.8, fR, 'ink2');
    });
    t += 2 * th + 5 + 9;

    // ---------- timeline ----------
    const TL = D.tl;
    const lx = M + 9 + 60, lw = CW - 18 - 60;              // lane x / width
    const span = +TL.t1 - +TL.t0;
    const X = d => lx + Math.max(0, Math.min(1, (+d - +TL.t0) / span)) * lw;
    const apRows = TL.airports.slice(0, lim.ap);
    const laneH = { fir: 20, fc: 10, sig: 10, ap: Math.max(10, apRows.length * 8.5) };
    const cardH = 9 + 9 + 11 + laneH.fir + laneH.fc + laneH.sig + laneH.ap + 4 * 4 + 14;
    rect(M, t, CW, cardH, null, 'card', 1);
    let ct = t + 7;
    text('FLIGHT TIMELINE (UTC)', M + 9, ct, 7, fB, 'grey');
    rtext('FIR / MOCA  ·  FC VALID  ·  SIGWX  ·  AIRPORT WX WINDOWS', M + CW - 9, ct, 7, fB, 'grey');
    ct += 12;
    for (const k of TL.ticks) { const x = X(k.d); text(k.l, x - width(k.l, 7, fC) / 2, ct, 7, fC, 'ink'); pg.drawLine({ start: { x, y: Y(ct + 9) }, end: { x, y: Y(ct + 11 + laneH.fir + laneH.fc + laneH.sig + laneH.ap + 12) }, thickness: 0.3, color: col('card') }); }
    ct += 11;
    const lane = (name, h) => { text(name, M + 9, ct + h / 2 - 3, 6.8, fB, 'ink2'); rect(lx, ct, lw, h, 'lane'); };
    const bar = (a, b, top, h, fill, lbl, lc, font = fB, size = 6) => {
      const x0 = X(a), x1 = X(b); if (x1 - x0 < 0.5) return;
      rect(x0, top, x1 - x0, h, fill); pg.drawLine({ start: { x: x1, y: Y(top) }, end: { x: x1, y: Y(top + h) }, thickness: 0.8, color: col('white') });
      if (lbl && width(lbl, size, font) + 4 <= x1 - x0) text(lbl, x0 + 2.5, top + (h - size) / 2 + 0.6, size, font, lc);
      return width(lbl || '', size, font) + 4 > x1 - x0;
    };
    // FIR / MOCA
    lane('FIR / MOCA', laneH.fir);
    if (TL.taxi) bar(TL.taxi[0], TL.taxi[1], ct, 12, 'taxi', TL.taxi[2], 'grey');
    let lastSmall = -99;
    TL.firs.forEach((f, i) => {
      const small = bar(f.a, f.b, ct, 12, i % 2 ? 'fir2' : 'fir1', f.l, 'navy');
      if (small) { const xm = (X(f.a) + X(f.b)) / 2, w = width(f.l, 4.8, fB); const x0 = Math.max(xm - w / 2, lastSmall + 1); text(f.l, x0, ct + 13.3, 4.8, fB, 'navy'); lastSmall = x0 + w; }
    });
    for (const m of TL.moca) { const x0 = X(m.a), x1 = Math.max(X(m.b), x0 + 3); rect(x0, ct + laneH.fir - 2.5, x1 - x0, 2.5, 'aBar'); }
    ct += laneH.fir + 4;
    // FC VALID
    lane('FC VALID', laneH.fc);
    for (const sg of TL.fc) bar(sg.a, sg.b, ct, laneH.fc, sg.ok ? 'gBar' : 'r', sg.l, sg.ok ? 'gTxt' : 'white');
    ct += laneH.fc + 4;
    // SIGWX
    lane('SIGWX', laneH.sig);
    for (const sg of TL.sig) bar(sg.a, sg.b, ct, laneH.sig, 'bBar', sg.l, 'b');
    if (!TL.sig.length) text('NO VALID CHART FOUND', lx + 4, ct + 2, 6, fB, 'grey');
    ct += laneH.sig + 4;
    // airport WX windows
    lane('AIRPORT WX', laneH.ap);
    apRows.forEach((w, i) => { const fill = w.tone === 'g' ? 'gBar' : w.tone === 'r' ? 'rBg' : 'aRow'; const lc = w.tone === 'g' ? 'gTxt' : w.tone === 'r' ? 'r' : 'a'; if (w.a) bar(w.a, w.b, ct + i * 8.5 + 0.5, 7.5, fill, w.l, lc, fB, 5.6); else text(`${w.l}: WINDOW NOT FOUND`, lx + 3, ct + i * 8.5 + 1.5, 5.6, fB, 'grey'); });
    ct += laneH.ap + 5;
    text(fit(TL.note, 6.5, fR, CW - 18), M + 9, ct, 6.5, fR, 'grey');
    t += cardH + 10;

    // ---------- alerts + fuel ----------
    const aw = Math.round(CW * 0.58), fx = M + aw + 14, fw = CW - aw - 14;
    label('CRITICAL ALERTS', M, t, 'r'); label('FUEL (KG)', fx, t);
    let at = t + 12;
    for (const a of D.alerts.slice(0, lim.alerts)) {
      const lines = wrap(`${a.h} ${a.t}`, 7.5, fR, aw - 10, 2);
      pg.drawCircle({ x: M + 2.6, y: Y(at + 3.6), size: 2.6, color: col(a.tone === 'r' ? 'r' : a.tone === 'g' ? 'g' : 'a') });
      lines.forEach((ln, k) => {
        if (k === 0 && ln.startsWith(W1(a.h))) { text(a.h, M + 9, at, 7.5, fB); text(ln.slice(W1(a.h).length).trim(), M + 9 + width(a.h, 7.5, fB) + 2.5, at, 7.5, fR); }
        else text(ln, M + 9, at + k * 9.5, 7.5, fR);
      });
      at += lines.length * 9.5 + 3;
    }
    if (!D.alerts.length) { text('NO CRITICAL ALERTS', M + 9, at, 7.5, fB, 'g'); at += 12; }
    let ft = t + 12;
    D.fuel.forEach((f, i) => {
      const bg = f.tone === 'a' ? 'aRow' : f.tone === 'b' ? 'bBg' : i % 2 ? null : 'lane';
      if (bg) rect(fx, ft - 1.5, fw, 11, bg);
      text(fit(f.k, 7.5, fR, fw - 50), fx + 4, ft, 7.5, fR); rtext(f.v, fx + fw - 4, ft, 7.5, fC);
      ft += 11.5;
    });
    if (D.remaining) { text(fit(D.remaining.t, 7.5, fB, fw), fx, ft + 2, 7.5, fB, D.remaining.tone === 'g' ? 'g' : 'r'); ft += 12; }
    t = Math.max(at, ft) + 8;

    // ---------- weather + MEL ----------
    const hw = (CW - 14) / 2, mx = M + hw + 14;
    label('WEATHER vs LIMITS', M, t); label('MEL  ·  TAP TO OPEN', mx, t);
    let wt = t + 12;
    for (const w of D.wx.slice(0, lim.wx)) {
      text(w.i, M, wt, 7, fC); text(fit(w.r, 6.8, fR, 56), M + 32, wt, 6.8, fR, 'grey');
      text(fit(w.k, 6.8, fR, hw - 32 - 58 - 26), M + 92, wt, 6.8, fR);
      rtext(w.s, M + hw, wt, 6.8, fB, w.tone);
      pg.drawLine({ start: { x: M, y: Y(wt + 9) }, end: { x: M + hw, y: Y(wt + 9) }, thickness: 0.5, color: col('line') });
      wt += 11.5;
    }
    let mt = t + 11;
    if (!D.mel.length) { text('NO MEL ITEMS LISTED', mx, mt + 1, 7.5, fB, 'g'); mt += 12; }
    for (const m of D.mel.slice(0, lim.mel)) {
      const btns = m.btns.slice(0, 2);
      const bw = 50, bh = 14, gap = 4, bx0 = mx + hw - btns.length * (bw + gap) + gap;
      text(m.ref, mx, mt + 3.5, 7, fC);
      const tx2 = mx + width(m.ref, 7, fC) + 4;
      text(fit(m.found ? m.desc : m.note || 'NOT FOUND - MANUAL CHECK', 6.6, m.found ? fR : fB, bx0 - tx2 - 4), tx2, mt + 3.6, 6.6, m.found ? fR : fB, m.found ? 'grey' : 'r');
      btns.forEach((b, j) => {
        const bx = bx0 + j * (bw + gap);
        rect(bx, mt, bw, bh, 'bBg', 'b', 1);
        text(fit(b.label, 6.8, fB, bw - 6), bx + 4, mt + 3.8, 6.8, fB, 'b');
        if (!dry) links.push({ page: 0, r: [bx, Y(mt + bh), bx + bw, Y(mt)], key: b.key });
      });
      pg.drawLine({ start: { x: mx, y: Y(mt + bh + 2.5) }, end: { x: mx + hw, y: Y(mt + bh + 2.5) }, thickness: 0.5, color: col('line') });
      mt += bh + 5.5;
    }
    if (D.mel.length > lim.mel) { text(`+${D.mel.length - lim.mel} more on the MEL page`, mx, mt, 6.5, fR, 'grey'); mt += 10; }
    t = Math.max(wt, mt) + 8;

    // ---------- NOTAMs by airport ----------
    label('CRITICAL NOTAMs BY AIRPORT (IN EFFECT)', M, t);
    let nt = t + 12;
    for (const n of D.notams.slice(0, lim.notams)) {
      text(n.a, M, nt, 7, fC); text(fit(n.r, 6.8, fR, 82), M + 32, nt, 6.8, fR, 'grey');
      const lines = wrap(n.t, 6.8, fR, CW - 120, 2);
      lines.forEach((ln, k) => text(ln, M + 118, nt + k * 8.5, 6.8, fR));
      nt += lines.length * 8.5 + 3;
      pg.drawLine({ start: { x: M, y: Y(nt - 1.5) }, end: { x: M + CW, y: Y(nt - 1.5) }, thickness: 0.5, color: col('line') });
    }
    if (!D.notams.length) { text('NO CRITICAL NOTAMs IN EFFECT', M, nt, 7, fB, 'g'); nt += 10; }
    text(fit(D.notamNote, 6.5, fR, CW), M, nt + 1, 6.5, fR, 'grey'); nt += 10;
    return nt;
  };

  // footer, always at the bottom
  const footer = () => {
    pg.drawLine({ start: { x: M, y: 30 }, end: { x: PW - M, y: 30 }, thickness: 0.6, color: col('card') });
    text(fit(D.footL, 6.3, fR, CW - 160), M, PH - 26, 6.3, fR, 'grey');
    rtext(D.footR, PW - M, PH - 26, 6.3, fR, 'grey');
  };

  // fewer rows until it fits above the footer: measure each try without drawing, then draw once
  const tries = [
    { ap: 9, alerts: 7, wx: 9, mel: 6, notams: 6 }, { ap: 8, alerts: 6, wx: 8, mel: 5, notams: 5 },
    { ap: 7, alerts: 5, wx: 7, mel: 5, notams: 4 }, { ap: 6, alerts: 4, wx: 6, mel: 4, notams: 3 },
  ];
  let pick = tries[tries.length - 1], ok = false;
  pg = DRY; dry = true;
  for (const lim of tries) if (draw(lim) <= PH - 36) { pick = lim; ok = true; break; }
  pg = page; dry = false;
  const bottom = draw(pick);
  footer();
  return { ok, bottom };
}
