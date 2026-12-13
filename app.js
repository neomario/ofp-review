import { reviewOFP, indexJeppPage, DEFAULT_SETTINGS, melSection, readRevision } from './engine.js';
import { renderTools } from './tools.js';
import { renderSearch } from './search.js';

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
const JEPP = [['general', 'General', 'ICAO FPL Item 10/18/19 codes'], ['africa', 'Africa'], ['eeasia', 'Eastern Europe / Asia'], ['europe', 'Europe'], ['mideast', 'Middle East'], ['namerica', 'North America'], ['pacific', 'Pacific'], ['samerica', 'South America']]
  .map(([k, n, d], i) => ({ k, cat: 'jepp', slot: k, n, d: d || '', no: '30-' + (i + 1) }));
const OTHER = { wx: 'WX limits', parta: 'OM Part A', partb: 'OM Part B', partc: 'OM Part C', sample: 'Sample plan', ofp: 'OFP', reg: 'Regulation', other: 'Other' };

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
  c.innerHTML = `<b style="color:var(--mag)">Review could not be completed</b><div class="mono" style="font-size:13px;overflow-wrap:anywhere">${esc(msg)}</div>${step ? `<div class="sub" style="font-size:13px">Last step: ${esc(step)}</div>` : ''}<div class="sub" style="font-size:13px">${window.OFP_LOCAL ? 'Copy the text and send it to Claude.' : 'The error was saved; just tell Claude "it failed" and it can read the log.'}</div><div style="display:flex;gap:8px"><button data-x="copy">Copy text</button><button data-x="close">Close</button></div>`;
  c.onclick = e => { const x = e.target.dataset.x; if (x === 'close') c.remove(); if (x === 'copy') navigator.clipboard?.writeText(msg + (step ? '\n' + step : '')).then(() => toast('Copied'), () => { }); };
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
const blobBytes = id => fetch('/_blob/' + id).then(r => { if (!r.ok) throw new Error('file could not be read (' + r.status + ')'); return r.arrayBuffer(); }).then(b => new Uint8Array(b));
const partSrc = g => async pi => {
  const p = g.parts.find(x => pi + 1 >= x.from && pi + 1 <= x.to);
  if (!p) return null;
  return { key: p.asset, idx: pi + 1 - p.from, load: () => blobBytes(p.asset) };
};

async function pageTexts(g, onP) {
  const t = texts[g.tid];
  if (!t) throw new Error(`${g.name}: no text index`);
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
  const pages = await pageTexts(g, f => prog(true, 'Preparing document', f * 0.9, `${label} · reading text`));
  let payload, info = {};
  if (kind === 'mel') {
    const secs = pages.map(t => melSection(t));
    const counts = {}; for (const s of secs) counts[s] = (counts[s] || 0) + 1;
    payload = { pages: pages.map(t => t.replace(/\s+/g, ' ')), secs };
    info = { counts, rev: readRevision(pages, false), warn: !counts.MEL ? 'MEL pages not recognised — the format may have changed' : !counts.DDG ? 'DDG / MMEL section not found' : null };
  } else {
    const idx = pages.map(t => indexJeppPage(t));
    const fpl = g.slot === 'general' ? pages.map((t, i) => /ITEM\s*1[089]\b/.test(t) && /EQUIPMENT|CAPABILIT|PBN\/|SURVIVAL|EMERGENCY RADIO/.test(t) ? i : -1).filter(i => i >= 0) : [];
    const states = new Set(idx.filter(Boolean).map(o => o.c)).size;
    payload = { idx };
    info = { states, fpl, rev: readRevision(pages, true), warn: g.slot !== 'general' && !states ? 'State pages not recognised — the format may have changed' : g.slot === 'general' && !fpl.length ? 'ICAO FPL code pages not found' : null };
  }
  prog(true, 'Preparing document', 0.95, `${label} · saving index`);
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
    prog(true, 'Reviewing plan', 0.6, 'loading ' + s.n);
    const data = await (await fetch('/_blob/' + d.asset)).json();
    L.mel[t] = { pages: data.pages, secs: data.secs, src: partSrc(g) };
  };
  for (const s of JEPP) {
    const g = slotGroup('jepp', s.slot); if (!g || !texts[g.tid]) continue;
    const d = await ensureDerived(g, 'jepp', 'Jeppesen ' + s.n);
    prog(true, 'Loading library', 0.08, 'Jeppesen ' + s.n);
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
const withTimeout = (pr, ms) => Promise.race([pr, new Promise((_, rej) => setTimeout(() => rej(new Error('OCR timeout')), ms))]);
async function ocrPage(n, p, doc) {
  // OCR failure must never block the review: the chart is then marked "VT NOT READ" and VT can be picked by hand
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
const STEP_TR = { 'Reading OFP': 'Reading plan', 'Highlighting plan': 'Marking plan', 'NOTAMs': 'Checking NOTAMs', 'Weather': 'Weather and limits', 'MEL': 'Looking up MEL / DDG', 'RAIM / fuel': 'RAIM and fuel', 'SIGWX charts': 'SIGWX charts', 'Jeppesen state rules': 'Jeppesen state rules', 'Building PDF': 'Building PDF', 'Done': 'Saving' };
function trimReport(r) {
  const x = { ...r };
  x.notams = { ...r.notams, crit: r.notams.crit.slice(0, 40).map(c => ({ ap: c.ap, id: c.id, cats: c.cats, txt: c.txt.slice(0, 160) })) };
  delete x.links; delete x.charts;
  x.raim = { found: r.raim.found, alerts: r.raim.alerts.slice(0, 20) };
  return x;
}
async function runReview({ id, ofpBytes, ofpAsset, created, vt = {}, old }) {
  prog(true, 'Reviewing plan', 0);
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
    onProgress: (s, f) => prog(true, STEP_TR[s] || (s.startsWith('Reading SIGWX') ? 'Reading SIGWX (OCR)' : s), f),
  });
  prog(true, 'Saving', 0.97);
  let out = null, localUrl = null;
  if (res.pdf.length <= LIM) out = (await assets.upload(new Blob([res.pdf], { type: 'application/pdf' }), { type: 'application/pdf' })).id;
  else localUrl = URL.createObjectURL(new Blob([res.pdf], { type: 'application/pdf' }));
  if (!ofpAsset && ofpBytes.length <= LIM) ofpAsset = (await assets.upload(new Blob([ofpBytes], { type: 'application/pdf' }), { type: 'application/pdf' })).id;
  if (old?.out && old.out !== out) try { await assets.delete(old.out); } catch (e) { }
  const rec = { id, created: created || Date.now(), updated: Date.now(), fileName: res.fileName, out, ofp: ofpAsset || null, vt, secs: Math.round((performance.now() - t0) / 1000), report: trimReport(res.report) };
  await db.collection('plans').doc(id).set(rec);
  plans[id] = { ...rec, localUrl };
  prog(false);
  if (localUrl) toast('The marked PDF is over the 20 MB limit, so it can only be opened in this session.', 8000);
  return id;
}
async function addPlan(file) {
  if (!file) return;
  if (!db || !assets) { toast('No storage connection; reload the page.'); return; }
  if (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') { toast('The plan must be a PDF.'); return; }
  const id = 'p' + Date.now().toString(36);
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    await runReview({ id, ofpBytes: bytes });
    location.hash = 'plan-' + id;
  } catch (e) { prog(false); logError('Review', e, { file: file.name, size: file.size }); }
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
  if (!nav) return;
  if (!nav.querySelector('[data-tab="tools"]')) { const a = document.createElement('a'); a.href = '#tools'; a.dataset.tab = 'tools'; a.textContent = 'Tools'; nav.append(a); }
  if (!nav.querySelector('[data-tab="search"]')) { const a = document.createElement('a'); a.href = '#search'; a.dataset.tab = 'search'; a.textContent = 'Search'; nav.insertBefore(a, nav.querySelector('[data-tab="tools"]')); }
}
function route() {
  ensureTabs();
  const h = location.hash.replace('#', '') || 'home';
  const plan = h.startsWith('plan-') ? h.slice(5) : null;
  $('v-home').classList.toggle('hidden', h !== 'home');
  $('v-library').classList.toggle('hidden', h !== 'library');
  sec('v-tools').classList.toggle('hidden', !h.startsWith('tools'));
  sec('v-search').classList.toggle('hidden', h !== 'search');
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
  else if (h === 'search') { const el = sec('v-search'); const k = Object.keys(texts).sort().join(); if (el.dataset.k !== k || !el.innerHTML) { el.dataset.k = k; renderSearch(el, searchCtx); } }
  else if (h.startsWith('tools')) { const el = sec('v-tools'); const np = String(Object.keys(plans).length); if (el.dataset.tab !== h || el.dataset.np !== np || !el.innerHTML) { el.dataset.tab = h; el.dataset.np = np; renderTools(el, h.split('-')[1], plans); } }
}

/* ---------------- home ---------------- */
function chips(r) {
  const o = [];
  o.push(r.raim?.found ? (r.raim.alerts.length ? `<span class="pill no">RAIM ${r.raim.alerts.length} ALERT</span>` : '<span class="pill ok">RAIM PASS</span>') : '<span class="pill warn">RAIM ?</span>');
  const bad = (r.wx || []).filter(w => w.status !== 'IN').length;
  o.push(bad ? `<span class="pill warn">WX ${bad} ALERT</span>` : '<span class="pill ok">WX OK</span>');
  o.push(`<span class="pill info">NOTAM ${r.notams?.crit.length || 0} CRITICAL</span>`);
  const sig = r.sigwx || [], unk = sig.filter(s => s.status === 'UNKNOWN').length;
  o.push(unk ? `<span class="pill warn">SIGWX ${unk} NOT READ</span>` : `<span class="pill info">SIGWX ${sig.filter(s => s.status === 'IN').length}/${sig.length}</span>`);
  if (r.mel?.length) o.push(`<span class="pill ${r.mel.every(m => m.type) ? 'info' : 'warn'}">MEL ${r.mel.length}</span>`);
  if (r.moca?.legs) o.push(`<span class="pill warn">MOCA ${r.moca.max?.v}</span>`);
  if (r.oceanic?.length) o.push(`<span class="pill info">OEP ${esc(r.oceanic[0].oep)}</span>`);
  return o.join('');
}
function renderHome() {
  const jn = JEPP.filter(s => slotGroup('jepp', s.slot)).length;
  $('libline').innerHTML = `<span class="pill ${slotGroup('mel777') ? 'ok' : 'no'}">777 MEL</span><span class="pill ${slotGroup('mel787') ? 'ok' : 'no'}">787 MEL</span><span class="pill ${jn === JEPP.length ? 'ok' : jn ? 'warn' : 'no'}">JEPPESEN ${jn}/${JEPP.length}</span>${(() => { const k = groups().filter(g => g.cat === 'lido').length; return k ? `<span class="pill ok">LIDO ${k}</span>` : ''; })()}`;
  const ps = Object.values(plans).sort((a, b) => b.created - a.created);
  $('histCount').textContent = ps.length ? ps.length + (ps.length === 1 ? ' plan' : ' plans') : '';
  if (!loaded.plans) { $('hist').innerHTML = '<div class="card empty">Loading…</div>'; return; }
  $('hist').innerHTML = ps.length ? ps.map(p => {
    const c = p.report.core;
    const delayed = c.etd && c.std && c.etd !== c.std;
    return `<a class="card plan" href="#plan-${esc(p.id)}">
      <div class="fl">${esc(c.flt)} <span class="rt">${esc(c.depI || c.dep)} – ${esc(c.destI || c.dest)}</span></div>
      <span class="go" aria-hidden="true">›</span>
      <div><div class="mono" style="font-size:16px">${dmy(c.std)} · <b>${hm(c.std)}–${hm(c.sta)}Z</b> · Block <b>${esc(c.blk || '--:--')}</b>${delayed ? ` · <b style="color:var(--mag)">ETD ${hm(c.etd)}Z</b>` : ''}</div>
      <div class="meta">${esc(c.reg || '')} · ${esc(c.type || '')} · ${esc(c.dep)}/${esc(c.dest)}</div></div>
      <div class="chips">${chips(p.report)}</div></a>`;
  }).join('') : '<div class="card empty">No plans yet. Add an OFP with the card on the left.</div>';
}

/* ---------------- plan detail ---------------- */
function isStale(p) { const s = p.report.sources; if (!s) return false; return JSON.stringify([...s].sort()) !== JSON.stringify(currentSources().sort()); }
function renderPlan(id) {
  const v = $('v-plan'), p = plans[id];
  if (!p) { v.innerHTML = loaded.plans ? '<div class="card empty">Plan not found. <a href="#home">Back to plans</a></div>' : '<div class="card empty">Loading…</div>'; return; }
  const r = p.report, c = r.core;
  const pdfUrl = p.out ? '/_blob/' + p.out : p.localUrl;
  const alerts = [];
  if (r.raim.found && !r.raim.alerts.length) alerts.push(['ok', 'ALL RAIM PASS']);
  if (!r.raim.found) alerts.push(['warn', 'RAIM: NOT FOUND IN DOC - MANUAL CHECK']);
  for (const a of r.raim.alerts) alerts.push(['', 'RAIM ALERT: ' + a]);
  for (const w of r.wx.filter(w => w.status !== 'IN')) alerts.push([w.status === 'OUT' ? '' : 'warn', `${w.icao} (${w.role}) ${w.status}: ${w.msgs.slice(0, 2).join('; ')}`]);
  if (c.toAltLabel && c.toAltRoute && c.toAltLabel !== c.toAltRoute) alerts.push(['warn', `T/O ALTN mismatch: label ${c.toAltLabel}, route ${c.toAltRoute}`]);
  for (const m of r.mel) alerts.push([m.type ? 'warn' : '', `MEL ${m.ref} ${m.desc}: ${m.type ? `${m.type}${m.cat ? ' CAT ' + m.cat : ''} – ${m.remark || m.flags}` : 'NOT FOUND IN DOC - MANUAL CHECK'}`]);
  if (r.moca?.legs) alerts.push(['warn', `MOCA > ${r.moca.limit}: ${r.moca.legs} legs · highest ${r.moca.max.v} (${(r.moca.max.v * 100).toLocaleString('en-US')} ft) ${r.moca.max.wpt} / ${r.moca.max.awy}`]);
  const vtOpts = sel => { const base = new Date(c.etd); const o = []; for (let d = -1; d <= 1; d++) for (const h of [0, 6, 12, 18]) { const t = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate() + d, h)); const iso = t.toISOString(); o.push(`<option value="${iso}"${sel === iso ? ' selected' : ''}>${dmy(iso)} ${String(h).padStart(2, '0')}Z</option>`); } return o.join(''); };
  const oc = r.oceanic?.[0];
  v.innerHTML = `
  <div class="card dhead">
    <div class="row"><span class="big">${esc(c.flt)}</span><span class="big" style="color:var(--blue)">${esc(c.depI)} – ${esc(c.destI)}</span><span class="sub">${esc(c.dep)} → ${esc(c.dest)} · ${dmy(c.std)}</span></div>
    <div class="kv">
      <div><small>STD – STA</small><b class="mono">${hm(c.std)}–${hm(c.sta)}Z</b></div>
      <div><small>Planned block</small><b class="mono">${esc(c.blk)}</b></div>
      <div><small>ETD / ETA</small><b class="mono">${hm(c.etd)} / ${hm(c.eta)}Z</b></div>
      <div><small>Aircraft</small><b>${esc(c.reg)} · ${esc(c.type)}</b></div>
      <div><small>Alternates</small><b>${esc([c.altn, ...(c.destAlts || []).filter(a => a !== c.altn)].filter(Boolean).join(', ') || '-')}</b></div>
      <div><small>Trip / G/S</small><b class="mono">${esc(c.fuel?.TRIP?.t || '-')} · ${r.gs ? Math.round(r.gs) + ' kt' : '-'}</b></div>
    </div>
    <div class="actions">${pdfUrl ? `<a class="btn pri" href="${esc(pdfUrl)}" data-name="${esc(p.fileName || 'OFP_REVIEWED.pdf')}" target="_blank" rel="noopener">Open marked PDF</a>` : '<span class="pill warn">No PDF — reprocess</span>'}<button data-act="rerun">Reprocess</button><button class="danger" data-act="del">Delete</button></div>
    <span class="sub">${p.secs ? 'processed in ' + p.secs + ' s · ' : ''}${r.verify.total} pages · ${r.verify.page1Fits ? 'briefing fits one page ✓' : 'briefing overflows!'} · ${r.verify.linksValid ? 'links ✓' : 'link error!'}</span>
  </div>
  ${isStale(p) ? `<div class="alert warn" style="display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin-top:14px"><b style="flex:1;min-width:220px">The library was updated after this review (new MEL / Jeppesen revision). Reprocess with the current documents.</b><button class="pri" data-act="rerun">Reprocess</button></div>` : ''}
  <div class="card sec"><h2>Critical alerts</h2>${alerts.map(([k, t]) => `<div class="alert ${k}">${esc(t)}</div>`).join('')}</div>
  <div class="card sec"><h2>Weather and limits</h2><div class="scroll"><table class="stack"><thead><tr><th>ICAO</th><th>Role</th><th>WX window</th><th>Latest report</th><th>Status</th></tr></thead><tbody>
    ${r.wx.map(w => `<tr><td class="mono"><b>${esc(w.icao)}</b></td><td>${esc(w.role)}</td><td class="mono">${esc(w.win)}</td><td class="mono" style="font-size:13px">${esc(w.key)}</td><td><span class="pill ${w.status === 'IN' ? 'ok' : w.status === 'OUT' ? 'no' : 'warn'}">${esc(w.status)}</span>${w.msgs.length ? `<div class="sub" style="font-size:13px">${esc(w.msgs[0])}</div>` : ''}</td></tr>`).join('')}
  </tbody></table></div></div>
  <div class="card sec"><h2>SIGWX charts</h2><p class="sub">Validity VT ±${settings.sigwxHalfValidity} h · average G/S = ground distance ÷ trip time (${r.gs ? Math.round(r.gs) : '-'} kt).</p>
    ${r.sigwx.map(s => `<div class="chart"><b class="mono">PDF p.${s.page + (r.nb || 2)}</b>
      ${s.status === 'IN' ? `<span class="pill info">VALID ${hm(s.f0)}–${hm(s.f1)}Z</span><span>${Math.round(s.d0)}–${Math.round(s.d1)} NM</span>` : s.status === 'OUT' ? '<span class="pill plain">OUT OF VALIDITY</span>' : '<span class="pill warn">VT NOT READ</span>'}
      <select data-vt="${s.page}" aria-label="VT">${s.vt || p.vt?.[s.page] ? '' : '<option value="">Pick VT…</option>'}${vtOpts(p.vt?.[s.page] || s.vt)}</select></div>`).join('') || '<p class="sub">No SIGWX chart found.</p>'}
    ${r.sigwx.length ? '<div style="margin-top:10px"><button data-act="vt">Apply VT changes</button></div>' : ''}</div>
  <div class="card sec"><h2>FIR & contingency procedures</h2>
    <p style="font-weight:700">${r.firSeq.map(f => esc(f.code) + (f.at ? ' <span class="mono" style="font-weight:400;color:var(--mute)">' + hm(f.at) + 'Z</span>' : '')).join(' → ')}</p>
    ${(r.fir?.rev || []).map(x => `<div class="alert ${x.status === 'OK' ? 'ok' : x.status === 'DIFF' ? 'bad' : 'warn'}">Jeppesen ${esc(x.name)}: rules from issue ${esc(x.issue)} · library has ${esc(x.lib || 'none')}${x.status === 'DIFF' ? ' — REVISION CHANGED, check the pages' : x.status === 'OK' ? ' ✓' : ''}</div>`).join('')}
    ${r.fir?.events?.length ? `<div class="scroll"><table><thead><tr><th>#</th><th>Time</th><th>When</th><th>Action</th></tr></thead><tbody>${r.fir.events.map(e => `<tr><td><b>${e.n}</b></td><td class="mono">${esc(e.time)}</td><td><span class="pill ${e.kind === 'cpdlc' ? 'info' : e.kind === 'level' ? 'warn' : 'no'}">${esc(e.label)}</span></td><td style="font-size:14px">${esc(e.txt)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="sub">No special calls before the boundaries (ICAO STD), or the state is not compiled yet.</p>'}
    ${r.fir?.missing?.length ? `<p class="sub">States not compiled yet (Jeppesen page reference only): ${esc(r.fir.missing.join(', '))}</p>` : ''}
    ${r.fir?.absent?.length ? `<p class="sub">Jeppesen volume not in the library: ${esc(r.fir.absent.join(', '))}</p>` : ''}
    ${r.fir?.auto?.length ? `<p class="sub">Auto-extracted, unreviewed rules (verify): ${esc(r.fir.auto.join(', '))}</p>` : ''}
    <p class="sub">Per-state entry, en-route, contingency and comm-failure rules start on page 2 of the PDF.</p>
    ${r.fpl?.firs?.length ? `<p class="sub">FPL EET/: ${r.fpl.firs.map(f => esc(f.fir + ' ' + f.eet)).join(' · ')}</p>` : ''}
    ${r.states.map(s => `<div class="alert ${s.region ? (s.diff && s.diff !== '-' ? 'warn' : 'ok') : ''}"><b>${esc(s.state || '?')}</b> (${esc(s.firs.join(' '))}) — ${s.region ? `${s.diff && s.diff !== '-' ? 'ICAO DIFF p.' + esc(s.diff) : 'ICAO STD'} · Emergency p.${esc(s.emerg)} · ${esc(s.region)}` : 'NOT FOUND IN DOC - MANUAL CHECK (Jeppesen region not loaded)'}</div>`).join('')}
  </div>
  ${oc ? `<div class="card sec"><h2>Oceanic crossing (OEP → EXIT)</h2><p class="sub">OEP ${esc(oc.oep)} → EXIT ${esc(oc.exit)} · marked with blue boxes on the nav log; cross-check with the CDU ±2° / ±2 NM.</p>
    <div class="scroll"><table><thead><tr><th>Leg</th><th>MT</th><th>Distance</th><th>Rows</th></tr></thead><tbody>${oc.legs.map(l => `<tr><td class="mono">${esc(l.from)} → ${esc(l.to)}</td><td class="mono">${esc(l.mt)}</td><td class="mono" style="color:var(--blue);font-weight:700">${l.dist} NM</td><td>${l.rows}</td></tr>`).join('')}</tbody></table></div></div>` : ''}
  ${r.mel.length ? `<div class="card sec"><h2>MEL / DDG / MMEL / CDL</h2>${r.mel.map(m => `<div style="padding:8px 0;border-bottom:1px solid var(--soft)"><div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap"><b class="mono">${esc(m.ref)}</b><span class="pill ${m.type ? 'info' : 'no'}">${esc(m.type || 'NOT FOUND')}</span></div><div>${esc(m.desc)}</div>${m.type ? `<div class="sub" style="font-size:13px">MEL p.${esc(m.melPages)} · DDG p.${esc(m.ddgPages)}${m.cdlPages !== '-' ? ' · CDL p.' + esc(m.cdlPages) : ''}${m.mmel.length ? ' · MMEL ref: ' + esc(m.mmel.join(', ')) : ''}${m.appendixPage ? ' · PDF p.' + m.appendixPage : ''}</div>` : ''}</div>`).join('')}</div>` : ''}
  ${r.sources?.length ? `<div class="card sec"><h2>Sources used</h2>${r.sources.map(s => `<div class="mono" style="font-size:13px">${esc(s)}</div>`).join('')}</div>` : ''}
  <div class="card sec"><h2>NOTAM</h2><p>${r.notams.nin} IN EFFECT · ${r.notams.nout} OUT OF PERIOD · <b>${r.notams.crit.length}</b> critical (runway / approach / performance)</p>
    <div class="scroll"><table class="stack"><thead><tr><th>Airport</th><th>Type</th><th>NOTAM</th></tr></thead><tbody>${r.notams.crit.slice(0, 25).map(n => `<tr><td class="mono"><b>${esc(n.ap)}</b></td><td>${n.cats.map(x => `<span class="pill info">${esc(x)}</span>`).join(' ')}</td><td style="font-size:14px">${esc(n.txt.slice(0, 140))}</td></tr>`).join('')}</tbody></table></div></div>`;
  v.onclick = async e => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const a = b.dataset.act;
    if (a === 'del') {
      if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Tap again to delete'; return; }
      try { for (const x of [p.out, p.ofp]) if (x) await assets.delete(x); await db.collection('plans').doc(id).delete(); delete plans[id]; location.hash = 'home'; } catch (err) { toast('Could not delete: ' + (err.message || err)); }
    }
    if (a === 'rerun' || a === 'vt') {
      if (!p.ofp) { toast('The original OFP was not stored (over 20 MB); add the plan again.'); return; }
      const vt = { ...(p.vt || {}) };
      if (a === 'vt') v.querySelectorAll('select[data-vt]').forEach(s => { if (s.value) vt[s.dataset.vt] = s.value; });
      try { const bytes = await blobBytes(p.ofp); await runReview({ id, ofpBytes: bytes, ofpAsset: p.ofp, created: p.created, vt, old: p }); renderPlan(id); toast('Reprocessed.'); }
      catch (err) { prog(false); logError('Reprocess', err); }
    }
  };
}

/* ---------------- library ---------------- */
function slotCard(s, cat) {
  const g = slotGroup(cat, s.slot), d = g ? derived[g.tid] : null, t = g ? texts[g.tid] : null;
  const st = !g ? (cat === 'lido' ? '<span class="pill plain">OPTIONAL</span>' : '<span class="pill no">MISSING</span>') : !t ? '<span class="pill warn">NO TEXT</span>' : `<span class="pill ok">${g.pages || '?'} PAGES${d?.states ? ' · ' + d.states + ' STATES' : ''}${d?.fpl?.length ? ' · FPL' : ''}</span>`;
  const key = cat + ':' + (s.slot || '');
  const prep = g && cat !== 'lido' ? `<button data-prep="${esc(g.tid)}" data-kind="${cat === 'jepp' ? 'jepp' : 'mel'}">Rebuild index</button>` : '';
  return `<div class="card slot"><div style="display:flex;justify-content:space-between;gap:8px;align-items:center"><span class="k">${s.no}</span>${st}</div>
    <b>${esc(s.n)}</b>
    <span class="f">${g ? esc(g.name) + ' · ' + day(g.at) + (g.parts.length > 1 ? ` · ${g.parts.length} parts` : '') : esc(s.d || 'Not loaded yet') + (cat === 'lido' ? ' · only if you use Lido' : '')}</span>
    ${d?.rev ? `<span class="rev">${esc(d.rev)}</span>` : g && t && !d && cat !== 'lido' ? '<span class="sub" style="font-size:13px">Index is built at the first review</span>' : ''}
    ${d?.counts ? `<span class="sub" style="font-size:13px">MEL ${d.counts.MEL || 0} · DDG ${d.counts.DDG || 0} · CDL ${d.counts.CDL || 0} pages</span>` : ''}
    ${d?.warn ? `<span class="w">⚠︎ ${esc(d.warn)}</span>` : ''}
    <div class="acts"><label class="btn">${g ? 'Replace' : 'Upload PDF'}<input type="file" accept="application/pdf,.pdf" data-up="${esc(key)}"></label>${prep}${g ? `<button class="danger" data-rm="${esc(g.tid)}">Delete</button>` : ''}</div></div>`;
}
function lidoCard() {
  const L = groups().filter(g => g.cat === 'lido').sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  const row = g => { const t = texts[g.tid];
    return `<tr><td><b>${esc(g.title || g.name)}</b><div class="sub" style="font-size:13px">${esc(g.name)} · ${day(g.at)}</div></td><td class="mono">${t ? (t.pages || g.pages || '?') + ' p' : '<span class="pill warn">NO TEXT</span>'}</td><td class="mono">${(g.size / 1048576).toFixed(1)} MB${g.parts.length > 1 ? ' · ' + g.parts.length + ' parts' : ''}</td>
      <td style="white-space:nowrap">${g.parts.length === 1 ? `<a class="btn" href="/_blob/${esc(g.parts[0].asset)}" data-name="${esc(g.name)}" target="_blank" rel="noopener">Open</a> ` : ''}<button class="danger" data-rm="${esc(g.tid)}">Delete</button></td></tr>`; };
  return `<div class="card sec"><div style="display:flex;justify-content:space-between;gap:10px;align-items:baseline;flex-wrap:wrap"><h2>Lido · Route Manual</h2><span class="pill ${L.length ? 'ok' : 'plain'}">${L.length ? L.length + ' PDF' + (L.length > 1 ? 's' : '') : 'OPTIONAL'}</span></div>
    <p class="sub">Only if you use Lido. Add as many PDFs as you have (General Part, state rules, preflight…); each is kept as its own document. Uploading a file with the same name replaces the old one. Stored and searchable now — the review engine does not read Lido state rules yet.</p>
    ${L.length ? `<div class="scroll" style="margin-top:10px"><table class="stack"><thead><tr><th>Document</th><th>Pages</th><th>Size</th><th></th></tr></thead><tbody>${L.map(row).join('')}</tbody></table></div>` : ''}
    <label class="btn" style="margin-top:12px;position:relative">${L.length ? 'Add more PDFs' : 'Add Lido PDFs'}<input type="file" accept="application/pdf,.pdf" multiple data-up="lido:" style="position:absolute;width:1px;height:1px;opacity:0"></label></div>`;
}
function renderLibrary() {
  const v = $('v-library');
  const others = groups().filter(g => !MEL_SLOTS.some(s => s.cat === g.cat) && g.cat !== 'jepp' && g.cat !== 'lido').sort((a, b) => b.at - a.at);
  const S = settings;
  v.innerHTML = `
  <h1>Library</h1>
  <p class="sub">${window.OFP_LOCAL ? 'Documents are stored in this device\'s browser and work offline; load them once per device.' : 'Documents you uploaded before are here; no need to upload them again.'} When a revision comes out, load it with "Replace" on its card — the old parts and indexes are deleted and later reviews use the new revision.</p>
  ${window.OFP_LOCAL ? `<p class="sub mono" id="libStore" style="font-size:13px"></p>` : ''}
  ${window.OFP_LOCAL && loaded.docs && !docs.length ? `<div class="card" style="border-color:var(--mag);margin-top:12px"><b style="color:var(--mag)">The library on this device is empty</b>
    <p class="sub" style="margin:6px 0 0">${window.OFP_NATIVE ? 'Load the MEL and Jeppesen PDFs once with "Bulk import" below; they stay in the app until you delete them or remove the app.' : `Documents live in this app's own storage; app updates never touch them. Likely reasons it looks empty: the Home Screen icon was removed and added again (iOS then deletes the app's data), the app was opened in Safari instead of from the Home Screen icon (the two have separate storage), or iOS cleared data when the device ran low on space. To restore, pick all MEL, Jeppesen and Lido PDFs at once with "Bulk import" below.`}</p></div>` : ''}
  <label class="bulk" style="margin-top:14px"><svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 3v12m0 0l-4-4m4 4l4-4M4 17v3h16v-3"/></svg>
    <span><b style="font-size:18px">Bulk import</b><br><span style="font-size:14px;opacity:.9">Pick all MEL, Jeppesen and Lido PDFs at once; each is recognised from its file name and put in its slot.</span></span>
    <input type="file" accept="application/pdf,.pdf" multiple id="bulkIn"></label>
  <div class="card sec"><h2>MEL / DDG / MMEL / CDL</h2><p class="sub">773ER / 77W / 777F → 777 · 789 → 787. MEL, DDG (MMEL section 2) and CDL pages are separated automatically.</p><div class="lgrid" style="margin-top:12px">${MEL_SLOTS.map(s => slotCard(s, s.cat)).join('')}</div></div>
  <div class="card sec"><h2>Jeppesen · State Rules &amp; Emergency</h2><p class="sub">ICAO differences and emergency sections for overflown FIRs. General is the source of the ICAO FPL codes.</p><div class="lgrid" style="margin-top:12px">${JEPP.map(s => slotCard(s, 'jepp')).join('')}</div></div>
  ${lidoCard()}
  <div class="card sec"><h2>Limits</h2><p class="sub">Wind table and planning minima from OM Part A. Change them here when OM Part A is revised.</p>
    <div class="scroll" style="margin-top:10px"><table><thead><tr><th>RWYCC</th><th>Crosswind (kt)</th><th>Tailwind (kt)</th></tr></thead><tbody>
      ${[6, 5, 4, 3, 2, 1].map(k => `<tr><td class="mono">${k}</td>${k <= 1 ? '<td>OPS NOT PERMITTED</td><td>-</td>' : `<td><input type="number" min="0" max="50" data-w="${k}:0" value="${S.wind[k][0]}"></td><td><input type="number" min="0" max="20" data-w="${k}:1" value="${S.wind[k][1]}"></td>`}</tr>`).join('')}
    </tbody></table></div>
    <div class="limits" style="margin-top:12px">
      ${[['maxWind', 'Max surface wind (kt)'], ['assumedDA', 'Assumed DA (ft)'], ['assumedRVR', 'Assumed RVR (m)'], ['planIncFt', 'Planning increment (ft)'], ['planIncM', 'Planning increment (m)'], ['mocaHl', 'MOCA highlight limit'], ['sigwxHalfValidity', 'SIGWX VT ± hours']].map(([k, n]) => `<label>${n}<input type="number" data-s="${k}" value="${S[k]}"></label>`).join('')}
    </div>
    <div style="display:flex;gap:10px;margin-top:12px;flex-wrap:wrap"><button class="pri" data-act="saveS">Save limits</button><button data-act="resetS">Restore defaults</button></div></div>
  <div class="card sec"><h2>Other documents</h2><p class="sub">OM Part A / B, WX limits, sample plans. The review engine does not use these; they are kept for reference.</p>
    ${others.length ? `<div class="scroll"><table class="stack"><thead><tr><th>Document</th><th>Type</th><th>Size</th><th></th></tr></thead><tbody>${others.map(g => `<tr><td>${esc(g.title || g.name)}</td><td>${esc(OTHER[g.cat] || g.cat)}</td><td class="mono">${(g.size / 1048576).toFixed(1)} MB${g.parts.length > 1 ? ' · ' + g.parts.length + ' parts' : ''}</td><td style="white-space:nowrap">${g.parts.length === 1 ? `<a class="btn" href="/_blob/${esc(g.parts[0].asset)}" data-name="${esc(g.name)}" target="_blank" rel="noopener">Open</a> ` : ''}<button class="danger" data-rm="${esc(g.tid)}">Delete</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="sub">None.</p>'}
    <label class="btn" style="margin-top:10px;position:relative">Add document<input type="file" accept="application/pdf,.pdf" data-up="other:" style="position:absolute;width:1px;height:1px;opacity:0"></label></div>`;
  if (window.OFP_LOCAL) storeLine();
}
async function storeLine() {
  const el = $('libStore'); if (!el) return;
  let used = null, persisted = null;
  try { used = (await navigator.storage.estimate()).usage; } catch (e) { }
  try { persisted = await navigator.storage.persisted(); } catch (e) { }
  const n = groups().length;
  el.textContent = `On this device: ${n} documents` + (used != null ? ` · ${(used / 1048576).toFixed(0)} MB used` : '') + (persisted != null ? ` · persistent storage ${persisted ? 'on' : 'off (iOS may clear it when space runs low)'}` : '');
}
$('v-library').addEventListener('change', async e => {
  const i = e.target;
  if (i.id === 'bulkIn' && i.files.length) { const fs = [...i.files]; i.value = ''; await bulkImport(fs); return; }
  if (i.dataset.up === 'lido:' && i.files.length) { const fs = [...i.files]; i.value = ''; await importDocs(fs.map(f => ({ cat: 'lido', slot: '', files: [f] }))); return; }
  if (i.dataset.up && i.files[0]) {
    const f = i.files[0]; i.value = '';
    let [cat, slot] = i.dataset.up.split(':');
    if (cat === 'other') { const d = detect(f.name); cat = d && !['mel777', 'mel787', 'jepp', 'lido'].includes(d.cat) ? d.cat : 'other'; slot = ''; }
    await importDocs([{ cat, slot: slot || '', files: [f] }]);
  }
});
$('v-library').addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.rm) {
    if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Sure? Tap again'; return; }
    try { prog(true, 'Deleting', 0.5); await removeGroup(b.dataset.rm); prog(false); toast('Deleted.'); } catch (err) { prog(false); toast('Could not delete: ' + (err.message || err)); }
    renderLibrary(); return;
  }
  if (b.dataset.prep) {
    const g = groups().find(x => x.tid === b.dataset.prep); if (!g) return;
    try { if (derived[g.tid]) derived[g.tid] = { ...derived[g.tid], v: 0 }; const d = await ensureDerived(g, b.dataset.kind, g.name); prog(false); libCache = null; toast(`${g.name}: index ready${d.rev ? ' · ' + d.rev : ''}${d.warn ? '\n⚠︎ ' + d.warn : ''}`); }
    catch (err) { prog(false); toast('Could not prepare: ' + (err.message || err)); }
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
    try { await db.collection('settings').doc('limits').set(S); settings = S; toast('Limits saved; later reviews use these values.'); } catch (err) { toast('Could not save: ' + (err.message || err)); }
    renderLibrary();
  }
});

/* which slot a file belongs to (file name) */
function detect(name) {
  const n = name.toLowerCase().replace(/[_-]/g, ' ');
  if (/\blido\b/.test(n)) return { cat: 'lido', slot: '' };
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
  for (const f of files) { const d = detect(f.name); if (!d) { skipped.push(f.name); continue; } const k = d.cat + ':' + (d.slot || '') + (d.cat === 'lido' ? ':' + f.name : ''); (by[k] ??= { cat: d.cat, slot: d.slot || '', files: [] }).files.push(f); }
  for (const j of Object.values(by)) j.files.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  await importDocs(Object.values(by), skipped);
}

/* upload pipeline — same storage schema as the old library page (docs / texts / chunk assets) */
async function importDocs(jobs, skipped = []) {
  if (!assets || !db) { toast('No storage connection.'); return; }
  const done = [], failed = [];
  for (const [n, job] of jobs.entries()) {
    const label = `${job.files.map(f => f.name).join(' + ')}`;
    try {
      // several files of one slot = parts of one document, merged
      let bytes;
      if (job.files.length === 1) bytes = new Uint8Array(await job.files[0].arrayBuffer());
      else {
        prog(true, `Merging (${n + 1}/${jobs.length})`, 0, label);
        const out = await PDFLib.PDFDocument.create();
        for (const f of job.files) { const d = await PDFLib.PDFDocument.load(await f.arrayBuffer(), { ignoreEncryption: true }); (await out.copyPages(d, d.getPageIndices())).forEach(p => out.addPage(p)); }
        bytes = await out.save();
      }
      const name = job.files[0].name, title = name.replace(/\.pdf$/i, '');
      const meta = { cat: job.cat, slot: job.slot, name, title, eff: '', rev: '', note: '' };
      const tid = await storePdf(bytes, meta, `(${n + 1}/${jobs.length}) ${name}`);
      await indexText(bytes, tid, meta, `(${n + 1}/${jobs.length}) ${name}`);
      // replace the previous revision of this slot
      if (['mel777', 'mel787', 'jepp', 'lido'].includes(job.cat)) {
        for (const g of groups().filter(g => g.cat === job.cat && (job.cat !== 'jepp' || g.slot === job.slot) && (job.cat !== 'lido' || g.name === name) && g.tid !== tid)) await removeGroup(g.tid);
        const g = groups().find(x => x.tid === tid);
        if (job.cat === 'lido') { done.push(name); continue; }
        if (g) { const d = await ensureDerived(g, job.cat === 'jepp' ? 'jepp' : 'mel', name); done.push(`${name}${d.rev ? ' · ' + d.rev : ''}${d.warn ? ' ⚠︎ ' + d.warn : ''}`); }
      } else done.push(name);
    } catch (e) { console.error(e); failed.push(`${label}: ${e.message || e}`); }
  }
  prog(false); libCache = null;
  toast([done.length ? 'Added:\n' + done.join('\n') : '', failed.length ? 'Error: ' + failed.join('; ') : '', skipped.length ? 'Not recognised (skipped): ' + skipped.join(', ') : ''].filter(Boolean).join('\n\n'), 12000);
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
  if (bytes.length <= LIM) { prog(true, 'Uploading', 0.1, label); return putAsset(bytes, meta); }
  const src = await PDFLib.PDFDocument.load(bytes, { ignoreEncryption: true });
  const N = src.getPageCount(); let per = Math.max(1, Math.floor(N * 16 * 1048576 / bytes.length)), i = 0;
  const ch = [];
  while (i < N) {
    let n = Math.min(per, N - i), b;
    for (;;) { const d = await PDFLib.PDFDocument.create(); (await d.copyPages(src, Array.from({ length: n }, (_, j) => i + j))).forEach(x => d.addPage(x)); b = await d.save(); if (b.length <= LIM || n === 1) break; n = Math.max(1, Math.floor(n / 2)); }
    if (b.length > LIM) throw new Error(`page ${i + 1} alone is over 20 MB`);
    ch.push({ b, from: i + 1, to: i + n }); i += n; per = n;
    prog(true, 'Splitting', i / N * 0.3, `${label} · ${i}/${N} pages`);
  }
  const tid = 'g' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  for (const [j, c] of ch.entries()) { prog(true, 'Uploading', 0.3 + 0.2 * (j / ch.length), `${label} · part ${j + 1}/${ch.length}`); await putAsset(c.b, { ...meta, tid, group: tid, part: j + 1, parts: ch.length, pages: `${c.from}-${c.to}`, total: N }); }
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
    if (i % 10 === 0 || i === N) prog(true, 'Extracting text', 0.5 + 0.45 * (i / N), `${label} · ${i}/${N} pages`);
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

/* ---------------- disclaimer ---------------- */
// shown once (must be accepted) and from the footer link on every page
const DISC_KEY = 'ofpDisclaimer1';
const DISC = `<p><b>OFP Review is a personal briefing aid, not an approved or certified tool.</b> It is not produced, endorsed or approved by any airline, operator, aviation authority, aircraft manufacturer, or by Jeppesen, Lido or any other chart provider. All names are used only to identify the documents you load yourself.</p>
<ul>
<li>It does not replace the official operational flight plan, dispatch release, NOTAMs, weather, MEL / DDG, charts, the Operations Manual or company procedures. Always check against the original documents.</li>
<li>Results — highlights, limits, fuel checks, FIR rules, metric levels, rest times — come from automatic reading of PDFs and may be incomplete or wrong, for example after a format or revision change.</li>
<li>Responsibility for flight preparation and every operational decision stays with the commander and the flight crew.</li>
<li>Documents and plans stay on this device; the app sends nothing anywhere. You are responsible for the right to use the documents you load.</li>
<li>Provided “as is”, without any warranty. Use is at your own risk.</li></ul>`;
function showDisclaimer(must) {
  if (document.getElementById('discOv')) return;
  const d = document.createElement('div');
  d.id = 'discOv'; d.className = 'ov'; d.style.zIndex = 50;
  d.innerHTML = `<div class="card" role="dialog" aria-modal="true" aria-labelledby="discT" style="width:min(620px,100%);max-height:88vh;overflow:auto;padding:22px 24px;display:grid;gap:10px">
    <h2 id="discT" style="color:var(--mag)">Disclaimer</h2><div style="font-size:15px;line-height:1.5">${DISC}</div>
    <div style="display:flex;gap:10px;justify-content:flex-end;flex-wrap:wrap">${must ? '<button class="pri" data-x="ok">I understand and agree</button>' : '<button class="pri" data-x="close">Close</button>'}</div></div>`;
  d.querySelector('ul').style.cssText = 'padding-left:20px;margin:8px 0 0;display:grid;gap:6px';
  d.onclick = e => { const x = e.target.dataset?.x; if (x === 'ok') ls.set(DISC_KEY, String(Date.now())); if (x) d.remove(); };
  document.body.append(d);
}
(() => {
  const f = document.createElement('footer');
  f.style.cssText = 'max-width:1180px;margin:0 auto;padding:0 max(4vw,14px) max(28px,env(safe-area-inset-bottom));font-size:13px;color:var(--mute);text-align:center';
  f.innerHTML = 'Briefing aid only — not an approved tool. Always verify against official documents. <a href="#" id="discLink" style="color:var(--blue);font-weight:600">Disclaimer</a>';
  document.body.insertBefore(f, document.getElementById('ov'));
  f.querySelector('#discLink').onclick = e => { e.preventDefault(); showDisclaimer(false); };
  if (!ls.get(DISC_KEY)) showDisclaimer(true);
})();

/* ---------------- theme: System / Light / Dark ---------------- */
const THEME_KEY = 'ofpTheme';
const THEMES = { system: ['System', '<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5v17A8.5 8.5 0 0 0 12 3.5Z" fill="currentColor"/>'],
  light: ['Light', '<circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.4M12 19.1v2.4M2.5 12h2.4M19.1 12h2.4M5.3 5.3l1.7 1.7M17 17l1.7 1.7M5.3 18.7 7 17M17 7l1.7-1.7"/>'],
  dark: ['Dark', '<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z"/>'] };
function applyTheme(t) {
  t = THEMES[t] ? t : 'system';
  if (t === 'system') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = t;
  const b = document.getElementById('themeBtn');
  if (b) { b.innerHTML = `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${THEMES[t][1]}</svg><span>${THEMES[t][0]}</span>`; b.setAttribute('aria-label', 'Appearance: ' + THEMES[t][0] + '. Tap to change.'); }
  return t;
}
(() => {
  const top = document.querySelector('header.top');
  if (top && !document.getElementById('themeBtn')) {
    const st = document.createElement('style');
    st.textContent = '#themeBtn{min-height:42px;padding:0 12px;border-radius:12px;border:0;background:#0a2240;color:#c7d6e8;font-size:14px;gap:6px}#themeBtn:hover{color:#fff}@media(max-width:1000px){#themeBtn span{display:none}#themeBtn{padding:0 10px}.brand small{display:none}}@media(max-width:600px){#themeBtn span{display:none}#themeBtn{padding:0 10px;order:1;margin-left:auto}header.top{flex-wrap:wrap}header.top .tabs{order:2;width:100%;margin-left:0}header.top .tabs a{flex:1;justify-content:center;padding:0 4px;font-size:15px}}';
    document.head.append(st);
    const b = document.createElement('button'); b.id = 'themeBtn'; b.type = 'button';
    top.append(b);
    b.onclick = () => { const order = ['system', 'light', 'dark']; const cur = ls.get(THEME_KEY) || 'system'; const nx = order[(order.indexOf(cur) + 1) % 3]; ls.set(THEME_KEY, nx); applyTheme(nx); toast('Appearance: ' + THEMES[nx][0] + (nx === 'system' ? ' (follows the device)' : ''), 2000); };
  }
  applyTheme(ls.get(THEME_KEY));
})();

/* ---------------- quick search (search.js) ---------------- */
const searchCtx = {
  groups: () => groups(), texts: () => texts, pageTexts: g => pageTexts(g),
  docLabel: g => g.cat === 'mel777' ? 'B777 MEL / DDG' : g.cat === 'mel787' ? 'B787 MEL / DDG' : g.cat === 'jepp' ? 'Jeppesen · ' + (JEPP.find(s => s.slot === g.slot)?.n || g.slot) : g.cat === 'lido' ? 'Lido · ' + (g.title || g.name) : (OTHER[g.cat] || 'Document') + ' · ' + (g.title || g.name),
  docScope: g => /^mel/.test(g.cat) ? 'mel' : g.cat === 'jepp' ? 'jepp' : g.cat === 'lido' ? 'lido' : /^part/.test(g.cat) ? 'om' : 'other',
};

/* ---------------- files shared to the iOS app ("Open in" / Share → OFP Review) ---------------- */
// The native shell copies the shared file into the app and calls OFP_receiveFile(name, url) once the page has loaded.
// Library documents (recognised from the file name) go to the library; anything else is reviewed as a flight plan.
let storageReady; const storageP = new Promise(r => { storageReady = r; });
window.OFP_receiveFile = async (name, url) => {
  try {
    if (!(await storageP)) { toast('No storage connection; reload the app.'); return; }
    const blob = await (await fetch(url)).blob();
    if (!/\.pdf$/i.test(name) && blob.type !== 'application/pdf') { toast('Only PDF files can be opened here.'); return; }
    const file = new File([blob], name, { type: 'application/pdf' });
    const d = detect(name);
    if (d) { location.hash = 'library'; await bulkImport([file]); }
    else { location.hash = 'home'; await addPlan(file); }
  } catch (e) { prog(false); logError('Shared file', e, { name }); }
};

/* ---------------- start ---------------- */
route();
window.__ofpUp = true;   // index.html watchdog: the app started
(async () => {
  [db, assets] = await Promise.all([claude.use('db'), claude.use('assets')]);
  storageReady(db && assets);
  // the page was reloaded in the middle of a review: the browser ran out of memory or the tab was closed
  const busy = ls.get('ofpBusy');
  if (busy) { ls.set('ofpBusy', null); let b = {}; try { b = JSON.parse(busy); } catch (e) { } if (Date.now() - (b.at || 0) < 30 * 60000) lastStep = ls.get('ofpStep') || ''; logError('Page reloaded during a review (possibly out of memory)', new Error('page reloaded during review'), { size: b.size || null }); } ls.set('ofpStep', null);
  if (!db) { $('hist').innerHTML = '<div class="card empty">Could not connect to storage. Open the page in claude.ai while signed in.</div>'; return; }
  const timer = setTimeout(() => { if (!loaded.plans) { loaded.plans = true; render(); } }, 10000);
  const snap = (name, fn) => db.collection(name).onSnapshot(s => { fn(s.docs.map(d => ({ id: d.id, ...d.data() }))); loaded[name] = true; if (name === 'plans') clearTimeout(timer); render(); }, () => { loaded[name] = true; render(); });
  snap('docs', xs => { docs = xs; libCache = null; });
  snap('texts', xs => { texts = {}; for (const t of xs) texts[t.tid || t.id] = t; libCache = null; });
  snap('derived', xs => { derived = {}; for (const d of xs) derived[d.tid || d.id] = d; });
  snap('plans', xs => { const keep = {}; for (const p of xs) keep[p.id] = { ...p, localUrl: plans[p.id]?.localUrl }; plans = keep; });
  snap('settings', xs => { const s = xs.find(x => x.wind); if (s) settings = { ...DEFAULT_SETTINGS, ...s, wind: { ...DEFAULT_SETTINGS.wind, ...s.wind } }; });
})();
}
