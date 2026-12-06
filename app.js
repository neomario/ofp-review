import { reviewOFP, indexJeppPage, DEFAULT_SETTINGS } from './engine.js';

const pdfjsLib = window.pdfjsLib;
pdfjsLib.GlobalWorkerOptions.workerSrc = './pdf.worker.min.js';
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const MON = 'JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split(' ');
const hm = iso => { if (!iso) return '--:--'; const d = new Date(iso); return String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0'); };
const dmy = iso => { const d = new Date(iso); return String(d.getUTCDate()).padStart(2, '0') + ' ' + MON[d.getUTCMonth()] + ' ' + String(d.getUTCFullYear()).slice(2); };

const MEL_SLOTS = [{ k: 'mel777', no: '10-1', n: 'MEL / MMEL / CDL · 777', d: '773ER / 77W · 777F' }, { k: 'mel787', no: '10-2', n: 'MEL / MMEL / CDL · 787', d: '787-9 (789)' }];
const JEPP = [['general', 'General'], ['africa', 'Africa'], ['eeasia', 'Eastern Europe / Asia'], ['europe', 'Europe'], ['mideast', 'Middle East'], ['namerica', 'North America'], ['pacific', 'Pacific'], ['samerica', 'South America']].map(([k, n], i) => ({ k: 'jepp:' + k, slot: k, n, no: '30-' + (i + 1), d: k === 'general' ? 'ICAO FPL Item 10/18/19 kodları buradan eklenir' : '' }));

/* ---------------- IndexedDB ---------------- */
const DB = (() => {
  let dbp;
  const open = () => dbp ??= new Promise((ok, no) => {
    const r = indexedDB.open('ofp-review', 1);
    r.onupgradeneeded = () => { const d = r.result; for (const s of ['files', 'meta', 'texts', 'plans']) if (!d.objectStoreNames.contains(s)) d.createObjectStore(s); };
    r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
  });
  const tx = async (store, mode, fn) => { const d = await open(); return new Promise((ok, no) => { const t = d.transaction(store, mode); const s = t.objectStore(store); const r = fn(s); t.oncomplete = () => ok(r && 'result' in r ? r.result : undefined); t.onerror = () => no(t.error); t.onabort = () => no(t.error); }); };
  return {
    get: (s, k) => tx(s, 'readonly', st => st.get(k)),
    put: (s, k, v) => tx(s, 'readwrite', st => st.put(v, k)),
    del: (s, k) => tx(s, 'readwrite', st => st.delete(k)),
    all: async s => { const d = await open(); return new Promise((ok, no) => { const out = []; const t = d.transaction(s, 'readonly'); const c = t.objectStore(s).openCursor(); c.onsuccess = () => { const cur = c.result; if (cur) { out.push({ key: cur.key, value: cur.value }); cur.continue(); } else ok(out); }; c.onerror = () => no(c.error); }); },
  };
})();
try { navigator.storage?.persist?.(); } catch (e) { }

/* ---------------- UI helpers ---------------- */
let tT; function toast(m, ms = 4200) { const t = $('toast'); t.textContent = m; t.classList.remove('hidden'); clearTimeout(tT); tT = setTimeout(() => t.classList.add('hidden'), ms); }
function prog(on, title, f, sub) { $('ov').classList.toggle('hidden', !on); if (title) $('pt').textContent = title; if (f != null) $('pb').style.width = Math.round(f * 100) + '%'; $('ps').textContent = sub || ''; }
function setMode(m) {
  try { m === 'system' ? localStorage.removeItem('ofp-mode') : localStorage.setItem('ofp-mode', m); } catch (e) { }
  if (m === 'system') delete document.documentElement.dataset.mode; else document.documentElement.dataset.mode = m;
  document.querySelectorAll('.seg button').forEach(b => b.setAttribute('aria-pressed', b.dataset.mode === (document.documentElement.dataset.mode || 'system')));
}
document.querySelector('.seg').addEventListener('click', e => { const b = e.target.closest('button'); if (b) setMode(b.dataset.mode); });
setMode(document.documentElement.dataset.mode || 'system');

/* ---------------- routing ---------------- */
function route() {
  const h = location.hash.replace('#', '') || 'home';
  const plan = h.startsWith('plan-') ? h.slice(5) : null;
  $('v-home').classList.toggle('hidden', h !== 'home');
  $('v-library').classList.toggle('hidden', h !== 'library');
  $('v-plan').classList.toggle('hidden', !plan);
  document.querySelectorAll('.tabs a').forEach(a => a.setAttribute('aria-current', (a.dataset.tab === h || (plan && a.dataset.tab === 'home')) ? 'page' : 'false'));
  if (h === 'home') renderHome();
  if (h === 'library') renderLibrary();
  if (plan) renderPlan(plan);
  window.scrollTo(0, 0);
}
addEventListener('hashchange', route);

/* ---------------- library ---------------- */
async function libMeta() { const m = {}; for (const { key, value } of await DB.all('meta')) m[key] = value; return m; }

async function importLib(key, file) {
  if (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') { toast('PDF dosyası seç.'); return; }
  prog(true, 'Kütüphaneye ekleniyor', 0, file.name);
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const doc = await pdfjsLib.getDocument({ data: bytes.slice(0), disableFontFace: true, isEvalSupported: false }).promise;
    const N = doc.numPages; const texts = []; const idx = [];
    const isJ = key.startsWith('jepp:');
    let nIdx = 0; const fpl = [];
    for (let i = 1; i <= N; i++) {
      const p = await doc.getPage(i); const tc = await p.getTextContent();
      const t = tc.items.map(it => it.str + (it.hasEOL ? '\n' : ' ')).join('');
      if (isJ) { const o = indexJeppPage(t); idx.push(o); if (o) nIdx++; } else texts.push(t);
      if (key === 'jepp:general' && /ITEM\s*1[089]\b/.test(t) && /EQUIPMENT|CAPABILIT|PBN\/|SURVIVAL|EMERGENCY RADIO/.test(t)) fpl.push(i - 1);
      p.cleanup();
      if (i % 10 === 0 || i === N) prog(true, 'Metin çıkarılıyor', i / N, `${file.name} · ${i}/${N} sayfa`);
    }
    await doc.destroy();
    await DB.put('files', key, new Blob([bytes], { type: 'application/pdf' }));
    await DB.put('texts', key, isJ ? idx : texts);
    const states = isJ ? [...new Set(idx.filter(Boolean).map(o => o.c))].length : 0;
    await DB.put('meta', key, { key, name: file.name, size: file.size, pages: N, at: Date.now(), states, fpl, empty: !isJ && texts.join('').trim().length < N * 20 });
    prog(false);
    toast(isJ ? `${file.name}: ${N} sayfa, ${states} ülke indekslendi${fpl.length ? `, ICAO FPL kodları s.${fpl.map(x => x + 1).join(',')}` : ''}.` : `${file.name}: ${N} sayfa eklendi.`);
  } catch (e) { prog(false); toast('Eklenemedi: ' + (e.message || e)); }
  renderLibrary(); renderHome();
}
function slotHTML(s, m) {
  const st = !m ? '<span class="pill no">EKSİK</span>' : m.empty ? '<span class="pill warn">METİN YOK</span>' : `<span class="pill ok">${m.pages} SAYFA${m.states ? ' · ' + m.states + ' ÜLKE' : ''}${m.fpl?.length ? ' · FPL KODLARI' : ''}</span>`;
  return `<label class="card slot"><div style="display:flex;justify-content:space-between;gap:8px;align-items:center"><span class="k">${s.no}</span>${st}</div>
    <b>${esc(s.n)}</b><span class="f">${m ? esc(m.name) + ' · ' + dmy(new Date(m.at).toISOString()) : esc(s.d || 'Henüz yüklenmedi')}</span>
    <span class="act">${m ? 'Değiştir' : 'PDF yükle'}</span><input type="file" accept="application/pdf,.pdf" data-key="${s.k}"></label>`;
}
async function renderLibrary() {
  const m = await libMeta();
  $('melSlots').innerHTML = MEL_SLOTS.map(s => slotHTML(s, m[s.k])).join('');
  $('jeppSlots').innerHTML = JEPP.map(s => slotHTML(s, m[s.k])).join('');
  $('windTbl').innerHTML = Object.entries(DEFAULT_SETTINGS.wind).sort((a, b) => b[0] - a[0]).map(([k, v]) => `<tr><td class="mono">${k}</td><td>${k <= 1 ? 'OPS NOT PERMITTED' : v[0] + ' kt'}</td><td>${k <= 1 ? '-' : v[1] + ' kt'}</td></tr>`).join('');
  try { const e = await navigator.storage.estimate(); $('storage').textContent = `Kullanılan alan: ${(e.usage / 1048576).toFixed(0)} MB`; } catch (e) { }
}
document.addEventListener('change', e => { const i = e.target; if (i.type === 'file' && i.dataset.key && i.files[0]) { importLib(i.dataset.key, i.files[0]); i.value = ''; } });

/* ---------------- OCR ---------------- */
let ocrWorker;
async function ocrPage(n, p, doc) {
  if (!ocrWorker) ocrWorker = await Tesseract.createWorker('eng', 1, { workerPath: './tesseract-worker.min.js', corePath: './', langPath: './', gzip: true, cacheMethod: 'none', workerBlobURL: false });
  const page = await doc.getPage(n);
  const vp = page.getViewport({ scale: 2 });
  const c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
  await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
  const { data } = await ocrWorker.recognize(c);
  c.width = c.height = 1;
  return data.text;
}

/* ---------------- review ---------------- */
async function loadLib() {
  const m = await libMeta(); const lib = { mel: {}, jepp: [] };
  for (const t of ['777', '787']) { const k = 'mel' + t; if (m[k]) lib.mel[t] = { pages: await DB.get('texts', k), getBytes: async () => new Uint8Array(await (await DB.get('files', k)).arrayBuffer()) }; }
  const g = m['jepp:general']; if (g?.fpl?.length) lib.fplRef = { pages: g.fpl, getBytes: async () => new Uint8Array(await (await DB.get('files', 'jepp:general')).arrayBuffer()) };
  for (const s of JEPP) if (m[s.k]) lib.jepp.push({ name: s.n.toUpperCase(), slot: s.slot, idx: await DB.get('texts', s.k), getBytes: async () => new Uint8Array(await (await DB.get('files', s.k)).arrayBuffer()) });
  return lib;
}
const STEP_TR = { 'Reading OFP': 'Plan okunuyor', 'Highlighting plan': 'Plan işaretleniyor', 'NOTAMs': 'NOTAM\'lar değerlendiriliyor', 'Weather': 'Hava durumu ve limitler', 'MEL': 'MEL aranıyor', 'RAIM / fuel': 'RAIM ve yakıt', 'SIGWX charts': 'SIGWX haritaları', 'Jeppesen state rules': 'Jeppesen state rules', 'Building PDF': 'PDF oluşturuluyor', 'Done': 'Tamamlandı' };
async function runReview(id, ofpBytes, overrides = {}) {
  prog(true, 'Plan inceleniyor', 0);
  const lib = await loadLib();
  const t0 = performance.now();
  const res = await reviewOFP({
    ofpBytes, pdfjs: pdfjsLib, PDFLib: window.PDFLib, lib, ocr: ocrPage, overrides,
    onProgress: (s, f) => prog(true, STEP_TR[s] || (s.startsWith('Reading SIGWX') ? 'SIGWX okunuyor (OCR)' : s), f, s.startsWith('Reading SIGWX') ? s.replace('Reading SIGWX chart', 'Harita') : ''),
  });
  const r = res.report, c = r.core;
  const info = { flt: c.flt, date: c.date, dep: c.dep, dest: c.dest, depI: c.depI, destI: c.destI, std: c.std, sta: c.sta, etd: c.etd, eta: c.eta, blk: c.blk, reg: c.reg, type: c.type };
  await DB.put('files', 'out:' + id, new Blob([res.pdf], { type: 'application/pdf' }));
  await DB.put('plans', id, { id, at: Date.now(), info, report: r, fileName: res.fileName, overrides, secs: Math.round((performance.now() - t0) / 1000) });
  prog(false);
  return id;
}
async function addPlan(file) {
  if (!file) return;
  if (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') { toast('Plan PDF olmalı.'); return; }
  const id = Date.now().toString(36);
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    await DB.put('files', 'ofp:' + id, new Blob([bytes], { type: 'application/pdf' }));
    await runReview(id, bytes);
    location.hash = 'plan-' + id;
  } catch (e) { prog(false); console.error(e); await DB.del('files', 'ofp:' + id); toast('İnceleme yapılamadı: ' + (e.message || e), 8000); }
}
$('ofpIn').addEventListener('change', e => { addPlan(e.target.files[0]); e.target.value = ''; });
const add = $('add');
add.addEventListener('dragover', e => { e.preventDefault(); add.classList.add('over'); });
add.addEventListener('dragleave', () => add.classList.remove('over'));
add.addEventListener('drop', e => { e.preventDefault(); add.classList.remove('over'); addPlan(e.dataTransfer.files[0]); });

/* ---------------- home ---------------- */
function chips(r) {
  const out = [];
  out.push(r.raim?.found ? (r.raim.alerts.length ? `<span class="pill no">RAIM ${r.raim.alerts.length} ALERT</span>` : '<span class="pill ok">RAIM PASS</span>') : '<span class="pill warn">RAIM ?</span>');
  const wxBad = (r.wx || []).filter(w => w.status !== 'IN').length;
  out.push(wxBad ? `<span class="pill warn">WX ${wxBad} UYARI</span>` : '<span class="pill ok">WX OK</span>');
  out.push(`<span class="pill info">NOTAM ${r.notams?.crit.length || 0} KRİTİK</span>`);
  const sig = (r.sigwx || []); const unk = sig.filter(s => s.status === 'UNKNOWN').length;
  out.push(unk ? `<span class="pill warn">SIGWX ${unk} OKUNAMADI</span>` : `<span class="pill info">SIGWX ${sig.filter(s => s.status === 'IN').length}/${sig.length}</span>`);
  if (r.mel?.length) out.push(`<span class="pill ${r.mel.every(m => m.pages?.length) ? 'info' : 'warn'}">MEL ${r.mel.length}</span>`);
  return out.join('');
}
function planTimes(i) {
  const delayed = i.etd && i.std && i.etd !== i.std;
  return `<b>${hm(i.std)}–${hm(i.sta)}Z</b> · Blok <b>${esc(i.blk || '--:--')}</b>${delayed ? ` · <span style="color:var(--mag);font-weight:700">ETD ${hm(i.etd)}Z</span>` : ''}`;
}
async function renderHome() {
  const m = await libMeta();
  const jn = JEPP.filter(s => m[s.k]).length;
  $('libline').innerHTML = `<span class="pill ${m.mel777 ? 'ok' : 'no'}">777 MEL</span><span class="pill ${m.mel787 ? 'ok' : 'no'}">787 MEL</span><span class="pill ${jn === JEPP.length ? 'ok' : jn ? 'warn' : 'no'}">JEPPESEN ${jn}/${JEPP.length}</span>${(!m.mel777 || !m.mel787 || jn < JEPP.length) ? '<a href="#library">Kütüphane →</a>' : ''}`;
  const plans = (await DB.all('plans')).map(x => x.value).sort((a, b) => b.at - a.at);
  $('histCount').textContent = plans.length ? plans.length + ' plan' : '';
  $('hist').innerHTML = plans.length ? plans.map(p => {
    const i = p.info;
    return `<a class="card plan" href="#plan-${p.id}">
      <div class="fl">${esc(i.flt)} <span class="rt">${esc(i.depI || i.dep)} – ${esc(i.destI || i.dest)}</span></div>
      <span class="go" aria-hidden="true">›</span>
      <div><div class="tm">${dmy(i.std)} · ${planTimes(i)}</div><div class="meta">${esc(i.reg || '')} · ${esc(i.type || '')} · ${esc(i.dep)}/${esc(i.dest)}</div></div>
      <div class="chips">${chips(p.report)}</div></a>`;
  }).join('') : '<div class="card empty">Henüz plan yok. Soldaki alandan bir OFP ekle.</div>';
}

/* ---------------- plan detail ---------------- */
async function openPdf(id, share) {
  const p = await DB.get('plans', id); const blob = await DB.get('files', 'out:' + id);
  if (!blob) { toast('PDF bulunamadı, yeniden işle.'); return; }
  const file = new File([blob], p.fileName, { type: 'application/pdf' });
  if (share && navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file], title: p.fileName }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  const url = URL.createObjectURL(blob);
  const w = window.open(url, '_blank');
  if (!w) { const a = document.createElement('a'); a.href = url; a.download = p.fileName; a.click(); }
  setTimeout(() => URL.revokeObjectURL(url), 120000);
}
async function renderPlan(id) {
  const v = $('v-plan');
  const p = await DB.get('plans', id);
  if (!p) { v.innerHTML = '<div class="card empty">Plan bulunamadı. <a href="#home">Planlara dön</a></div>'; return; }
  const r = p.report, c = r.core, i = p.info;
  const alerts = [];
  if (r.raim.found && !r.raim.alerts.length) alerts.push(['ok', 'ALL RAIM PASS']);
  for (const a of r.raim.alerts) alerts.push(['', 'RAIM ALERT: ' + a]);
  for (const w of r.wx.filter(w => w.status !== 'IN')) alerts.push([w.status === 'OUT' ? '' : 'warn', `${w.icao} (${w.role}) ${w.status}: ${w.msgs.slice(0, 2).join('; ')}`]);
  if (c.toAltLabel && c.toAltRoute && c.toAltLabel !== c.toAltRoute) alerts.push(['warn', `T/O ALTN uyuşmazlığı: etiket ${c.toAltLabel}, rota ${c.toAltRoute}`]);
  for (const m of r.mel) alerts.push([m.pages?.length ? 'warn' : '', `MEL ${m.ref} ${m.desc}: ${m.pages?.length ? 'CAT ' + (m.cat || '?') + ' – ' + (m.remark || m.flags || '') : 'NOT FOUND IN DOC - MANUAL CHECK'}`]);
  const unk = r.sigwx.filter(s => s.status === 'UNKNOWN');
  const vtOpts = (sel) => { const base = new Date(c.etd); const o = []; for (let d = -1; d <= 1; d++) for (const h of [0, 6, 12, 18]) { const t = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate() + d, h)); const iso = t.toISOString(); o.push(`<option value="${iso}"${sel === iso ? ' selected' : ''}>${dmy(iso)} ${String(h).padStart(2, '0')}Z</option>`); } return o.join(''); };
  v.innerHTML = `
  <div class="card dhead">
    <div class="row"><span class="big">${esc(i.flt)}</span><span class="big" style="color:var(--blue)">${esc(i.depI)} – ${esc(i.destI)}</span><span class="sub">${esc(i.dep)} → ${esc(i.dest)} · ${dmy(i.std)}</span></div>
    <div class="kv">
      <div><small>STD – STA</small><b class="mono">${hm(i.std)}–${hm(i.sta)}Z</b></div>
      <div><small>Planlı blok</small><b class="mono">${esc(i.blk)}</b></div>
      <div><small>ETD / ETA</small><b class="mono">${hm(i.etd)} / ${hm(i.eta)}Z</b></div>
      <div><small>Uçak</small><b>${esc(i.reg)} · ${esc(i.type)}</b></div>
      <div><small>Alternatifler</small><b>${esc([c.altn, ...(c.destAlts || []).filter(a => a !== c.altn)].filter(Boolean).join(', '))}</b></div>
      <div><small>Trip / G/S</small><b class="mono">${c.fuel?.TRIP?.t || '-'} · ${r.gs ? Math.round(r.gs) + ' kt' : '-'}</b></div>
    </div>
    <div class="actions"><button class="pri" data-act="open">İşaretli PDF'i aç</button><button data-act="share">Paylaş / Dosyalara kaydet</button><button data-act="rerun">Yeniden işle</button><button class="danger" data-act="del">Sil</button></div>
    <span class="sub">${p.secs ? p.secs + ' sn içinde işlendi · ' : ''}${r.verify.total} sayfa · ${r.verify.page1Fits ? 'briefing tek sayfa ✓' : 'briefing taşıyor!'} · ${r.verify.linksValid ? 'linkler ✓' : 'link hatası!'}</span>
  </div>

  <div class="card sec"><h2>Kritik uyarılar</h2>${alerts.map(([k, t]) => `<div class="alert ${k}">${esc(t)}</div>`).join('') || '<div class="alert ok">Kritik uyarı yok.</div>'}</div>

  <div class="card sec"><h2>Hava ve limitler</h2><div class="scroll"><table><thead><tr><th>ICAO</th><th>Rol</th><th>WX penceresi</th><th>Son gözlem</th><th>Durum</th></tr></thead><tbody>
    ${r.wx.map(w => `<tr><td class="mono"><b>${esc(w.icao)}</b></td><td>${esc(w.role)}</td><td class="mono">${esc(w.win)}</td><td class="mono" style="font-size:13px">${esc(w.key)}</td><td><span class="pill ${w.status === 'IN' ? 'ok' : w.status === 'OUT' ? 'no' : 'warn'}">${w.status}</span>${w.msgs.length ? `<div class="sub" style="font-size:13px">${esc(w.msgs[0])}</div>` : ''}</td></tr>`).join('')}
  </tbody></table></div></div>

  <div class="card sec"><h2>SIGWX haritaları</h2><p class="sub">Geçerlilik VT ±3 saat · ortalama G/S = GD ÷ trip süresi (${r.gs ? Math.round(r.gs) : '-'} kt) · daire, rotanın o sürede uçulan bölümünü kaplar.</p>
    ${r.sigwx.map(s => `<div class="chart"><b class="mono">PDF s.${s.page + 2}</b>
      ${s.status === 'IN' ? `<span class="pill info">GEÇERLİ ${hm(s.f0)}–${hm(s.f1)}Z</span><span>${Math.round(s.d0)}–${Math.round(s.d1)} NM (${(s.d0 / c.gd).toFixed(2)}–${(s.d1 / c.gd).toFixed(2)})</span>` : s.status === 'OUT' ? '<span class="pill">OUT OF VALIDITY</span>' : '<span class="pill warn">VT OKUNAMADI</span>'}
      <span class="sub">VT</span><select data-vt="${s.page}">${s.vt ? '' : '<option value="">Seç…</option>'}${vtOpts(s.vt)}</select></div>`).join('') || '<p class="sub">SIGWX haritası bulunamadı.</p>'}
    <div style="margin-top:10px"><button data-act="vt">VT değişikliklerini uygula</button></div></div>

  <div class="card sec"><h2>Geçilen FIR'lar ve State Rules</h2>
    <p style="font-weight:700">${r.firSeq.map(f => esc(f.code)).join(' → ')}</p>
    ${r.fpl?.firs?.length ? `<p class="sub">FPL EET/: ${r.fpl.firs.map(f => esc(f.fir + ' ' + f.eet)).join(' · ')}</p>` : ''}
    ${r.moca ? `<div class="alert ${r.moca.legs ? 'warn' : 'ok'}">${r.moca.legs ? `MOCA &gt; ${r.moca.limit}: ${r.moca.legs} bacak işaretli · en yüksek ${r.moca.max.v} (${(r.moca.max.v * 100).toLocaleString('tr-TR')} ft) ${esc(r.moca.max.wpt)} / ${esc(r.moca.max.awy)}` : `MOCA ${r.moca.limit} üzerinde bacak yok`}</div>` : ''}
    ${r.states.map(s => `<div class="alert ${s.region ? (s.diff && s.diff !== '-' ? 'warn' : 'ok') : ''}"><b>${esc(s.state || '?')}</b> (${esc(s.firs.join(' '))}) — ${s.region ? `${s.diff && s.diff !== '-' ? 'ICAO DIFF s.' + esc(s.diff) : 'ICAO STD'} · Emergency s.${esc(s.emerg)} · ${esc(s.region)}` : 'NOT FOUND IN DOC - MANUAL CHECK (Jeppesen bölgesi yüklü değil)'}</div>`).join('')}
  </div>

  <div class="card sec"><h2>NOTAM</h2><p>${r.notams.nin} IN EFFECT · ${r.notams.nout} OUT OF PERIOD · <b>${r.notams.crit.length}</b> kritik (pist / yaklaşma / performans)</p>
    <div class="scroll"><table><tbody>${r.notams.crit.slice(0, 25).map(n => `<tr><td class="mono"><b>${esc(n.ap)}</b></td><td>${n.cats.map(x => `<span class="pill info">${x}</span>`).join(' ')}</td><td style="font-size:14px">${esc(n.txt.slice(0, 140))}</td></tr>`).join('')}</tbody></table></div>
    ${r.notams.crit.length > 25 ? `<p class="sub">+${r.notams.crit.length - 25} tanesi PDF'te işaretli.</p>` : ''}</div>`;
  v.onclick = async e => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const a = b.dataset.act;
    if (a === 'open') openPdf(id, false);
    if (a === 'share') openPdf(id, true);
    if (a === 'del') { if (b.dataset.sure) { await DB.del('plans', id); await DB.del('files', 'ofp:' + id); await DB.del('files', 'out:' + id); location.hash = 'home'; } else { b.dataset.sure = 1; b.textContent = 'Silmek için tekrar dokun'; } }
    if (a === 'rerun' || a === 'vt') {
      const ov = { ...(p.overrides || {}), chartVT: { ...(p.overrides?.chartVT || {}) } };
      if (a === 'vt') v.querySelectorAll('select[data-vt]').forEach(s => { if (s.value) ov.chartVT[s.dataset.vt] = s.value; });
      const blob = await DB.get('files', 'ofp:' + id);
      try { await runReview(id, new Uint8Array(await blob.arrayBuffer()), ov); renderPlan(id); toast('Yeniden işlendi.'); } catch (err) { prog(false); toast('Hata: ' + (err.message || err)); }
    }
  };
}

/* ---------------- offline / service worker ---------------- */
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').then(() => navigator.serviceWorker.ready).then(() => {
    $('offline').textContent = 'Offline hazır ✓'; $('offline').className = 'pill ok';
  }).catch(() => { $('offline').textContent = 'Offline önbellek kurulamadı'; $('offline').className = 'pill warn'; });
} else { $('offline').textContent = 'Bu tarayıcı offline desteklemiyor'; $('offline').className = 'pill warn'; }

route();
