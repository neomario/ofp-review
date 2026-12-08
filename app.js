import { reviewOFP, indexJeppPage, DEFAULT_SETTINGS, melSection, readRevision } from './engine.js';
import { renderTools } from './tools.js';

{
const pdfjsLib = window.pdfjsLib;
pdfjsLib.GlobalWorkerOptions.workerSrc = './pdf.worker.min.js';
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const MON = 'JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split(' ');
const hm = iso => { if (!iso) return '--:--'; const d = new Date(iso); return String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0'); };
const dmy = iso => { const d = new Date(iso); return String(d.getUTCDate()).padStart(2, '0') + ' ' + MON[d.getUTCMonth()] + ' ' + String(d.getUTCFullYear()).slice(2); };
const day = ms => { const d = new Date(ms); return String(d.getDate()).padStart(2, '0') + '.' + String(d.getMonth() + 1).padStart(2, '0') + '.' + d.getFullYear(); };
const LIM = 19.5 * 1048576;   // asset cap is 20 MiB
const DV = 2;                 // derived-index version

const MEL_SLOTS = [
  { k: 'mel777', cat: 'mel777', t: '777', no: '10-1', n: 'MEL / DDG / CDL · 777', d: '773ER / 77W · 777F' },
  { k: 'mel787', cat: 'mel787', t: '787', no: '10-2', n: 'MEL / DDG / CDL · 787', d: '787-9 (789)' },
];
const JEPP = [['general', 'General', 'ICAO FPL Item 10/18/19 kodları'], ['africa', 'Africa'], ['eeasia', 'Eastern Europe / Asia'], ['europe', 'Europe'], ['mideast', 'Middle East'], ['namerica', 'North America'], ['pacific', 'Pacific'], ['samerica', 'South America']]
  .map(([k, n, d], i) => ({ k, cat: 'jepp', slot: k, n, d: d || '', no: '30-' + (i + 1) }));
const OTHER = { wx: 'WX limitleri', parta: 'Part A', partb: 'Part B', partc: 'Part C', sample: 'Örnek plan', ofp: 'OFP', reg: 'Regülasyon', other: 'Diğer' };

let db = null, assets = null;
let docs = [], texts = {}, derived = {}, plans = {}, settings = { ...DEFAULT_SETTINGS };
const loaded = { docs: false, texts: false, derived: false, plans: false };

/* ---------------- UI helpers ---------------- */
let tT; function toast(m, ms = 5000) { const t = $('toast'); t.textContent = m; t.classList.remove('hidden'); clearTimeout(tT); tT = setTimeout(() => t.classList.add('hidden'), ms); }
let lastStep = '';
function prog(on, title, f, sub) { $('ov').classList.toggle('hidden', !on); if (title) $('pt').textContent = title; if (f != null) $('pb').style.width = Math.round(f * 100) + '%'; $('ps').textContent = sub || ''; if (on) { lastStep = [title, sub, f != null ? Math.round(f * 100) + '%' : ''].filter(Boolean).join(' · '); if (ls.get('ofpBusy')) ls.set('ofpStep', lastStep); } }

/* error reporting: every failure is shown in a card that stays, and saved to the 'errors' collection so it can be diagnosed later */
const ls = { get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) { } } };
async function logError(where, e, extra = {}) {
  const rec = { at: Date.now(), where, msg: String(e?.message || e).slice(0, 500), stack: String(e?.stack || '').slice(0, 1500), step: lastStep, ua: navigator.userAgent.slice(0, 200), mem: navigator.deviceMemory || null, ...extra };
  console.error(where, e);
  showError(`${where}: ${rec.msg}`, rec.step);
  try { await db?.collection('errors').doc('e' + rec.at.toString(36)).set(rec); } catch (x) { }
}
function showError(msg, step) {
  let c = $('errCard');
  if (!c) { c = document.createElement('div'); c.id = 'errCard'; c.className = 'card'; c.style.cssText = 'position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:40;width:min(640px,94vw);padding:16px 18px;border-color:var(--mag);display:grid;gap:8px'; document.body.append(c); }
  c.innerHTML = `<b style="color:var(--mag)">İnceleme tamamlanamadı</b><div class="mono" style="font-size:13px;overflow-wrap:anywhere">${esc(msg)}</div>${step ? `<div class="sub" style="font-size:13px">Son adım: ${esc(step)}</div>` : ''}<div class="sub" style="font-size:13px">${window.OFP_LOCAL ? 'Metni kopyalayıp Claude\'a gönderebilirsin.' : 'Hata kaydedildi; Claude\'a "hata verdi" demen yeterli, kaydı okuyabilir.'}</div><div style="display:flex;gap:8px"><button data-x="copy">Metni kopyala</button><button data-x="close">Kapat</button></div>`;
  c.onclick = e => { const x = e.target.dataset.x; if (x === 'close') c.remove(); if (x === 'copy') navigator.clipboard?.writeText(msg + (step ? '\n' + step : '')).then(() => toast('Kopyalandı'), () => { }); };
}
addEventListener('unhandledrejection', e => { if (ls.get('ofpBusy')) logError('unhandled', e.reason); });

/* ---------------- library model (same storage as the old library page) ---------------- */
const tidOf = d => d.tid || d.asset;
function groups() {
  const G = {};
  for (const d of docs) {
    const t = tidOf(d);
    const g = G[t] ??= { tid: t, cat: d.cat, slot: d.slot || '', name: d.name, title: d.title, total: d.total || null, at: d.at, parts: [] };
    const [a, b] = (d.pages || '').split('-').map(Number);
    g.parts.push({ asset: d.asset, part: d.part || 1, from: a || 1, to: b || 1e9, size: d.size || 0 });
    g.at = Math.max(g.at || 0, d.at || 0);
  }
  for (const g of Object.values(G)) { g.parts.sort((x, y) => x.part - y.part); g.size = g.parts.reduce((s, p) => s + p.size, 0); g.pages = texts[g.tid]?.pages || g.total || null; }
  return Object.values(G);
}
const slotGroup = (cat, slot) => groups().filter(g => g.cat === cat && (!slot || g.slot === slot)).sort((a, b) => b.at - a.at)[0] || null;

// no byte cache: library parts are up to 20 MB each and are fetched only while their pages are copied
const blobBytes = id => fetch('/_blob/' + id).then(r => { if (!r.ok) throw new Error('dosya okunamadı (' + r.status + ')'); return r.arrayBuffer(); }).then(b => new Uint8Array(b));
const partSrc = g => async pi => {
  const p = g.parts.find(x => pi + 1 >= x.from && pi + 1 <= x.to);
  if (!p) return null;
  return { key: p.asset, idx: pi + 1 - p.from, load: () => blobBytes(p.asset) };
};

async function pageTexts(g, onP) {
  const t = texts[g.tid];
  if (!t) throw new Error(`${g.name}: metin indeksi yok`);
  const out = new Array(t.pages).fill('');
  let k = 0;
  for (const c of t.chunks) {
    const s = await (await fetch('/_blob/' + c.a)).text();
    const parts = s.split(/=== PAGE (\d+) ===\n/);
    for (let i = 1; i < parts.length; i += 2) out[+parts[i] - 1] = parts[i + 1] || '';
    onP?.(++k / t.chunks.length);
  }
  return out;
}

/* derived index (MEL page texts + sections / Jeppesen country index), stored once as a JSON asset */
async function ensureDerived(g, kind, label) {
  const d0 = derived[g.tid];
  if (d0 && d0.v === DV) return d0;
  const pages = await pageTexts(g, f => prog(true, 'Doküman hazırlanıyor', f * 0.9, `${label} · metin okunuyor`));
  let payload, info = {};
  if (kind === 'mel') {
    const secs = pages.map(t => melSection(t));
    const counts = {}; for (const s of secs) counts[s] = (counts[s] || 0) + 1;
    payload = { pages: pages.map(t => t.replace(/\s+/g, ' ')), secs };
    info = { counts, rev: readRevision(pages, false), warn: !counts.MEL ? 'MEL sayfaları tanınmadı — format değişmiş olabilir' : !counts.DDG ? 'DDG / MMEL bölümü bulunamadı' : null };
  } else {
    const idx = pages.map(t => indexJeppPage(t));
    const fpl = g.slot === 'general' ? pages.map((t, i) => /ITEM\s*1[089]\b/.test(t) && /EQUIPMENT|CAPABILIT|PBN\/|SURVIVAL|EMERGENCY RADIO/.test(t) ? i : -1).filter(i => i >= 0) : [];
    const states = new Set(idx.filter(Boolean).map(o => o.c)).size;
    payload = { idx };
    info = { states, fpl, rev: readRevision(pages, true), warn: g.slot !== 'general' && !states ? 'Ülke sayfaları tanınmadı — format değişmiş olabilir' : g.slot === 'general' && !fpl.length ? 'ICAO FPL kod sayfaları bulunamadı' : null };
  }
  prog(true, 'Doküman hazırlanıyor', 0.95, `${label} · indeks kaydediliyor`);
  const r = await assets.upload(new Blob([JSON.stringify(payload)], { type: 'application/json' }), { type: 'application/json' });
  if (d0?.asset) try { await assets.delete(d0.asset); } catch (e) { }
  const doc = { tid: g.tid, v: DV, kind, asset: r.id, at: Date.now(), ...info };
  await db.collection('derived').doc(g.tid).set(doc);
  derived[g.tid] = doc;
  return doc;
}

function currentSources() {
  const out = [];
  for (const s of MEL_SLOTS) { const g = slotGroup(s.cat); if (g) { const d = derived[g.tid]; out.push(`${s.t} MEL ${d?.rev || 'imported ' + day(g.at)}`); } }
  for (const s of JEPP) { const g = slotGroup('jepp', s.slot); if (g) { const d = derived[g.tid]; out.push(`JEPP ${s.n.toUpperCase()} ${d?.rev || 'imported ' + day(g.at)}`); } }
  return out;
}

let libCache = null;
async function buildLib() {
  const key = JSON.stringify(groups().map(g => g.tid + (derived[g.tid]?.asset || '')));
  if (libCache?.key === key) return libCache.L;
  const L = { mel: {}, jepp: [], sources: [] };
  // MEL text is loaded only for the aircraft type of the plan (the engine calls loadMel)
  L.loadMel = async t => {
    if (L.mel[t]) return;
    const s = MEL_SLOTS.find(x => x.t === t), g = s && slotGroup(s.cat);
    if (!g || !texts[g.tid]) return;
    const d = await ensureDerived(g, 'mel', s.n);
    prog(true, 'Plan inceleniyor', 0.6, s.n + ' yükleniyor');
    const data = await (await fetch('/_blob/' + d.asset)).json();
    L.mel[t] = { pages: data.pages, secs: data.secs, src: partSrc(g) };
  };
  for (const s of JEPP) {
    const g = slotGroup('jepp', s.slot); if (!g || !texts[g.tid]) continue;
    const d = await ensureDerived(g, 'jepp', 'Jeppesen ' + s.n);
    prog(true, 'Kütüphane yükleniyor', 0.08, 'Jeppesen ' + s.n);
    const data = await (await fetch('/_blob/' + d.asset)).json();
    L.jepp.push({ name: s.n.toUpperCase(), slot: s.slot, rev: d.rev || null, idx: data.idx, src: partSrc(g) });
    if (s.slot === 'general' && d.fpl?.length) L.fplRef = { pages: d.fpl, src: partSrc(g) };
  }
  L.sources = currentSources();
  libCache = { key, L };
  return L;
}

/* ---------------- OCR (SIGWX "VALID AT") ---------------- */
let tw = null, ocrBroken = false;
const withTimeout = (pr, ms) => Promise.race([pr, new Promise((_, rej) => setTimeout(() => rej(new Error('OCR zaman aşımı')), ms))]);
async function ocrPage(n, p, doc) {
  // OCR failure must never block the review: the chart is then marked "VT okunamadı" and VT can be picked by hand
  if (ocrBroken) return '';
  try { return await withTimeout(ocrRun(n, doc), 90000); } catch (e) { console.warn('OCR', e); ocrBroken = true; return ''; }
}
async function ocrRun(n, doc) {
  if (!tw) {
    // language data ships as base64 text (the artifact host does not serve .gz); handed to tesseract as bytes
    const b = atob(await (await fetch('./eng.traineddata.b64.txt')).text()), data = new Uint8Array(b.length);
    for (let i = 0; i < b.length; i++) data[i] = b.charCodeAt(i);
    tw = await Tesseract.createWorker([{ code: 'eng', data }], 1, { workerPath: './tesseract-worker.min.js', corePath: './', cacheMethod: 'none', workerBlobURL: false });
  }
  const page = await doc.getPage(n);
  const vp = page.getViewport({ scale: 2 });
  const c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
  await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
  // legend box first (lower-left of the chart), whole page only if VT is not found there
  let { data } = await tw.recognize(c, { rectangle: { left: 0, top: Math.round(c.height * 0.54), width: Math.round(c.width * 0.42), height: Math.round(c.height * 0.42) } });
  if (!/VALID\s*AT/i.test(data.text)) ({ data } = await tw.recognize(c));
  c.width = c.height = 1;
  return data.text;
}

/* ---------------- review ---------------- */
const STEP_TR = { 'Reading OFP': 'Plan okunuyor', 'Highlighting plan': 'Plan işaretleniyor', 'NOTAMs': "NOTAM'lar değerlendiriliyor", 'Weather': 'Hava durumu ve limitler', 'MEL': 'MEL / DDG aranıyor', 'RAIM / fuel': 'RAIM ve yakıt', 'SIGWX charts': 'SIGWX haritaları', 'Jeppesen state rules': 'Jeppesen state rules', 'Building PDF': 'PDF oluşturuluyor', 'Done': 'Kaydediliyor' };
function trimReport(r) {
  const x = { ...r };
  x.notams = { ...r.notams, crit: r.notams.crit.slice(0, 40).map(c => ({ ap: c.ap, id: c.id, cats: c.cats, txt: c.txt.slice(0, 160) })) };
  delete x.links; delete x.charts;
  x.raim = { found: r.raim.found, alerts: r.raim.alerts.slice(0, 20) };
  return x;
}
async function runReview({ id, ofpBytes, ofpAsset, created, vt = {}, old }) {
  prog(true, 'Plan inceleniyor', 0);
  $('errCard')?.remove();
  ls.set('ofpBusy', JSON.stringify({ at: Date.now(), size: ofpBytes.length }));
  try { return await reviewCore({ id, ofpBytes, ofpAsset, created, vt, old }); }
  finally { ls.set('ofpBusy', null); try { await tw?.terminate(); } catch (e) { } tw = null; ocrBroken = false; }
}
async function reviewCore({ id, ofpBytes, ofpAsset, created, vt, old }) {
  const L = await buildLib();
  const t0 = performance.now();
  const res = await reviewOFP({
    ofpBytes, pdfjs: pdfjsLib, PDFLib: window.PDFLib, lib: L, ocr: ocrPage, settings, overrides: { chartVT: vt },
    onProgress: (s, f) => prog(true, STEP_TR[s] || (s.startsWith('Reading SIGWX') ? 'SIGWX okunuyor (OCR)' : s), f),
  });
  prog(true, 'Kaydediliyor', 0.97);
  let out = null, localUrl = null;
  if (res.pdf.length <= LIM) out = (await assets.upload(new Blob([res.pdf], { type: 'application/pdf' }), { type: 'application/pdf' })).id;
  else localUrl = URL.createObjectURL(new Blob([res.pdf], { type: 'application/pdf' }));
  if (!ofpAsset && ofpBytes.length <= LIM) ofpAsset = (await assets.upload(new Blob([ofpBytes], { type: 'application/pdf' }), { type: 'application/pdf' })).id;
  if (old?.out && old.out !== out) try { await assets.delete(old.out); } catch (e) { }
  const rec = { id, created: created || Date.now(), updated: Date.now(), fileName: res.fileName, out, ofp: ofpAsset || null, vt, secs: Math.round((performance.now() - t0) / 1000), report: trimReport(res.report) };
  await db.collection('plans').doc(id).set(rec);
  plans[id] = { ...rec, localUrl };
  prog(false);
  if (localUrl) toast('İşaretli PDF 20 MB sınırını aştığı için sadece bu oturumda açılabilir.', 8000);
  return id;
}
async function addPlan(file) {
  if (!file) return;
  if (!db || !assets) { toast('Depolama bağlantısı yok; sayfayı yenile.'); return; }
  if (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') { toast('Plan PDF olmalı.'); return; }
  const id = 'p' + Date.now().toString(36);
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    await runReview({ id, ofpBytes: bytes });
    location.hash = 'plan-' + id;
  } catch (e) { prog(false); logError('İnceleme', e, { file: file.name, size: file.size }); }
}
$('ofpIn').addEventListener('change', e => { addPlan(e.target.files[0]); e.target.value = ''; });
const add = $('add');
add.addEventListener('dragover', e => { e.preventDefault(); add.classList.add('over'); });
add.addEventListener('dragleave', () => add.classList.remove('over'));
add.addEventListener('drop', e => { e.preventDefault(); add.classList.remove('over'); addPlan(e.dataTransfer.files[0]); });

/* ---------------- routing ---------------- */
// a section or tab missing from an older cached index.html is created here, so a half-finished update cannot blank the app
function sec(id) {
  let el = $(id);
  if (!el) { el = document.createElement('section'); el.id = id; el.className = 'hidden'; (document.querySelector('main') || document.body).append(el); }
  return el;
}
function ensureTabs() {
  const nav = document.querySelector('nav.tabs');
  if (nav && !nav.querySelector('[data-tab="tools"]')) { const a = document.createElement('a'); a.href = '#tools'; a.dataset.tab = 'tools'; a.textContent = 'Araçlar'; nav.append(a); }
}
function route() {
  ensureTabs();
  const h = location.hash.replace('#', '') || 'home';
  const plan = h.startsWith('plan-') ? h.slice(5) : null;
  $('v-home').classList.toggle('hidden', h !== 'home');
  $('v-library').classList.toggle('hidden', h !== 'library');
  sec('v-tools').classList.toggle('hidden', !h.startsWith('tools'));
  $('v-plan').classList.toggle('hidden', !plan);
  document.querySelectorAll('.tabs a').forEach(a => a.setAttribute('aria-current', (a.dataset.tab === h || (plan && a.dataset.tab === 'home') || (h.startsWith('tools') && a.dataset.tab === 'tools')) ? 'page' : 'false'));
  render();
}
addEventListener('hashchange', () => { route(); window.scrollTo(0, 0); });
function render() {
  const h = location.hash.replace('#', '') || 'home';
  if (h === 'home') renderHome();
  else if (h === 'library') renderLibrary();
  else if (h.startsWith('plan-')) renderPlan(h.slice(5));
  else if (h.startsWith('tools')) { const el = sec('v-tools'); const np = String(Object.keys(plans).length); if (el.dataset.tab !== h || el.dataset.np !== np || !el.innerHTML) { el.dataset.tab = h; el.dataset.np = np; renderTools(el, h.split('-')[1], plans); } }
}

/* ---------------- home ---------------- */
function chips(r) {
  const o = [];
  o.push(r.raim?.found ? (r.raim.alerts.length ? `<span class="pill no">RAIM ${r.raim.alerts.length} ALERT</span>` : '<span class="pill ok">RAIM PASS</span>') : '<span class="pill warn">RAIM ?</span>');
  const bad = (r.wx || []).filter(w => w.status !== 'IN').length;
  o.push(bad ? `<span class="pill warn">WX ${bad} UYARI</span>` : '<span class="pill ok">WX OK</span>');
  o.push(`<span class="pill info">NOTAM ${r.notams?.crit.length || 0} KRİTİK</span>`);
  const sig = r.sigwx || [], unk = sig.filter(s => s.status === 'UNKNOWN').length;
  o.push(unk ? `<span class="pill warn">SIGWX ${unk} OKUNAMADI</span>` : `<span class="pill info">SIGWX ${sig.filter(s => s.status === 'IN').length}/${sig.length}</span>`);
  if (r.mel?.length) o.push(`<span class="pill ${r.mel.every(m => m.type) ? 'info' : 'warn'}">MEL ${r.mel.length}</span>`);
  if (r.moca?.legs) o.push(`<span class="pill warn">MOCA ${r.moca.max?.v}</span>`);
  if (r.oceanic?.length) o.push(`<span class="pill info">OEP ${esc(r.oceanic[0].oep)}</span>`);
  return o.join('');
}
function renderHome() {
  const jn = JEPP.filter(s => slotGroup('jepp', s.slot)).length;
  $('libline').innerHTML = `<span class="pill ${slotGroup('mel777') ? 'ok' : 'no'}">777 MEL</span><span class="pill ${slotGroup('mel787') ? 'ok' : 'no'}">787 MEL</span><span class="pill ${jn === JEPP.length ? 'ok' : jn ? 'warn' : 'no'}">JEPPESEN ${jn}/${JEPP.length}</span>`;
  const ps = Object.values(plans).sort((a, b) => b.created - a.created);
  $('histCount').textContent = ps.length ? ps.length + ' plan' : '';
  if (!loaded.plans) { $('hist').innerHTML = '<div class="card empty">Yükleniyor…</div>'; return; }
  $('hist').innerHTML = ps.length ? ps.map(p => {
    const c = p.report.core;
    const delayed = c.etd && c.std && c.etd !== c.std;
    return `<a class="card plan" href="#plan-${esc(p.id)}">
      <div class="fl">${esc(c.flt)} <span class="rt">${esc(c.depI || c.dep)} – ${esc(c.destI || c.dest)}</span></div>
      <span class="go" aria-hidden="true">›</span>
      <div><div class="mono" style="font-size:16px">${dmy(c.std)} · <b>${hm(c.std)}–${hm(c.sta)}Z</b> · Blok <b>${esc(c.blk || '--:--')}</b>${delayed ? ` · <b style="color:var(--mag)">ETD ${hm(c.etd)}Z</b>` : ''}</div>
      <div class="meta">${esc(c.reg || '')} · ${esc(c.type || '')} · ${esc(c.dep)}/${esc(c.dest)}</div></div>
      <div class="chips">${chips(p.report)}</div></a>`;
  }).join('') : '<div class="card empty">Henüz plan yok. Soldaki alandan bir OFP ekle.</div>';
}

/* ---------------- plan detail ---------------- */
function isStale(p) { const s = p.report.sources; if (!s) return false; return JSON.stringify([...s].sort()) !== JSON.stringify(currentSources().sort()); }
function renderPlan(id) {
  const v = $('v-plan'), p = plans[id];
  if (!p) { v.innerHTML = loaded.plans ? '<div class="card empty">Plan bulunamadı. <a href="#home">Planlara dön</a></div>' : '<div class="card empty">Yükleniyor…</div>'; return; }
  const r = p.report, c = r.core;
  const pdfUrl = p.out ? '/_blob/' + p.out : p.localUrl;
  const alerts = [];
  if (r.raim.found && !r.raim.alerts.length) alerts.push(['ok', 'ALL RAIM PASS']);
  if (!r.raim.found) alerts.push(['warn', 'RAIM: NOT FOUND IN DOC - MANUAL CHECK']);
  for (const a of r.raim.alerts) alerts.push(['', 'RAIM ALERT: ' + a]);
  for (const w of r.wx.filter(w => w.status !== 'IN')) alerts.push([w.status === 'OUT' ? '' : 'warn', `${w.icao} (${w.role}) ${w.status}: ${w.msgs.slice(0, 2).join('; ')}`]);
  if (c.toAltLabel && c.toAltRoute && c.toAltLabel !== c.toAltRoute) alerts.push(['warn', `T/O ALTN uyuşmazlığı: etiket ${c.toAltLabel}, rota ${c.toAltRoute}`]);
  for (const m of r.mel) alerts.push([m.type ? 'warn' : '', `MEL ${m.ref} ${m.desc}: ${m.type ? `${m.type}${m.cat ? ' CAT ' + m.cat : ''} – ${m.remark || m.flags}` : 'NOT FOUND IN DOC - MANUAL CHECK'}`]);
  if (r.moca?.legs) alerts.push(['warn', `MOCA > ${r.moca.limit}: ${r.moca.legs} bacak · en yüksek ${r.moca.max.v} (${(r.moca.max.v * 100).toLocaleString('tr-TR')} ft) ${r.moca.max.wpt} / ${r.moca.max.awy}`]);
  const vtOpts = sel => { const base = new Date(c.etd); const o = []; for (let d = -1; d <= 1; d++) for (const h of [0, 6, 12, 18]) { const t = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate() + d, h)); const iso = t.toISOString(); o.push(`<option value="${iso}"${sel === iso ? ' selected' : ''}>${dmy(iso)} ${String(h).padStart(2, '0')}Z</option>`); } return o.join(''); };
  const oc = r.oceanic?.[0];
  v.innerHTML = `
  <div class="card dhead">
    <div class="row"><span class="big">${esc(c.flt)}</span><span class="big" style="color:var(--blue)">${esc(c.depI)} – ${esc(c.destI)}</span><span class="sub">${esc(c.dep)} → ${esc(c.dest)} · ${dmy(c.std)}</span></div>
    <div class="kv">
      <div><small>STD – STA</small><b class="mono">${hm(c.std)}–${hm(c.sta)}Z</b></div>
      <div><small>Planlı blok</small><b class="mono">${esc(c.blk)}</b></div>
      <div><small>ETD / ETA</small><b class="mono">${hm(c.etd)} / ${hm(c.eta)}Z</b></div>
      <div><small>Uçak</small><b>${esc(c.reg)} · ${esc(c.type)}</b></div>
      <div><small>Alternatifler</small><b>${esc([c.altn, ...(c.destAlts || []).filter(a => a !== c.altn)].filter(Boolean).join(', ') || '-')}</b></div>
      <div><small>Trip / G/S</small><b class="mono">${esc(c.fuel?.TRIP?.t || '-')} · ${r.gs ? Math.round(r.gs) + ' kt' : '-'}</b></div>
    </div>
    <div class="actions">${pdfUrl ? `<a class="btn pri" href="${esc(pdfUrl)}" target="_blank" rel="noopener">İşaretli PDF'i aç</a>` : '<span class="pill warn">PDF yok — yeniden işle</span>'}<button data-act="rerun">Yeniden işle</button><button class="danger" data-act="del">Sil</button></div>
    <span class="sub">${p.secs ? p.secs + ' sn içinde işlendi · ' : ''}${r.verify.total} sayfa · ${r.verify.page1Fits ? 'briefing tek sayfa ✓' : 'briefing taşıyor!'} · ${r.verify.linksValid ? 'linkler ✓' : 'link hatası!'}</span>
  </div>
  ${isStale(p) ? `<div class="alert warn" style="display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin-top:14px"><b style="flex:1;min-width:220px">Kütüphane bu incelemeden sonra güncellendi (yeni MEL / Jeppesen revizyonu). Güncel dokümanlarla yeniden işle.</b><button class="pri" data-act="rerun">Yeniden işle</button></div>` : ''}
  <div class="card sec"><h2>Kritik uyarılar</h2>${alerts.map(([k, t]) => `<div class="alert ${k}">${esc(t)}</div>`).join('')}</div>
  <div class="card sec"><h2>Hava ve limitler</h2><div class="scroll"><table class="stack"><thead><tr><th>ICAO</th><th>Rol</th><th>WX penceresi</th><th>Son gözlem</th><th>Durum</th></tr></thead><tbody>
    ${r.wx.map(w => `<tr><td class="mono"><b>${esc(w.icao)}</b></td><td>${esc(w.role)}</td><td class="mono">${esc(w.win)}</td><td class="mono" style="font-size:13px">${esc(w.key)}</td><td><span class="pill ${w.status === 'IN' ? 'ok' : w.status === 'OUT' ? 'no' : 'warn'}">${esc(w.status)}</span>${w.msgs.length ? `<div class="sub" style="font-size:13px">${esc(w.msgs[0])}</div>` : ''}</td></tr>`).join('')}
  </tbody></table></div></div>
  <div class="card sec"><h2>SIGWX haritaları</h2><p class="sub">Geçerlilik VT ±${settings.sigwxHalfValidity} saat · ortalama G/S = GD ÷ trip süresi (${r.gs ? Math.round(r.gs) : '-'} kt).</p>
    ${r.sigwx.map(s => `<div class="chart"><b class="mono">PDF s.${s.page + (r.nb || 2)}</b>
      ${s.status === 'IN' ? `<span class="pill info">GEÇERLİ ${hm(s.f0)}–${hm(s.f1)}Z</span><span>${Math.round(s.d0)}–${Math.round(s.d1)} NM</span>` : s.status === 'OUT' ? '<span class="pill plain">OUT OF VALIDITY</span>' : '<span class="pill warn">VT OKUNAMADI</span>'}
      <select data-vt="${s.page}" aria-label="VT">${s.vt || p.vt?.[s.page] ? '' : '<option value="">VT seç…</option>'}${vtOpts(p.vt?.[s.page] || s.vt)}</select></div>`).join('') || '<p class="sub">SIGWX haritası bulunamadı.</p>'}
    ${r.sigwx.length ? '<div style="margin-top:10px"><button data-act="vt">VT değişikliklerini uygula</button></div>' : ''}</div>
  <div class="card sec"><h2>FIR & contingency prosedürleri</h2>
    <p style="font-weight:700">${r.firSeq.map(f => esc(f.code) + (f.at ? ' <span class="mono" style="font-weight:400;color:var(--mute)">' + hm(f.at) + 'Z</span>' : '')).join(' → ')}</p>
    ${(r.fir?.rev || []).map(x => `<div class="alert ${x.status === 'OK' ? 'ok' : x.status === 'DIFF' ? 'bad' : 'warn'}">Jeppesen ${esc(x.name)}: kurallar ${esc(x.issue)} baskısından · kütüphanede ${esc(x.lib || 'yok')}${x.status === 'DIFF' ? ' — REVİZYON DEĞİŞTİ, sayfaları kontrol et' : x.status === 'OK' ? ' ✓' : ''}</div>`).join('')}
    ${r.fir?.events?.length ? `<div class="scroll"><table><thead><tr><th>#</th><th>Saat</th><th>Ne zaman</th><th>Yapılacak</th></tr></thead><tbody>${r.fir.events.map(e => `<tr><td><b>${e.n}</b></td><td class="mono">${esc(e.time)}</td><td><span class="pill ${e.kind === 'cpdlc' ? 'info' : e.kind === 'level' ? 'warn' : 'no'}">${esc(e.label)}</span></td><td style="font-size:14px">${esc(e.txt)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="sub">Sınırlardan önce özel çağrı gerekmiyor (ICAO STD) veya ülke henüz derlenmedi.</p>'}
    ${r.fir?.missing?.length ? `<p class="sub">Henüz derlenmemiş ülkeler (yalnızca Jeppesen sayfa referansı): ${esc(r.fir.missing.join(', '))}</p>` : ''}
    ${r.fir?.absent?.length ? `<p class="sub">Jeppesen cildi kütüphanede yok: ${esc(r.fir.absent.join(', '))}</p>` : ''}
    ${r.fir?.auto?.length ? `<p class="sub">Otomatik çıkarılan, gözden geçirilmemiş kurallar (doğrula): ${esc(r.fir.auto.join(', '))}</p>` : ''}
    <p class="sub">Ülke bazında giriş, en-route, contingency ve haberleşme arızası kuralları PDF'in 2. sayfasından itibaren.</p>
    ${r.fpl?.firs?.length ? `<p class="sub">FPL EET/: ${r.fpl.firs.map(f => esc(f.fir + ' ' + f.eet)).join(' · ')}</p>` : ''}
    ${r.states.map(s => `<div class="alert ${s.region ? (s.diff && s.diff !== '-' ? 'warn' : 'ok') : ''}"><b>${esc(s.state || '?')}</b> (${esc(s.firs.join(' '))}) — ${s.region ? `${s.diff && s.diff !== '-' ? 'ICAO DIFF s.' + esc(s.diff) : 'ICAO STD'} · Emergency s.${esc(s.emerg)} · ${esc(s.region)}` : 'NOT FOUND IN DOC - MANUAL CHECK (Jeppesen bölgesi yüklü değil)'}</div>`).join('')}
  </div>
  ${oc ? `<div class="card sec"><h2>Okyanus geçişi (OEP → EXIT)</h2><p class="sub">OEP ${esc(oc.oep)} → EXIT ${esc(oc.exit)} · nav log'da mavi kutularla işaretli; CDU ile ±2° / ±2 NM kontrol et.</p>
    <div class="scroll"><table><thead><tr><th>Bacak</th><th>MT</th><th>Mesafe</th><th>Satır</th></tr></thead><tbody>${oc.legs.map(l => `<tr><td class="mono">${esc(l.from)} → ${esc(l.to)}</td><td class="mono">${esc(l.mt)}</td><td class="mono" style="color:var(--blue);font-weight:700">${l.dist} NM</td><td>${l.rows}</td></tr>`).join('')}</tbody></table></div></div>` : ''}
  ${r.mel.length ? `<div class="card sec"><h2>MEL / DDG / MMEL / CDL</h2>${r.mel.map(m => `<div style="padding:8px 0;border-bottom:1px solid var(--soft)"><div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap"><b class="mono">${esc(m.ref)}</b><span class="pill ${m.type ? 'info' : 'no'}">${esc(m.type || 'BULUNAMADI')}</span></div><div>${esc(m.desc)}</div>${m.type ? `<div class="sub" style="font-size:13px">MEL s.${esc(m.melPages)} · DDG s.${esc(m.ddgPages)}${m.cdlPages !== '-' ? ' · CDL s.' + esc(m.cdlPages) : ''}${m.mmel.length ? ' · MMEL ref: ' + esc(m.mmel.join(', ')) : ''}${m.appendixPage ? ' · PDF s.' + m.appendixPage : ''}</div>` : ''}</div>`).join('')}</div>` : ''}
  ${r.sources?.length ? `<div class="card sec"><h2>Kullanılan kaynaklar</h2>${r.sources.map(s => `<div class="mono" style="font-size:13px">${esc(s)}</div>`).join('')}</div>` : ''}
  <div class="card sec"><h2>NOTAM</h2><p>${r.notams.nin} IN EFFECT · ${r.notams.nout} OUT OF PERIOD · <b>${r.notams.crit.length}</b> kritik (pist / yaklaşma / performans)</p>
    <div class="scroll"><table class="stack"><thead><tr><th>Meydan</th><th>Tür</th><th>NOTAM</th></tr></thead><tbody>${r.notams.crit.slice(0, 25).map(n => `<tr><td class="mono"><b>${esc(n.ap)}</b></td><td>${n.cats.map(x => `<span class="pill info">${esc(x)}</span>`).join(' ')}</td><td style="font-size:14px">${esc(n.txt.slice(0, 140))}</td></tr>`).join('')}</tbody></table></div></div>`;
  v.onclick = async e => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const a = b.dataset.act;
    if (a === 'del') {
      if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Silmek için tekrar dokun'; return; }
      try { for (const x of [p.out, p.ofp]) if (x) await assets.delete(x); await db.collection('plans').doc(id).delete(); delete plans[id]; location.hash = 'home'; } catch (err) { toast('Silinemedi: ' + (err.message || err)); }
    }
    if (a === 'rerun' || a === 'vt') {
      if (!p.ofp) { toast('Orijinal OFP saklanmadı (20 MB üstü); planı yeniden ekle.'); return; }
      const vt = { ...(p.vt || {}) };
      if (a === 'vt') v.querySelectorAll('select[data-vt]').forEach(s => { if (s.value) vt[s.dataset.vt] = s.value; });
      try { const bytes = await blobBytes(p.ofp); await runReview({ id, ofpBytes: bytes, ofpAsset: p.ofp, created: p.created, vt, old: p }); renderPlan(id); toast('Yeniden işlendi.'); }
      catch (err) { prog(false); logError('Yeniden işleme', err); }
    }
  };
}

/* ---------------- library ---------------- */
function slotCard(s, cat) {
  const g = slotGroup(cat, s.slot), d = g ? derived[g.tid] : null, t = g ? texts[g.tid] : null;
  const st = !g ? '<span class="pill no">EKSİK</span>' : !t ? '<span class="pill warn">METİN YOK</span>' : `<span class="pill ok">${g.pages || '?'} SAYFA${d?.states ? ' · ' + d.states + ' ÜLKE' : ''}${d?.fpl?.length ? ' · FPL' : ''}</span>`;
  const key = cat + ':' + (s.slot || '');
  return `<div class="card slot"><div style="display:flex;justify-content:space-between;gap:8px;align-items:center"><span class="k">${s.no}</span>${st}</div>
    <b>${esc(s.n)}</b>
    <span class="f">${g ? esc(g.name) + ' · ' + day(g.at) + (g.parts.length > 1 ? ` · ${g.parts.length} parça` : '') : esc(s.d || 'Henüz yüklenmedi')}</span>
    ${d?.rev ? `<span class="rev">${esc(d.rev)}</span>` : g && t && !d ? '<span class="sub" style="font-size:13px">İndeks ilk incelemede hazırlanır</span>' : ''}
    ${d?.counts ? `<span class="sub" style="font-size:13px">MEL ${d.counts.MEL || 0} · DDG ${d.counts.DDG || 0} · CDL ${d.counts.CDL || 0} sayfa</span>` : ''}
    ${d?.warn ? `<span class="w">⚠︎ ${esc(d.warn)}</span>` : ''}
    <div class="acts"><label class="btn">${g ? 'Değiştir' : 'PDF yükle'}<input type="file" accept="application/pdf,.pdf" data-up="${esc(key)}"></label>${g ? `<button data-prep="${esc(g.tid)}" data-kind="${cat === 'jepp' ? 'jepp' : 'mel'}">İndeksi yenile</button><button class="danger" data-rm="${esc(g.tid)}">Sil</button>` : ''}</div></div>`;
}
function renderLibrary() {
  const v = $('v-library');
  const others = groups().filter(g => !MEL_SLOTS.some(s => s.cat === g.cat) && g.cat !== 'jepp').sort((a, b) => b.at - a.at);
  const S = settings;
  v.innerHTML = `
  <h1>Kütüphane</h1>
  <p class="sub">${window.OFP_LOCAL ? 'Dokümanlar bu cihazın tarayıcısında saklanır ve internetsiz çalışır; her cihaza bir kez yükle.' : 'Daha önce yüklediğin dokümanlar burada; yeniden yüklemen gerekmez.'} Revizyon geldiğinde ilgili kartta "Değiştir" ile yenisini yükle — eski parça ve indeksler silinir, sonraki incelemeler yeni revizyonu kullanır.</p>
  ${window.OFP_LOCAL ? `<p class="sub mono" id="libStore" style="font-size:13px"></p>` : ''}
  ${window.OFP_LOCAL && loaded.docs && !docs.length ? `<div class="card" style="border-color:var(--mag);margin-top:12px"><b style="color:var(--mag)">Bu cihazda kütüphane boş</b>
    <p class="sub" style="margin:6px 0 0">Dokümanlar bu uygulamanın kendi deposunda durur; uygulama güncellemesi onlara dokunmaz. Boş görünmesinin olası nedenleri: ana ekran simgesi silinip yeniden eklendi (iOS o zaman uygulamanın verisini siler), uygulama ana ekran simgesi yerine Safari'de açıldı (ikisinin deposu ayrıdır) ya da cihazda yer azalınca iOS veriyi temizledi. Geri yüklemek için aşağıdaki "Toplu içe aktar" ile tüm MEL ve Jeppesen PDF'lerini tek seferde seç.</p></div>` : ''}
  <label class="bulk" style="margin-top:14px"><svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 3v12m0 0l-4-4m4 4l4-4M4 17v3h16v-3"/></svg>
    <span><b style="font-size:18px">Toplu içe aktar</b><br><span style="font-size:14px;opacity:.9">Tüm MEL ve Jeppesen PDF'lerini tek seferde seç; her biri dosya adından tanınıp yerine konur.</span></span>
    <input type="file" accept="application/pdf,.pdf" multiple id="bulkIn"></label>
  <div class="card sec"><h2>MEL / DDG / MMEL / CDL</h2><p class="sub">773ER / 77W / 777F → 777 · 789 → 787. MEL, DDG (MMEL bölüm 2) ve CDL sayfaları otomatik ayrılır.</p><div class="lgrid" style="margin-top:12px">${MEL_SLOTS.map(s => slotCard(s, s.cat)).join('')}</div></div>
  <div class="card sec"><h2>Jeppesen · State Rules &amp; Emergency</h2><p class="sub">Geçilen FIR'ların ICAO farkları ve acil durum bölümleri. General, ICAO FPL kodlarının kaynağıdır.</p><div class="lgrid" style="margin-top:12px">${JEPP.map(s => slotCard(s, 'jepp')).join('')}</div></div>
  <div class="card sec"><h2>Limitler</h2><p class="sub">OM-A 8.1.2.8 rüzgâr tablosu ve Table 4 planlama minimaları. Part A revize olursa buradan değiştir.</p>
    <div class="scroll" style="margin-top:10px"><table><thead><tr><th>RWYCC</th><th>Crosswind (kt)</th><th>Tailwind (kt)</th></tr></thead><tbody>
      ${[6, 5, 4, 3, 2, 1].map(k => `<tr><td class="mono">${k}</td>${k <= 1 ? '<td>OPS NOT PERMITTED</td><td>-</td>' : `<td><input type="number" min="0" max="50" data-w="${k}:0" value="${S.wind[k][0]}"></td><td><input type="number" min="0" max="20" data-w="${k}:1" value="${S.wind[k][1]}"></td>`}</tr>`).join('')}
    </tbody></table></div>
    <div class="limits" style="margin-top:12px">
      ${[['maxWind', 'Maks. yüzey rüzgârı (kt)'], ['assumedDA', 'Varsayılan DA (ft)'], ['assumedRVR', 'Varsayılan RVR (m)'], ['planIncFt', 'Planlama artışı (ft)'], ['planIncM', 'Planlama artışı (m)'], ['mocaHl', 'MOCA işaretleme sınırı'], ['sigwxHalfValidity', 'SIGWX VT ± saat']].map(([k, n]) => `<label>${n}<input type="number" data-s="${k}" value="${S[k]}"></label>`).join('')}
    </div>
    <div style="display:flex;gap:10px;margin-top:12px;flex-wrap:wrap"><button class="pri" data-act="saveS">Limitleri kaydet</button><button data-act="resetS">Varsayılanlara dön</button></div></div>
  <div class="card sec"><h2>Diğer dokümanlar</h2><p class="sub">Part A / B, WX limitleri, örnek planlar. İnceleme motoru bunları kullanmaz; referans için saklanır.</p>
    ${others.length ? `<div class="scroll"><table class="stack"><thead><tr><th>Doküman</th><th>Tür</th><th>Boyut</th><th></th></tr></thead><tbody>${others.map(g => `<tr><td>${esc(g.title || g.name)}</td><td>${esc(OTHER[g.cat] || g.cat)}</td><td class="mono">${(g.size / 1048576).toFixed(1)} MB${g.parts.length > 1 ? ' · ' + g.parts.length + ' parça' : ''}</td><td style="white-space:nowrap">${g.parts.length === 1 ? `<a class="btn" href="/_blob/${esc(g.parts[0].asset)}" target="_blank" rel="noopener">Aç</a> ` : ''}<button class="danger" data-rm="${esc(g.tid)}">Sil</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="sub">Yok.</p>'}
    <label class="btn" style="margin-top:10px;position:relative">Doküman ekle<input type="file" accept="application/pdf,.pdf" data-up="other:" style="position:absolute;width:1px;height:1px;opacity:0"></label></div>`;
  if (window.OFP_LOCAL) storeLine();
}
async function storeLine() {
  const el = $('libStore'); if (!el) return;
  let used = null, persisted = null;
  try { used = (await navigator.storage.estimate()).usage; } catch (e) { }
  try { persisted = await navigator.storage.persisted(); } catch (e) { }
  const n = groups().length;
  el.textContent = `Bu cihazda: ${n} doküman` + (used != null ? ` · ${(used / 1048576).toFixed(0)} MB kullanılıyor` : '') + (persisted != null ? ` · kalıcı depolama ${persisted ? 'açık' : 'kapalı (iOS yer azalınca silebilir)'}` : '');
}
$('v-library').addEventListener('change', async e => {
  const i = e.target;
  if (i.id === 'bulkIn' && i.files.length) { const fs = [...i.files]; i.value = ''; await bulkImport(fs); return; }
  if (i.dataset.up && i.files[0]) {
    const f = i.files[0]; i.value = '';
    let [cat, slot] = i.dataset.up.split(':');
    if (cat === 'other') { const d = detect(f.name); cat = d && !['mel777', 'mel787', 'jepp'].includes(d.cat) ? d.cat : 'other'; slot = ''; }
    await importDocs([{ cat, slot: slot || '', files: [f] }]);
  }
});
$('v-library').addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.rm) {
    if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Emin misin? Tekrar dokun'; return; }
    try { prog(true, 'Siliniyor', 0.5); await removeGroup(b.dataset.rm); prog(false); toast('Silindi.'); } catch (err) { prog(false); toast('Silinemedi: ' + (err.message || err)); }
    renderLibrary(); return;
  }
  if (b.dataset.prep) {
    const g = groups().find(x => x.tid === b.dataset.prep); if (!g) return;
    try { if (derived[g.tid]) derived[g.tid] = { ...derived[g.tid], v: 0 }; const d = await ensureDerived(g, b.dataset.kind, g.name); prog(false); libCache = null; toast(`${g.name}: indeks hazır${d.rev ? ' · ' + d.rev : ''}${d.warn ? '\n⚠︎ ' + d.warn : ''}`); }
    catch (err) { prog(false); toast('Hazırlanamadı: ' + (err.message || err)); }
    renderLibrary(); return;
  }
  if (b.dataset.act === 'saveS' || b.dataset.act === 'resetS') {
    let S;
    if (b.dataset.act === 'resetS') S = JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
    else {
      S = JSON.parse(JSON.stringify(settings));
      document.querySelectorAll('[data-w]').forEach(x => { const [k, j] = x.dataset.w.split(':'); S.wind[k][+j] = +x.value; });
      document.querySelectorAll('[data-s]').forEach(x => { S[x.dataset.s] = +x.value; });
    }
    try { await db.collection('settings').doc('limits').set(S); settings = S; toast('Limitler kaydedildi; sonraki incelemeler bu değerleri kullanır.'); } catch (err) { toast('Kaydedilemedi: ' + (err.message || err)); }
    renderLibrary();
  }
});

/* which slot a file belongs to (file name) */
function detect(name) {
  const n = name.toLowerCase().replace(/[_-]/g, ' ');
  if (/mel|ddg|cdl/.test(n)) { if (/787|789/.test(n)) return { cat: 'mel787' }; if (/777|77w|77f/.test(n)) return { cat: 'mel777' }; }
  if (/eastern|east.*asia/.test(n)) return { cat: 'jepp', slot: 'eeasia' };
  if (/middle|mideast/.test(n)) return { cat: 'jepp', slot: 'mideast' };
  if (/north.*america/.test(n)) return { cat: 'jepp', slot: 'namerica' };
  if (/south.*america/.test(n)) return { cat: 'jepp', slot: 'samerica' };
  if (/pacific/.test(n)) return { cat: 'jepp', slot: 'pacific' };
  if (/africa/.test(n)) return { cat: 'jepp', slot: 'africa' };
  if (/europe/.test(n)) return { cat: 'jepp', slot: 'europe' };
  if (/general/.test(n) && /jepp|eawm|awm/.test(n)) return { cat: 'jepp', slot: 'general' };
  if (/part ?a\b/.test(n)) return { cat: 'parta' };
  if (/part ?b\b/.test(n)) return { cat: 'partb' };
  if (/wx|limit/.test(n)) return { cat: 'wx' };
  return null;
}
async function bulkImport(files) {
  const by = {}, skipped = [];
  for (const f of files) { const d = detect(f.name); if (!d) { skipped.push(f.name); continue; } const k = d.cat + ':' + (d.slot || ''); (by[k] ??= { cat: d.cat, slot: d.slot || '', files: [] }).files.push(f); }
  for (const j of Object.values(by)) j.files.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  await importDocs(Object.values(by), skipped);
}

/* upload pipeline — same storage schema as the old library page (docs / texts / chunk assets) */
async function importDocs(jobs, skipped = []) {
  if (!assets || !db) { toast('Depolama bağlantısı yok.'); return; }
  const done = [], failed = [];
  for (const [n, job] of jobs.entries()) {
    const label = `${job.files.map(f => f.name).join(' + ')}`;
    try {
      // several files of one slot = parts of one document, merged
      let bytes;
      if (job.files.length === 1) bytes = new Uint8Array(await job.files[0].arrayBuffer());
      else {
        prog(true, `Birleştiriliyor (${n + 1}/${jobs.length})`, 0, label);
        const out = await PDFLib.PDFDocument.create();
        for (const f of job.files) { const d = await PDFLib.PDFDocument.load(await f.arrayBuffer(), { ignoreEncryption: true }); (await out.copyPages(d, d.getPageIndices())).forEach(p => out.addPage(p)); }
        bytes = await out.save();
      }
      const name = job.files[0].name, title = name.replace(/\.pdf$/i, '');
      const meta = { cat: job.cat, slot: job.slot, name, title, eff: '', rev: '', note: '' };
      const tid = await storePdf(bytes, meta, `(${n + 1}/${jobs.length}) ${name}`);
      await indexText(bytes, tid, meta, `(${n + 1}/${jobs.length}) ${name}`);
      // replace the previous revision of this slot
      if (['mel777', 'mel787', 'jepp'].includes(job.cat)) {
        for (const g of groups().filter(g => g.cat === job.cat && (job.cat !== 'jepp' || g.slot === job.slot) && g.tid !== tid)) await removeGroup(g.tid);
        const g = groups().find(x => x.tid === tid);
        if (g) { const d = await ensureDerived(g, job.cat === 'jepp' ? 'jepp' : 'mel', name); done.push(`${name}${d.rev ? ' · ' + d.rev : ''}${d.warn ? ' ⚠︎ ' + d.warn : ''}`); }
      } else done.push(name);
    } catch (e) { console.error(e); failed.push(`${label}: ${e.message || e}`); }
  }
  prog(false); libCache = null;
  toast([done.length ? 'Eklendi:\n' + done.join('\n') : '', failed.length ? 'Hata: ' + failed.join('; ') : '', skipped.length ? 'Tanınmayan (atlandı): ' + skipped.join(', ') : ''].filter(Boolean).join('\n\n'), 12000);
  renderLibrary();
}
async function putAsset(bytes, meta) {
  const r = await assets.upload(new Blob([bytes], { type: 'application/pdf' }), { type: 'application/pdf' });
  const tid = meta.tid || r.id;
  const row = { ...meta, tid, asset: r.id, size: r.sizeBytes, ctype: r.contentType, at: Date.now() };
  await db.collection('docs').doc(r.id).set(row);
  docs.push(row);
  return tid;
}
async function storePdf(bytes, meta, label) {
  if (bytes.length <= LIM) { prog(true, 'Yükleniyor', 0.1, label); return putAsset(bytes, meta); }
  const src = await PDFLib.PDFDocument.load(bytes, { ignoreEncryption: true });
  const N = src.getPageCount(); let per = Math.max(1, Math.floor(N * 16 * 1048576 / bytes.length)), i = 0;
  const ch = [];
  while (i < N) {
    let n = Math.min(per, N - i), b;
    for (;;) { const d = await PDFLib.PDFDocument.create(); (await d.copyPages(src, Array.from({ length: n }, (_, j) => i + j))).forEach(x => d.addPage(x)); b = await d.save(); if (b.length <= LIM || n === 1) break; n = Math.max(1, Math.floor(n / 2)); }
    if (b.length > LIM) throw new Error(`sayfa ${i + 1} tek başına 20 MB'ı aşıyor`);
    ch.push({ b, from: i + 1, to: i + n }); i += n; per = n;
    prog(true, 'Bölünüyor', i / N * 0.3, `${label} · ${i}/${N} sayfa`);
  }
  const tid = 'g' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  for (const [j, c] of ch.entries()) { prog(true, 'Yükleniyor', 0.3 + 0.2 * (j / ch.length), `${label} · parça ${j + 1}/${ch.length}`); await putAsset(c.b, { ...meta, tid, group: tid, part: j + 1, parts: ch.length, pages: `${c.from}-${c.to}`, total: N }); }
  return tid;
}
async function indexText(bytes, tid, meta, label) {
  const pdf = await pdfjsLib.getDocument({ data: bytes.slice(0), isEvalSupported: false, disableFontFace: true }).promise;
  const N = pdf.numPages, chunks = []; let buf = [], from = 1, chars = 0;
  for (let i = 1; i <= N; i++) {
    const pg = await pdf.getPage(i), tc = await pg.getTextContent();
    const txt = tc.items.map(it => (it.str || '') + (it.hasEOL ? '\n' : ' ')).join('').replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim(); pg.cleanup();
    chars += txt.length; buf.push(`=== PAGE ${i} ===\n${txt}\n`);
    if (buf.length === 50 || i === N) { const r = await assets.upload(new Blob([buf.join('')], { type: 'text/plain' }), { type: 'text/plain' }); chunks.push({ a: r.id, f: from, t: i }); buf = []; from = i + 1; }
    if (i % 10 === 0 || i === N) prog(true, 'Metin çıkarılıyor', 0.5 + 0.45 * (i / N), `${label} · ${i}/${N} sayfa`);
  }
  await pdf.destroy();
  const t = { tid, name: meta.name, cat: meta.cat, slot: meta.slot || '', status: chars < N * 15 ? 'none' : 'ok', pages: N, chunks, heads: 0, countries: {}, at: Date.now() };
  await db.collection('texts').doc(tid).set(t);
  texts[tid] = t;
}
async function removeGroup(tid) {
  const p = docs.filter(d => tidOf(d) === tid), t = texts[tid], dv = derived[tid];
  for (const x of p) { try { await assets.delete(x.asset); } catch (e) { } await db.collection('docs').doc(x.asset).delete(); }
  if (t) { for (const c of t.chunks || []) try { await assets.delete(c.a); } catch (e) { } for (let k = 0; k < (t.heads || 0); k++) await db.collection('heads').doc(`${tid}_${k}`).delete(); await db.collection('texts').doc(tid).delete(); }
  if (dv) { try { await assets.delete(dv.asset); } catch (e) { } await db.collection('derived').doc(tid).delete(); }
  docs = docs.filter(d => tidOf(d) !== tid); delete texts[tid]; delete derived[tid]; libCache = null;
}

/* ---------------- start ---------------- */
route();
window.__ofpUp = true;   // index.html watchdog: the app started
(async () => {
  [db, assets] = await Promise.all([claude.use('db'), claude.use('assets')]);
  // the page was reloaded in the middle of a review: the browser ran out of memory or the tab was closed
  const busy = ls.get('ofpBusy');
  if (busy) { ls.set('ofpBusy', null); let b = {}; try { b = JSON.parse(busy); } catch (e) { } if (Date.now() - (b.at || 0) < 30 * 60000) lastStep = ls.get('ofpStep') || ''; logError('Sayfa inceleme sırasında yeniden yüklendi (bellek yetmemiş olabilir)', new Error('page reloaded during review'), { size: b.size || null }); } ls.set('ofpStep', null);
  if (!db) { $('hist').innerHTML = '<div class="card empty">Depolama bağlantısı kurulamadı. Sayfayı claude.ai içinde, oturum açıkken aç.</div>'; return; }
  const timer = setTimeout(() => { if (!loaded.plans) { loaded.plans = true; render(); } }, 10000);
  const snap = (name, fn) => db.collection(name).onSnapshot(s => { fn(s.docs.map(d => ({ id: d.id, ...d.data() }))); loaded[name] = true; if (name === 'plans') clearTimeout(timer); render(); }, () => { loaded[name] = true; render(); });
  snap('docs', xs => { docs = xs; libCache = null; });
  snap('texts', xs => { texts = {}; for (const t of xs) texts[t.tid || t.id] = t; libCache = null; });
  snap('derived', xs => { derived = {}; for (const d of xs) derived[d.tid || d.id] = d; });
  snap('plans', xs => { const keep = {}; for (const p of xs) keep[p.id] = { ...p, localUrl: plans[p.id]?.localUrl }; plans = keep; });
  snap('settings', xs => { const s = xs.find(x => x.wind); if (s) settings = { ...DEFAULT_SETTINGS, ...s, wind: { ...DEFAULT_SETTINGS.wind, ...s.wind } }; });
})();
}
