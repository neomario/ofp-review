/* Araçlar (tools) section: aviation unit converter, China metric flight levels, in-flight rest planner.
   Pure client-side; settings kept per browser in localStorage. Same content as ToolsViews.swift in the native app. */

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = {
  get: () => { try { return JSON.parse(localStorage.getItem('ofpTools') || '{}'); } catch (e) { return {}; } },
  set: o => { try { localStorage.setItem('ofpTools', JSON.stringify({ ...store.get(), ...o })); } catch (e) { } },
};
const num = s => { const v = parseFloat(String(s).replace(',', '.')); return isFinite(v) ? v : NaN; };
function fmt(v) {
  if (!isFinite(v)) return '–';
  const a = Math.abs(v), d = a >= 10000 ? 0 : a >= 100 ? 1 : a >= 1 ? 3 : 4;
  return v.toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: 0 });
}
const pad2 = n => String(n).padStart(2, '0');
const hm = m => { m = ((Math.round(m) % 1440) + 1440) % 1440; return pad2(Math.floor(m / 60)) + ':' + pad2(m % 60); };
const dur = m => `${Math.floor(Math.max(0, m) / 60)}:${pad2(Math.round(Math.max(0, m) % 60))}`;
const offTxt = o => (o >= 0 ? '+' : '-') + pad2(Math.floor(Math.abs(o) / 60)) + ':' + pad2(Math.abs(o) % 60);

/* ---------------- unit converter ---------------- */
// linear units: factor to the base unit of the category
const LIN = {
  mass: { t: 'Kütle', base: 'kg', u: { kg: 1, lb: 0.45359237, t: 1000, klb: 453.59237 } },
  length: { t: 'Uzunluk / mesafe', base: 'm', u: { m: 1, ft: 0.3048, km: 1000, NM: 1852, SM: 1609.344, in: 0.0254, cm: 0.01 } },
  volume: { t: 'Hacim', base: 'L', u: { L: 1, USG: 3.785411784, IG: 4.54609, 'm³': 1000, qt: 0.946352946 } },
  speed: { t: 'Hız / dikey hız', base: 'm/s', u: { kt: 1852 / 3600, 'km/h': 1 / 3.6, 'm/s': 1, mph: 0.44704, 'ft/min': 0.00508 } },
  pressure: { t: 'Basınç (QNH)', base: 'Pa', u: { hPa: 100, inHg: 3386.389, mmHg: 133.322387, kPa: 1000, psi: 6894.757 } },
};
const CATS = [['fuel', 'Yakıt kg ↔ litre'], ['mass', 'Kütle'], ['length', 'Uzunluk'], ['volume', 'Hacim'], ['speed', 'Hız'], ['pressure', 'Basınç'], ['temp', 'Sıcaklık'], ['time', 'Zaman'], ['mach', 'Mach / TAS']];
const FUEL_U = { kg: { m: 1 }, lb: { m: 0.45359237 }, t: { m: 1000 }, L: { v: 1 }, USG: { v: 3.785411784 }, IG: { v: 4.54609 } };

function convHTML(st) {
  const cat = st.cat || 'fuel';
  const chips = CATS.map(([k, t]) => `<button class="tl-chip${k === cat ? ' on' : ''}" data-cat="${k}">${esc(t)}</button>`).join('');
  let body = '';
  if (LIN[cat]) {
    const C = LIN[cat], u = st['u_' + cat] || Object.keys(C.u)[0];
    body = `<div class="tl-in"><input id="cv" type="text" inputmode="decimal" value="${esc(st['v_' + cat] ?? '1')}" aria-label="Değer">
      <select id="cu" aria-label="Birim">${Object.keys(C.u).map(k => `<option${k === u ? ' selected' : ''}>${esc(k)}</option>`).join('')}</select></div>
      <div class="tl-out" id="co"></div>`;
  } else if (cat === 'fuel') {
    const u = st.u_fuel || 'kg';
    body = `<div class="tl-in"><input id="cv" type="text" inputmode="decimal" value="${esc(st.v_fuel ?? '10000')}" aria-label="Miktar">
      <select id="cu" aria-label="Birim">${Object.keys(FUEL_U).map(k => `<option${k === u ? ' selected' : ''}>${k}</option>`).join('')}</select></div>
      <div class="tl-in"><label class="tl-lab">Yoğunluk (kg/L)<input id="cd" type="text" inputmode="decimal" value="${esc(st.dens ?? '0.800')}"></label>
      <div class="tl-quick">${['0.775', '0.785', '0.800', '0.810', '0.820'].map(d => `<button class="tl-chip sm" data-d="${d}">${d}</button>`).join('')}</div></div>
      <div class="tl-out" id="co"></div><p class="sub">Jet A-1 yoğunluğu sıcaklığa göre yaklaşık 0.775–0.840 kg/L. Yakıt fişindeki değeri gir.</p>`;
  } else if (cat === 'temp') {
    body = `<div class="tl-in"><input id="cv" type="text" inputmode="decimal" value="${esc(st.v_temp ?? '-56.5')}" aria-label="Sıcaklık">
      <select id="cu">${['°C', '°F', 'K'].map(k => `<option${k === (st.u_temp || '°C') ? ' selected' : ''}>${k}</option>`).join('')}</select></div><div class="tl-out" id="co"></div>`;
  } else if (cat === 'time') {
    body = `<div class="tl-in"><input id="cv" type="text" value="${esc(st.v_time ?? '11:04')}" aria-label="Süre"><span class="sub">ss:dd ya da ondalık saat (11.07)</span></div><div class="tl-out" id="co"></div>`;
  } else if (cat === 'mach') {
    body = `<div class="tl-in"><label class="tl-lab">OAT / SAT (°C)<input id="ct" type="text" inputmode="decimal" value="${esc(st.oat ?? '-50')}"></label>
      <label class="tl-lab">FL (ISA sapması için, isteğe bağlı)<input id="cf" type="text" inputmode="numeric" value="${esc(st.fl ?? '360')}"></label></div>
      <div class="tl-in"><input id="cv" type="text" inputmode="decimal" value="${esc(st.v_mach ?? '0.84')}" aria-label="Değer">
      <select id="cu">${['Mach', 'TAS kt'].map(k => `<option${k === (st.u_mach || 'Mach') ? ' selected' : ''}>${k}</option>`).join('')}</select></div><div class="tl-out" id="co"></div>`;
  }
  return `<div class="tl-chips">${chips}</div>${body}`;
}
function convCalc(st) {
  const cat = st.cat || 'fuel', out = [];
  const v = num($('cv')?.value), u = $('cu')?.value;
  if (LIN[cat]) {
    const C = LIN[cat], base = v * C.u[u];
    for (const k of Object.keys(C.u)) if (k !== u) out.push([fmt(base / C.u[k]), k]);
    st['v_' + cat] = $('cv').value; st['u_' + cat] = u;
  } else if (cat === 'fuel') {
    const d = num($('cd').value);
    const kg = FUEL_U[u].m ? v * FUEL_U[u].m : v * FUEL_U[u].v * d;
    for (const k of Object.keys(FUEL_U)) if (k !== u) out.push([fmt(FUEL_U[k].m ? kg / FUEL_U[k].m : kg / d / FUEL_U[k].v), k]);
    out.push([fmt(d * 8.345404), 'lb/USG']);
    st.v_fuel = $('cv').value; st.u_fuel = u; st.dens = $('cd').value;
  } else if (cat === 'temp') {
    const c = u === '°C' ? v : u === '°F' ? (v - 32) * 5 / 9 : v - 273.15;
    for (const [k, x] of [['°C', c], ['°F', c * 9 / 5 + 32], ['K', c + 273.15]]) if (k !== u) out.push([fmt(x), k]);
    st.v_temp = $('cv').value; st.u_temp = u;
  } else if (cat === 'time') {
    const s = $('cv').value.trim(); let m = NaN;
    const mm = s.match(/^(\d{1,3})[:.h ](\d{2})$/); if (mm && s.includes(':')) m = +mm[1] * 60 + +mm[2]; else m = num(s) * 60;
    out.push([isFinite(m) ? dur(m) : '–', 'ss:dd'], [fmt(m / 60), 'saat (ondalık)'], [fmt(m), 'dakika']);
    st.v_time = s;
  } else if (cat === 'mach') {
    const oat = num($('ct').value), fl = num($('cf').value), a = 38.967854 * Math.sqrt(oat + 273.15);   // speed of sound, kt
    if (u === 'Mach') out.push([fmt(v * a), 'TAS kt'], [fmt(v * a * 1.852), 'TAS km/h']); else out.push([fmt(v / a), 'Mach'], [fmt(v * 1.852), 'TAS km/h']);
    out.push([fmt(a), 'ses hızı kt']);
    if (isFinite(fl)) { const isa = fl * 100 <= 36089 ? 15 - 1.9812 * fl / 10 : -56.5; out.push([fmt(isa), 'ISA °C @FL' + fl], [(oat - isa >= 0 ? '+' : '') + fmt(oat - isa), 'ISA sapması']); }
    st.oat = $('ct').value; st.fl = $('cf').value; st.v_mach = $('cv').value; st.u_mach = u;
  }
  $('co').innerHTML = out.map(([x, k]) => `<div class="tl-res"><b class="mono">${esc(x)}</b><span>${esc(k)}</span></div>`).join('');
  store.set({ conv: st });
}

/* ---------------- China metric flight levels ---------------- */
// Jeppesen Eastern Europe (Issue 26 NOV 26): ATC data China p.584, China rules p.988, Russia / China FL transition p.178-181.
// [metres, flight level flown in feet, RVSM]
const CN_EAST = [[16100, 529], [14900, 489], [13700, 449], [12500, 411, 1], [11900, 391, 1], [11300, 371, 1], [10700, 351, 1], [10100, 331, 1], [9500, 311, 1], [8900, 291, 1],
  [8100, 266], [7500, 246], [6900, 226], [6300, 207], [5700, 187], [5100, 167], [4500, 148], [3900, 128], [3300, 108], [2700, 89], [2100, 69], [1500, 49]];
const CN_WEST = [[15500, 509], [14300, 469], [13100, 430], [12200, 401, 1], [11600, 381, 1], [11000, 361, 1], [10400, 341, 1], [9800, 321, 1], [9200, 301, 1],
  [8400, 276], [7800, 256], [7200, 236], [6600, 217], [6000, 197], [5400, 177], [4800, 157], [4200, 138], [3600, 118], [3000, 98], [2400, 79]];
const flTxt = f => 'FL' + String(f).padStart(3, '0');
function chinaHTML(st) {
  const row = ([m, f, r]) => `<tr${r ? ' class="rv"' : ''}><td class="mono"><b>${m.toLocaleString('en-US')}</b> m</td><td class="mono"><b>${flTxt(f)}</b></td><td class="mono">${(f * 100).toLocaleString('en-US')} ft</td><td class="mono sub">${Math.round(m / 0.3048).toLocaleString('en-US')}</td></tr>`;
  const tbl = (t, L) => `<div class="card tl-cn"><h3>${t}</h3><table><thead><tr><th>ATC (metre)</th><th>Uçulan FL</th><th>Feet</th><th>m→ft tam</th></tr></thead><tbody>${L.map(row).join('')}</tbody></table></div>`;
  return `<div class="tl-in"><label class="tl-lab">Hızlı bul: metre, FL ya da feet<input id="cnq" type="text" inputmode="numeric" value="${esc(st.cnq ?? '10100')}"></label></div>
    <div id="cnr" class="tl-out"></div>
    <div class="tl-cngrid">${tbl('DOĞU — track 000°–179°', CN_EAST)}${tbl('BATI — track 180°–359°', CN_WEST)}</div>
    <div class="card" style="padding:14px 16px;margin-top:12px"><ul class="tl-notes">
      <li>ATC seviyeyi <b>metre</b> verir; uçak <b>feet</b> ile, tablodaki FL'de uçulur (metrik + feet altimetrede RVSM bandında feet altimetresi kullanılır).</li>
      <li>RVSM bandı 8 900 m (FL291) – 12 500 m (FL411), mavi satırlar. 8 400 m (FL276) ve altında RVSM dışı tahsis değişmez.</li>
      <li>Yuvarlama farkı yüzünden avionics metre göstergesi verilen metreyle birebir tutmaz; fark hiçbir zaman 30 m'yi aşmaz.</li>
      <li>Aynı metrik FLAS Moğolistan'da (Ulaanbaatar FIR) da uygulanır. Kuzey Kore (Pyongyang FIR) RVSM'i feet iledir.</li>
      <li>Kaynak: Jeppesen Eastern Europe Issue 26 NOV 26 — ATC data China s.584, China rules s.988, Russia/China FL transition s.178–181. Daha alçak seviyeler ve sınır geçiş tabloları için Jeppesen'e bak.</li></ul></div>`;
}
function chinaCalc(st) {
  const q = ($('cnq').value || '').toUpperCase().replace(/[\s,]/g, ''), all = [...CN_EAST.map(x => [...x, 'DOĞU 000–179']), ...CN_WEST.map(x => [...x, 'BATI 180–359'])];
  let hit = null, n = parseFloat(q.replace(/^FL/, ''));
  if (isFinite(n)) {
    if (/^FL/.test(q) || n < 1000) hit = all.find(x => x[1] === n) || all.reduce((b, x) => Math.abs(x[1] - n) < Math.abs(b[1] - n) ? x : b);
    else if (n >= 1000 && all.some(x => x[0] === n)) hit = all.find(x => x[0] === n);
    else { const ft = n; hit = all.reduce((b, x) => Math.abs(x[1] * 100 - ft) < Math.abs(b[1] * 100 - ft) ? x : b); }
  }
  $('cnr').innerHTML = hit ? `<div class="tl-res"><b class="mono">${hit[0].toLocaleString('en-US')} m</b><span>ATC</span></div><div class="tl-res"><b class="mono">${flTxt(hit[1])}</b><span>uçulan (${(hit[1] * 100).toLocaleString('en-US')} ft)</span></div><div class="tl-res"><b>${hit[3]}</b><span>${hit[2] ? 'RVSM' : 'RVSM dışı'}</span></div>` : '';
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
  const inp = (id, lab, v, w = '') => `<label class="tl-lab">${lab}<input id="${id}" type="text" inputmode="numeric" value="${esc(v)}"${w}></label>`;
  return `<div class="card tl-form">
      <div class="tl-in"><label class="tl-lab" style="flex:2">Plandan doldur<select id="rp"><option value="">— elle gir —</option>${opts}</select></label></div>
      <div class="tl-in">${inp('rto', 'Kalkış (T/O) UTC', R.to)}${inp('rld', 'İniş UTC', R.ld)}${inp('rdo', 'Kalkış yerel fark (dk ya da +3:00)', offTxt(R.depOff || 0))}${inp('rao', 'Varış yerel fark', offTxt(R.destOff || 0))}</div>
      <div class="tl-in">${inp('raf', 'Moladan önce T/O sonrası (dk)', R.after)}${inp('rbe', 'Moladan sonra iniş öncesi (dk)', R.before)}${inp('rha', 'Devir-teslim (dk)', R.hand)}${inp('rro', 'Yuvarla (dk)', R.round)}</div>
      <div class="tl-in"><label class="tl-lab">Pilot<select id="rpi">${[3, 4].map(n => `<option${n === +R.pilots ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
        <label class="tl-lab">Mola sayısı<select id="rpe">${[2, 3, 4, 6].map(n => `<option${n === +R.periods ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
        <label class="tl-lab" style="flex:3">Molada kim, sırayla (virgülle; aynı anda + ile)<input id="ror" type="text" value="${esc(R.order)}"></label></div>
    </div>
    <div id="rout"></div>`;
}
function restCalc(R) {
  const tm = s => { const m = String(s).trim().match(/^(\d{1,2})[:.]?(\d{2})$/); return m ? +m[1] * 60 + +m[2] : NaN; };
  const off = s => { s = String(s).trim(); const m = s.match(/^([+-])?(\d{1,2})(?::(\d{2}))?$/); if (!m) return NaN; const v = m[3] != null || +m[2] <= 14 ? +m[2] * 60 + +(m[3] || 0) : +m[2]; return m[1] === '-' ? -v : v; };
  const to = tm(R.to); let ld = tm(R.ld);
  const out = $('rout');
  if (!isFinite(to) || !isFinite(ld)) { out.innerHTML = '<div class="alert warn">Kalkış ve iniş saatini ss:dd biçiminde gir.</div>'; return; }
  if (ld <= to) ld += 1440;
  const n = +R.periods, h = +R.hand || 0, rd = Math.max(1, +R.round || 1), dO = off(R.depOffTxt ?? offTxt(R.depOff || 0)), aO = off(R.destOffTxt ?? offTxt(R.destOff || 0));
  const ws = to + (+R.after || 0), we = ld - (+R.before || 0), avail = we - ws;
  const per = Math.floor((avail - (n - 1) * h) / n / rd) * rd, spare = avail - (n - 1) * h - n * per;
  if (per <= 0) { out.innerHTML = `<div class="alert warn">Mola penceresi çok kısa (${dur(avail)}).</div>`; return; }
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
  const seg = (a, b, cls, lab, col) => `<div class="tl-seg ${cls}" style="left:${X(a)}%;width:${(X(b) - X(a)).toFixed(2)}%;${col ? 'background:' + col : ''}" title="${esc(lab)} ${hm(a)}–${hm(b)}Z">${esc(lab)}</div>`;
  let bar = seg(to, ws, 'grey', 'T/O + ' + (+R.after || 0)) + seg(we, ld, 'grey', (+R.before || 0) + ' + LDG');
  for (const r of rows) bar += seg(r.a, r.b, '', r.who, pal[ppl.indexOf(r.who) % pal.length]);
  let ticks = ''; for (let t = Math.ceil(to / 60) * 60; t < ld; t += span > 600 ? 120 : 60) ticks += `<span style="left:${X(t)}%">${hm(t).slice(0, 2)}</span>`;
  const lt = (m, o) => isFinite(o) ? hm(m + o) : '–';
  const txt = [`IN-FLIGHT REST ${R.flt || ''}`.trim(), `T/O ${hm(to)}Z  LDG ${hm(ld)}Z  FLT ${dur(span)}`, `REST WINDOW ${hm(ws)}-${hm(we)}Z (${dur(avail)}), ${n} x ${dur(per)}${h ? ', handover ' + h + ' min' : ''}`,
    ...rows.map(r => `${r.k}. ${r.who.padEnd(10)} ${hm(r.a)}-${hm(r.b)}Z  (${dur(r.b - r.a)})  at controls: ${r.ctl || '-'}`)].join('\n');
  out.innerHTML = `<div class="card tl-sum"><div><span class="sub">Uçuş</span><b class="mono">${dur(span)}</b></div><div><span class="sub">Mola penceresi</span><b class="mono">${hm(ws)}–${hm(we)}Z</b><span class="sub">${dur(avail)}</span></div>
      <div><span class="sub">Her mola</span><b class="mono">${dur(per)}</b><span class="sub">${n} mola${h ? ` · ${h} dk devir` : ''}</span></div>${spare > 0 ? `<div><span class="sub">Artan</span><b class="mono">${spare} dk</b><span class="sub">iniş öncesine eklendi</span></div>` : ''}</div>
    <div class="card tl-bar"><div class="tl-track">${bar}</div><div class="tl-ticks">${ticks}</div></div>
    <div class="card scroll"><table><thead><tr><th>#</th><th>Molada</th><th>Başlangıç UTC</th><th>Bitiş UTC</th><th>Süre</th><th>Kokpitte</th><th>Kalkış LT</th><th>Varış LT</th></tr></thead><tbody>
      ${rows.map(r => `<tr><td><b>${r.k}</b></td><td><span class="tl-dot" style="background:${pal[ppl.indexOf(r.who) % pal.length]}"></span><b>${esc(r.who)}</b></td><td class="mono"><b>${hm(r.a)}</b></td><td class="mono"><b>${hm(r.b)}</b></td><td class="mono">${dur(r.b - r.a)}</td><td>${esc(r.ctl || '–')}</td><td class="mono">${lt(r.a, dO)}–${lt(r.b, dO)}</td><td class="mono">${lt(r.a, aO)}–${lt(r.b, aO)}</td></tr>`).join('')}
    </tbody></table></div>
    <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:10px"><button id="rcopy">Metni kopyala</button><span class="sub" style="align-self:center">Eşit bölüşüm; süreler ${rd} dk'ya aşağı yuvarlanır. Şirket FTL kurallarını ve kaptanın kararını esas al.</span></div>`;
  $('rcopy').onclick = async () => { try { await navigator.clipboard.writeText(txt); $('rcopy').textContent = 'Kopyalandı'; } catch (e) { $('rcopy').textContent = 'Kopyalanamadı'; } };
}

/* ---------------- section ---------------- */
let css = false;
function addCss() {
  if (css) return; css = true;
  const s = document.createElement('style');
  s.textContent = `.tl-tabs{display:flex;gap:8px;flex-wrap:wrap;margin:0 0 16px}.tl-tabs a{font-weight:700;font-size:16px;padding:0 16px;min-height:44px;display:flex;align-items:center;border-radius:12px;border:1.5px solid var(--line);background:var(--card);color:var(--ink);text-decoration:none}.tl-tabs a[aria-current=page]{background:var(--navy);border-color:var(--navy);color:#fff}
.tl-chips{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:14px}.tl-chip{min-height:40px;padding:0 12px;font-size:15px;border-radius:10px;border:1.5px solid var(--soft)}.tl-chip.on{background:var(--blue);border-color:var(--blue);color:light-dark(#fff,#08121f)}.tl-chip.sm{min-height:34px;font-size:14px;padding:0 9px}
.tl-in{display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end;margin-bottom:12px}.tl-in input,.tl-in select{font:inherit;font-size:20px;min-height:52px;border-radius:12px;border:1.5px solid var(--line);background:var(--card);color:var(--ink);padding:0 12px}.tl-in>input{flex:1 1 180px;font-family:ui-monospace,Menlo,monospace}
.tl-lab{display:flex;flex-direction:column;gap:4px;font-size:13px;font-weight:600;color:var(--mute);flex:1 1 150px}.tl-lab input,.tl-lab select{font-size:18px;min-height:46px;width:100%;font-family:ui-monospace,Menlo,monospace}
.tl-quick{display:flex;gap:6px;flex-wrap:wrap}
.tl-out{display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:10px;margin-bottom:12px}.tl-res{background:var(--card);border:1.5px solid var(--soft);border-radius:12px;padding:12px 14px;display:flex;flex-direction:column}.tl-res b{font-size:24px;line-height:1.15}.tl-res span{color:var(--mute);font-size:14px;font-weight:600}
.tl-cngrid{display:grid;gap:12px}@media(min-width:860px){.tl-cngrid{grid-template-columns:1fr 1fr}}.tl-cn{padding:12px 14px}.tl-cn h3{margin:2px 0 8px;font-size:16px}.tl-cn table{width:100%;border-collapse:collapse;font-size:15px}.tl-cn th{text-align:left;font-size:12px;color:var(--mute);padding:4px 6px;border-bottom:1.5px solid var(--line)}.tl-cn td{padding:5px 6px;border-bottom:1px solid var(--soft)}.tl-cn tr.rv td{background:var(--bluebg)}
.tl-notes{margin:0;padding-left:18px;font-size:15px}.tl-notes li{margin:4px 0}
.tl-form{padding:14px 16px 4px;margin-bottom:12px}.tl-sum{display:flex;flex-wrap:wrap;gap:10px 28px;padding:14px 16px;margin-bottom:12px}.tl-sum>div{display:flex;flex-direction:column}.tl-sum b{font-size:24px}
.tl-bar{padding:14px 16px 8px;margin-bottom:12px}.tl-track{position:relative;height:44px;background:var(--soft);border-radius:8px;overflow:hidden}.tl-seg{position:absolute;top:0;bottom:0;color:#fff;font-size:13px;font-weight:700;display:flex;align-items:center;justify-content:center;overflow:hidden;white-space:nowrap;border-right:2px solid var(--card)}.tl-seg.grey{background:var(--mute);opacity:.55}
.tl-ticks{position:relative;height:18px;margin-top:4px;font:600 12px ui-monospace,Menlo,monospace;color:var(--mute)}.tl-ticks span{position:absolute;transform:translateX(-50%)}
.tl-dot{display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:6px;vertical-align:middle}`;
  document.head.appendChild(s);
}

export function renderTools(el, sub, plansObj) {
  addCss();
  const st = store.get(), conv = st.conv || {};
  const plans = Object.values(plansObj || {}).filter(p => p.report?.core?.eta).sort((a, b) => b.created - a.created);
  const tab = ['conv', 'china', 'rest'].includes(sub) ? sub : 'conv';
  const head = `<div style="margin:2px 4px 14px"><h1>Araçlar</h1><p class="sub">Birim çevirici · Çin metrik uçuş seviyeleri · in-flight rest planı</p></div>
    <nav class="tl-tabs" aria-label="Araçlar">${[['conv', 'Birim çevirici'], ['china', 'Çin metrik FL'], ['rest', 'In-flight rest']].map(([k, t]) => `<a href="#tools-${k}"${k === tab ? ' aria-current="page"' : ''}>${t}</a>`).join('')}</nav>`;
  if (tab === 'conv') {
    el.innerHTML = head + `<div id="cvw">${convHTML(conv)}</div>`;
    const wire = () => {
      el.querySelectorAll('[data-cat]').forEach(b => b.onclick = () => { conv.cat = b.dataset.cat; $('cvw').innerHTML = convHTML(conv); wire(); convCalc(conv); });
      el.querySelectorAll('[data-d]').forEach(b => b.onclick = () => { $('cd').value = b.dataset.d; convCalc(conv); });
      el.querySelectorAll('#cvw input,#cvw select').forEach(x => x.oninput = () => convCalc(conv));
    };
    wire(); convCalc(conv);
  } else if (tab === 'china') {
    el.innerHTML = head + chinaHTML(conv);
    $('cnq').oninput = () => chinaCalc(conv); chinaCalc(conv);
  } else {
    let R = { ...REST_DEF, ...(st.rest || {}) };
    if (!st.rest && plans[0]) R = { ...R, ...restFromPlan(plans[0]) };
    const draw = () => {
      el.innerHTML = head + restHTML(R, plans);
      const read = () => {
        R = { ...R, to: $('rto').value, ld: $('rld').value, depOffTxt: $('rdo').value, destOffTxt: $('rao').value, after: $('raf').value, before: $('rbe').value, hand: $('rha').value, round: $('rro').value, pilots: +$('rpi').value, periods: +$('rpe').value, order: $('ror').value };
        store.set({ rest: R }); restCalc(R);
      };
      el.querySelectorAll('.tl-form input').forEach(x => x.oninput = read);
      $('rpi').onchange = $('rpe').onchange = () => { const key = $('rpi').value + '-' + $('rpe').value; if (ORDER[key]) $('ror').value = ORDER[key]; read(); };
      $('rp').onchange = () => { const p = plans.find(x => x.id === $('rp').value); if (p) { const f = restFromPlan(p); R = { ...R, ...f, depOff: f.depOff ?? 0, destOff: f.destOff ?? 0, depOffTxt: offTxt(f.depOff ?? 0), destOffTxt: offTxt(f.destOff ?? 0) }; store.set({ rest: R }); draw(); } };
      restCalc(R);
    };
    draw();
  }
}
