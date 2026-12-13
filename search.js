/* Quick Search: finds words in every library document (MEL / DDG, Jeppesen, Lido, OM and other documents).
   Uses the page-by-page text index made when a document is added, so it works offline and needs no extra step.
   A hit opens its page with the matching words highlighted. */

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const low = s => String(s ?? '').toLocaleLowerCase('en-US');
const ls = {
  get: k => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } },
};
const ICON = {
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  prev: '<path d="m15 18-6-6 6-6"/>', next: '<path d="m9 18 6-6-6-6"/>',
  doc: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>',
};
const icon = (k, s = 20) => `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[k]}</svg>`;

/* ---------------- query ---------------- */
// words are all required on the same page; "quoted text" must appear exactly as written
function parseQuery(q) {
  const terms = [];
  String(q).replace(/"([^"]+)"|(\S+)/g, (_, ph, w) => { const t = low((ph || w).trim()); if (t.length >= 2 || /\d/.test(t)) terms.push(t); return ''; });
  return [...new Set(terms)].sort((a, b) => b.length - a.length);
}
function pageMatches(text, terms) {
  const t = low(text); let n = 0;
  for (const term of terms) { let i = t.indexOf(term); if (i < 0) return 0; while (i >= 0) { n++; i = t.indexOf(term, i + term.length); } }
  return n;
}
function snippet(text, terms, width = 190) {
  const flat = String(text).replace(/\s+/g, ' '), t = low(flat);
  let at = -1; for (const term of terms) { const i = t.indexOf(term); if (i >= 0 && (at < 0 || i < at)) at = i; }
  const start = Math.max(0, at - Math.floor(width / 3)), end = Math.min(flat.length, start + width);
  let s = flat.slice(start, end), out = '', k = 0; const sl = low(s);
  const marks = [];
  for (const term of terms) { let i = sl.indexOf(term); while (i >= 0) { marks.push([i, i + term.length]); i = sl.indexOf(term, i + 1); } }
  marks.sort((a, b) => a[0] - b[0]);
  for (const [a, b] of marks) { if (a < k) continue; out += esc(s.slice(k, a)) + '<mark>' + esc(s.slice(a, b)) + '</mark>'; k = b; }
  out += esc(s.slice(k));
  return (start > 0 ? '… ' : '') + out + (end < flat.length ? ' …' : '');
}

/* ---------------- page text cache ---------------- */
const cache = new Map();   // tid → { at, pages[] }
async function loadDoc(ctx, g) {
  const t = ctx.texts()[g.tid], c = cache.get(g.tid);
  if (c && c.at === t.at) return c.pages;
  const pages = await ctx.pageTexts(g);
  cache.set(g.tid, { at: t.at, pages });
  return pages;
}

/* ---------------- state ---------------- */
let S = { q: '', scope: 'all', results: null, busy: false, open: {} };
let ctxRef = null, runId = 0;

function searchable(ctx) {
  const T = ctx.texts();
  return ctx.groups().filter(g => T[g.tid]).map(g => ({ g, t: T[g.tid], label: ctx.docLabel(g), scope: ctx.docScope(g) }));
}
function scopes(list) {
  const order = [['all', 'All'], ['mel', 'MEL / DDG'], ['jepp', 'Jeppesen'], ['lido', 'Lido'], ['om', 'OM'], ['other', 'Other']];
  return order.filter(([k]) => k === 'all' || list.some(d => d.scope === k));
}

async function run(el) {
  const ctx = ctxRef, terms = parseQuery(S.q), my = ++runId;
  if (!terms.length) { S.results = null; drawResults(el); return; }
  const list = searchable(ctx).filter(d => S.scope === 'all' || d.scope === S.scope);
  S.busy = true; S.results = { terms, docs: [], total: 0, scanned: [], done: 0, of: list.length };
  drawResults(el);
  for (const d of list) {
    if (my !== runId) return;
    if (d.t.status === 'none') { S.results.scanned.push(d); S.results.done++; continue; }
    let pages;
    try { pages = await loadDoc(ctx, d.g); } catch (e) { S.results.done++; continue; }
    if (my !== runId) return;
    const hits = [];
    pages.forEach((txt, i) => { const n = txt ? pageMatches(txt, terms) : 0; if (n) hits.push({ page: i + 1, n, txt }); });
    if (hits.length) { S.results.docs.push({ ...d, hits, n: hits.reduce((s, h) => s + h.n, 0) }); S.results.total += hits.length; }
    S.results.done++;
    drawResults(el);
  }
  if (my !== runId) return;
  S.results.docs.sort((a, b) => b.n - a.n);
  S.busy = false;
  const rec = (ls.get('ofpSearchRecent') || []).filter(x => x !== S.q.trim());
  rec.unshift(S.q.trim()); ls.set('ofpSearchRecent', rec.slice(0, 8));
  drawResults(el);
}

/* ---------------- drawing ---------------- */
function drawResults(el) {
  const box = el.querySelector('#qsOut'); if (!box) return;
  const R = S.results;
  if (!R) {
    const rec = ls.get('ofpSearchRecent') || [], n = searchable(ctxRef).length;
    box.innerHTML = `<div class="qs-empty">${icon('search', 34)}<p><b>${n ? `Search ${n} document${n > 1 ? 's' : ''} in your library` : 'The library is empty'}</b><br>
      ${n ? 'Type a word, item number or code — e.g. <span class="mono">34-11-01</span>, <span class="mono">RVSM</span>, <span class="mono">"loss of communication"</span>.' : 'Add MEL, Jeppesen, Lido or other PDFs in the Library first.'}</p>
      ${rec.length ? `<div class="qs-recent">${rec.map(r => `<button type="button" class="qs-chip sm" data-recent="${esc(r)}">${esc(r)}</button>`).join('')}</div>` : ''}</div>`;
    return;
  }
  const head = S.busy ? `<div class="qs-status"><span class="qs-spin"></span>Searching ${R.done}/${R.of} documents…</div>`
    : `<div class="qs-status">${R.total ? `<b>${R.total}</b> page${R.total > 1 ? 's' : ''} in <b>${R.docs.length}</b> document${R.docs.length > 1 ? 's' : ''}` : 'No matches'}${R.terms.length > 1 ? ' · all words on the same page' : ''}</div>`;
  const docs = R.docs.map((d, di) => {
    const key = d.g.tid, openAll = S.open[key], shown = openAll ? d.hits : d.hits.slice(0, 6);
    return `<section class="qs-doc"><header><span class="qs-ic">${icon('doc', 18)}</span><div><b>${esc(d.label)}</b><small>${esc(d.g.title || d.g.name)} · ${d.hits.length} page${d.hits.length > 1 ? 's' : ''}</small></div></header>
      ${shown.map(h => `<button type="button" class="qs-hit" data-d="${di}" data-p="${h.page}"><span class="qs-pg mono">p.${h.page}</span><span class="qs-sn">${snippet(h.txt, R.terms)}</span></button>`).join('')}
      ${d.hits.length > shown.length ? `<button type="button" class="qs-more" data-more="${esc(key)}">Show ${d.hits.length - shown.length} more pages</button>` : ''}</section>`;
  }).join('');
  const scanned = !S.busy && R.scanned.length ? `<p class="qs-note">Not searchable (scanned, no text): ${R.scanned.map(d => esc(d.g.title || d.g.name)).join(', ')}</p>` : '';
  box.innerHTML = head + docs + scanned;
}

export function renderSearch(el, ctx) {
  ctxRef = ctx; addCss();
  const list = searchable(ctx);
  if (!scopes(list).some(([k]) => k === S.scope)) S.scope = 'all';
  el.innerHTML = `<div class="qs-wrap">
    <h1>Search</h1>
    <form class="qs-bar" role="search" id="qsForm"><span class="qs-ic">${icon('search', 22)}</span>
      <input id="qsIn" type="search" enterkeyhint="search" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Word, MEL item, code…" value="${esc(S.q)}" aria-label="Search the library">
      ${S.q ? `<button type="button" class="qs-x" id="qsClr" aria-label="Clear">${icon('close', 18)}</button>` : ''}</form>
    <div class="qs-scope">${scopes(list).map(([k, t]) => `<button type="button" class="qs-chip${k === S.scope ? ' on' : ''}" data-scope="${k}">${t}</button>`).join('')}</div>
    <div id="qsOut"></div></div>`;
  const inp = $('qsIn'); let timer = null;
  inp.oninput = () => { S.q = inp.value; clearTimeout(timer); timer = setTimeout(() => run(el), 350); };
  $('qsForm').onsubmit = e => { e.preventDefault(); clearTimeout(timer); inp.blur(); run(el); };
  if ($('qsClr')) $('qsClr').onclick = () => { S.q = ''; S.results = null; runId++; renderSearch(el, ctx); $('qsIn').focus(); };
  el.querySelectorAll('[data-scope]').forEach(b => b.onclick = () => { S.scope = b.dataset.scope; renderSearch(el, ctx); if (S.q) run(el); });
  el.querySelector('#qsOut').onclick = e => {
    const r = e.target.closest('[data-recent]'); if (r) { S.q = r.dataset.recent; renderSearch(el, ctx); run(el); return; }
    const m = e.target.closest('[data-more]'); if (m) { S.open[m.dataset.more] = true; drawResults(el); return; }
    const h = e.target.closest('.qs-hit'); if (h) openViewer(S.results.docs[+h.dataset.d], +h.dataset.p);
  };
  drawResults(el);
  if (S.q && !S.results) run(el);
  if (!S.q && matchMedia('(hover: hover)').matches) inp.focus();
}

/* ---------------- page viewer ---------------- */
const pdfCache = { asset: null, doc: null };
async function partPdf(g, page) {
  let part = g.parts[0], from = 1;
  if (g.parts.length > 1) for (const p of g.parts) { const [a, b] = String(p.pages || '').split('-').map(Number); if (page >= a && page <= b) { part = p; from = a; break; } }
  if (pdfCache.asset !== part.asset) {
    const buf = await (await fetch('/_blob/' + part.asset)).arrayBuffer();
    if (pdfCache.doc) { try { await pdfCache.doc.destroy(); } catch (e) { } }
    pdfCache.doc = await pdfjsLib.getDocument({ data: new Uint8Array(buf), isEvalSupported: false }).promise;
    pdfCache.asset = part.asset;
  }
  return { pdf: pdfCache.doc, local: page - from + 1, part };
}
function openViewer(d, page) {
  const terms = S.results.terms, hits = d.hits.map(h => h.page);
  const ov = document.createElement('div'); ov.className = 'qs-view'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true');
  document.body.append(ov); document.body.style.overflow = 'hidden';
  const close = () => { ov.remove(); document.body.style.overflow = ''; removeEventListener('keydown', key); };
  const key = e => { if (e.key === 'Escape') close(); if (e.key === 'ArrowRight') go(page + 1); if (e.key === 'ArrowLeft') go(page - 1); };
  addEventListener('keydown', key);
  const total = d.t.pages;
  async function go(p) {
    if (p < 1 || p > total) return; page = p;
    const hi = hits.indexOf(page);
    ov.innerHTML = `<div class="qs-vbar"><button type="button" data-v="close" aria-label="Close">${icon('close', 22)}</button>
      <div class="qs-vt"><b>${esc(d.label)}</b><small class="mono">page ${page} / ${total}${hi >= 0 ? ` · match ${hi + 1} of ${hits.length}` : ''}</small></div>
      <div class="qs-vnav"><button type="button" data-v="ph" ${hits.some(h => h < page) ? '' : 'disabled'} title="Previous match">${icon('prev', 18)} match</button>
      <button type="button" data-v="nh" ${hits.some(h => h > page) ? '' : 'disabled'} title="Next match">match ${icon('next', 18)}</button>
      <button type="button" data-v="pp" ${page > 1 ? '' : 'disabled'} aria-label="Previous page">${icon('prev', 18)}</button>
      <button type="button" data-v="np" ${page < total ? '' : 'disabled'} aria-label="Next page">${icon('next', 18)}</button>
      <button type="button" data-v="open">Open PDF</button></div></div>
      <div class="qs-vpage"><div class="qs-load"><span class="qs-spin"></span>Loading page…</div></div>`;
    ov.querySelector('.qs-vbar').onclick = e => {
      const v = e.target.closest('[data-v]')?.dataset.v; if (!v) return;
      if (v === 'close') close();
      if (v === 'pp') go(page - 1); if (v === 'np') go(page + 1);
      if (v === 'ph') go([...hits].reverse().find(h => h < page)); if (v === 'nh') go(hits.find(h => h > page));
      if (v === 'open') openPdf(d.g, page);
    };
    try {
      const { pdf, local } = await partPdf(d.g, page);
      if (page !== p || !ov.isConnected) return;
      const pg = await pdf.getPage(local), host = ov.querySelector('.qs-vpage');
      const w = Math.min(host.clientWidth - 16, 1100), base = pg.getViewport({ scale: 1 }), scale = w / base.width;
      const vp = pg.getViewport({ scale }), dpr = Math.min(devicePixelRatio || 1, 2.5);
      const wrap = document.createElement('div'); wrap.className = 'qs-sheet'; wrap.style.width = vp.width + 'px'; wrap.style.height = vp.height + 'px';
      const cv = document.createElement('canvas'); cv.width = Math.floor(vp.width * dpr); cv.height = Math.floor(vp.height * dpr); cv.style.width = vp.width + 'px'; cv.style.height = vp.height + 'px';
      wrap.append(cv);
      await pg.render({ canvasContext: cv.getContext('2d'), viewport: pg.getViewport({ scale: scale * dpr }) }).promise;
      // highlight the matching words on the page
      const tc = await pg.getTextContent(); let first = null;
      // position inside a text run: measured with a similar font, so the box lands on the word, not just near it
      const mc = document.createElement('canvas').getContext('2d'); mc.font = '20px Helvetica, Arial, sans-serif';
      const frac = (str, n) => { const all = mc.measureText(str).width; return all ? mc.measureText(str.slice(0, n)).width / all : n / str.length; };
      for (const it of tc.items) {
        const s = low(it.str || ''); if (!s) continue;
        for (const term of terms) {
          let i = s.indexOf(term);
          while (i >= 0) {
            const tx = pdfjsLib.Util.transform(vp.transform, it.transform), h = Math.hypot(tx[2], tx[3]), wd = it.width * scale;
            const m = document.createElement('div'); m.className = 'qs-mark';
            const x0 = wd * frac(it.str, i), x1 = wd * frac(it.str, i + term.length);
            m.style.cssText = `left:${tx[4] + x0 - 2}px;top:${tx[5] - h - 1}px;width:${x1 - x0 + 4}px;height:${h * 1.25 + 2}px`;
            wrap.append(m); first ??= m;
            i = s.indexOf(term, i + term.length);
          }
        }
      }
      host.innerHTML = ''; host.append(wrap);
      first?.scrollIntoView({ block: 'center' });
      pg.cleanup();
    } catch (e) { ov.querySelector('.qs-vpage').innerHTML = `<div class="qs-load">Could not show this page (${esc(e.message || e)}).</div>`; }
  }
  go(page);
}
async function openPdf(g, page) {
  const { part } = await partPdf(g, page);
  const a = document.createElement('a'); a.href = '/_blob/' + part.asset; a.dataset.name = g.name; a.target = '_blank'; a.rel = 'noopener';
  document.body.append(a); a.click(); a.remove();
}

/* ---------------- styles ---------------- */
let css = false;
function addCss() {
  if (css) return; css = true;
  const s = document.createElement('style');
  s.textContent = `
.qs-wrap{max-width:1000px;margin:0 auto}.qs-wrap h1{margin:2px 2px 12px}
.qs-bar{display:flex;align-items:center;gap:8px;background:var(--card);border:1.5px solid var(--line);border-radius:16px;padding:0 8px 0 14px;min-height:58px;box-shadow:0 6px 18px rgba(13,43,76,.08)}
.qs-bar:focus-within{outline:3px solid var(--blue);outline-offset:1px}
.qs-bar .qs-ic{color:var(--mute);display:grid}
.qs-bar input{flex:1;min-width:0;border:0;background:transparent;color:var(--ink);font-size:19px;font-weight:600;outline:none;padding:10px 0;-webkit-appearance:none}
.qs-bar input::-webkit-search-cancel-button{display:none}
.qs-x{border:0;background:var(--soft);min-height:36px;min-width:36px;border-radius:50%;padding:0;display:grid;place-items:center;color:var(--mute)}
.qs-scope{margin:12px 0 10px;display:flex;gap:6px;flex-wrap:wrap}
.qs-chip{min-height:40px;padding:0 14px;font-size:15px;border-radius:999px;border:1.5px solid var(--soft)}.qs-chip.on{background:var(--navy);border-color:var(--navy);color:#fff}.qs-chip.sm{min-height:34px;font-size:14px;padding:0 11px}
.qs-empty{text-align:center;color:var(--mute);padding:40px 16px}.qs-empty p{margin:10px 0 14px;font-size:15px}.qs-empty b{color:var(--ink);font-size:17px}
.qs-recent{display:flex;gap:6px;flex-wrap:wrap;justify-content:center}
.qs-status{color:var(--mute);font-size:14px;margin:4px 4px 10px;display:flex;align-items:center;gap:8px}.qs-status b{color:var(--ink)}
.qs-spin{width:14px;height:14px;border-radius:50%;border:2px solid var(--soft);border-top-color:var(--blue);animation:qsr .8s linear infinite;display:inline-block}@keyframes qsr{to{transform:rotate(360deg)}}
.qs-doc{background:var(--card);border:1.5px solid var(--soft);border-radius:16px;margin-bottom:12px;overflow:hidden}
.qs-doc header{display:flex;gap:10px;align-items:center;padding:12px 14px;border-bottom:1px solid var(--soft);background:var(--paper)}
.qs-doc header .qs-ic{width:34px;height:34px;border-radius:10px;background:var(--bluebg);color:var(--blue);display:grid;place-items:center;flex:0 0 34px}
.qs-doc header b{display:block;font-size:16px}.qs-doc header small{display:block;color:var(--mute);font-size:13px}
.qs-hit{display:flex;gap:12px;align-items:flex-start;justify-content:flex-start;width:100%;text-align:left;border:0;border-bottom:1px solid var(--soft);border-radius:0;background:transparent;padding:11px 14px;min-height:0;font-weight:400;color:var(--ink)}
.qs-hit:hover{background:var(--paper)}.qs-hit:last-of-type{border-bottom:0}
.qs-pg{flex:0 0 58px;font-weight:800;font-size:14px;color:var(--blue);padding-top:1px}
.qs-sn{font-size:14px;line-height:1.45;color:var(--ink);overflow-wrap:anywhere}
.qs-sn mark,.qs-hit mark{background:light-dark(#ffe45c,#7a6400);color:inherit;border-radius:3px;padding:0 1px}
.qs-more{width:100%;border:0;border-top:1px solid var(--soft);border-radius:0;background:transparent;color:var(--blue);min-height:44px}
.qs-note{color:var(--mute);font-size:13px;margin:6px 4px}
.qs-view{position:fixed;inset:0;z-index:60;background:light-dark(#e9edf2,#0b1018);display:flex;flex-direction:column}
.qs-vbar{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:calc(env(safe-area-inset-top) + 8px) 12px 8px;background:var(--navy);color:#fff}
.qs-vbar button{background:rgba(255,255,255,.12);border:0;color:#fff;min-height:40px;border-radius:10px;padding:0 12px;gap:4px;font-size:14px}
.qs-vbar button:disabled{opacity:.35}
.qs-vt{flex:1;min-width:140px}.qs-vt b{display:block;font-size:15px}.qs-vt small{color:#a9bfd9;font-size:12px}
.qs-vnav{display:flex;gap:6px;flex-wrap:wrap}
.qs-vpage{flex:1;overflow:auto;padding:12px 8px calc(env(safe-area-inset-bottom) + 16px);-webkit-overflow-scrolling:touch}
.qs-sheet{position:relative;margin:0 auto;background:#fff;box-shadow:0 4px 20px rgba(0,0,0,.25)}
.qs-sheet canvas{display:block}
.qs-mark{position:absolute;background:rgba(255,214,0,.42);outline:2px solid rgba(214,120,0,.85);border-radius:2px;pointer-events:none}
.qs-load{color:var(--mute);display:flex;gap:8px;align-items:center;justify-content:center;padding:60px 0}
@media(max-width:600px){.qs-pg{flex-basis:46px}.qs-vnav button{padding:0 9px}}`;
  document.head.append(s);
}
