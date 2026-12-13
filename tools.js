/* Tools section: refuel fuel check, aviation unit converter, China metric levels projected on the ICAO (world) RVSM table,
   in-flight rest planner. Pure client-side; settings kept per browser in localStorage. */

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = {
  get: () => { try { return JSON.parse(localStorage.getItem('ofpTools') || '{}'); } catch (e) { return {}; } },
  set: o => { try { localStorage.setItem('ofpTools', JSON.stringify({ ...store.get(), ...o })); } catch (e) { } },
};
const num = s => { const v = parseFloat(String(s ?? '').trim().replace(',', '.')); return isFinite(v) ? v : NaN; };
// large figures: 12,500 · 12 500 · 12.500 (dot as thousands separator) all read as 12500
const big = s => { let t = String(s ?? '').trim().replace(/[\s,]/g, ''); if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, ''); const v = parseFloat(t); return isFinite(v) ? v : NaN; };
function fmt(v) {
  if (!isFinite(v)) return '–';
  const a = Math.abs(v), d = a >= 10000 ? 0 : a >= 100 ? 1 : a >= 1 ? 3 : 4;
  return v.toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: 0 });
}
const kg = v => isFinite(v) ? Math.round(v).toLocaleString('en-US') : '–';
const sgn = v => (v > 0 ? '+' : v < 0 ? '−' : '±') + Math.abs(Math.round(v)).toLocaleString('en-US');
const pad2 = n => String(n).padStart(2, '0');
const hm = m => { m = ((Math.round(m) % 1440) + 1440) % 1440; return pad2(Math.floor(m / 60)) + ':' + pad2(m % 60); };
const dur = m => `${Math.floor(Math.max(0, m) / 60)}:${pad2(Math.round(Math.max(0, m) % 60))}`;
const offTxt = o => (o >= 0 ? '+' : '-') + pad2(Math.floor(Math.abs(o) / 60)) + ':' + pad2(Math.abs(o) % 60);
const USG = 3.785411784;

/* ---------------- icons ---------------- */
const IC = {
  fuel: '<path d="M5 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16M3 21h14M7 8h6M15 11h2a2 2 0 0 1 2 2v4a1.5 1.5 0 0 0 3 0V9l-3-3"/>',
  conv: '<path d="M4 8h13l-4-4M20 16H7l4 4"/>',
  rvsm: '<circle cx="12" cy="12" r="9"/><path d="M12 3v18M3 12h18M12 3c-3.5 3-3.5 15 0 18M12 3c3.5 3 3.5 15 0 18"/>',
  rest: '<path d="M20 15.5A8.5 8.5 0 0 1 8.5 4 8.5 8.5 0 1 0 20 15.5Z"/><path d="M15 4h4l-4 5h4"/>',
  hot: '<path d="M12 2v20M4.2 7l15.6 10M4.2 17l15.6-10M9 3.5l3 2.5 3-2.5M9 20.5l3-2.5 3 2.5M3 10.5l3.6.8L5.3 14.6M21 13.5l-3.6-.8 1.3-3.3"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
};
const icon = (k, s = 22) => `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[k]}</svg>`;
// [key, name, short name (phone), one-line description]
const TOOLS = [
  ['fuel', 'Fuel check', 'Fuel', 'Refuel vs. gauge'],
  ['conv', 'Unit converter', 'Convert', 'Fuel, mass, speed…'],
  ['rvsm', 'China metric', 'China', 'Metres on FL table'],
  ['rest', 'In-flight rest', 'Rest', 'Rests and wake-ups'],
  ['hot', 'De-icing HOT', 'De-ice', 'Holdover times'],
];

/* ---------------- fuel check ---------------- */
// Full-tank capacity and the allowed difference at full tanks. For less fuel the tolerance scales in proportion:
// tolerance = full-tank tolerance × expected fuel / full-tank capacity.
const AC = {
  '777': { cap: 145549, tol: 1500, d: '773ER · 77W · 777F' },
  '787': { cap: 101451, tol: 1250, d: '787-9' },
};
const FUEL_DEF = { ac: '777', rem: '', up: '', uu: 'L', dens: '0.800', ind: '' };

function fuelHTML(F) {
  const A = AC[F.ac];
  return `<div class="tl-two">
    <div class="tl-card fc-in">
      <div class="tl-seg2 fc-ac" role="radiogroup" aria-label="Aircraft">${Object.entries(AC).map(([k, a]) => `<button type="button" role="radio" aria-checked="${k === F.ac}" data-ac="${k}"${k === F.ac ? ' class="on"' : ''}><b>B${k}</b><small>${a.d}</small></button>`).join('')}</div>
      <p class="tl-hint mono fc-cap">Full tanks ${kg(A.cap)} kg · tolerance ±${kg(A.tol)} kg</p>
      <div class="fx-g">
        <label class="fx"><span>Remaining before refuel</span><span class="fx-in"><input id="frem" type="text" inputmode="decimal" placeholder="0" value="${esc(F.rem)}"><em>kg</em></span></label>
        <div class="fx"><span>Uplift (fuel slip)</span><span class="fx-in"><input id="fup" type="text" inputmode="decimal" placeholder="0" value="${esc(F.up)}" aria-label="Uplift volume">
          <span class="fx-u" role="radiogroup" aria-label="Uplift unit">${[['L', 'L'], ['USG', 'USG']].map(([v, t]) => `<button type="button" role="radio" aria-checked="${F.uu === v}" data-uu="${v}"${F.uu === v ? ' class="on"' : ''}>${t}</button>`).join('')}</span></span></div>
        <label class="fx"><span>Density</span><span class="fx-in"><input id="fden" type="text" inputmode="decimal" value="${esc(F.dens)}"><em>kg/L</em></span></label>
        <label class="fx"><span>Gauge FOB after refuel</span><span class="fx-in"><input id="find" type="text" inputmode="decimal" placeholder="0" value="${esc(F.ind)}"><em>kg</em></span></label>
      </div>
      <div class="fx-chips"><span>Density</span>${['0.780', '0.790', '0.800', '0.810', '0.820'].map(d => `<button type="button" class="tl-chip sm${d === F.dens ? ' on' : ''}" data-d="${d}">${d}</button>`).join('')}</div>
    </div>
    <div id="fout"></div>
  </div>`;
}
function fuelCalc(F) {
  const A = AC[F.ac] || AC['777'], out = $('fout');
  const rem = big(F.rem), vol = big(F.up), d = num(F.dens), ind = big(F.ind);
  const litres = F.uu === 'USG' ? vol * USG : vol, upKg = litres * d, calc = rem + upKg;
  if (!isFinite(calc) || !(d > 0.6 && d < 0.9)) {
    out.innerHTML = `<div class="tl-card tl-wait"><div class="fc-badge wait">ENTER FIGURES</div><p class="fc-sub">Fuel remaining, uplift and density give the expected fuel on board. ${isFinite(d) && !(d > 0.6 && d < 0.9) ? '<b>Density looks wrong (Jet A-1 ≈ 0.775–0.840 kg/L).</b>' : ''}</p>
      <div class="fc-formula mono">EXPECTED = REMAINING (kg) + UPLIFT (${F.uu === 'USG' ? 'USG × 3.785' : 'L'}) × DENSITY</div></div>`;
    return;
  }
  const tol = A.tol * Math.min(calc, A.cap) / A.cap, lo = calc - tol, hi = calc + tol;
  const has = isFinite(ind), diff = has ? ind - calc : NaN, ok = has && Math.abs(diff) <= tol;
  const span = Math.max(tol * 2, has ? Math.abs(diff) * 1.15 : 0), P = v => (50 + v / span * 50).toFixed(2);
  const warns = [];
  if (calc > A.cap + tol) warns.push(`Expected fuel is above the B${F.ac} full-tank capacity (${kg(A.cap)} kg). Check the figures.`);
  if (has && ind > A.cap + A.tol) warns.push(`Gauge figure is above full-tank capacity (${kg(A.cap)} kg).`);
  const status = !has ? `<div class="fc-badge wait">ENTER GAUGE FOB</div>` : ok ? `<div class="fc-badge ok">WITHIN LIMIT</div>` : `<div class="fc-badge no">OUT OF LIMIT</div>`;
  const txt = [`FUEL CHECK B${F.ac}`, `REM ${kg(rem)} KG + UPLIFT ${fmt(vol)} ${F.uu === 'USG' ? 'USG' : 'L'}${F.uu === 'USG' ? ` (${kg(litres)} L)` : ''} X ${d.toFixed(3)} = ${kg(upKg)} KG`,
    `EXPECTED ${kg(calc)} KG  TOL ±${kg(tol)} KG (${kg(lo)}-${kg(hi)})`, has ? `GAUGE ${kg(ind)} KG  DIFF ${sgn(diff)} KG  ${ok ? 'WITHIN LIMIT' : 'OUT OF LIMIT'}` : ''].filter(Boolean).join('\n');
  out.innerHTML = `<div class="tl-card fc-res ${!has ? '' : ok ? 'ok' : 'no'}">
      <div class="fc-top">${status}${has ? `<div class="fc-diff mono">${sgn(diff)}<small> kg</small></div>` : ''}
        <span class="fc-act"><button type="button" id="fcopy" class="ib" aria-label="Copy text" title="Copy text">${icon('copy', 18)}</button><button type="button" id="fclr" class="ib" aria-label="Clear" title="Clear">✕</button></span></div>
      ${has ? `<p class="fc-sub">Gauge ${ok ? 'agrees with the expected figure' : `is ${kg(Math.abs(diff) - tol)} kg outside the tolerance`}</p>` : ''}
      <div class="fc-gauge" aria-hidden="true"><div class="fc-band" style="left:${P(-tol)}%;width:${(P(tol) - P(-tol)).toFixed(2)}%"></div><div class="fc-zero"></div>${has ? `<div class="fc-mark" style="left:${Math.min(99, Math.max(1, P(diff)))}%"></div>` : ''}</div>
      <div class="fc-scale mono"><span>${sgn(-span)}</span><span>0</span><span>${sgn(span)}</span></div>
      <div class="fc-grid">
        <div><small>Uplift</small><b class="mono">${kg(upKg)} kg</b><span class="mono">${F.uu === 'USG' ? `${fmt(vol)} USG = ${kg(litres)} L` : `${kg(litres)} L`} × ${d.toFixed(3)}</span></div>
        <div><small>Expected FOB</small><b class="mono">${kg(calc)} kg</b><span class="mono">${kg(rem)} + ${kg(upKg)}</span></div>
        <div><small>Tolerance</small><b class="mono">±${kg(tol)} kg</b><span class="mono">${kg(A.tol)} × ${kg(Math.min(calc, A.cap))} / ${kg(A.cap)}</span></div>
        <div><small>Acceptable gauge</small><b class="mono">${kg(lo)} – ${kg(hi)}</b><span>kg</span></div>
      </div>
      ${warns.map(w => `<div class="alert warn">${esc(w)}</div>`).join('')}
    </div>`;
  $('fcopy').onclick = () => copy($('fcopy'), txt, true);
  $('fclr').onclick = () => { Object.assign(F, { rem: '', up: '', ind: '' }); store.set({ fuel: F }); renderBody(); };
}
async function copy(btn, txt, short) {
  const t = btn.innerHTML;
  try { await navigator.clipboard.writeText(txt); btn.textContent = short ? '✓' : 'Copied'; } catch (e) { btn.textContent = short ? '!' : 'Could not copy'; }
  setTimeout(() => { btn.innerHTML = t; }, 1600);
}

/* ---------------- unit converter ---------------- */
const LIN = {
  mass: { base: 'kg', u: { kg: 1, lb: 0.45359237, t: 1000, klb: 453.59237 } },
  length: { base: 'm', u: { m: 1, ft: 0.3048, km: 1000, NM: 1852, SM: 1609.344, in: 0.0254, cm: 0.01 } },
  volume: { base: 'L', u: { L: 1, USG: USG, IG: 4.54609, 'm³': 1000, qt: 0.946352946 } },
  speed: { base: 'm/s', u: { kt: 1852 / 3600, 'km/h': 1 / 3.6, 'm/s': 1, mph: 0.44704, 'ft/min': 0.00508 } },
  pressure: { base: 'Pa', u: { hPa: 100, inHg: 3386.389, mmHg: 133.322387, kPa: 1000, psi: 6894.757 } },
};
const CATS = [['fuel', 'Fuel kg↔L'], ['mass', 'Mass'], ['length', 'Length'], ['volume', 'Volume'], ['speed', 'Speed'], ['pressure', 'Pressure'], ['temp', 'Temp'], ['time', 'Time'], ['mach', 'Mach/TAS']];
const FUEL_U = { kg: { m: 1 }, lb: { m: 0.45359237 }, t: { m: 1000 }, L: { v: 1 }, USG: { v: USG }, IG: { v: 4.54609 } };

function convHTML(st) {
  const cat = st.cat || 'fuel';
  const chips = CATS.map(([k, t]) => `<button type="button" class="tl-chip${k === cat ? ' on' : ''}" data-cat="${k}">${esc(t)}</button>`).join('');
  const unitSel = (list, u) => `<select id="cu" aria-label="Unit">${list.map(k => `<option${k === u ? ' selected' : ''}>${esc(k)}</option>`).join('')}</select>`;
  let body = '';
  if (LIN[cat]) {
    const C = LIN[cat];
    body = `<div class="tl-big tl-unit"><input id="cv" type="text" inputmode="decimal" value="${esc(st['v_' + cat] ?? '1')}" aria-label="Value">${unitSel(Object.keys(C.u), st['u_' + cat] || Object.keys(C.u)[0])}</div>`;
  } else if (cat === 'fuel') {
    body = `<div class="tl-big tl-unit"><input id="cv" type="text" inputmode="decimal" value="${esc(st.v_fuel ?? '10000')}" aria-label="Quantity">${unitSel(Object.keys(FUEL_U), st.u_fuel || 'kg')}</div>
      <div class="cv-d"><label class="fx"><span>Density</span><span class="fx-in"><input id="cd" type="text" inputmode="decimal" value="${esc(st.dens ?? '0.800')}"><em>kg/L</em></span></label>
      <div class="fx-chips">${['0.780', '0.790', '0.800', '0.810', '0.820'].map(d => `<button type="button" class="tl-chip sm" data-d="${d}">${d}</button>`).join('')}</div></div>`;
  } else if (cat === 'temp') {
    body = `<div class="tl-big tl-unit"><input id="cv" type="text" inputmode="decimal" value="${esc(st.v_temp ?? '-56.5')}" aria-label="Temperature">${unitSel(['°C', '°F', 'K'], st.u_temp || '°C')}</div>`;
  } else if (cat === 'time') {
    body = `<div class="tl-big tl-unit"><input id="cv" type="text" value="${esc(st.v_time ?? '11:04')}" aria-label="Duration"><em>hh:mm or 11.07</em></div>`;
  } else if (cat === 'mach') {
    body = `<div class="tl-row"><label class="tl-lab">OAT / SAT (°C)<input id="ct" type="text" inputmode="decimal" value="${esc(st.oat ?? '-50')}"></label>
      <label class="tl-lab">FL (for ISA deviation, optional)<input id="cf" type="text" inputmode="numeric" value="${esc(st.fl ?? '360')}"></label></div>
      <div class="tl-big tl-unit"><input id="cv" type="text" inputmode="decimal" value="${esc(st.v_mach ?? '0.84')}" aria-label="Value">${unitSel(['Mach', 'TAS kt'], st.u_mach || 'Mach')}</div>`;
  }
  return `<div class="tl-card cv-card"><div class="tl-chips cv-cats">${chips}</div>${body}</div><div class="tl-out" id="co"></div>`;
}
function convCalc(st) {
  const cat = st.cat || 'fuel', out = [];
  const v = num(String($('cv')?.value || '').replace(/[\s](?=\d{3})/g, '')), u = $('cu')?.value;
  if (LIN[cat]) {
    const C = LIN[cat], base = v * C.u[u];
    for (const k of Object.keys(C.u)) if (k !== u) out.push([fmt(base / C.u[k]), k]);
    st['v_' + cat] = $('cv').value; st['u_' + cat] = u;
  } else if (cat === 'fuel') {
    const d = num($('cd').value);
    const m = FUEL_U[u].m ? v * FUEL_U[u].m : v * FUEL_U[u].v * d;
    for (const k of Object.keys(FUEL_U)) if (k !== u) out.push([fmt(FUEL_U[k].m ? m / FUEL_U[k].m : m / d / FUEL_U[k].v), k]);
    out.push([fmt(d * 8.345404), 'lb/USG']);
    st.v_fuel = $('cv').value; st.u_fuel = u; st.dens = $('cd').value;
  } else if (cat === 'temp') {
    const c = u === '°C' ? v : u === '°F' ? (v - 32) * 5 / 9 : v - 273.15;
    for (const [k, x] of [['°C', c], ['°F', c * 9 / 5 + 32], ['K', c + 273.15]]) if (k !== u) out.push([fmt(x), k]);
    st.v_temp = $('cv').value; st.u_temp = u;
  } else if (cat === 'time') {
    const s = $('cv').value.trim(); let m;
    const mm = s.match(/^(\d{1,3})[:.h ](\d{2})$/); if (mm && s.includes(':')) m = +mm[1] * 60 + +mm[2]; else m = num(s) * 60;
    out.push([isFinite(m) ? dur(m) : '–', 'hh:mm'], [fmt(m / 60), 'hours (decimal)'], [fmt(m), 'minutes']);
    st.v_time = s;
  } else if (cat === 'mach') {
    const oat = num($('ct').value), fl = num($('cf').value), a = 38.967854 * Math.sqrt(oat + 273.15);   // speed of sound, kt
    if (u === 'Mach') out.push([fmt(v * a), 'TAS kt'], [fmt(v * a * 1.852), 'TAS km/h']); else out.push([fmt(v / a), 'Mach'], [fmt(v * 1.852), 'TAS km/h']);
    out.push([fmt(a), 'speed of sound kt']);
    if (isFinite(fl)) { const isa = fl * 100 <= 36089 ? 15 - 1.9812 * fl / 10 : -56.5; out.push([fmt(isa), 'ISA °C @FL' + fl], [(oat - isa >= 0 ? '+' : '') + fmt(oat - isa), 'ISA deviation']); }
    st.oat = $('ct').value; st.fl = $('cf').value; st.v_mach = $('cv').value; st.u_mach = u;
  }
  $('co').innerHTML = out.map(([x, k]) => `<div class="tl-res"><b class="mono">${esc(x)}</b><span>${esc(k)}</span></div>`).join('');
  store.set({ conv: st });
}

/* ---------------- China metric levels on the world (ICAO) RVSM table ---------------- */
// Source: Jeppesen (China ATC data and rules, Russia / China FL transition).
// [metres, flight level flown in feet, RVSM]
const CN_EAST = [[12500, 411, 1], [11900, 391, 1], [11300, 371, 1], [10700, 351, 1], [10100, 331, 1], [9500, 311, 1], [8900, 291, 1],
  [8100, 266], [7500, 246], [6900, 226], [6300, 207], [5700, 187], [5100, 167], [4500, 148], [3900, 128], [3300, 108], [2700, 89], [2100, 69], [1500, 49], [900, 30]];
const CN_WEST = [[13100, 430], [12200, 401, 1], [11600, 381, 1], [11000, 361, 1], [10400, 341, 1], [9800, 321, 1], [9200, 301, 1],
  [8400, 276], [7800, 256], [7200, 236], [6600, 217], [6000, 197], [5400, 177], [4800, 157], [4200, 138], [3600, 118], [3000, 98], [2400, 79], [1800, 59], [1200, 39], [600, 20]];
const flTxt = f => 'FL' + String(f).padStart(3, '0');
// ICAO semicircular cruising levels (Annex 2 App 3): east = 000–179°, west = 180–359°
function icaoLevels(east) {
  const L = [];
  for (let f = east ? 10 : 20; f <= 280; f += 20) L.push(f);
  for (let f = east ? 290 : 300; f <= 410; f += 20) L.push(f);
  for (let f = east ? 450 : 430; f <= 610; f += 40) L.push(f);
  return L;
}
const ICAO_E = icaoLevels(true), ICAO_W = icaoLevels(false);
const nearest = (L, f) => L.reduce((b, x) => Math.abs(x - f) < Math.abs(b - f) ? x : b);
const CN_ALL = [...CN_EAST.map(([m, f, r]) => ({ m, f, r: !!r, e: true })), ...CN_WEST.map(([m, f, r]) => ({ m, f, r: !!r, e: false }))]
  .map(x => ({ ...x, icao: nearest(x.e ? ICAO_E : ICAO_W, x.f) })).sort((a, b) => b.m - a.m);

function globeSVG() {
  // a globe seen from above the pole: the right half is the eastbound semicircle, the left half westbound
  return `<svg class="cn-globe" viewBox="-122 -124 244 252" aria-hidden="true">
    <path d="M0-96A96 96 0 0 1 0 96Z" fill="var(--cn-e-bg)"/><path d="M0-96A96 96 0 0 0 0 96Z" fill="var(--cn-w-bg)"/>
    <g fill="none" stroke="currentColor" stroke-width="1.2" opacity=".35"><circle r="72"/><circle r="48"/><circle r="24"/>
      ${[0, 30, 60, 90, 120, 150].map(a => `<line x1="${(96 * Math.cos(a * Math.PI / 180)).toFixed(1)}" y1="${(96 * Math.sin(a * Math.PI / 180)).toFixed(1)}" x2="${(-96 * Math.cos(a * Math.PI / 180)).toFixed(1)}" y2="${(-96 * Math.sin(a * Math.PI / 180)).toFixed(1)}"/>`).join('')}</g>
    <circle r="96" fill="none" stroke="currentColor" stroke-width="2.5"/>
    <line x1="0" y1="-106" x2="0" y2="106" stroke="currentColor" stroke-width="2.5" stroke-dasharray="5 4"/>
    <path d="M30 -30 l26 0 l-8 -7 M56 -30 l-8 7" fill="none" stroke="var(--cn-e)" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M-30 30 l-26 0 l8 -7 M-56 30 l8 7" fill="none" stroke="var(--cn-w)" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
    <text x="0" y="-100" text-anchor="middle" font-size="13" font-weight="800" fill="currentColor" dy="-2">000°</text>
    <text x="0" y="118" text-anchor="middle" font-size="13" font-weight="800" fill="currentColor">180°</text>
    <text x="48" y="12" text-anchor="middle" font-size="15" font-weight="800" fill="var(--cn-e)">EAST</text>
    <text x="-48" y="-8" text-anchor="middle" font-size="15" font-weight="800" fill="var(--cn-w)">WEST</text></svg>`;
}
function rvsmHTML(st) {
  const band = st.cnBand || 'rvsm';
  const sel = CN_ALL.filter(x => band === 'all' || (band === 'rvsm' ? x.m >= 8400 && x.m <= 13100 : x.m >= 6900));
  const side = (x, on) => on ? `<td class="cn-m mono"><b>${x.m.toLocaleString('en-US')}</b><span class="cn-u"> m</span></td><td class="cn-f mono"><b>${flTxt(x.f)}</b><small>${x.f === x.icao ? '= ICAO' : ((x.f - x.icao) > 0 ? '+' : '−') + Math.abs(x.f - x.icao) * 100 + ' ft'}</small></td>` : '<td class="cn-m"></td><td class="cn-f"></td>';
  const rows = sel.map(x => `<tr data-k="${x.m}" class="${x.r ? 'rv' : ''} ${x.e ? 'e' : 'w'}">${side(x, !x.e)}<td class="cn-icao mono"><span>${flTxt(x.icao)}</span></td>${side(x, x.e)}</tr>`).join('');
  const legend = `<ul class="cn-leg"><li><span class="cn-sw e"></span>East 000°–179° · odd</li><li><span class="cn-sw w"></span>West 180°–359° · even</li><li><span class="cn-sw r"></span>RVSM 8 900–12 500 m</li></ul>`;
  return `<div class="cn-top">
      <div class="tl-card cn-key">${globeSVG()}<div><p class="cn-read"><b>Read across:</b> the centre column is the ICAO (world) level; the China metric level and the FL flown sit on the side of its semicircle.</p>${legend}</div></div>
      <div class="tl-card cn-q"><label class="fx"><span>Find: m, FL or ft</span><span class="fx-in"><input id="cnq" type="text" inputmode="numeric" value="${esc(st.cnq ?? '10100')}"></span></label><div id="cnr" class="cn-r"></div>
        <details class="cn-notes"><summary>Notes &amp; source</summary><ul class="tl-notes">
        <li>ATC assigns the level in <b>metres</b>; fly the FL in <b>feet</b> shown (in the RVSM band use the feet altimeter).</li>
        <li>Inside RVSM (8 900–12 500 m) China levels are the ICAO levels plus 100 ft, so the semicircle rule matches the world table one to one. Below 8 900 m the 600 m steps drift from ICAO by up to a few hundred feet — the difference is shown under each FL.</li>
        <li>Because of rounding the avionics metre display never matches the cleared metres exactly; the difference never exceeds 30 m.</li>
        <li>The same metric FLAS applies in Mongolia (Ulaanbaatar FIR). North Korea (Pyongyang FIR) uses RVSM in feet.</li>
        <li>Source: Jeppesen (China ATC data and rules, Russia / China FL transition). Use Jeppesen for border transition tables.</li></ul></details></div>
    </div>
    <div class="cn-bar"><div class="tl-seg2 cn-band" role="radiogroup">${[['rvsm', 'RVSM band'], ['high', 'From 6 900 m'], ['all', 'All']].map(([k, t]) => `<button type="button" role="radio" aria-checked="${k === band}" data-band="${k}"${k === band ? ' class="on"' : ''}><b>${t}</b></button>`).join('')}</div>${legend}</div>
    <div class="tl-card cn-wrap" id="cnWrap"><table class="cn-tbl"><thead>
      <tr><th colspan="2" class="w">◀ WEST<span class="cn-deg"> 180°–359°</span></th><th class="cn-icao">ICAO</th><th colspan="2" class="e">EAST<span class="cn-deg"> 000°–179°</span> ▶</th></tr>
      <tr><th>ATC metres</th><th>FL flown</th><th class="cn-icao">FL</th><th>ATC metres</th><th>FL flown</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}
function rvsmCalc(st) {
  const q = ($('cnq').value || '').toUpperCase().replace(/[\s,]/g, '');
  let hit = null; const n = parseFloat(q.replace(/^FL/, ''));
  if (isFinite(n)) {
    if (/^FL/.test(q) || n < 1000) hit = CN_ALL.reduce((b, x) => Math.abs(x.f - n) < Math.abs(b.f - n) ? x : b);
    else if (CN_ALL.some(x => x.m === n)) hit = CN_ALL.find(x => x.m === n);
    else hit = CN_ALL.reduce((b, x) => Math.abs(x.f * 100 - n) < Math.abs(b.f * 100 - n) ? x : b);
  }
  $('cnr').innerHTML = hit ? `<div class="${hit.e ? 'e' : 'w'}"><b class="mono">${hit.m.toLocaleString('en-US')} m</b><span>→</span><b class="mono cn-pill">${flTxt(hit.f)}</b><small>${(hit.f * 100).toLocaleString('en-US')} ft · ${hit.e ? 'EAST' : 'WEST'} · ${hit.r ? 'RVSM' : 'non-RVSM'} · ICAO ${flTxt(hit.icao)}</small></div>` : '<small>No match</small>';
  document.querySelectorAll('.cn-tbl tr[data-k]').forEach(r => r.classList.toggle('hit', !!hit && +r.dataset.k === hit.m));
  const hr = document.querySelector('.cn-tbl tr.hit'), w = $('cnWrap');
  if (hr && w && st._scroll !== false) w.scrollTop = hr.offsetTop - w.clientHeight / 2 + hr.offsetHeight / 2;
  st.cnq = $('cnq').value; store.set({ conv: st });
}

/* ---------------- in-flight rest planner ---------------- */
// Rest time from start to end, split into N back-to-back rests: equal split, or each rest rounded to the nearest
// 5 min (the last rest takes what is left so it still ends at the end time). Wake-up call = rest end − N min.
const REST_DEF = { start: '22:25', end: '08:25', n: 3, wake: 10, mode: 'eq' };
const tmIn = s => { const m = String(s).trim().match(/^(\d{1,2})[:.]?(\d{2})$/); return m && +m[1] < 24 && +m[2] < 60 ? +m[1] * 60 + +m[2] : NaN; };
let restTimer = null;
function restHTML(R) {
  const seg = (name, cur, opts) => `<div class="tl-seg2" role="radiogroup">${opts.map(([v, t, s]) => `<button type="button" role="radio" aria-checked="${String(v) === String(cur)}" data-${name}="${v}"${String(v) === String(cur) ? ' class="on"' : ''}><b>${t}</b>${s ? `<small>${s}</small>` : ''}</button>`).join('')}</div>`;
  const field = (id, lab, v, unit, ic) => `<label class="fx"><span><i class="rs-ic">${ic}</i>${lab}</span><span class="fx-in"><input id="${id}" type="text" inputmode="numeric" value="${esc(v)}"><em>${unit}</em></span></label>`;
  const clock = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';
  const bell = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4"/></svg>';
  return `<div class="tl-two">
    <div class="tl-card rs-in">
      <div class="fx-g">
        ${field('rst', 'Start', R.start, 'UTC', clock)}
        ${field('ren', 'End', R.end, 'UTC', clock)}
        <div class="fx"><span>Number of rests</span>${seg('n', R.n, [[2, '2'], [3, '3'], [4, '4'], [6, '6']])}</div>
        ${field('rwk', 'Wake-up call', R.wake, 'min before', bell)}
      </div>
      ${seg('mode', R.mode, [['eq', 'Equal rest', 'exact split'], ['r5', 'Nearest 5 min', 'rounded times']])}
    </div>
    <div id="rout"></div>
  </div>`;
}
function restCalc(R) {
  clearInterval(restTimer);
  const out = $('rout');
  const s = tmIn(R.start); let e = tmIn(R.end);
  if (!isFinite(s) || !isFinite(e)) { out.innerHTML = '<div class="tl-card"><div class="fc-badge wait">ENTER START AND END</div><p class="sub" style="margin-top:12px">Times in UTC as hh:mm, e.g. 22:25.</p></div>'; return; }
  if (e <= s) e += 1440;
  const n = +R.n || 3, wk = Math.max(0, Math.round(big(R.wake) || 0)), total = e - s;
  if (total < n * 15) { out.innerHTML = `<div class="tl-card"><div class="alert warn">Too short: ${dur(total)} for ${n} rests.</div></div>`; return; }
  const rows = [];
  if (R.mode === 'r5') {
    const per = Math.round(total / n / 5) * 5;
    for (let k = 0; k < n; k++) rows.push({ a: s + k * per, b: k === n - 1 ? e : s + (k + 1) * per });
  } else for (let k = 0; k < n; k++) rows.push({ a: s + Math.round(k * total / n), b: s + Math.round((k + 1) * total / n) });
  rows.forEach(r => { r.w = r.b - Math.min(wk, r.b - r.a); });
  const pal = ['#0b5cad', '#b0177e', '#1d7a3e', '#a35c00', '#5b3fb5', '#00838f'];
  const X = m => ((m - s) / total * 100).toFixed(2);
  const bar = rows.map((r, i) => `<div class="tl-sg" style="left:${X(r.a)}%;width:${(X(r.b) - X(r.a)).toFixed(2)}%;background:${pal[i % pal.length]}">${i + 1}</div><div class="rs-wk" style="left:${X(r.w)}%" title="Wake-up ${hm(r.w)}Z"></div>`).join('');
  const txt = [`IN-FLIGHT REST ${hm(s)}-${hm(e)}Z (${dur(total)}) ${n} RESTS, ${R.mode === 'r5' ? 'NEAREST 5 MIN' : 'EQUAL'}, WAKE-UP ${wk} MIN BEFORE`,
    ...rows.map((r, i) => `${i + 1}. ${hm(r.a)}-${hm(r.b)}Z  WAKE-UP ${hm(r.w)}Z  REST ${dur(r.b - r.a)}`)].join('\n');
  out.innerHTML = `<div class="tl-card rs-out">
      <div class="rs-top"><div id="rnow"></div><button type="button" id="rcopy" class="ib" aria-label="Copy text" title="Copy text">${icon('copy', 18)}</button></div>
      <div class="tl-track">${bar}<div class="rs-now" id="rnowbar"></div></div>
      <div class="fc-scale mono" style="margin-top:4px"><span>${hm(s)}Z</span><span>${dur(total)} total</span><span>${hm(e)}Z</span></div>
      <div class="rs-head"><span></span><span>Start</span><span>End</span><span>Wake-up</span><span>Rest</span></div>
      <div class="rs-list">${rows.map((r, i) => `<div class="rs-item" data-i="${i}"><span class="rs-n" style="background:${pal[i % pal.length]}">${i + 1}</span>
        <b class="mono">${hm(r.a)}</b><b class="mono">${hm(r.b)}</b><b class="mono rs-w">${hm(r.w)}</b><b class="mono rs-d">${dur(r.b - r.a)}</b></div>`).join('')}</div>
    </div>`;
  $('rcopy').onclick = () => copy($('rcopy'), txt, true);
  // live: which rest is on now (UTC clock) and the time to its wake-up call
  const tick = () => {
    const box = $('rnow'); if (!box) { clearInterval(restTimer); return; }
    const d = new Date(); let t = d.getUTCHours() * 60 + d.getUTCMinutes() + d.getUTCSeconds() / 60;
    if (t < s && t + 1440 <= e) t += 1440;
    const i = rows.findIndex(r => t >= r.a && t < r.b);
    document.querySelectorAll('.rs-item').forEach(x => x.classList.toggle('on', +x.dataset.i === i));
    const nb = $('rnowbar'); nb.style.display = t >= s && t <= e ? 'block' : 'none'; nb.style.left = X(t) + '%';
    const mm = v => { v = Math.max(0, Math.ceil(v)); return `${Math.floor(v / 60)}:${pad2(v % 60)}`; };
    if (i < 0) { box.innerHTML = t < s ? `<div class="rs-live"><b class="mono">${mm(s - t)}</b><span><small>Now ${hm(t)}Z</small>until rest 1 starts</span></div>` : `<div class="rs-live"><b class="mono">—</b><span><small>Now ${hm(t)}Z</small>outside the rest time</span></div>`; return; }
    const r = rows[i], toW = r.w - t;
    box.innerHTML = `<div class="rs-live on"><b class="mono">${toW > 0 ? mm(toW) : 'WAKE UP'}</b><span><small>Now ${hm(t)}Z · rest ${i + 1} of ${n}</small>${toW > 0 ? `to wake-up call ${hm(r.w)}Z` : `rest ends ${hm(r.b)}Z`}</span></div>`;
  };
  tick(); restTimer = setInterval(tick, 15000);
}

/* ---------------- styles ---------------- */
let css = false;
function addCss() {
  if (css) return; css = true;
  const s = document.createElement('style');
  s.textContent = `
:root{--red:light-dark(#c62828,#ff6b6b);--redbg:light-dark(#fdecea,#3a1515);--cn-e:light-dark(#0b5cad,#74b3ff);--cn-e-bg:light-dark(#e3eefb,#132a44);--cn-w:light-dark(#a35c00,#ffb44d);--cn-w-bg:light-dark(#fff0db,#33240d)}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
body:has(#v-tools:not(.hidden)) main{padding-top:12px;padding-bottom:8px}
body:has(#v-tools:not(.hidden)) body>footer,body:has(#v-tools:not(.hidden))>footer{display:none}
.tl-shell{display:flex;flex-direction:column;gap:12px}
.tl-nav{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:8px}
.tl-nav a{display:flex;gap:10px;align-items:center;padding:8px 10px;border-radius:14px;border:1.5px solid var(--soft);background:var(--card);color:var(--ink);text-decoration:none;min-width:0;transition:border-color .15s}
.tl-nav a:hover{border-color:var(--blue)}
.tl-nav a .ic{flex:0 0 38px;height:38px;border-radius:11px;display:grid;place-items:center;background:var(--bluebg);color:var(--blue)}
.tl-nav .tx{min-width:0}.tl-nav a b{display:block;font-size:15px;line-height:1.2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.tl-nav a small{display:block;font-size:12px;color:var(--mute);line-height:1.25;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tl-nav .sh{display:none}
.tl-nav a[aria-current=page]{background:var(--navy);border-color:var(--navy);color:#fff}.tl-nav a[aria-current=page] small{color:#a9bfd9}.tl-nav a[aria-current=page] .ic{background:rgba(255,255,255,.14);color:#fff}
@media(max-width:1000px){.tl-nav a small{display:none}}
@media(max-width:700px){.tl-nav{gap:5px}.tl-nav a{flex-direction:column;gap:3px;padding:7px 2px 6px;text-align:center;border-radius:12px}.tl-nav a .ic{flex:0 0 30px;width:30px;height:30px;border-radius:9px}.tl-nav a .ic svg{width:19px;height:19px}.tl-nav a b{font-size:12px}.tl-nav .lg{display:none}.tl-nav .sh{display:inline}}
.tl-card{background:var(--card);border:1.5px solid var(--soft);border-radius:18px;padding:14px 16px}
.tl-two{display:grid;gap:12px}@media(min-width:900px){.tl-two{grid-template-columns:minmax(0,1fr) minmax(0,1fr);align-items:start}}
.tl-step{display:flex;align-items:center;gap:10px;font-weight:700;font-size:15px;margin:16px 0 8px}.tl-step:first-child{margin-top:0}.tl-step span{width:24px;height:24px;border-radius:50%;background:var(--navy);color:#fff;font-size:13px;display:grid;place-items:center}
.tl-row{display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end;margin-bottom:10px}
.tl-big{display:flex;align-items:center;border:1.5px solid var(--line);border-radius:14px;background:var(--paper);padding:0 6px 0 14px;min-height:60px;margin-bottom:10px}
.tl-big:focus-within{outline:3px solid var(--blue);outline-offset:1px}
.tl-big input{flex:1;min-width:0;border:0;background:transparent;color:var(--ink);font:600 26px ui-monospace,"SF Mono",Menlo,monospace;outline:none;padding:8px 0}
.tl-big em{font-style:normal;font-weight:700;color:var(--mute);padding:0 10px;font-size:15px}
.tl-big select{border:0;background:var(--card);font-weight:700;font-size:17px;min-height:46px;border-radius:10px;padding:0 10px}
.tl-row .tl-big{margin-bottom:0}
.tl-seg2{display:flex;gap:4px;padding:4px;background:var(--paper);border:1.5px solid var(--soft);border-radius:14px;margin-bottom:8px}
.tl-seg2 button{flex:1;border:0;min-height:48px;border-radius:10px;background:transparent;flex-direction:column;gap:2px;padding:6px 12px}
.tl-seg2 button small{font-weight:500;font-size:12px;color:var(--mute)}
.tl-seg2 button.on{background:var(--card);box-shadow:0 1px 0 var(--line),0 0 0 1.5px var(--navy) inset}
.tl-chips{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:14px}.tl-chip{min-height:40px;padding:0 13px;font-size:15px;border-radius:999px;border:1.5px solid var(--soft)}.tl-chip.on{background:var(--navy);border-color:var(--navy);color:#fff}.tl-chip.sm{min-height:36px;font-size:14px;padding:0 11px}
.tl-lab{display:flex;flex-direction:column;gap:4px;font-size:13px;font-weight:600;color:var(--mute);flex:1 1 150px}.tl-lab input,.tl-lab select{font-size:18px;min-height:48px;width:100%;font-family:ui-monospace,Menlo,monospace;border-radius:12px;border:1.5px solid var(--soft);background:var(--paper);color:var(--ink);padding:0 12px}
.tl-quick{display:flex;gap:6px;flex-wrap:wrap}
.tl-hint{color:var(--mute);font-size:14px;margin:0 0 6px}
.tl-out{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:10px;margin-top:14px}.tl-res{background:var(--card);border:1.5px solid var(--soft);border-radius:14px;padding:12px 14px;display:flex;flex-direction:column}.tl-res b{font-size:24px;line-height:1.15}.tl-res span{color:var(--mute);font-size:14px;font-weight:600}
.tl-res.cn-e{background:var(--cn-e-bg)}.tl-res.cn-e b{color:var(--cn-e)}.tl-res.cn-w{background:var(--cn-w-bg)}.tl-res.cn-w b{color:var(--cn-w)}
/* fuel check */
.fc-res{border-width:2px}.fc-res.ok{border-color:var(--ok)}.fc-res.no{border-color:var(--red)}
.fc-badge{display:inline-flex;align-items:center;gap:8px;font:800 20px/1 -apple-system,system-ui,sans-serif;letter-spacing:.04em;padding:12px 16px;border-radius:12px}
.fc-badge.ok{background:var(--ok);color:light-dark(#fff,#06210f)}.fc-badge.no{background:var(--red);color:light-dark(#fff,#2a0606)}.fc-badge.wait{background:var(--soft);color:var(--mute);font-size:16px}
.fc-badge.ok::before{content:"✓"}.fc-badge.no::before{content:"✕"}
.fc-diff{font-size:44px;font-weight:800;margin:14px 0 0;line-height:1}.fc-res.ok .fc-diff{color:var(--ok)}.fc-res.no .fc-diff{color:var(--red)}.fc-diff small{font-size:18px;color:var(--mute)}
.fc-sub{margin:4px 0 0;color:var(--mute);font-size:15px}
.fc-gauge{position:relative;height:22px;border-radius:11px;background:var(--redbg);margin:18px 0 4px;overflow:hidden}
.fc-band{position:absolute;top:0;bottom:0;background:var(--okbg);border-left:2px solid var(--ok);border-right:2px solid var(--ok)}
.fc-zero{position:absolute;top:0;bottom:0;left:50%;width:1.5px;background:var(--mute)}
.fc-mark{position:absolute;top:-1px;bottom:-1px;width:8px;margin-left:-4px;border-radius:4px;background:var(--ink);box-shadow:0 0 0 2px var(--card)}
.fc-scale{display:flex;justify-content:space-between;font-size:12px;color:var(--mute);margin-bottom:14px}
.fc-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px;margin-bottom:8px}
.fc-grid>div{background:var(--paper);border-radius:12px;padding:10px 12px;display:flex;flex-direction:column}.fc-grid small{font-size:12px;font-weight:700;color:var(--mute);text-transform:uppercase;letter-spacing:.04em}.fc-grid b{font-size:20px}.fc-grid span{font-size:12px;color:var(--mute)}
.fc-formula{background:var(--paper);border-radius:12px;padding:12px;font-size:13px;margin-top:10px}
.tl-wait p{margin:12px 0 0}
/* China RVSM */
.cn-key{display:flex;gap:16px;align-items:center}.cn-globe{flex:0 0 150px;width:150px;height:150px;color:var(--ink)}
@media(max-width:600px){.cn-key{flex-direction:column;text-align:center}}
.cn-sw{display:inline-block;width:12px;height:12px;border-radius:3px;vertical-align:-1px}.cn-sw.e{background:var(--cn-e)}.cn-sw.w{background:var(--cn-w)}.cn-sw.r{background:var(--bluebg);border:1.5px solid var(--blue)}
.cn-band{margin:14px 0 10px;max-width:520px}
.cn-leg{list-style:none;margin:0;padding:0;display:grid;gap:4px;font-size:14px;color:var(--mute)}.cn-leg li{display:flex;gap:8px;align-items:center}
@media(max-width:600px){.cn-leg{justify-items:center}.cn-tbl{font-size:13px}.cn-tbl td{padding:5px 3px}.cn-tbl td.cn-icao,.cn-tbl th.cn-icao{width:74px}.cn-tbl td.cn-icao span{font-size:11px;padding:2px 4px}.cn-tbl td.cn-m b{font-size:15px}.cn-tbl td.cn-f b{font-size:14px;padding:3px 5px;border-radius:7px}.cn-tbl td.cn-icao,.cn-tbl th.cn-icao{width:58px}.cn-tbl td{height:54px}.cn-tbl th{font-size:11px;padding:6px 2px}.cn-tbl thead tr:first-child th{font-size:11px}.cn-u{display:none}}
.cn-wrap{padding:0 6px 6px;overflow-x:auto}
.cn-tbl{width:100%;border-collapse:separate;border-spacing:0;font-size:15px;min-width:0}
.cn-tbl th{text-align:center;font-size:12px;font-weight:800;color:var(--mute);padding:8px 6px;border-bottom:1.5px solid var(--line)}
.cn-tbl thead tr:first-child th{font-size:13px;letter-spacing:.04em;border-bottom:0}.cn-tbl th.e{color:var(--cn-e)}.cn-tbl th.w{color:var(--cn-w)}
.cn-tbl td{padding:7px 8px;border-bottom:1px solid var(--soft);text-align:center;vertical-align:middle;height:60px}
.cn-tbl td.cn-f small{display:block;font-size:11px;color:var(--mute);font-weight:600}
.cn-tbl td.cn-icao,.cn-tbl th.cn-icao{width:110px;background:var(--paper)}
.cn-tbl td.cn-icao span{display:inline-block;font-weight:800;font-size:16px;padding:4px 10px;border-radius:8px}
.cn-tbl td.cn-icao span{font-size:14px;font-weight:700;color:var(--mute);border:1.5px solid var(--soft);background:var(--card)}
.cn-tbl td.cn-m b{font-size:22px;font-weight:800;letter-spacing:-.01em}.cn-tbl td.cn-m .cn-u{font-size:13px;font-weight:700;opacity:.75}
.cn-tbl td.cn-f b{display:inline-block;font-size:21px;font-weight:800;padding:4px 10px;border-radius:9px;color:light-dark(#fff,#08121f)}
.cn-tbl tr.e td.cn-f b{background:var(--cn-e)}.cn-tbl tr.w td.cn-f b{background:var(--cn-w)}
.cn-tbl td.cn-f small{margin-top:3px}
@media(max-width:600px){.cn-tbl td{padding:5px 3px;height:54px}.cn-tbl td.cn-icao,.cn-tbl th.cn-icao{width:58px}.cn-tbl td.cn-icao span{font-size:11px;padding:2px 4px}.cn-tbl td.cn-m b{font-size:15px}.cn-tbl td.cn-f b{font-size:14px;padding:3px 5px;border-radius:7px}}
.cn-tbl tr.e .cn-m,.cn-tbl tr.e .cn-f{color:var(--cn-e)}.cn-tbl tr.w .cn-m,.cn-tbl tr.w .cn-f{color:var(--cn-w)}
.cn-tbl tr.e td:nth-child(n+4):not(:empty){background:var(--cn-e-bg)}.cn-tbl tr.w td:nth-child(-n+2):not(:empty){background:var(--cn-w-bg)}
.cn-tbl tr.rv td.cn-icao{box-shadow:inset 3px 0 0 var(--blue),inset -3px 0 0 var(--blue);background:var(--bluebg)}
.cn-tbl tr.hit td{box-shadow:inset 0 3px 0 var(--mag),inset 0 -3px 0 var(--mag)!important}
.tl-notes{margin:0;padding-left:18px;font-size:15px}.tl-notes li{margin:5px 0}
/* rest */
.tl-form{margin-bottom:12px}.tl-sum{display:flex;flex-wrap:wrap;gap:10px 30px;margin-bottom:12px}.tl-sum>div{display:flex;flex-direction:column}.tl-sum small{font-size:12px;font-weight:700;color:var(--mute);text-transform:uppercase;letter-spacing:.04em}.tl-sum b{font-size:24px}
.tl-bar{margin-bottom:12px}.tl-track{position:relative;height:46px;background:var(--soft);border-radius:10px;overflow:hidden}.tl-sg{position:absolute;top:0;bottom:0;color:#fff;font-size:13px;font-weight:700;display:flex;align-items:center;justify-content:center;overflow:hidden;white-space:nowrap;border-right:2px solid var(--card)}.tl-sg.grey{background:var(--mute);opacity:.55}
.tl-ticks{position:relative;height:18px;margin-top:4px;font:600 12px ui-monospace,Menlo,monospace;color:var(--mute)}.tl-ticks span{position:absolute;transform:translateX(-50%)}
.rs-fields{display:grid;gap:10px;margin-top:14px}
.rs-f{display:grid;grid-template-columns:30px 120px minmax(0,1fr);align-items:center;gap:10px}.rs-f .tl-big{margin:0;min-height:54px}.rs-f .tl-big input{font-size:22px}
.rs-ic{color:var(--blue);display:grid;place-items:center}.rs-l{font-weight:700;font-size:15px}
@media(max-width:600px){.rs-f{grid-template-columns:24px 92px minmax(0,1fr)}.rs-f .tl-big em{font-size:12px;padding:0 6px}}
.rs-live{display:grid;gap:2px;padding:14px 16px;border-radius:14px;background:var(--paper);margin-bottom:12px}.rs-live small{font-size:12px;font-weight:700;color:var(--mute);text-transform:uppercase;letter-spacing:.04em}
.rs-live b{font-size:40px;line-height:1.05}.rs-live.on b{color:var(--mag)}.rs-live span{color:var(--mute);font-size:15px}
.rs-prog{height:8px;border-radius:4px;background:var(--soft);overflow:hidden;margin-top:8px}.rs-prog i{display:block;height:100%;background:var(--mag)}
.rs-wk{position:absolute;top:0;bottom:0;width:3px;margin-left:-1.5px;background:repeating-linear-gradient(var(--card) 0 4px,transparent 4px 7px)}
.rs-now{position:absolute;top:-3px;bottom:-3px;width:3px;margin-left:-1.5px;background:var(--ink);border-radius:2px;display:none}
.rs-head,.rs-item{display:grid;grid-template-columns:40px repeat(4,minmax(0,1fr));gap:8px;align-items:center;text-align:center}
.rs-head{margin-top:16px;padding:0 12px 6px;font-size:12px;font-weight:800;color:var(--mute);text-transform:uppercase;letter-spacing:.05em}
.rs-list{display:grid;gap:8px}
.rs-item{background:var(--paper);border:1.5px solid transparent;border-radius:14px;padding:12px}.rs-item b{font-size:19px}.rs-item.on{border-color:var(--mag)}
.rs-w{color:var(--ok)}.rs-d{color:var(--mag)}
.rs-n{width:32px;height:32px;border-radius:50%;color:#fff;font-weight:800;display:grid;place-items:center}
@media(max-width:600px){.rs-item b{font-size:16px}.rs-head,.rs-item{grid-template-columns:30px repeat(4,minmax(0,1fr));gap:4px;padding-inline:8px}.rs-n{width:26px;height:26px;font-size:13px}}
/* compact fields shared by the tools */
.fx-g{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.fx{display:flex;flex-direction:column;gap:4px;min-width:0}
.fx>span:first-child{font-size:13px;font-weight:700;color:var(--mute);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:flex;align-items:center;gap:5px}
.fx-in{display:flex;align-items:center;border:1.5px solid var(--line);border-radius:12px;background:var(--paper);min-height:50px;padding:0 4px 0 12px;min-width:0}
.fx-in:focus-within{outline:3px solid var(--blue);outline-offset:1px}
.fx-in input{flex:1;min-width:0;width:100%;border:0;background:transparent;color:var(--ink);font:600 22px ui-monospace,"SF Mono",Menlo,monospace;outline:none;padding:6px 0}
.fx-in em{font-style:normal;font-weight:700;color:var(--mute);font-size:13px;padding:0 6px;white-space:nowrap}
.fx-u{display:flex;gap:2px;background:var(--card);border-radius:9px;padding:2px}
.fx-u button{min-height:38px;padding:0 9px;border:0;border-radius:7px;background:transparent;font-size:13px;font-weight:700;color:var(--mute)}
.fx-u button.on{background:var(--navy);color:#fff}
.fx .tl-seg2{margin:0;padding:3px;min-height:50px}.fx .tl-seg2 button{min-height:40px;padding:0 4px}
.fx-chips{display:flex;gap:6px;align-items:center;margin-top:10px;flex-wrap:wrap}.fx-chips>span{font-size:12px;font-weight:700;color:var(--mute);margin-right:2px}
.fx-chips .tl-chip.sm{min-height:34px;padding:0 10px;font-size:13px}
.ib{min-height:40px;min-width:40px;padding:0;border-radius:11px;display:inline-grid;place-items:center;font-size:16px;font-weight:700}
.fc-ac{margin-bottom:4px}.fc-ac button{min-height:44px;flex-direction:row;gap:8px}.fc-cap{margin:0 0 10px;font-size:12px}
.fc-top{display:flex;align-items:center;gap:12px}.fc-top .fc-diff{margin:0}.fc-act{margin-left:auto;display:flex;gap:6px}
.fc-res .fc-badge{font-size:17px;padding:9px 12px}.fc-res .fc-diff{font-size:32px}.fc-res .fc-diff small{font-size:15px}
.fc-res .fc-sub{margin:6px 0 0;font-size:14px}.fc-res .fc-gauge{margin:12px 0 4px;height:18px}.fc-res .fc-scale{margin-bottom:10px}
.fc-res .fc-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:0}.fc-res .fc-grid>div{padding:8px 10px}.fc-res .fc-grid b{font-size:17px}
.tl-wait .fc-badge{font-size:15px}.tl-wait .fc-formula{margin-top:10px}
/* converter */
.cv-cats{gap:6px;margin-bottom:12px}.cv-cats .tl-chip{min-height:36px;padding:0 12px;font-size:14px}
.cv-card .tl-big{min-height:54px;margin-bottom:0}.cv-card .tl-big input{font-size:24px}.cv-card .tl-row{margin:10px 0 0}
.cv-d{margin-top:10px}.cv-d .fx{max-width:220px}
.tl-out{grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px;margin-top:12px}.tl-res{padding:9px 12px}.tl-res b{font-size:20px}.tl-res span{font-size:13px}
/* china */
.cn-top{display:grid;gap:12px}@media(min-width:900px){.cn-top{grid-template-columns:minmax(0,1.1fr) minmax(0,1fr)}}
.cn-key{gap:14px}.cn-key .cn-globe{flex:0 0 96px;width:96px;height:96px}.cn-read{margin:0 0 6px;font-size:14px}.cn-key .cn-leg{font-size:13px}
.cn-bar{display:flex;gap:12px;align-items:center;flex-wrap:wrap}.cn-bar .cn-band{margin:0;flex:0 1 420px}.cn-bar .cn-band button{min-height:40px}.cn-bar .cn-leg{display:none}
.cn-r{margin-top:8px;min-height:44px;display:flex;align-items:center}.cn-r>div{display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px}.cn-r b{font-size:20px}.cn-r small{color:var(--mute);font-size:13px;font-weight:600;flex-basis:100%}
.cn-r .e .cn-pill{background:var(--cn-e)}.cn-r .w .cn-pill{background:var(--cn-w)}.cn-pill{color:light-dark(#fff,#08121f);padding:2px 9px;border-radius:8px}
.cn-notes{margin-top:8px;font-size:14px}.cn-notes summary{cursor:pointer;font-weight:700;color:var(--blue);min-height:32px;display:flex;align-items:center}.cn-notes .tl-notes{font-size:14px}
.cn-wrap{overflow:auto;-webkit-overflow-scrolling:touch}.cn-tbl thead{position:sticky;top:0;z-index:3}.cn-tbl thead th{background:var(--card);white-space:nowrap}.cn-tbl thead th.cn-icao{background:var(--paper)}
@media(max-width:899px){.cn-key{display:none}.cn-bar .cn-leg{display:flex;flex-wrap:wrap;gap:4px 12px;font-size:12px}}
@media(max-width:600px){.cn-bar{gap:6px}.cn-bar .cn-band{flex:1 1 100%}.cn-deg{display:none}.cn-q{display:grid;grid-template-columns:118px minmax(0,1fr);gap:0 12px;align-items:end}.cn-q .fx>span:first-child{font-size:12px}.cn-q .cn-r{margin:0}.cn-q .cn-r b{font-size:17px}.cn-q .cn-notes{grid-column:1/-1;margin-top:4px}.cn-notes summary{min-height:28px}}
/* rest */
.rs-in .tl-seg2{margin:10px 0 0}.rs-in .tl-seg2 button{min-height:44px}.rs-ic{color:var(--blue);display:inline-grid}
.rs-top{display:flex;gap:10px;align-items:center;margin-bottom:10px}.rs-top>div{flex:1;min-width:0}
.rs-live{display:flex;align-items:center;gap:12px;padding:8px 12px;border-radius:12px;background:var(--paper);margin:0}.rs-live b{font-size:28px;line-height:1}.rs-live span{font-size:14px;color:var(--mute);line-height:1.25}.rs-live small{display:block;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.04em}
.rs-out .tl-track{height:34px}.rs-out .rs-head{margin-top:10px;padding-bottom:4px}.rs-out .rs-list{gap:6px}.rs-out .rs-item{padding:8px 12px}.rs-out .rs-item b{font-size:18px}
@media(max-width:600px){.fx-in input{font-size:20px}.fx-in{min-height:48px;padding-left:10px}.fx-in em{font-size:12px;padding:0 4px}.fx-u button{padding:0 7px;min-height:36px}.fc-ac small{display:none}.rs-in .tl-seg2 small{display:none}.rs-out .rs-item{padding:7px 8px}.rs-out .rs-item b{font-size:16px}.fc-res .fc-diff{font-size:28px}}
@media(max-width:600px){.fx-chips{flex-wrap:nowrap;gap:5px}.fx-chips>span{display:none}.fx-chips .tl-chip.sm{flex:1;padding:0;min-height:32px;font-size:12.5px}
.fc-res .fc-badge{font-size:14px;padding:8px 10px;white-space:nowrap}.fc-res .fc-diff{font-size:26px;white-space:nowrap}.fc-res .fc-sub{display:none}.fc-res .fc-gauge{margin-top:10px}
.fc-res .fc-grid>div{padding:6px 9px}.fc-res .fc-grid b{font-size:15px}.fc-res .fc-grid span{display:none}.fc-ac button{min-height:38px}.fc-cap{margin-bottom:8px}.fx-g{gap:8px}
.tl-card{padding:12px}.tl-shell{gap:10px}.tl-two{gap:10px}
.cv-cats .tl-chip{min-height:34px;padding:0 10px;font-size:13px}.cv-cats{gap:5px;margin-bottom:10px}.tl-res{padding:7px 10px}.tl-res b{font-size:18px}.tl-out{grid-template-columns:repeat(2,minmax(0,1fr));margin-top:10px}
.rs-live b{font-size:22px}.rs-live{padding:6px 10px}.rs-out .tl-track{height:26px}.rs-out .rs-head{margin-top:6px}.rs-out .rs-item{padding:5px 8px}.rs-out .rs-list{gap:4px}.rs-in .tl-seg2 button{min-height:38px}.fx .tl-seg2{min-height:48px}}
.tl-soon{text-align:center;padding:40px 20px;color:var(--mute)}.tl-soon h3{color:var(--ink);margin:10px 0 4px}`;
  document.head.appendChild(s);
}

/* ---------------- section ---------------- */
let ctx = null;   // { body, tab, st, plans }
function renderBody() {
  const { body, tab, st, plans } = ctx;
  if (tab === 'fuel') {
    const F = { ...FUEL_DEF, ...(st.fuel || {}) }; st.fuel = F;
    body.innerHTML = fuelHTML(F);
    const read = () => { F.rem = $('frem').value; F.up = $('fup').value; F.dens = $('fden').value; F.ind = $('find').value; store.set({ fuel: F }); fuelCalc(F);
      body.querySelectorAll('[data-d]').forEach(b => b.classList.toggle('on', b.dataset.d === F.dens)); };
    body.querySelectorAll('input').forEach(x => x.oninput = read);
    body.querySelectorAll('[data-ac]').forEach(b => b.onclick = () => { F.ac = b.dataset.ac; store.set({ fuel: F }); renderBody(); });
    body.querySelectorAll('[data-uu]').forEach(b => b.onclick = () => { F.uu = b.dataset.uu; store.set({ fuel: F }); renderBody(); });
    body.querySelectorAll('[data-d]').forEach(b => b.onclick = () => { $('fden').value = b.dataset.d; read(); });
    fuelCalc(F);
  } else if (tab === 'conv') {
    const conv = st.conv ||= {};
    body.innerHTML = convHTML(conv);
    body.querySelectorAll('[data-cat]').forEach(b => b.onclick = () => { conv.cat = b.dataset.cat; renderBody(); });
    body.querySelectorAll('[data-d]').forEach(b => b.onclick = () => { $('cd').value = b.dataset.d; convCalc(conv); });
    body.querySelectorAll('input,select').forEach(x => x.oninput = () => convCalc(conv));
    convCalc(conv);
  } else if (tab === 'rvsm') {
    const conv = st.conv ||= {};
    body.innerHTML = rvsmHTML(conv);
    $('cnq').oninput = () => rvsmCalc(conv);
    body.querySelectorAll('[data-band]').forEach(b => b.onclick = () => { conv.cnBand = b.dataset.band; store.set({ conv }); renderBody(); fitTable(); });
    rvsmCalc(conv);
  } else if (tab === 'hot') {
    body.innerHTML = `<div class="tl-card tl-soon">${icon('hot', 40)}<h3>Holdover time tables</h3><p class="fc-sub">De-/anti-icing holdover times will be added here from the de-icing documents (fluid type, OAT and precipitation → HOT).</p></div>`;
  } else {
    const R = { ...REST_DEF, ...(st.rest3 || {}) }; st.rest3 = R;
    body.innerHTML = restHTML(R);
    const read = () => { R.start = $('rst').value; R.end = $('ren').value; R.wake = $('rwk').value; store.set({ rest3: R }); restCalc(R); };
    body.querySelectorAll('input').forEach(x => x.oninput = read);
    body.querySelectorAll('[data-n]').forEach(b => b.onclick = () => { R.n = +b.dataset.n; store.set({ rest3: R }); renderBody(); });
    body.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => { R.mode = b.dataset.mode; store.set({ rest3: R }); renderBody(); });
    restCalc(R);
  }
}

// The China table scrolls inside its card so the page itself fits on one screen.
function fitTable() {
  const w = document.getElementById('cnWrap');
  if (!w || !w.offsetParent) return;
  const h = window.innerHeight - w.getBoundingClientRect().top - window.scrollY - 14;
  w.style.height = Math.max(260, h) + 'px';
  const hr = w.querySelector('tr.hit'); if (hr) w.scrollTop = hr.offsetTop - w.clientHeight / 2 + hr.offsetHeight / 2;
}
addEventListener('resize', () => requestAnimationFrame(fitTable));
export function renderTools(el, sub, plansObj) {
  addCss();
  const st = store.get();
  const plans = Object.values(plansObj || {}).filter(p => p.report?.core?.eta).sort((a, b) => b.created - a.created);
  const legacy = { china: 'rvsm' };
  void plans;
  const tab = TOOLS.some(t => t[0] === (legacy[sub] || sub)) ? (legacy[sub] || sub) : 'fuel';
  const T = TOOLS.find(t => t[0] === tab);
  el.innerHTML = `<div class="tl-shell"><h1 class="sr">Tools</h1>
    <nav class="tl-nav" aria-label="Tools">${TOOLS.map(([k, t, sh, d]) => `<a href="#tools-${k}"${k === tab ? ' aria-current="page"' : ''}><span class="ic">${icon(k)}</span><span class="tx"><b><span class="lg">${t}</span><span class="sh">${sh}</span></b><small>${d}</small></span></a>`).join('')}</nav>
    <div id="tlBody" data-tab="${tab}"></div></div>`;
  ctx = { body: el.querySelector('#tlBody'), tab, st, plans };
  renderBody();
  fitTable();
}
