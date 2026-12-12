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
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
};
const icon = (k, s = 22) => `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[k]}</svg>`;
const TOOLS = [
  ['fuel', 'Fuel check', 'Refuel figure vs. gauge'],
  ['conv', 'Unit converter', 'Fuel, mass, length, speed…'],
  ['rvsm', 'China metric RVSM', 'Metres on the world FL table'],
  ['rest', 'In-flight rest', 'Crew rest periods'],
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
  const seg = (name, cur, opts) => `<div class="tl-seg2" role="radiogroup">${opts.map(([v, t, s]) => `<button type="button" role="radio" aria-checked="${v === cur}" data-${name}="${esc(v)}"${v === cur ? ' class="on"' : ''}><b>${esc(t)}</b>${s ? `<small>${esc(s)}</small>` : ''}</button>`).join('')}</div>`;
  return `<div class="tl-two">
    <div class="tl-card">
      <div class="tl-step"><span>1</span>Aircraft</div>
      ${seg('ac', F.ac, Object.entries(AC).map(([k, a]) => [k, 'B' + k, a.d]))}
      <p class="tl-hint mono">Full tanks ${kg(AC[F.ac].cap)} kg · tolerance ±${kg(AC[F.ac].tol)} kg</p>
      <div class="tl-step"><span>2</span>Fuel remaining before refuel</div>
      <label class="tl-big"><input id="frem" type="text" inputmode="decimal" placeholder="0" value="${esc(F.rem)}" aria-label="Fuel remaining in kg"><em>kg</em></label>
      <div class="tl-step"><span>3</span>Uplift (fuel slip)</div>
      <div class="tl-row"><label class="tl-big" style="flex:1"><input id="fup" type="text" inputmode="decimal" placeholder="0" value="${esc(F.up)}" aria-label="Uplift volume"><em>${F.uu === 'USG' ? 'USG' : 'L'}</em></label>
        ${seg('uu', F.uu, [['L', 'Litres'], ['USG', 'US gal']])}</div>
      <div class="tl-row"><label class="tl-lab" style="flex:0 1 160px">Density (kg/L)<input id="fden" type="text" inputmode="decimal" value="${esc(F.dens)}"></label>
        <div class="tl-quick">${['0.780', '0.790', '0.800', '0.810', '0.820'].map(d => `<button type="button" class="tl-chip sm${d === F.dens ? ' on' : ''}" data-d="${d}">${d}</button>`).join('')}</div></div>
      <div class="tl-step"><span>4</span>Fuel on board after refuel (gauge)</div>
      <label class="tl-big"><input id="find" type="text" inputmode="decimal" placeholder="indicated FOB" value="${esc(F.ind)}" aria-label="Indicated fuel on board in kg"><em>kg</em></label>
    </div>
    <div id="fout"></div>
  </div>`;
}
function fuelCalc(F) {
  const A = AC[F.ac] || AC['777'], out = $('fout');
  const rem = big(F.rem), vol = big(F.up), d = num(F.dens), ind = big(F.ind);
  const litres = F.uu === 'USG' ? vol * USG : vol, upKg = litres * d, calc = rem + upKg;
  if (!isFinite(calc) || !(d > 0.6 && d < 0.9)) {
    out.innerHTML = `<div class="tl-card tl-wait"><div class="fc-badge wait">ENTER FIGURES</div><p class="sub">Fuel remaining, uplift and density give the expected fuel on board. ${isFinite(d) && !(d > 0.6 && d < 0.9) ? '<b>Density looks wrong (Jet A-1 ≈ 0.775–0.840 kg/L).</b>' : ''}</p>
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
      ${status}
      ${has ? `<div class="fc-diff mono">${sgn(diff)} <small>kg</small></div><p class="fc-sub">gauge ${ok ? 'agrees with' : 'differs from'} the expected figure ${ok ? '' : `by ${kg(Math.abs(diff) - tol)} kg more than allowed`}</p>` : ''}
      <div class="fc-gauge" aria-hidden="true"><div class="fc-band" style="left:${P(-tol)}%;width:${(P(tol) - P(-tol)).toFixed(2)}%"></div><div class="fc-zero"></div>${has ? `<div class="fc-mark" style="left:${Math.min(99, Math.max(1, P(diff)))}%"></div>` : ''}</div>
      <div class="fc-scale mono"><span>${sgn(-span)}</span><span>0</span><span>${sgn(span)}</span></div>
      <div class="fc-grid">
        <div><small>Uplift</small><b class="mono">${kg(upKg)} kg</b><span class="mono">${F.uu === 'USG' ? `${fmt(vol)} USG = ${kg(litres)} L` : `${kg(litres)} L`} × ${d.toFixed(3)}</span></div>
        <div><small>Expected FOB</small><b class="mono">${kg(calc)} kg</b><span class="mono">${kg(rem)} + ${kg(upKg)}</span></div>
        <div><small>Tolerance</small><b class="mono">±${kg(tol)} kg</b><span class="mono">${kg(A.tol)} × ${kg(Math.min(calc, A.cap))} / ${kg(A.cap)}</span></div>
        <div><small>Acceptable gauge</small><b class="mono">${kg(lo)} – ${kg(hi)}</b><span>kg</span></div>
      </div>
      ${warns.map(w => `<div class="alert warn">${esc(w)}</div>`).join('')}
      <div class="tl-row" style="margin-top:6px"><button type="button" id="fcopy">${icon('copy', 18)}Copy text</button><button type="button" id="fclr">Clear</button></div>
    </div>`;
  $('fcopy').onclick = () => copy($('fcopy'), txt);
  $('fclr').onclick = () => { Object.assign(F, { rem: '', up: '', ind: '' }); store.set({ fuel: F }); renderBody(); };
}
async function copy(btn, txt) {
  const t = btn.innerHTML;
  try { await navigator.clipboard.writeText(txt); btn.textContent = 'Copied'; } catch (e) { btn.textContent = 'Could not copy'; }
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
const CATS = [['fuel', 'Fuel kg ↔ L'], ['mass', 'Mass'], ['length', 'Length'], ['volume', 'Volume'], ['speed', 'Speed'], ['pressure', 'Pressure'], ['temp', 'Temperature'], ['time', 'Time'], ['mach', 'Mach / TAS']];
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
      <div class="tl-row"><label class="tl-lab" style="flex:0 1 160px">Density (kg/L)<input id="cd" type="text" inputmode="decimal" value="${esc(st.dens ?? '0.800')}"></label>
      <div class="tl-quick">${['0.775', '0.785', '0.800', '0.810', '0.820'].map(d => `<button type="button" class="tl-chip sm" data-d="${d}">${d}</button>`).join('')}</div></div>
      <p class="tl-hint">Jet A-1 density is about 0.775–0.840 kg/L depending on temperature. Use the value on the fuel slip.</p>`;
  } else if (cat === 'temp') {
    body = `<div class="tl-big tl-unit"><input id="cv" type="text" inputmode="decimal" value="${esc(st.v_temp ?? '-56.5')}" aria-label="Temperature">${unitSel(['°C', '°F', 'K'], st.u_temp || '°C')}</div>`;
  } else if (cat === 'time') {
    body = `<div class="tl-big tl-unit"><input id="cv" type="text" value="${esc(st.v_time ?? '11:04')}" aria-label="Duration"><em>hh:mm or 11.07</em></div>`;
  } else if (cat === 'mach') {
    body = `<div class="tl-row"><label class="tl-lab">OAT / SAT (°C)<input id="ct" type="text" inputmode="decimal" value="${esc(st.oat ?? '-50')}"></label>
      <label class="tl-lab">FL (for ISA deviation, optional)<input id="cf" type="text" inputmode="numeric" value="${esc(st.fl ?? '360')}"></label></div>
      <div class="tl-big tl-unit"><input id="cv" type="text" inputmode="decimal" value="${esc(st.v_mach ?? '0.84')}" aria-label="Value">${unitSel(['Mach', 'TAS kt'], st.u_mach || 'Mach')}</div>`;
  }
  return `<div class="tl-card"><div class="tl-chips">${chips}</div>${body}</div><div class="tl-out" id="co"></div>`;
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
// Jeppesen Eastern Europe (Issue 26 NOV 26): ATC data China p.584, China rules p.988, Russia / China FL transition p.178-181.
// [metres, flight level flown in feet, RVSM]
const CN_EAST = [[16100, 529], [14900, 489], [13700, 449], [12500, 411, 1], [11900, 391, 1], [11300, 371, 1], [10700, 351, 1], [10100, 331, 1], [9500, 311, 1], [8900, 291, 1],
  [8100, 266], [7500, 246], [6900, 226], [6300, 207], [5700, 187], [5100, 167], [4500, 148], [3900, 128], [3300, 108], [2700, 89], [2100, 69], [1500, 49]];
const CN_WEST = [[15500, 509], [14300, 469], [13100, 430], [12200, 401, 1], [11600, 381, 1], [11000, 361, 1], [10400, 341, 1], [9800, 321, 1], [9200, 301, 1],
  [8400, 276], [7800, 256], [7200, 236], [6600, 217], [6000, 197], [5400, 177], [4800, 157], [4200, 138], [3600, 118], [3000, 98], [2400, 79]];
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
  return `<div class="tl-two cn-top">
      <div class="tl-card cn-key">${globeSVG()}
        <div><p style="margin:0 0 6px"><b>Read across:</b> the centre column is the ICAO (world) cruising level; the China metric level and the FL actually flown sit on the side of its semicircle.</p>
        <ul class="cn-leg"><li><span class="cn-sw e"></span>East 000°–179° · odd levels</li><li><span class="cn-sw w"></span>West 180°–359° · even levels</li><li><span class="cn-sw r"></span>RVSM band 8 900–12 500 m</li></ul></div></div>
      <div class="tl-card"><label class="tl-lab">Quick find: metres, FL or feet<input id="cnq" type="text" inputmode="numeric" value="${esc(st.cnq ?? '10100')}"></label><div id="cnr" class="tl-out" style="margin:12px 0 0"></div></div>
    </div>
    <div class="tl-seg2 cn-band" role="radiogroup">${[['rvsm', 'RVSM band'], ['high', 'From 6 900 m'], ['all', 'All levels']].map(([k, t]) => `<button type="button" role="radio" aria-checked="${k === band}" data-band="${k}"${k === band ? ' class="on"' : ''}><b>${t}</b></button>`).join('')}</div>
    <div class="tl-card cn-wrap"><table class="cn-tbl"><thead>
      <tr><th colspan="2" class="w">◀ WEST 180°–359°</th><th class="cn-icao">ICAO / WORLD</th><th colspan="2" class="e">EAST 000°–179° ▶</th></tr>
      <tr><th>ATC metres</th><th>FL flown</th><th class="cn-icao">FL</th><th>ATC metres</th><th>FL flown</th></tr></thead><tbody>${rows}</tbody></table></div>
    <div class="tl-card" style="margin-top:12px"><ul class="tl-notes">
      <li>ATC assigns the level in <b>metres</b>; fly the FL in <b>feet</b> shown (in the RVSM band use the feet altimeter).</li>
      <li>Inside RVSM (8 900–12 500 m) China levels are the ICAO levels plus 100 ft, so the semicircle rule matches the world table one to one. Below 8 900 m the 600 m steps drift from ICAO by up to a few hundred feet — the difference is shown under each FL.</li>
      <li>Because of rounding the avionics metre display never matches the cleared metres exactly; the difference never exceeds 30 m.</li>
      <li>The same metric FLAS applies in Mongolia (Ulaanbaatar FIR). North Korea (Pyongyang FIR) uses RVSM in feet.</li>
      <li>Source: Jeppesen Eastern Europe Issue 26 NOV 26 — ATC data China p.584, China rules p.988, Russia/China FL transition p.178–181. Use Jeppesen for border transition tables.</li></ul></div>`;
}
function rvsmCalc(st) {
  const q = ($('cnq').value || '').toUpperCase().replace(/[\s,]/g, '');
  let hit = null; const n = parseFloat(q.replace(/^FL/, ''));
  if (isFinite(n)) {
    if (/^FL/.test(q) || n < 1000) hit = CN_ALL.reduce((b, x) => Math.abs(x.f - n) < Math.abs(b.f - n) ? x : b);
    else if (CN_ALL.some(x => x.m === n)) hit = CN_ALL.find(x => x.m === n);
    else hit = CN_ALL.reduce((b, x) => Math.abs(x.f * 100 - n) < Math.abs(b.f * 100 - n) ? x : b);
  }
  $('cnr').innerHTML = hit ? `<div class="tl-res"><b class="mono">${hit.m.toLocaleString('en-US')} m</b><span>ATC</span></div><div class="tl-res"><b class="mono">${flTxt(hit.f)}</b><span>flown (${(hit.f * 100).toLocaleString('en-US')} ft)</span></div>
    <div class="tl-res ${hit.e ? 'cn-e' : 'cn-w'}"><b>${hit.e ? 'EAST' : 'WEST'}</b><span>${hit.e ? '000°–179°' : '180°–359°'} · ${hit.r ? 'RVSM' : 'non-RVSM'} · ICAO ${flTxt(hit.icao)}</span></div>` : '';
  document.querySelectorAll('.cn-tbl tr[data-k]').forEach(r => r.classList.toggle('hit', !!hit && +r.dataset.k === hit.m));
  st.cnq = $('cnq').value; store.set({ conv: st });
}

/* ---------------- in-flight rest planner ---------------- */
const CREW = { 3: ['CPT', 'FO', 'CRP'], 4: ['CPT', 'FO', 'CRC', 'CRF'] };
const ORDER = { '3-3': 'CRP, FO, CPT', '3-2': 'FO, CPT', '4-2': 'CRC+CRF, CPT+FO', '4-4': 'CRF, CRC, FO, CPT' };
const REST_DEF = { after: 30, before: 60, pilots: 3, periods: 3, hand: 10, round: 5, order: ORDER['3-3'], depOff: 0, destOff: 0, to: '13:25', ld: '00:29', flt: '', plan: '' };
function restFromPlan(p) {
  const c = p.report.core, eta = new Date(c.eta), to = new Date(+eta - (c.tripMin || 0) * 60e3);
  return { to: pad2(to.getUTCHours()) + ':' + pad2(to.getUTCMinutes()), ld: pad2(eta.getUTCHours()) + ':' + pad2(eta.getUTCMinutes()), flt: `${c.flt} ${c.depI || c.dep}-${c.destI || c.dest} ${c.date || ''}`.trim(),
    depOff: c.depOff ?? null, destOff: c.destOff ?? null, plan: p.id };
}
function restHTML(R, plans) {
  const opts = plans.map(p => `<option value="${esc(p.id)}"${p.id === R.plan ? ' selected' : ''}>${esc(p.report.core.flt)} ${esc(p.report.core.depI || p.report.core.dep)}–${esc(p.report.core.destI || p.report.core.dest)} · ${esc(p.report.core.date || '')}</option>`).join('');
  const inp = (id, lab, v) => `<label class="tl-lab">${lab}<input id="${id}" type="text" inputmode="numeric" value="${esc(v)}"></label>`;
  return `<div class="tl-card tl-form">
      <div class="tl-row"><label class="tl-lab" style="flex:2">Fill from plan<select id="rp"><option value="">— enter manually —</option>${opts}</select></label></div>
      <div class="tl-step"><span>1</span>Times</div>
      <div class="tl-row">${inp('rto', 'Take-off UTC', R.to)}${inp('rld', 'Landing UTC', R.ld)}${inp('rdo', 'Departure local offset', offTxt(R.depOff || 0))}${inp('rao', 'Arrival local offset', offTxt(R.destOff || 0))}</div>
      <div class="tl-step"><span>2</span>Rest window</div>
      <div class="tl-row">${inp('raf', 'After T/O (min)', R.after)}${inp('rbe', 'Before landing (min)', R.before)}${inp('rha', 'Handover (min)', R.hand)}${inp('rro', 'Round down to (min)', R.round)}</div>
      <div class="tl-step"><span>3</span>Crew</div>
      <div class="tl-row"><label class="tl-lab">Pilots<select id="rpi">${[3, 4].map(n => `<option${n === +R.pilots ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
        <label class="tl-lab">Rest periods<select id="rpe">${[2, 3, 4, 6].map(n => `<option${n === +R.periods ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
        <label class="tl-lab" style="flex:3">Who rests, in order (comma; together with +)<input id="ror" type="text" value="${esc(R.order)}"></label></div>
    </div>
    <div id="rout"></div>`;
}
function restCalc(R) {
  const tm = s => { const m = String(s).trim().match(/^(\d{1,2})[:.]?(\d{2})$/); return m ? +m[1] * 60 + +m[2] : NaN; };
  const off = s => { s = String(s).trim(); const m = s.match(/^([+-])?(\d{1,2})(?::(\d{2}))?$/); if (!m) return NaN; const v = m[3] != null || +m[2] <= 14 ? +m[2] * 60 + +(m[3] || 0) : +m[2]; return m[1] === '-' ? -v : v; };
  const to = tm(R.to); let ld = tm(R.ld);
  const out = $('rout');
  if (!isFinite(to) || !isFinite(ld)) { out.innerHTML = '<div class="alert warn">Enter take-off and landing time as hh:mm.</div>'; return; }
  if (ld <= to) ld += 1440;
  const n = +R.periods, h = +R.hand || 0, rd = Math.max(1, +R.round || 1), dO = off(R.depOffTxt ?? offTxt(R.depOff || 0)), aO = off(R.destOffTxt ?? offTxt(R.destOff || 0));
  const ws = to + (+R.after || 0), we = ld - (+R.before || 0), avail = we - ws;
  const per = Math.floor((avail - (n - 1) * h) / n / rd) * rd, spare = avail - (n - 1) * h - n * per;
  if (per <= 0) { out.innerHTML = `<div class="alert warn">Rest window too short (${dur(avail)}).</div>`; return; }
  const roster = CREW[R.pilots] || CREW[3];
  const names = String(R.order).split(',').map(s => s.trim()).filter(Boolean);
  const rows = [];
  for (let k = 0; k < n; k++) {
    const a = ws + k * (per + h), b = a + per, who = names.length ? names[k % names.length] : `#${k + 1}`;
    const resting = who.split('+').map(s => s.trim().toUpperCase());
    rows.push({ k: k + 1, who, ctl: roster.filter(x => !resting.includes(x)).join(' + '), a, b });
  }
  const span = ld - to, X = m => ((m - to) / span * 100).toFixed(2);
  const pal = ['#0b5cad', '#b0177e', '#1d7a3e', '#a35c00', '#5b3fb5', '#00838f'];
  const ppl = [...new Set(rows.map(r => r.who))];
  const seg = (a, b, cls, lab, col) => `<div class="tl-sg ${cls}" style="left:${X(a)}%;width:${(X(b) - X(a)).toFixed(2)}%;${col ? 'background:' + col : ''}" title="${esc(lab)} ${hm(a)}–${hm(b)}Z">${esc(lab)}</div>`;
  let bar = seg(to, ws, 'grey', 'T/O + ' + (+R.after || 0)) + seg(we, ld, 'grey', (+R.before || 0) + ' + LDG');
  for (const r of rows) bar += seg(r.a, r.b, '', r.who, pal[ppl.indexOf(r.who) % pal.length]);
  let ticks = ''; for (let t = Math.ceil(to / 60) * 60; t < ld; t += span > 600 ? 120 : 60) ticks += `<span style="left:${X(t)}%">${hm(t).slice(0, 2)}</span>`;
  const lt = (m, o) => isFinite(o) ? hm(m + o) : '–';
  const txt = [`IN-FLIGHT REST ${R.flt || ''}`.trim(), `T/O ${hm(to)}Z  LDG ${hm(ld)}Z  FLT ${dur(span)}`, `REST WINDOW ${hm(ws)}-${hm(we)}Z (${dur(avail)}), ${n} x ${dur(per)}${h ? ', handover ' + h + ' min' : ''}`,
    ...rows.map(r => `${r.k}. ${r.who.padEnd(10)} ${hm(r.a)}-${hm(r.b)}Z  (${dur(r.b - r.a)})  at controls: ${r.ctl || '-'}`)].join('\n');
  out.innerHTML = `<div class="tl-card tl-sum"><div><small>Flight</small><b class="mono">${dur(span)}</b></div><div><small>Rest window</small><b class="mono">${hm(ws)}–${hm(we)}Z</b><span class="sub">${dur(avail)}</span></div>
      <div><small>Each period</small><b class="mono">${dur(per)}</b><span class="sub">${n} periods${h ? ` · ${h} min handover` : ''}</span></div>${spare > 0 ? `<div><small>Spare</small><b class="mono">${spare} min</b><span class="sub">added before landing</span></div>` : ''}</div>
    <div class="tl-card tl-bar"><div class="tl-track">${bar}</div><div class="tl-ticks">${ticks}</div></div>
    <div class="tl-card scroll" style="padding:4px 8px"><table><thead><tr><th>#</th><th>Resting</th><th>Start UTC</th><th>End UTC</th><th>Length</th><th>At controls</th><th>Dep LT</th><th>Arr LT</th></tr></thead><tbody>
      ${rows.map(r => `<tr><td><b>${r.k}</b></td><td><span class="tl-dot" style="background:${pal[ppl.indexOf(r.who) % pal.length]}"></span><b>${esc(r.who)}</b></td><td class="mono"><b>${hm(r.a)}</b></td><td class="mono"><b>${hm(r.b)}</b></td><td class="mono">${dur(r.b - r.a)}</td><td>${esc(r.ctl || '–')}</td><td class="mono">${lt(r.a, dO)}–${lt(r.b, dO)}</td><td class="mono">${lt(r.a, aO)}–${lt(r.b, aO)}</td></tr>`).join('')}
    </tbody></table></div>
    <div class="tl-row" style="margin-top:10px"><button type="button" id="rcopy">${icon('copy', 18)}Copy text</button><span class="tl-hint" style="align-self:center;margin:0">Equal split; periods rounded down to ${rd} min. Company FTL rules and the commander's decision apply.</span></div>`;
  $('rcopy').onclick = () => copy($('rcopy'), txt);
}

/* ---------------- styles ---------------- */
let css = false;
function addCss() {
  if (css) return; css = true;
  const s = document.createElement('style');
  s.textContent = `
:root{--red:light-dark(#c62828,#ff6b6b);--redbg:light-dark(#fdecea,#3a1515);--cn-e:light-dark(#0b5cad,#74b3ff);--cn-e-bg:light-dark(#e3eefb,#132a44);--cn-w:light-dark(#a35c00,#ffb44d);--cn-w-bg:light-dark(#fff0db,#33240d)}
.tl-shell{display:grid;gap:18px}
@media(min-width:900px){.tl-shell{grid-template-columns:260px minmax(0,1fr);align-items:start}}
.tl-side h1{margin:2px 4px 12px}
.tl-nav{display:flex;gap:10px;overflow-x:auto;padding:2px 2px 6px;scrollbar-width:none}
@media(min-width:900px){.tl-side{position:sticky;top:92px}.tl-nav{flex-direction:column;overflow:visible}}
.tl-nav a{flex:0 0 auto;display:flex;gap:12px;align-items:center;padding:12px 14px;border-radius:16px;border:1.5px solid var(--soft);background:var(--card);color:var(--ink);text-decoration:none;min-width:210px;transition:border-color .15s}
.tl-nav a:hover{border-color:var(--blue)}
.tl-nav a .ic{flex:0 0 42px;height:42px;border-radius:12px;display:grid;place-items:center;background:var(--bluebg);color:var(--blue)}
.tl-nav a b{display:block;font-size:16px}.tl-nav a small{display:block;font-size:13px;color:var(--mute);line-height:1.25}
.tl-nav a[aria-current=page]{background:var(--navy);border-color:var(--navy);color:#fff}.tl-nav a[aria-current=page] small{color:#a9bfd9}.tl-nav a[aria-current=page] .ic{background:rgba(255,255,255,.14);color:#fff}
.tl-head{display:flex;gap:14px;align-items:center;margin:2px 2px 14px}.tl-head .ic{width:48px;height:48px;border-radius:14px;display:grid;place-items:center;background:var(--navy);color:#fff}.tl-head h2{font-size:24px}.tl-head p{margin:2px 0 0;color:var(--mute);font-size:15px}
.tl-card{background:var(--card);border:1.5px solid var(--soft);border-radius:18px;padding:16px 18px}
.tl-two{display:grid;gap:14px}@media(min-width:1100px){.tl-two{grid-template-columns:minmax(0,1fr) minmax(0,1fr);align-items:start}}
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
@media(max-width:600px){.cn-leg{justify-items:center}.cn-tbl{font-size:13px}.cn-tbl td{padding:5px 3px}.cn-tbl td.cn-icao,.cn-tbl th.cn-icao{width:74px}.cn-tbl td.cn-icao span{font-size:14px;padding:3px 6px}.cn-tbl th{font-size:11px;padding:6px 2px}.cn-tbl thead tr:first-child th{font-size:11px}.cn-u{display:none}}
.cn-wrap{padding:6px;overflow-x:auto}
.cn-tbl{width:100%;border-collapse:separate;border-spacing:0;font-size:15px;min-width:0}
.cn-tbl th{text-align:center;font-size:12px;font-weight:800;color:var(--mute);padding:8px 6px;border-bottom:1.5px solid var(--line)}
.cn-tbl thead tr:first-child th{font-size:13px;letter-spacing:.04em;border-bottom:0}.cn-tbl th.e{color:var(--cn-e)}.cn-tbl th.w{color:var(--cn-w)}
.cn-tbl td{padding:6px 8px;border-bottom:1px solid var(--soft);text-align:center;height:46px}
.cn-tbl td.cn-f small{display:block;font-size:11px;color:var(--mute);font-weight:600}
.cn-tbl td.cn-icao,.cn-tbl th.cn-icao{width:110px;background:var(--paper)}
.cn-tbl td.cn-icao span{display:inline-block;font-weight:800;font-size:16px;padding:4px 10px;border-radius:8px}
.cn-tbl tr.e td.cn-icao span{background:var(--cn-e);color:light-dark(#fff,#08121f)}.cn-tbl tr.w td.cn-icao span{background:var(--cn-w);color:light-dark(#fff,#1d1406)}
.cn-tbl tr.e .cn-m,.cn-tbl tr.e .cn-f{color:var(--cn-e)}.cn-tbl tr.w .cn-m,.cn-tbl tr.w .cn-f{color:var(--cn-w)}
.cn-tbl tr.e td:nth-child(n+4):not(:empty){background:var(--cn-e-bg)}.cn-tbl tr.w td:nth-child(-n+2):not(:empty){background:var(--cn-w-bg)}
.cn-tbl tr.rv td.cn-icao{box-shadow:inset 3px 0 0 var(--blue),inset -3px 0 0 var(--blue);background:var(--bluebg)}
.cn-tbl tr.hit td{box-shadow:inset 0 3px 0 var(--mag),inset 0 -3px 0 var(--mag)!important}
.tl-notes{margin:0;padding-left:18px;font-size:15px}.tl-notes li{margin:5px 0}
/* rest */
.tl-form{margin-bottom:12px}.tl-sum{display:flex;flex-wrap:wrap;gap:10px 30px;margin-bottom:12px}.tl-sum>div{display:flex;flex-direction:column}.tl-sum small{font-size:12px;font-weight:700;color:var(--mute);text-transform:uppercase;letter-spacing:.04em}.tl-sum b{font-size:24px}
.tl-bar{margin-bottom:12px}.tl-track{position:relative;height:46px;background:var(--soft);border-radius:10px;overflow:hidden}.tl-sg{position:absolute;top:0;bottom:0;color:#fff;font-size:13px;font-weight:700;display:flex;align-items:center;justify-content:center;overflow:hidden;white-space:nowrap;border-right:2px solid var(--card)}.tl-sg.grey{background:var(--mute);opacity:.55}
.tl-ticks{position:relative;height:18px;margin-top:4px;font:600 12px ui-monospace,Menlo,monospace;color:var(--mute)}.tl-ticks span{position:absolute;transform:translateX(-50%)}
.tl-dot{display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:6px;vertical-align:middle}`;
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
    body.querySelectorAll('[data-band]').forEach(b => b.onclick = () => { conv.cnBand = b.dataset.band; store.set({ conv }); renderBody(); });
    rvsmCalc(conv);
  } else {
    let R = { ...REST_DEF, ...(st.rest || {}) };
    if (!st.rest && plans[0]) R = { ...R, ...restFromPlan(plans[0]) };
    body.innerHTML = restHTML(R, plans);
    const read = () => {
      R = { ...R, to: $('rto').value, ld: $('rld').value, depOffTxt: $('rdo').value, destOffTxt: $('rao').value, after: $('raf').value, before: $('rbe').value, hand: $('rha').value, round: $('rro').value, pilots: +$('rpi').value, periods: +$('rpe').value, order: $('ror').value };
      st.rest = R; store.set({ rest: R }); restCalc(R);
    };
    body.querySelectorAll('.tl-form input').forEach(x => x.oninput = read);
    $('rpi').onchange = $('rpe').onchange = () => { const key = $('rpi').value + '-' + $('rpe').value; if (ORDER[key]) $('ror').value = ORDER[key]; read(); };
    $('rp').onchange = () => { const p = plans.find(x => x.id === $('rp').value); if (p) { const f = restFromPlan(p); st.rest = { ...R, ...f, depOff: f.depOff ?? 0, destOff: f.destOff ?? 0, depOffTxt: offTxt(f.depOff ?? 0), destOffTxt: offTxt(f.destOff ?? 0) }; store.set({ rest: st.rest }); renderBody(); } };
    restCalc(R);
  }
}

export function renderTools(el, sub, plansObj) {
  addCss();
  const st = store.get();
  const plans = Object.values(plansObj || {}).filter(p => p.report?.core?.eta).sort((a, b) => b.created - a.created);
  const legacy = { china: 'rvsm' };
  const tab = TOOLS.some(t => t[0] === (legacy[sub] || sub)) ? (legacy[sub] || sub) : 'fuel';
  const T = TOOLS.find(t => t[0] === tab);
  el.innerHTML = `<div class="tl-shell">
    <aside class="tl-side"><h1>Tools</h1><nav class="tl-nav" aria-label="Tools">${TOOLS.map(([k, t, d]) => `<a href="#tools-${k}"${k === tab ? ' aria-current="page"' : ''}><span class="ic">${icon(k)}</span><span><b>${t}</b><small>${d}</small></span></a>`).join('')}</nav></aside>
    <div><div class="tl-head"><span class="ic">${icon(tab, 26)}</span><div><h2>${T[1]}</h2><p>${{ fuel: 'Expected fuel = remaining + uplift × density. Tolerance scales with fuel quantity from the full-tank figure.', conv: 'Type a value; every other unit updates at once.', rvsm: 'China metric cruising levels set against the ICAO world semicircle table.', rest: 'Split the cruise into equal rest periods for the augmented crew.' }[tab]}</p></div></div>
    <div id="tlBody"></div></div></div>`;
  ctx = { body: el.querySelector('#tlBody'), tab, st, plans };
  renderBody();
}
