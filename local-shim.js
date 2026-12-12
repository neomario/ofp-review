/* Standalone (GitHub Pages) storage for OFP Review.
   Gives app.js the same small API it uses on claude.ai — claude.use('db') / claude.use('assets') and
   files served at /_blob/<id> — but keeps everything in this browser's IndexedDB, so the app works
   offline and nothing leaves the device. */
(() => {
  if (window.claude) return;                       // running inside claude.ai: use the real runtime
  window.OFP_LOCAL = true;

  const open = new Promise((res, rej) => {
    const r = indexedDB.open('ofp-review', 1);
    r.onupgradeneeded = () => { const d = r.result; d.createObjectStore('blobs'); d.createObjectStore('docs'); };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  const tx = async (store, mode, fn) => {
    const d = await open;
    return new Promise((res, rej) => {
      const t = d.transaction(store, mode), s = t.objectStore(store);
      const out = fn(s);
      t.oncomplete = () => res(out && 'result' in out ? out.result : undefined);
      t.onerror = () => rej(t.error);
      t.onabort = () => rej(t.error || new Error('IndexedDB aborted (disk full?)'));
    });
  };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 10);

  /* assets: blobs by id */
  const assets = {
    async upload(blob, opt = {}) {
      const id = 'b' + uid();
      await tx('blobs', 'readwrite', s => s.put(blob, id));
      return { id, sizeBytes: blob.size, contentType: opt.type || blob.type };
    },
    async delete(id) { await tx('blobs', 'readwrite', s => s.delete(id)); },
  };
  const getBlob = id => tx('blobs', 'readonly', s => s.get(id));

  /* db: collections of JSON documents with live listeners */
  const subs = {};
  const snapshot = async name => {
    const rows = await tx('docs', 'readonly', s => s.getAll(IDBKeyRange.bound(name + '/', name + '/￿')));
    return { docs: (rows || []).map(r => ({ id: r.id, data: () => r.data })) };
  };
  const notify = async name => { const snap = await snapshot(name); (subs[name] || []).forEach(f => { try { f(snap); } catch (e) { console.error(e); } }); };
  const db = {
    collection: name => ({
      doc: id => ({
        async set(data) { await tx('docs', 'readwrite', s => s.put({ id, data: JSON.parse(JSON.stringify(data)) }, name + '/' + id)); notify(name); },
        async delete() { await tx('docs', 'readwrite', s => s.delete(name + '/' + id)); notify(name); },
      }),
      onSnapshot(cb, err) {
        (subs[name] ??= []).push(cb);
        snapshot(name).then(cb, e => err ? err(e) : console.error(e));
        return () => { subs[name] = subs[name].filter(f => f !== cb); };
      },
    }),
  };
  window.claude = { use: async k => k === 'db' ? db : k === 'assets' ? assets : null };

  /* /_blob/<id>: fetch() and links */
  const nativeFetch = window.fetch.bind(window);
  window.fetch = async (u, o) => {
    const m = String(u?.url || u).match(/\/_blob\/([\w-]+)/);
    if (!m) return nativeFetch(u, o);
    const b = await getBlob(m[1]);
    return b ? new Response(b, { headers: { 'Content-Type': b.type || 'application/octet-stream' } }) : new Response('not found', { status: 404 });
  };
  document.addEventListener('click', async e => {
    const a = e.target.closest?.('a[href*="/_blob/"]');
    if (!a) return;
    e.preventDefault();
    const id = a.getAttribute('href').match(/\/_blob\/([\w-]+)/)[1];
    if (window.OFP_openFile) {                          // inside the iOS app: Quick Look with Share / Save / Print
      const b = await getBlob(id);
      if (!b) { alert('File not found.'); return; }
      window.OFP_openFile(b, a.dataset.name); return;
    }
    const w = window.open('', '_blank');               // opened synchronously so iOS does not block it
    const b = await getBlob(id);
    if (!b) { w?.close(); alert('File not found.'); return; }
    const url = URL.createObjectURL(b);
    if (w) w.location.href = url; else location.href = url;
    setTimeout(() => URL.revokeObjectURL(url), 10 * 60000);
  }, true);

  // a marked PDF over the storage limit lives only as a blob: URL for this session
  document.addEventListener('click', async e => {
    const a = e.target.closest?.('a[href^="blob:"]');
    if (!a || !window.OFP_openFile) return;
    e.preventDefault();
    window.OFP_openFile(await (await fetch(a.href)).blob(), a.dataset.name);
  }, true);

  // ask the browser not to evict the library when space runs low
  navigator.storage?.persist?.().catch(() => { });
})();
