/* Flyvo document vault: where customers' travel documents are kept. 13 Nov 2026.

   Signed in  -> the FILE goes to Firebase Storage at users/{uid}/documents/{docId}/{fileName}
                 and the LIST entry to Firestore users/{uid}/documents/{docId}.
                 storage.rules / firestore.rules: only that customer and active Flyvo admins can open them.
                 Files are fetched with the customer's sign-in token (no shareable download links).
   Signed out -> the file stays in this browser (IndexedDB "flyvo_vault"), the list in localStorage
                 (flyvis_wallet_docs_current_user), as before. Nothing is uploaded.
   Files kept on this device by older versions are listed with a "Move to my account" button; nothing is
   uploaded without the customer pressing it (or ticking "save to my wallet" in the booking form).

   Used by /documents (wallet-vault.js), /flights (flight_wizard.js / flight_traveler.js) and sidebar.js.
   window.FlyvoVault: ready(), refresh(), list(), count(), passportDoc(), add(), putApplicationFile(), moveToAccount(), moveAll(),
                      remove(), removeAll(), blob(), saveFromBooking(), onChange(), signedIn() */
(() => {
  'use strict';
  if (window.FlyvoVault) return;

  const KEY = 'flyvis_wallet_docs_';
  const GUEST = 'current_user';
  const MAX_BYTES = 10 * 1024 * 1024;
  const TYPES = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
  const OK_TYPE = /^(application\/pdf|image\/(jpeg|png|webp))$/i;
  const DETAIL_KEYS = ['firstName', 'lastName', 'dob', 'gender', 'nationality', 'passportNumber', 'passportExpiry'];

  const fb = () => (typeof firebase !== 'undefined' ? firebase : null);
  const authUser = () => { try { const f = fb(); return (f && f.auth && f.auth().currentUser) || null; } catch (e) { return null; } };
  const fs = () => fb().firestore();
  const docsRef = uid => fs().collection('users').doc(uid).collection('documents');
  const prettySize = b => b >= 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB';
  const newId = () => 'doc_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const err = (code, msg) => Object.assign(new Error(msg || code), { code });

  function typeOf(blob, name) {
    if (blob && OK_TYPE.test(blob.type || '')) return blob.type.toLowerCase();
    const ext = String(name || '').toLowerCase().split('.').pop();
    return TYPES[ext] || '';
  }
  function safeName(name, type) {
    let n = String(name || '').normalize('NFKD').replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^[._]+/, '').slice(-80);
    if (!n) n = 'document';
    const ext = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[type];
    if (ext && !/\.[A-Za-z0-9]{2,5}$/.test(n)) n += '.' + ext;
    return n;
  }

  /* ---------- this device: IndexedDB files ---------- */
  let dbPromise = null;
  function idb() {
    if (!dbPromise) {
      dbPromise = new Promise((res, rej) => {
        if (!('indexedDB' in window)) { rej(err('no-indexeddb')); return; }
        let req;
        try { req = indexedDB.open('flyvo_vault', 1); } catch (e) { rej(e); return; }
        req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains('files')) req.result.createObjectStore('files'); };
        req.onsuccess = () => res(req.result);
        req.onerror = () => rej(req.error || err('indexeddb-open'));
        req.onblocked = () => rej(err('indexeddb-blocked'));
      });
      dbPromise.catch(() => { dbPromise = null; });
    }
    return dbPromise;
  }
  const withStore = (mode, fn) => idb().then(d => new Promise((res, rej) => {
    const t = d.transaction('files', mode); const q = fn(t.objectStore('files'));
    t.oncomplete = () => res(q && q.result); t.onerror = t.onabort = () => rej(t.error || err('indexeddb-write'));
  }));
  const putLocalFile = (id, blob) => withStore('readwrite', s => s.put(blob, id));
  const getLocalFile = id => withStore('readonly', s => s.get(id)).catch(() => null);
  const delLocalFile = id => withStore('readwrite', s => s.delete(id)).catch(() => {});
  function dataUrlToBlob(u) {
    const m = /^data:([^;,]*)(;base64)?,(.*)$/s.exec(u || ''); if (!m) throw err('bad-data-url');
    const raw = m[2] ? atob(m[3]) : decodeURIComponent(m[3]); const a = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) a[i] = raw.charCodeAt(i);
    return new Blob([a], { type: m[1] || '' });
  }

  /* ---------- this device: the list ---------- */
  function readLocal(key) {
    try { const v = JSON.parse(localStorage.getItem(KEY + key) || '[]'); return Array.isArray(v) ? v.filter(d => d && d.id && !d.isSeed && d.id !== 'doc_seed_1' && d.id !== 'doc_seed_2') : []; }
    catch (e) { return []; }
  }
  function writeLocal(key, docs) {
    if (docs.length) localStorage.setItem(KEY + key, JSON.stringify(docs));
    else localStorage.removeItem(KEY + key);
  }
  /* Older versions copied every signed-in customer's list into a shared "current_user" slot, so the next person
     on this device could see it. Keep only entries that were really added while signed out. */
  function cleanSharedSlot() {
    try {
      const all = readLocal(GUEST), mine = all.filter(d => !d.uid || d.uid === GUEST);
      if (mine.length !== all.length) writeLocal(GUEST, mine);
      const u = authUser();
      if (u) {
        const pin = localStorage.getItem('flyvis_vault_pin_' + GUEST);
        if (pin && pin === localStorage.getItem('flyvis_vault_pin_' + u.uid)) localStorage.removeItem('flyvis_vault_pin_' + GUEST);
      }
    } catch (e) { }
  }
  async function hasLocalFile(d) {
    if (typeof d.dataUrl === 'string' && d.dataUrl.startsWith('data:')) return true;
    return !!(await getLocalFile(d.id));
  }
  async function localBlob(d) {
    const b = await getLocalFile(d.id);
    if (b) return b;
    if (typeof d.dataUrl === 'string' && d.dataUrl.startsWith('data:')) return dataUrlToBlob(d.dataUrl);
    return null;
  }

  /* ---------- the account: Storage via REST, with the customer's token ---------- */
  function storageBase() {
    const bucket = fb() && fb().app().options.storageBucket;
    if (!bucket) throw err('no-bucket', 'Storage is not set up for this site.');
    return `https://firebasestorage.googleapis.com/v0/b/${bucket}/o`;
  }
  async function authHeader() {
    const u = authUser(); if (!u) throw err('signed-out');
    return { Authorization: 'Firebase ' + await u.getIdToken() };
  }
  async function cloudPut(path, blob, type) {
    const r = await fetch(`${storageBase()}?name=${encodeURIComponent(path)}`, { method: 'POST', headers: { ...(await authHeader()), 'Content-Type': type }, body: blob });
    if (!r.ok) throw err(r.status === 403 ? 'not-allowed' : 'upload-failed', `Upload failed (${r.status})`);
  }
  async function cloudGet(path) {
    const r = await fetch(`${storageBase()}/${encodeURIComponent(path)}?alt=media`, { headers: await authHeader() });
    if (!r.ok) throw err(r.status === 404 ? 'missing' : r.status === 403 ? 'not-allowed' : 'download-failed', `Download failed (${r.status})`);
    return r.blob();
  }
  async function cloudDelete(path) {
    const r = await fetch(`${storageBase()}/${encodeURIComponent(path)}`, { method: 'DELETE', headers: await authHeader() });
    if (!r.ok && r.status !== 404) throw err('delete-failed', `Delete failed (${r.status})`);
  }

  /* ---------- state ---------- */
  const S = { uid: null, cloud: [], device: [], items: [], loaded: false, error: null };
  const listeners = new Set();
  const emit = () => listeners.forEach(fn => { try { fn(api.list()); } catch (e) { } });
  let readyResolve; const readyP = new Promise(r => { readyResolve = r; });
  let refreshing = null;

  function merge() {
    const items = [], seen = new Set();
    for (const c of S.cloud) {
      if (c.storagePath) { items.push({ ...c, where: 'cloud' }); seen.add(c.id); }
    }
    for (const d of S.device) {
      if (seen.has(d.id) || !d._hasFile) continue;
      items.push({ ...d, where: 'device' }); seen.add(d.id);
    }
    for (const c of S.cloud) {
      if (!seen.has(c.id)) { items.push({ ...c, where: 'elsewhere' }); seen.add(c.id); }   // listed, but the file was only ever on another device
    }
    items.forEach(i => { delete i._hasFile; delete i.dataUrl; });
    items.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    S.items = items;
  }

  async function doRefresh() {
    cleanSharedSlot();
    const u = authUser();
    S.uid = u ? u.uid : null;
    S.error = null;
    const dev = readLocal(u ? u.uid : GUEST);
    await Promise.all(dev.map(async d => { d._hasFile = await hasLocalFile(d); }));   // entries with no file (old placeholders) aren't shown
    S.device = dev;
    S.cloud = [];
    if (u) {
      try { S.cloud = (await docsRef(u.uid).get()).docs.map(x => ({ ...x.data(), id: x.id })); }
      catch (e) { console.warn('Vault list:', e); S.error = e; }
    }
    if (authUser() !== u) return;   // signed in / out meanwhile; the next refresh wins
    merge(); S.loaded = true; emit();
  }
  let queued = null;
  function refresh() {
    if (refreshing) {   // one at a time; a call made meanwhile runs once more afterwards (e.g. sign-in during a load)
      if (!queued) queued = refreshing.then(() => { queued = null; return refresh(); });
      return queued;
    }
    refreshing = doRefresh().catch(e => console.warn('Vault refresh:', e)).finally(() => { refreshing = null; });
    return refreshing;
  }

  /* ---------- actions ---------- */
  function entryFor(uid, id, meta, path, type, size) {
    const e = {
      id, uid, category: meta.category || 'passport', title: String(meta.title || 'Travel document').slice(0, 120),
      expiryDate: meta.expiryDate || '', fileName: String(meta.fileName || 'document').slice(0, 120), fileSize: prettySize(size),
      fileType: type === 'application/pdf' ? 'pdf' : 'image', storagePath: path, stored: 'cloud',
      createdAt: meta.createdAt || new Date().toISOString(), updatedAt: new Date().toISOString()
    };
    if (meta.passportNumber) e.passportNumber = String(meta.passportNumber).slice(0, 20);
    if (meta.travelerDetails) e.travelerDetails = Object.fromEntries(DETAIL_KEYS.map(k => [k, String(meta.travelerDetails[k] || '').slice(0, 80)]));
    return e;
  }

  async function uploadToAccount(id, blob, meta) {
    const u = authUser(); if (!u) throw err('signed-out');
    const type = typeOf(blob, meta.fileName);
    if (!type) throw err('bad-type', 'Please choose a PDF, JPG, PNG or WebP file.');
    if (!blob.size) throw err('empty', 'That file is empty.');
    if (blob.size > MAX_BYTES) throw err('too-big', 'The limit is 10 MB.');
    const body = blob.type === type ? blob : new Blob([blob], { type });
    const path = `users/${u.uid}/documents/${id}/${safeName(meta.fileName, type)}`;
    await cloudPut(path, body, type);
    const entry = entryFor(u.uid, id, meta, path, type, blob.size);
    try { await docsRef(u.uid).doc(id).set(entry); }
    catch (e) { cloudDelete(path).catch(() => {}); throw e; }   // no file left behind without its list entry
    return entry;
  }

  /* Add a document. Signed in: to the account. Signed out: to this device only. */
  async function add({ file, fileName, category, title, expiryDate, passportNumber, travelerDetails }) {
    const name = fileName || (file && file.name) || 'document';
    const id = newId(), u = authUser();
    if (u) {
      const entry = await uploadToAccount(id, file, { fileName: name, category, title, expiryDate, passportNumber, travelerDetails });
      await refresh(); return entry;
    }
    const type = typeOf(file, name);
    if (!type) throw err('bad-type'); if (file.size > MAX_BYTES) throw err('too-big');
    const item = { id, uid: GUEST, category: category || 'passport', title: title || 'Travel document', expiryDate: expiryDate || '',
      fileName: name, fileSize: prettySize(file.size), fileType: type === 'application/pdf' ? 'pdf' : 'image', stored: 'device', createdAt: new Date().toISOString() };
    try { await putLocalFile(id, file); }
    catch (e) { throw err('store-unavailable', 'This browser isn’t letting the site keep files.'); }
    try { const list = readLocal(GUEST); list.unshift(item); writeLocal(GUEST, list); }
    catch (e) { delLocalFile(id); throw err('device-full'); }
    await refresh(); return item;
  }

  /* Move one file that is only on this device into the account (same id). */
  async function moveToAccount(id) {
    const u = authUser(); if (!u) throw err('signed-out');
    const d = S.device.find(x => x.id === id) || readLocal(u.uid).find(x => x.id === id);
    if (!d) throw err('missing');
    const blob = await localBlob(d); if (!blob) throw err('missing', 'The file isn’t on this device.');
    await uploadToAccount(d.id, blob, d);
    try { writeLocal(u.uid, readLocal(u.uid).filter(x => x.id !== d.id)); } catch (e) { }
    await delLocalFile(d.id);
    await refresh();
  }
  async function moveAll() {
    const ids = S.items.filter(i => i.where === 'device').map(i => i.id); let moved = 0, failed = 0;
    for (const id of ids) { try { await moveToAccount(id); moved++; } catch (e) { console.warn('Move', id, e); failed++; } }
    await refresh(); return { moved, failed };
  }

  /* Remove a document everywhere it is kept: the account (file + entry) and this device. */
  async function removeOne(id) {
    const u = authUser(), c = S.cloud.find(x => x.id === id);
    if (u && c) {
      if (c.storagePath) await cloudDelete(c.storagePath);
      await docsRef(u.uid).doc(id).delete();
    }
    const key = u ? u.uid : GUEST;
    try { writeLocal(key, readLocal(key).filter(x => x.id !== id)); } catch (e) { }
    await delLocalFile(id);
  }
  async function remove(id) { await removeOne(id); await refresh(); }
  async function removeAll() {
    await refresh();
    const ids = new Set([...S.cloud.map(c => c.id), ...S.device.map(d => d.id)]); let failed = 0;
    for (const id of ids) { try { await removeOne(id); } catch (e) { console.warn('Remove', id, e); failed++; } }
    const u = authUser();
    if (!failed) { try { localStorage.removeItem(KEY + (u ? u.uid : GUEST)); } catch (e) { } }
    await refresh(); return { removed: ids.size - failed, failed };
  }

  async function blob(id) {
    const item = S.items.find(x => x.id === id); if (!item) throw err('missing');
    if (item.where === 'cloud') return cloudGet(item.storagePath);
    const d = S.device.find(x => x.id === id);
    const b = d && await localBlob(d); if (!b) throw err('missing');
    return b;
  }

  async function updateDetails(id, { passportNumber, travelerDetails, expiryDate }) {
    const u = authUser(), c = S.cloud.find(x => x.id === id && x.storagePath); if (!u || !c) return false;
    const upd = { updatedAt: new Date().toISOString() };
    if (passportNumber) upd.passportNumber = String(passportNumber).slice(0, 20);
    if (expiryDate) upd.expiryDate = expiryDate;
    if (travelerDetails) upd.travelerDetails = Object.fromEntries(DETAIL_KEYS.map(k => [k, String(travelerDetails[k] || '').slice(0, 80)]));
    await docsRef(u.uid).doc(id).set(upd, { merge: true });
    await refresh(); return true;
  }

  /* Booking form, "save to my wallet" ticked: keep the lead traveller's passport copy and details in the account.
     Runs once per attached file even if called twice. Never creates an entry without a file. */
  function saveFromBooking(pax) {
    const u = authUser(), a = pax && pax.docAttachment;
    if (!u || !pax) return Promise.resolve(null);
    const details = Object.fromEntries(DETAIL_KEYS.map(k => [k, pax[k] || '']));
    const linked = a && (a.vaultDocId || (a.isVault && a.docId));
    if (linked) return updateDetails(linked, { passportNumber: pax.passportNumber, travelerDetails: details, expiryDate: pax.passportExpiry }).catch(e => { console.warn('Vault update:', e); return null; });
    if (!a || !a.dataUrl) return Promise.resolve(null);
    if (a._vaultSaving) return a._vaultSaving;
    a._vaultSaving = (async () => {
      const entry = await add({
        file: dataUrlToBlob(a.dataUrl), fileName: a.name || 'Passport.pdf', category: 'passport',
        title: `Passport${pax.firstName || pax.lastName ? ' · ' + `${pax.firstName || ''} ${pax.lastName || ''}`.trim() : ''}`,
        expiryDate: pax.passportExpiry || '', passportNumber: pax.passportNumber || '', travelerDetails: details
      });
      a.vaultDocId = entry.id; return entry;
    })().catch(e => { console.warn('Vault save from booking:', e); a._vaultSaving = null; return null; });
    return a._vaultSaving;
  }

  /* A visa application's own copy of a passport: users/{uid}/applications/{appId}/{fileId}/{name}.
     Kept apart from the wallet so Flyvo can delete it after the application is finished without touching the customer's wallet.
     No list entry is written; the application record holds the path. */
  async function putApplicationFile({ file, appId, fileName }) {
    const u = authUser(); if (!u) throw err('signed-out');
    if (!/^[A-Za-z0-9]{10,40}$/.test(String(appId || ''))) throw err('bad-id');
    const name = fileName || (file && file.name) || 'passport';
    const type = typeOf(file, name);
    if (!type) throw err('bad-type', 'Please choose a PDF, JPG, PNG or WebP file.');
    if (!file.size) throw err('empty', 'That file is empty.');
    if (file.size > MAX_BYTES) throw err('too-big', 'The limit is 10 MB.');
    const id = newId(), path = `users/${u.uid}/applications/${appId}/${id}/${safeName(name, type)}`;
    await cloudPut(path, file.type === type ? file : new Blob([file], { type }), type);
    return { id, storagePath: path, fileName: name, fileType: type === 'application/pdf' ? 'pdf' : 'image' };
  }

  const api = {
    ready: () => readyP,
    refresh,
    signedIn: () => !!authUser(),
    loaded: () => S.loaded,
    loadError: () => S.error,
    list: () => S.items.map(i => ({ ...i })),
    count: () => S.items.length,
    passportDoc() {
      const p = S.items.find(i => i.category === 'passport' && i.where !== 'elsewhere') || null;
      return p ? { ...p, docId: p.id } : null;
    },
    add, putApplicationFile, moveToAccount, moveAll, remove, removeAll, blob, updateDetails, saveFromBooking,
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    MAX_BYTES
  };
  window.FlyvoVault = api;

  function start() {
    const f = fb();
    if (!f || !f.auth) { refresh().finally(readyResolve); return; }
    let first = true;
    f.auth().onAuthStateChanged(() => { refresh().finally(() => { if (first) { first = false; readyResolve(); } }); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
