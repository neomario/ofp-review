/* MEL / DDG / MMEL / CDL lookup for a combined MEL+DDG PDF (DGCA MEL, Boeing DDG section 2 = MMEL items,
   section 3 = CDL, EASA DDG supplements). Same rules as the native app (MelLookup.swift). */
const norm = t => t.replace(/\s+/g, ' ');
export function melSection(raw) {
  const t = norm(raw);
  if (/MINIMUM EQUIPMENT LIST AIRCRAFT ?:/.test(t)) { const ns = t.replace(/\s/g, ''); return ns.includes('SYSTEM,SEQUENCENUMBERS') && !/SUMMARYOFCHANGES|LISTOFEFFECTIVEPAGES|TABLEOFCONTENTS/.test(ns) ? 'MEL' : 'X'; }
  if (/Supplement Number: \S+ Issue Date: .*Section Number: 2 \(MMEL\)/.test(t)) return 'SUP';
  if (/Dispatch Deviations Guide|D630W\d{3}/.test(t)) {
    if (/\bP\.00[-.]/.test(t)) return 'X';
    const hasItem = /\b[23]\.\d{2}-\d{2}-\d{2}\.\d+\b/.test(t);
    if (/\b\d\.\d{2}\.TOC\.\d|\bP\.\d{2}-|\b[014]\.\d{2}-\d{2}-\d{2}\.\d/.test(t) && !hasItem) return 'X';
    if (/\b2\.\d{2}-\d{2}-\d{2}\.\d+\b/.test(t)) return 'DDG';
    if (/\b3\.\d{2}-\d{2}-\d{2}\.\d+\b/.test(t)) return 'CDL';
  }
  return 'X';
}
const esc = s => s.replace(/[.*+?^${}()|[\]\\-]/g, '\\$&');
function coreRefs(ref, lib) {
  const parts = ref.split('-'), item3 = parts.slice(0, 3).join('-');
  const rf = new RegExp('(^|[^0-9-])' + esc(ref) + '(?![0-9])');
  const P = lib.pages, S = lib.secs;
  const pick = (sec, test) => { const o = []; for (let i = 0; i < P.length; i++) if (S[i] === sec && test(P[i])) o.push(i); return o; };
  let mel = pick('MEL', t => rf.test(t));
  // sub-item letter (25-25-02-02B): the MEL lists the item without it
  if (!mel.length && /[A-Z]$/.test(ref)) { const rb = new RegExp('(^|[^0-9-])' + esc(ref.slice(0, -1)) + '(?![0-9])'); mel = pick('MEL', t => rb.test(t)); }
  if (!mel.length && parts.length > 3) { const r3 = new RegExp('(^|[^0-9-])' + esc(item3) + '(?![0-9-])'); mel = pick('MEL', t => r3.test(t)); }
  const idRx = new RegExp('\\b2\\.' + esc(item3) + '\\.\\d+\\b');
  const ddgAll = pick('DDG', t => idRx.test(t));
  let ddg = ddgAll;
  if (parts.length > 3 && ddgAll.length) ddg = [...new Set([ddgAll[0], ...ddgAll.filter(i => rf.test(P[i]))])];
  const supRx = new RegExp('Item Number: ' + esc(item3) + '\\b');
  const sup = pick('SUP', t => supRx.test(t));
  const cdRx = new RegExp('\\b3\\.' + esc(item3) + '\\.\\d+\\b');
  const cdl = pick('CDL', t => cdRx.test(t) || rf.test(t));
  return { mel: mel.slice(0, 3), ddg: ddg.slice(0, 4), sup: sup.slice(0, 2), cdl: cdl.slice(0, 3) };
}
export function lookupMel(ref, lib) {
  if (!lib) return null;
  if (!lib.secs) lib.secs = lib.pages.map(melSection);
  const r = coreRefs(ref, lib);
  const item3 = ref.split('-').slice(0, 3).join('-');
  const xr = [];
  for (const i of [...r.mel, ...r.ddg]) for (const m of lib.pages[i].matchAll(/MMEL item (\d{2}-\d{2}-\d{2}(?:-\d{2})?)/gi)) if (m[1] !== ref && m[1] !== item3 && !xr.includes(m[1])) xr.push(m[1]);
  const mmel = xr.slice(0, 3).map(x => { const k = coreRefs(x, lib); return { ref: x, pages: [...k.mel.slice(0, 2), ...k.ddg.slice(0, 2)] }; });
  const type = r.mel.length ? 'MEL' : r.ddg.length ? 'MMEL' : r.cdl.length ? 'CDL' : null;
  let cat = null, remark = '', flags = '';
  const p0 = r.mel[0] ?? r.ddg[0] ?? r.cdl[0];
  if (p0 != null) {
    const t = norm(lib.pages[p0]);
    const tail = ref.split('-').slice(1).join('-');
    let k = t.indexOf('-' + tail); if (k < 0) k = t.indexOf(ref);
    const seg = k >= 0 ? t.slice(k, k + 400) : t;
    const cm = seg.match(/^\S+\s+[A-Za-z][A-Za-z ,\/()&.-]{0,60}?\s([ABCD])\s+(?:-|\d+)\s+(?:-|\d+)\s+(.*)$/);
    if (cm) { cat = cm[1]; remark = cm[2].replace(/\(Continued\).*$/, '').replace(/MAINTENANCE PROCEDURES:.*$/, '').trim().slice(0, 170); }
    else { const dm = seg.match(/Procedure ([ABCD]) /); if (dm) cat = dm[1]; }
    flags = [/\(O\)/.test(seg) ? '(O)' : '', /\(M\)/.test(seg) ? '(M)' : ''].filter(Boolean).join(' ');
  }
  return { type, refs: r, mmel, cat, remark, flags, all: [...r.mel, ...r.ddg, ...r.sup, ...r.cdl] };
}
/* revision / issue of a library document */
export function readRevision(texts, jepp) {
  const head = texts.slice(0, 40).map(norm).join(' ');
  if (jepp) {
    let m = head.match(/Issue Date (\d{1,2} [A-Z]{3} \d{2,4})/); if (m) return 'Issue ' + m[1];
    m = head.match(/Revision (?:No\.?|Number)?\s*:?\s*(\d+)/i); return m ? 'Rev ' + m[1] : null;
  }
  let best = null;
  for (const m of head.matchAll(/REVISION NO: (\d+) DATE: (\d{1,2} [A-Za-z]{3} \d{4})/g)) if (!best || +m[1] > best[0]) best = [+m[1], m[2]];
  if (best) return `Rev ${best[0]} · ${best[1]}`;
  const m = head.match(/\| Revision (\d+)/); return m ? 'Rev ' + m[1] : null;
}
