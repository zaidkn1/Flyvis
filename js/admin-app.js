/* Flyvo admin (single page). Everything shown here is read live from Firestore; nothing is invented.
   Sections: Today · Bookings · Fare watch · Markup · Fare rules · Visa list · Arrival cards · Customers · Team · Activity · Settings.
   Access is checked by js/admin_guard.js and enforced by firestore.rules. */
(() => {
  'use strict';

  /* ================= helpers ================= */
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const db = () => firebase.firestore();
  const FV = () => window.FlyvisAdmin || { profile: {}, isSuper: false };
  const me = () => FV().profile.email || '';
  const nowIso = () => new Date().toISOString();
  const arr = v => Array.isArray(v) ? v : [];
  const num = v => { const n = Number(String(v ?? '').replace(/[^\d.-]/g, '')); return Number.isFinite(n) ? n : 0; };
  const inr = v => { const n = num(v); return n ? '₹' + Math.round(n).toLocaleString('en-IN') : '—'; };
  function toDate(v) {
    if (!v) return null;
    if (v.toDate) return v.toDate();
    if (typeof v === 'number') return new Date(v);
    const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(v) ? v + 'T12:00:00' : v);
    return isNaN(d) ? null : d;
  }
  const day = v => { const d = toDate(v); return d ? d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'; };
  const when = v => { const d = toDate(v); return d ? d.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—'; };
  const daysUntil = v => { const d = toDate(v); if (!d) return null; const t = new Date(); t.setHours(12, 0, 0, 0); return Math.round((d - t) / 864e5); };
  const ICON = {
    search: '<svg class="i" viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
    mail: '<svg class="i" viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="m4 6.5 8 6 8-6"/></svg>',
    wa: '<svg class="i" viewBox="0 0 24 24"><path d="M20.5 11.6a8.5 8.5 0 0 1-12.6 7.4L3.5 20.5l1.6-4.2A8.5 8.5 0 1 1 20.5 11.6Z"/><path d="M9 8.5c0 3.5 2.6 6.5 6.5 6.5l1-1.6-2-1-1 1c-1-.4-2.5-1.9-2.9-2.9l1-1-1-2Z"/></svg>',
    plus: '<svg class="i" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>'
  };

  let toastTimer;
  function toast(msg, bad) { const t = $('#toast'); t.textContent = msg; t.className = 'toast show' + (bad ? ' bad' : ''); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.className = 'toast', bad ? 5000 : 2800); }
  function failed(e, what) { console.warn(what, e); toast(`${what} didn’t save (${e && e.code ? e.code.replace('permission-denied', 'no permission') : 'error'}).`, true); }
  function audit(action, target, details) { try { window.FlyvisAudit && window.FlyvisAudit(action, target, details); } catch (e) { } }
  const histEntry = text => ({ at: nowIso(), by: me(), text });
  /** Opens a customer's stored document (passport copy) with this admin's sign-in and shows it in `out`.
      Only paths inside that customer's own documents or applications folders are opened. Each view is written to the audit log. */
  async function showStoredFile(out, path, userId, info) {
    if (!out) return false;
    if (!userId || !path || !(path.startsWith(`users/${userId}/documents/`) || path.startsWith(`users/${userId}/applications/`)) || !/^users\/[A-Za-z0-9]+\/(documents\/doc_[A-Za-z0-9_-]+|applications\/[A-Za-z0-9]+\/doc_[A-Za-z0-9_-]+)\/[^/]+$/.test(path)) { out.innerHTML = '<p class="muted">No file is attached.</p>'; return false; }
    out.innerHTML = '<p class="muted">Opening…</p>';
    try {
      const bucket = firebase.app().options.storageBucket, token = await firebase.auth().currentUser.getIdToken();
      const r = await fetch(`https://firebasestorage.googleapis.com/v0/b/${bucket}/o/${encodeURIComponent(path)}?alt=media`, { headers: { Authorization: 'Firebase ' + token } });
      if (!r.ok) throw Object.assign(new Error('fetch ' + r.status), { code: r.status === 404 ? 'the customer has removed this file' : r.status === 403 ? 'no permission' : 'status ' + r.status });
      const blob = await r.blob(); audit('customer.document_view', userId, { docId: info.docId || '', category: info.category || '', about: info.about || '' });
      if (out.dataset.url) URL.revokeObjectURL(out.dataset.url);
      const url = URL.createObjectURL(blob); out.dataset.url = url;
      const pdf = /pdf/i.test(blob.type) || info.fileType === 'pdf';
      out.innerHTML = `<div class="sec"><div class="li-s" style="margin-bottom:8px">${esc(info.title || 'Document')} · ${esc(info.fileName || '')}</div>${pdf ? `<iframe src="${url}" title="${esc(info.title || 'Document')}" style="width:100%;height:60vh;border:0;border-radius:8px;background:#fff"></iframe>` : `<img src="${url}" alt="${esc(info.title || 'Document')}" style="max-width:100%;border-radius:8px">`}</div>`;
      return true;
    } catch (e) { console.warn('Customer document:', e); out.innerHTML = `<p class="muted">Couldn’t open this document (${esc(e.code || 'error')}).</p>`; return false; }
  }
  const rs = paise => (Number.isSafeInteger(paise) ? '₹' + (paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 }) : '—');
  /** A booking's team-only records (flight_bookings/{id}/team/money and /engine): admins read them, customers never can. */
  async function teamOf(id) {
    const col = db().collection('flight_bookings').doc(id).collection('team');
    try {
      const [m, e] = await Promise.all([col.doc('money').get(), col.doc('engine').get()]);
      return { money: m.exists ? m.data() : {}, engine: e.exists ? e.data() : {} };
    } catch (err) { return { money: {}, engine: {}, error: err.code || 'error' }; }
  }
  /** Calls a Cloud Function (money actions never write from the browser). */
  async function call(name, data) {
    try { return (await firebase.app().functions('asia-south1').httpsCallable(name)(data)).data; }
    catch (e) {
      const code = String(e.code || '').replace('functions/', '');
      if (code === 'not-found' || code === 'unavailable' || (code === 'internal' && /internal/i.test(e.message || ''))) throw new Error('The credits server isn’t switched on yet. Deploy the Cloud Functions first (see SECURITY-SETUP.md).');
      throw new Error(e.message || 'That didn’t work.');
    }
  }
  const newOpId = () => 'op_' + Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(16).padStart(2, '0')).join('');
  const union = (...items) => firebase.firestore.FieldValue.arrayUnion(...items);

  /* ================= drawer ================= */
  const drawer = $('#drawer');
  let drawerClose = null, lastFocus = null;
  function openDrawer({ kicker, title, meta = '', body, onClose }) {
    lastFocus = document.activeElement;
    $('#drawer-kicker').textContent = kicker || '';
    $('#drawer-title').textContent = title || '';
    $('#drawer-meta').innerHTML = meta;
    $('#drawer-body').innerHTML = body;
    $('.panel', drawer).scrollTop = 0;
    drawer.classList.add('open'); drawer.setAttribute('aria-hidden', 'false');
    drawerClose = onClose || null;
    setTimeout(() => $('.panel-x', drawer).focus(), 30);
  }
  function closeDrawer(silent) {
    if (!drawer.classList.contains('open')) return;
    drawer.classList.remove('open'); drawer.setAttribute('aria-hidden', 'true');
    const cb = drawerClose; drawerClose = null;
    if (!silent && cb) cb();
    lastFocus?.focus?.();
  }
  drawer.addEventListener('click', e => { if (e.target.closest('[data-close]')) closeDrawer(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && drawer.classList.contains('open')) closeDrawer(); });

  /* ================= live data ================= */
  const S = { enginePaused: new Set(), bookings: [], arrival: [], visaapps: [], visaappsReady: false, visas: null, users: null, team: null, alerts: null, bookingsReady: false, arrivalReady: false };

  const isCancelled = b => /cancel|void/i.test(`${b.status || ''} ${b.ticketingStatus || ''}`);
  const isBooked = b => !isCancelled(b) && !!b.pnr && /^(booked|confirmed|issued|ticketed)$/i.test(b.status || b.ticketingStatus || '');
  function bStatus(b) {
    if (isCancelled(b)) return { key: 'cancelled', text: 'Cancelled', cls: 'bad' };
    if (isBooked(b)) return { key: 'booked', text: 'Booked', cls: 'ok' };
    return { key: 'waiting', text: 'Awaiting booking', cls: 'wait' };
  }
  const paidOf = b => num(b.fareSecured || b.amount || b.fareBreakdown?.totalPayable);
  const paxOf = b => Number(b.paxCount) || arr(b.passengerList).length || 1;
  const routeOf = b => b.origin && b.destination ? `${b.origin} → ${b.destination}` : (b.route || '—');

  function aStatus(a) {
    const s = String(a.status || 'Pending');
    return { text: s, cls: /approved|completed|submitted/i.test(s) ? 'ok' : /reject/i.test(s) ? 'bad' : /review|progress/i.test(s) ? 'info' : 'wait' };
  }
  const aWaiting = a => /pending|review|progress/i.test(a.status || 'Pending');
  const VA_STATUSES = ['Submitted', 'In review', 'Documents needed', 'Sent to embassy', 'Approved', 'Rejected', 'Cancelled'];
  function vaStatus(a) {
    const s = String(a.status || 'Submitted');
    return { text: s, cls: /approved/i.test(s) ? 'ok' : /reject|cancel/i.test(s) ? 'bad' : /review|embassy/i.test(s) ? 'info' : 'wait' };
  }
  const vaWaiting = a => !/approved|reject|cancel/i.test(a.status || 'Submitted');

  /* New-item alerts while the admin is open: a message at the top, and the tab title shows how many arrived while you were away.
     The first snapshot of each list is the existing data, so only later arrivals count. */
  const baseTitle = document.title; let unseen = 0; const seenFirst = {};
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { unseen = 0; document.title = baseTitle; } });
  function ping(msg) { toast(msg); if (document.hidden) { unseen++; document.title = `(${unseen}) ${baseTitle}`; } }
  function watchNew(snap, key, textFor) {
    try {
      const first = !seenFirst[key]; seenFirst[key] = true;
      snap.docChanges().forEach(c => {
        const d = c.doc.data();
        if (!first && c.type === 'added' && !c.doc.metadata.hasPendingWrites) ping(textFor(d));
      });
    } catch (e) { }
  }

  function listen() {
    db().collection('flight_bookings').onSnapshot(snap => {
      watchNew(snap, 'bookings', d => `New booking: ${routeOf(d)}`);
      S.bookings = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      S.bookingsReady = true; counts(); rerender(['today', 'bookings', 'fare', 'customers']);
    }, e => { S.bookingsReady = true; S.bookingsError = e.code; rerender(['today', 'bookings', 'fare']); });
    // Bookings whose engine an admin paused (team/engine.paused), for the "Engine paused" label in the list.
    db().collectionGroup('team').where('paused', '==', true).onSnapshot(snap => {
      S.enginePaused = new Set(snap.docs.map(d => d.ref.parent.parent.id)); rerender(['bookings']);
    }, () => { });
    // "A booking needs you": the engine's state is on the team-only record (flight_bookings/{id}/team/engine).
    db().collectionGroup('team').where('state', '==', 'needs_attention').onSnapshot(snap => {
      const first = !seenFirst.attention; seenFirst.attention = true;
      snap.docChanges().forEach(c => {
        if (first || c.type !== 'added') return;
        const bk = S.bookings.find(x => x.id === c.doc.ref.parent.parent.id);
        ping(`A booking needs you: ${bk ? routeOf(bk) : 'open Bookings'}`);
      });
    }, () => { });
    db().collection('arrival_cards').onSnapshot(snap => {
      watchNew(snap, 'arrival', d => `New arrival card${d.country ? ': ' + d.country : ''}`);
      S.arrival = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
      S.arrivalReady = true; counts(); rerender(['today', 'arrival']);
    }, e => { S.arrivalReady = true; S.arrivalError = e.code; rerender(['today', 'arrival']); });
    db().collection('visa_applications').onSnapshot(snap => {
      watchNew(snap, 'visaapps', d => `New visa application${d.country ? ': ' + d.country : ''}`);
      S.visaapps = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
      S.visaappsReady = true; counts(); rerender(['today', 'visaapps', 'customers']);
    }, e => { S.visaappsReady = true; S.visaappsError = e.code; rerender(['visaapps']); });
  }
  function counts() {
    const w = S.bookings.filter(b => bStatus(b).key === 'waiting').length;
    $('#c-bookings').textContent = w || '';
    const a = S.arrival.filter(aWaiting).length;
    $('#c-arrival').textContent = a || '';
    const v = S.visaapps.filter(x => vaStatus(x).text === 'Submitted').length;
    const cv = $('#c-visaapps'); if (cv) cv.textContent = v || '';
  }
  async function loadOnce(key, fn) { if (S[key] === null) { try { S[key] = await fn(); } catch (e) { S[key] = []; S[key + 'Error'] = e.code || 'error'; } } return S[key]; }
  const loadVisas = () => loadOnce('visas', async () => (await db().collection('visas').get()).docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => String(a.country || '').localeCompare(String(b.country || ''))));
  const loadUsers = () => loadOnce('users', async () => (await db().collection('users').get()).docs.map(d => ({ id: d.id, ...d.data() })));
  const loadTeam = () => loadOnce('team', async () => (await db().collection('admin_users').get()).docs.map(d => ({ id: d.id, ...d.data() })));
  /* Retention and alert settings (system_settings/retention, system_settings/alerts). Defaults match functions/alerts.js. */
  const RET_DEFAULT = { enabled: true, afterDoneDays: 30, maxDays: 180, bookingDays: 30 };
  const VA_DONE = /^(approved|rejected|cancelled)$/i;
  let retCache = null;
  async function retentionCfg(force) {
    if (retCache && !force) return retCache;
    try { const d = await db().collection('system_settings').doc('retention').get(); retCache = { ...RET_DEFAULT, ...(d.exists ? d.data() : {}) }; }
    catch (e) { retCache = { ...RET_DEFAULT }; }
    return retCache;
  }
  /** When this application's passport copies will be deleted by the daily clean-up, or null. */
  function vaPurgeDate(a, cfg) {
    if (a.docsRemovedAt || !cfg.enabled) return null;
    const created = toDate(a.createdAt), done = VA_DONE.test(a.status || '') ? toDate(a.completedAt) : null;
    const c = created ? created.getTime() + cfg.maxDays * 864e5 : Infinity, d = done ? done.getTime() + cfg.afterDoneDays * 864e5 : Infinity;
    const t = Math.min(c, d); return Number.isFinite(t) ? new Date(t) : null;
  }

  /* ================= routing ================= */
  const VIEWS = {};
  let current = '';
  function route() {
    const [view, id] = (location.hash.replace('#', '') || 'today').split('/');
    const name = VIEWS[view] ? view : 'today';
    $$('[data-nav]').forEach(a => { if (a.dataset.nav !== name) a.removeAttribute('aria-current'); else a.setAttribute('aria-current', 'page'); });
    $('#app').classList.remove('nav-open');
    if (current !== name) { current = name; window.scrollTo(0, 0); if (drawer.classList.contains('open')) closeDrawer(true); }   // moving to another page closes an open panel
    VIEWS[name].render(id ? decodeURIComponent(id) : '');
  }
  function rerender(names) {
    if (!names.includes(current)) return;
    if (!drawer.classList.contains('open')) { const id = location.hash.split('/')[1]; VIEWS[current].render(id ? decodeURIComponent(id) : ''); return; }
    VIEWS[current].render('', true);
    // After a save from the open panel, show the fresh record in it.
    if (drawer.dataset.refresh === '1' && VIEWS[current].open) { drawer.dataset.refresh = ''; const id = location.hash.split('/')[1]; if (id) VIEWS[current].open(decodeURIComponent(id)); }
  }
  const willRefresh = () => { drawer.dataset.refresh = '1'; };
  const main = () => $('#main');
  const pageHead = (kicker, title, sub, right = '') => `<div class="page-h"><div><p class="kicker">${kicker}</p><h1>${title}</h1>${sub ? `<p class="sub">${sub}</p>` : ''}</div>${right}</div>`;
  const empty = (t, s) => `<div class="empty"><b>${t}</b>${s || ''}</div>`;
  const denied = code => code === 'permission-denied' ? `<div class="note warn">You don’t have permission to see this. Check your role on the Team page, and that the latest security rules are published.</div>` : `<div class="note warn">This didn’t load (${esc(code)}). Refresh to try again.</div>`;

  /* ================= messages (email / WhatsApp) ================= */
  function waLink(phone, text) { const d = String(phone || '').replace(/\D/g, ''); return d.length >= 10 ? `https://wa.me/${d.length === 10 ? '91' + d : d}?text=${encodeURIComponent(text)}` : ''; }
  function mailLink(to, subject, text) { return to && /@/.test(to) ? `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}` : ''; }
  function composer(id, to, phone, subject, text) {
    return `<div class="sec"><h3>Message the customer</h3>
      <div class="f full"><label for="${id}-msg">Message</label><textarea id="${id}-msg">${esc(text)}</textarea><p class="hint">Opens your email app or WhatsApp with this text. We record the time and who sent it.</p></div>
      <div class="actions" style="margin-top:10px">
        <button type="button" class="btn btn-line btn-sm" data-send="email" ${mailLink(to, 'x', 'x') ? '' : 'disabled title="No email address"'}>${ICON.mail}Email ${esc(to || '')}</button>
        <button type="button" class="btn btn-wa btn-sm" data-send="whatsapp" ${waLink(phone, 'x') ? '' : 'disabled title="No phone number"'}>${ICON.wa}WhatsApp ${esc(phone || '')}</button>
      </div><input type="hidden" id="${id}-subject" value="${esc(subject)}"></div>`;
  }
  function wireComposer(root, id, to, phone, ref, label, about) {
    $$('[data-send]', root).forEach(btn => btn.addEventListener('click', async () => {
      const text = $(`#${id}-msg`, root).value.trim(), subject = $(`#${id}-subject`, root).value;
      if (!text) return toast('Write a message first.', true);
      const channel = btn.dataset.send, url = channel === 'email' ? mailLink(to, subject, text) : waLink(phone, text);
      if (!url) return;
      window.open(url, channel === 'email' ? '_self' : '_blank', 'noopener');
      const entry = { channel, at: nowIso(), by: me(), to: channel === 'email' ? to : phone, preview: text.slice(0, 140) };
      willRefresh();
      try { await ref.update({ messages: union(entry), history: union(histEntry(`${channel === 'email' ? 'Email' : 'WhatsApp'} opened to send to the customer`)) }); audit(`${label}.message_${channel}`, ref.id, { about }); toast(`${channel === 'email' ? 'Email' : 'WhatsApp'} logged.`); }
      catch (e) { failed(e, 'The message log'); }
    }));
  }
  function timeline(created, createdText, history, messages) {
    const items = [{ at: created, text: createdText, cls: '' }]
      .concat(arr(history).map(h => ({ at: h.at, text: `${h.text}${h.by ? ` · ${h.by}` : ''}`, cls: /email|whatsapp/i.test(h.text) ? 'msg' : '' })))
      .concat(arr(messages).filter(m => !arr(history).some(h => h.at === m.at)).map(m => ({ at: m.at, text: `${m.channel === 'email' ? 'Email' : 'WhatsApp'} to ${m.to || 'customer'}${m.by ? ` · ${m.by}` : ''}`, cls: 'msg' })))
      .filter(i => i.at).sort((a, b) => String(toDate(a.at)?.toISOString() || '').localeCompare(String(toDate(b.at)?.toISOString() || '')));
    return `<ol class="timeline">${items.map(i => `<li class="${i.cls}"><time>${when(i.at)}</time>${esc(i.text)}</li>`).join('')}</ol>`;
  }

  /* ================= TODAY ================= */
  VIEWS.today = {
    async render() {
      const p = FV().profile, h = new Date().getHours();
      const hello = h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
      const waiting = S.bookings.filter(b => bStatus(b).key === 'waiting').sort((a, b) => String(a.travelDate || '').localeCompare(String(b.travelDate || '')));
      const soon = waiting.filter(b => { const d = daysUntil(b.travelDate); return d !== null && d <= 7; });
      const cards = S.arrival.filter(aWaiting), newVisa = S.visaapps.filter(x => vaStatus(x).text === 'Submitted');
      main().innerHTML = pageHead(new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }), `${hello}, <em>${esc((p.name || '').split(' ')[0] || 'there')}</em>`, 'What needs doing now. Everything here is live from Firebase.') + `
        <div class="tiles">
          <a class="tile ${waiting.length ? 'is-hot' : ''}" href="#bookings"><b>${S.bookingsReady ? waiting.length : '…'}</b><span>Bookings waiting to be booked</span></a>
          <a class="tile ${soon.length ? 'is-hot' : ''}" href="#fare"><b>${S.bookingsReady ? soon.length : '…'}</b><span>Of those, flying within 7 days</span></a>
          <a class="tile ${newVisa.length ? 'is-hot' : ''}" href="#visaapps"><b>${S.visaappsReady ? newVisa.length : '…'}</b><span>New visa applications</span></a>
          <a class="tile ${cards.length ? 'is-hot' : ''}" href="#arrival"><b>${S.arrivalReady ? cards.length : '…'}</b><span>Arrival cards to handle</span></a>
          <a class="tile" href="#bookings"><b>${S.bookingsReady ? S.bookings.filter(b => bStatus(b).key === 'booked').length : '…'}</b><span>Booked trips</span></a>
        </div>
        <div id="today-mac"></div>
        <div class="grid2">
          <section class="card pad"><h2>Book these next</h2>${!S.bookingsReady ? '<div class="loading">Loading…</div>' : S.bookingsError ? denied(S.bookingsError) : waiting.length ? waiting.slice(0, 6).map(b => { const d = daysUntil(b.travelDate); return `<a class="list-item" href="#bookings/${encodeURIComponent(b.id)}"><div><div class="li-t">${esc(routeOf(b))} · ${esc(b.customer || b.passengerName || 'Customer')}</div><div class="li-s">${day(b.travelDate)} · paid ${inr(paidOf(b))}</div></div><div class="li-r"><span class="pill ${d !== null && d <= 7 ? 'bad' : 'wait'}">${d === null ? 'No date' : d < 0 ? 'Date passed' : d === 0 ? 'Today' : `${d} day${d === 1 ? '' : 's'}`}</span></div></a>`; }).join('') : empty('Nothing waiting', 'New bookings appear here as soon as a customer pays.')}</section>
          <section class="card pad"><h2>Arrival cards</h2>${!S.arrivalReady ? '<div class="loading">Loading…</div>' : S.arrivalError ? denied(S.arrivalError) : cards.length ? cards.slice(0, 6).map(a => `<a class="list-item" href="#arrival/${encodeURIComponent(a.id)}"><div><div class="li-t">${esc(a.leadTraveler || 'Traveller')} · ${esc(a.country || '')}</div><div class="li-s">Arrives ${day(a.arrivalFlight?.date)} · sent ${when(a.createdAt)}</div></div><div class="li-r"><span class="pill ${aStatus(a).cls}">${esc(aStatus(a).text)}</span></div></a>`).join('') : empty('All caught up', 'New arrival-card applications appear here.')}</section>
        </div>`;
      renderTodayMac();
    }
  };

  /* ================= BOOKINGS ================= */
  let bFilter = 'waiting', bQuery = '';
  VIEWS.bookings = {
    render(id, keepDrawer) {
      const counts = { all: S.bookings.length, waiting: 0, booked: 0, cancelled: 0 };
      S.bookings.forEach(b => counts[bStatus(b).key]++);
      const q = bQuery.toLowerCase();
      const rows = S.bookings.filter(b => (bFilter === 'all' || bStatus(b).key === bFilter) && (!q || [b.id, b.customer, b.passengerName, b.email, b.phone, b.origin, b.destination, b.pnr, b.airline].join(' ').toLowerCase().includes(q)))
        .sort((a, b) => bFilter === 'waiting' ? String(a.travelDate || '').localeCompare(String(b.travelDate || '')) : String(b.bookingDate || '').localeCompare(String(a.bookingDate || '')));
      const chip = (k, t) => `<button type="button" class="chip" data-filter="${k}" aria-pressed="${bFilter === k}">${t}<i>${counts[k]}</i></button>`;
      main().innerHTML = pageHead('Trips', 'Bookings', 'Customers pay today’s fare. Book the ticket at the best moment, then enter the real PNR here.') + `
        <div class="toolbar"><div class="search">${ICON.search}<input id="b-q" type="search" placeholder="Search name, email, route, PNR, booking ID" value="${esc(bQuery)}" aria-label="Search bookings"></div>
        <div class="chips">${chip('waiting', 'Awaiting booking')}${chip('booked', 'Booked')}${chip('cancelled', 'Cancelled')}${chip('all', 'All')}</div></div>
        <section class="card">${!S.bookingsReady ? '<div class="loading">Loading bookings…</div>' : S.bookingsError ? `<div class="pad">${denied(S.bookingsError)}</div>` : rows.length ? `<div class="table-wrap"><table class="tbl"><thead><tr><th>Customer</th><th>Route</th><th>Travel date</th><th class="num">Paid</th><th class="hide-sm">PNR</th><th>Status</th></tr></thead><tbody>${rows.map(b => { const s = bStatus(b); return `<tr tabindex="0" data-open="${esc(b.id)}"><td><span class="strong">${esc(b.customer || b.passengerName || '—')}</span><small>${esc(b.email || b.id)}</small></td><td>${esc(routeOf(b))}<small>${esc([b.airline, b.flightNumber].filter(Boolean).join(' ') || `${paxOf(b)} traveller${paxOf(b) > 1 ? 's' : ''}`)}</small></td><td>${day(b.travelDate)}</td><td class="num">${inr(paidOf(b))}</td><td class="hide-sm mono">${esc(b.pnr || '—')}</td><td><span class="pill ${s.cls}">${s.text}</span>${s.key === 'waiting' && S.enginePaused.has(b.id) ? ' <span class="pill bad">Engine paused</span>' : ''}</td></tr>`; }).join('')}</tbody></table></div>` : empty(S.bookings.length ? 'No bookings match' : 'No bookings yet', S.bookings.length ? 'Try another filter or search.' : 'When a customer completes checkout, the booking appears here.')}</section>`;
      $('#b-q').addEventListener('input', e => { bQuery = e.target.value; const pos = e.target.selectionStart; this.render(''); const i = $('#b-q'); i.focus(); i.setSelectionRange(pos, pos); });
      $$('[data-filter]').forEach(c => c.addEventListener('click', () => { bFilter = c.dataset.filter; this.render(''); }));
      $$('[data-open]').forEach(r => { const go = () => location.hash = `bookings/${encodeURIComponent(r.dataset.open)}`; r.addEventListener('click', go); r.addEventListener('keydown', e => { if (e.key === 'Enter') go(); }); });
      if (id) this.open(id); else if (!keepDrawer) closeDrawer(true);
    },
    async open(id) {
      const b = S.bookings.find(x => x.id === id);
      if (!b) { if (S.bookingsReady) toast('That booking wasn’t found.', true); return; }
      const s = bStatus(b), ref = db().collection('flight_bookings').doc(b.id), paid = paidOf(b);
      // Team-only record (flight_bookings/{id}/team/money, written by the server): the Price at payment and the booked
      // figures. Customers can read their booking, so these never sit on it (GLOSSARY.md).
      const team = await teamOf(b.id), money = team.money;
      const P = v => (Number.isSafeInteger(v) ? v / 100 : null);
      const price = money.priceAtPayment && Number.isSafeInteger(money.priceAtPayment.costPaise) ? money.priceAtPayment : null;
      const costAt = price ? P(price.costPaise) : null, booked = P(money.bookedFarePaise), cover = P(money.flyvisCoveredPaise) || 0;
      const pax = arr(b.passengerList).length ? arr(b.passengerList) : [{ name: b.passengerName || b.customer, passportNumber: b.passportNumber, passportExpiry: b.passportExpiry, nationality: b.nationality }];
      const first = String(b.customer || b.passengerName || '').split(' ')[0];
      const msg = s.key === 'booked'
        ? `Hi ${first || 'there'}, your Flyvo flight ${routeOf(b)} on ${day(b.travelDate)} is booked. PNR: ${b.pnr}. Have a great trip!`
        : `Hi ${first || 'there'}, this is Flyvo about your trip ${routeOf(b)} on ${day(b.travelDate)}. Your fare is secured and we’ll book your ticket at the best moment. We’ll message you the PNR as soon as it’s booked.`;
      openDrawer({
        kicker: `Booking ${b.bookingId || b.id}`, title: `${routeOf(b)} · ${day(b.travelDate)}`,
        meta: `<span class="pill ${s.cls}">${s.text}</span> <span class="muted">· paid ${when(b.bookingDate)}</span>`,
        onClose: () => { if (location.hash.startsWith('#bookings/')) history.replaceState(null, '', '#bookings'); },
        body: `
        <div class="sec"><h3>Fare</h3><div class="money">
          <div><small>Customer paid</small><b>${inr(paid)}</b></div>
          <div><small>We booked at</small><b>${booked ? inr(booked) : '—'}</b></div>
          <div class="${cover ? 'cover' : ''}"><small>Flyvo covered</small><b>${booked ? inr(cover) : '—'}</b></div>
        </div>${(sb => sb ? `<dl class="kv" style="margin-top:12px"><div><dt>Booking type</dt><dd>${sb.applies ? `Smart Booking · book by ${num(sb.bookByDays) || '—'} days before departure` : 'Book now (booked straight after payment)'}</dd></div>${sb.applies ? `<div><dt>Smart Booking fee</dt><dd>${inr(num(sb.fee))} <span class="muted">(on top of the fare; never part of a saving)</span></dd></div><div><dt>Savings share</dt><dd>${b.airType === 'Domestic' ? '100%' : '80%'} as Flyvo Credits</dd></div>` : ''}<div><dt>Total charged</dt><dd>${inr(num(b.amount))}</dd></div></dl>` : '')(b.smartBooking)}${costAt !== null ? `<dl class="kv" style="margin-top:12px"><div><dt>Airline price when paid</dt><dd>${inr(costAt)}</dd></div><div><dt>Markup</dt><dd>${inr(P(price.markupPaise)) === '—' ? '₹0' : inr(P(price.markupPaise))}</dd></div>${booked ? `<div><dt>Price change</dt><dd>${money.priceRisePaise > 0 ? `up ${inr(P(money.priceRisePaise))} (Flyvo covered)` : money.priceRisePaise < 0 ? `down ${inr(-P(money.priceRisePaise))} (credits share comes from this)` : 'none'}</dd></div><div><dt>Flyvo’s result</dt><dd>${inr(P(money.flyvoResultPaise))}</dd></div>` : ''}</dl>`
          : `<p class="muted" style="margin:10px 0 0">Airline price at payment unknown${money.priceAtPaymentProblem ? ` (${esc(money.priceAtPaymentProblem)})` : team.error ? ` (couldn’t load: ${esc(team.error)})` : b.paymentVerified ? '' : ' until the payment is confirmed'}: the engine won’t book it and there are no automatic credits.</p>`}</div>

        <div class="sec" id="bk-engine"></div>

        <div class="sec" id="bk-fcheck"></div>

        <div class="sec" id="bk-pay"><h3>Payment</h3><p class="muted">Loading…</p></div>

        <div class="sec"><h3>${s.key === 'booked' ? 'Ticket' : 'Book the ticket'}</h3>
          ${(te => te ? `<p class="hint" style="margin:0 0 10px">${te.status === 'sent' ? `Customer emailed the PNR on ${when(te.at)}.` : te.status === 'failed' ? 'The automatic email to the customer failed. Message them yourself below.' : te.status === 'no_email' ? 'No email address on this booking, so the customer wasn’t emailed. Message them yourself below.' : ''}</p>` : '')(b.ticketEmail)}
          <div class="form">
            <div class="f"><label for="bk-airline">Airline</label><input id="bk-airline" value="${esc(b.airline || '')}"></div>
            <div class="f"><label for="bk-flight">Flight number</label><input id="bk-flight" value="${esc(b.flightNumber || '')}" placeholder="e.g. 6E 1477"></div>
            <div class="f"><label for="bk-pnr">PNR</label><input id="bk-pnr" class="mono" value="${esc(b.pnr || '')}" maxlength="10" placeholder="6 letters/numbers" style="text-transform:uppercase"></div>
            <div class="f"><label for="bk-ticket">Ticket number(s)</label><input id="bk-ticket" class="mono" value="${esc(b.ticketNumber || '')}" placeholder="optional"></div>
            <div class="f full"><label for="bk-fare">Total we paid the airline (₹)</label><input id="bk-fare" inputmode="numeric" value="${booked || ''}" placeholder="e.g. 13450"><p class="hint">${costAt !== null ? `If it’s more than the airline price when the customer paid (${inr(costAt)}), the difference is what Flyvo covers. The server works it out when you save.` : 'The airline price at payment is unknown, so Flyvo covered can’t be worked out for this booking.'}</p></div>
          </div>
          <div class="actions" style="margin-top:12px"><button type="button" class="btn btn-dark" id="bk-save">${s.key === 'booked' ? 'Update ticket' : 'Mark as booked'}</button>${s.key !== 'cancelled' ? '<button type="button" class="btn btn-danger btn-sm" id="bk-cancel">Cancel booking</button>' : ''}</div>
        </div>

        <div class="sec"><h3>Travellers (${pax.length})</h3>${pax.map(p => `<div class="pax"><b>${esc([p.title, p.firstName, p.lastName].filter(Boolean).join(' ') || p.name || '—')}</b><dl class="kv"><div><dt>Passport</dt><dd class="mono">${esc(p.passportNumber || '—')}</dd></div><div><dt>Expires</dt><dd>${day(p.passportExpiry)}</dd></div><div><dt>Date of birth</dt><dd>${day(p.dob)}</dd></div><div><dt>Nationality</dt><dd>${esc(p.nationality || '—')}</dd></div></dl></div>`).join('')}</div>

        <div class="sec"><h3>Contact</h3><dl class="kv"><div><dt>Email</dt><dd>${esc(b.email || '—')}</dd></div><div><dt>Phone</dt><dd>${esc(b.phone || '—')}</dd></div><div><dt>Cabin</dt><dd>${esc(b.cabin || '—')}</dd></div><div><dt>Payment</dt><dd>${esc(b.paymentMethod || b.paymentStatus || '—')}</dd></div></dl></div>

        ${composer('bk', b.email, b.phone, `Your Flyvo trip ${routeOf(b)}`, msg)}

        <div class="sec"><h3>Team notes</h3><div class="f"><label for="bk-notes" class="sr">Notes</label><textarea id="bk-notes" placeholder="Only the team sees this">${esc(b.adminNotes || '')}</textarea></div><div class="actions" style="margin-top:8px"><button type="button" class="btn btn-soft btn-sm" id="bk-notes-save">Save notes</button></div></div>

        <div class="sec"><h3>History</h3>${timeline(b.bookingDate, 'Customer paid and secured the fare', b.history, b.messages)}</div>`
      });
      const body = $('#drawer-body');
      $('#bk-save', body).addEventListener('click', async () => {
        const pnr = $('#bk-pnr', body).value.trim().toUpperCase(), fare = num($('#bk-fare', body).value);
        if (!/^[A-Z0-9]{5,8}$/.test(pnr)) return toast('Enter the PNR from the airline (5–8 letters and numbers).', true);
        if (!fare) return toast('Enter what we paid the airline.', true);
        const btn = $('#bk-save', body); btn.disabled = true;
        willRefresh();
        // The server saves the ticket and works out Flyvo covered and the Customer saving (functions/booking-ops.js markBooked).
        try {
          const r = await call('markBooked', { bookingId: b.id, pnr, ticketNumber: $('#bk-ticket', body).value.trim(), airline: $('#bk-airline', body).value.trim(), flightNumber: $('#bk-flight', body).value.trim(), bookedFareRupees: fare });
          toast(r.flyvisCoveredPaise ? `Saved. Flyvo covered ${rs(r.flyvisCoveredPaise)}. The customer now sees this as booked.` : 'Saved. The customer now sees this as booked.');
        } catch (e) { toast(e.message, true); btn.disabled = false; }
      });
      const cancel = $('#bk-cancel', body);
      if (cancel) cancel.addEventListener('click', async () => {
        if (cancel.dataset.armed !== '1') { cancel.dataset.armed = '1'; cancel.textContent = 'Tap again to cancel this booking'; setTimeout(() => { cancel.dataset.armed = ''; cancel.textContent = 'Cancel booking'; }, 4000); return; }
        willRefresh();
        try { await ref.update({ status: 'Cancelled', ticketingStatus: 'Cancelled', cancelledAt: nowIso(), history: union(histEntry('Booking cancelled')) }); audit('booking.cancel', b.id); toast('Booking cancelled.'); }
        catch (e) { failed(e, 'The cancellation'); }
      });
      $('#bk-notes-save', body).addEventListener('click', async () => { try { await ref.update({ adminNotes: $('#bk-notes', body).value.trim() }); audit('booking.notes', b.id); toast('Notes saved.'); } catch (e) { failed(e, 'Notes'); } });
      wireComposer(body, 'bk', b.email, b.phone, ref, 'booking', `${routeOf(b)} · ${b.customer || ''}`);
      this.payment(b, body, money);
      this.engine(b, body, team.engine);
      this.fare(b, body);
    },
    /* "Check current fare" (functions_py/fare_check.py): TripJack's price for the exact flight and fare the customer locked.
       Read-only. The server reuses saved TripJack results (under an hour old) before it spends a TripJack search. */
    fare(b, body) {
      const box = $('#bk-fcheck', body); if (!box) return;
      const s = bStatus(b), ref = db().collection('flight_bookings').doc(b.id);
      const secs = t => t ? new Date(Number(t) * 1000) : null;
      const ago = t => { const d = secs(t); if (!d) return ''; const m = Math.max(0, Math.round((Date.now() - d) / 60000)); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : `${Math.round(m / 60)} h ago`; };
      const line = r => {
        if (r.status !== 'ok') return `<p class="muted" style="margin:10px 0 0">${esc(r.message || 'No answer.')}</p>`;
        const ch = Number.isFinite(r.change) ? r.change : null;
        const verdict = ch === null ? '' : ch > 0 ? `<div class="note warn" style="margin:10px 0 0">TripJack is <b>${inr(ch)} dearer</b> than when the customer paid. Book now and Flyvo covers <b>${inr(r.flyvoCoversIfBookedNow)}</b>${Number.isFinite(r.markupTotal) ? ` (the markup was ${inr(r.markupTotal)})` : ''}.</div>`
          : ch < 0 ? `<div class="note ok" style="margin:10px 0 0">TripJack is <b>${inr(-ch)} cheaper</b> than when the customer paid.</div>` : `<div class="note" style="margin:10px 0 0">Same as when the customer paid.</div>`;
        return `<dl class="kv" style="margin-top:12px">
          <div><dt>TripJack price now</dt><dd><b>${inr(r.costTotal)}</b>${(r.children || r.infants) ? ` <span class="muted">(${inr(r.costPerAdult)} per adult${r.children ? `, ${inr(r.costPerChild)} per child` : ''}${r.infants ? `, ${inr(r.costPerInfant)} per infant` : ''})</span>` : r.party > 1 ? ` <span class="muted">(${inr(r.costPerAdult)} each)</span>` : ''}</dd></div>
          <div><dt>When the customer paid</dt><dd>${r.costAtPayment ? inr(r.costAtPayment) : '<span class="muted">not recorded</span>'}</dd></div>
          <div><dt>Seats left</dt><dd>${r.seatsLeft ?? '—'}</dd></div>
          <div><dt>Fare</dt><dd>${esc(r.fareName || '—')}${r.baggage ? ' · ' + esc(r.baggage) : ''}</dd></div></dl>${verdict}
          <p class="hint" style="margin:10px 0 0">${r.confirmed ? 'Confirmed by TripJack' : 'From TripJack’s search results (not re-confirmed)'} ${ago(r.checkedAt)}${r.fromSaved ? ' · saved result, no new TripJack call' : ''}. TripJack’s price, before Flyvo’s markup.</p>`;
      };
      if (s.key !== 'waiting') { box.innerHTML = '<h3>Current fare</h3><p class="muted">The ticket is already booked or the booking is cancelled, so there is no fare left to check.</p>'; return; }
      box.innerHTML = `<h3>Current fare</h3><p class="muted" style="margin:0 0 10px">Ask TripJack what this exact flight costs now. It only looks; nothing is booked. A fare checked within the last hour is reused instead of asking TripJack again.</p>
        <div class="actions"><button type="button" class="btn btn-line btn-sm" id="bk-fare-btn">Check current fare</button></div><div id="bk-fare-out"></div><div id="bk-fare-hist"></div>`;
      const out = $('#bk-fare-out', box), hist = $('#bk-fare-hist', box);
      const loadHist = async () => {
        try {
          const docs = (await ref.collection('fare_checks').orderBy('at', 'desc').limit(4).get()).docs.map(d => d.data());
          const row = r => { const what = r.status === 'ok' ? inr(r.costTotal) + (Number.isFinite(r.change) && r.change ? (r.change > 0 ? ` (up ${inr(r.change)})` : ` (down ${inr(-r.change)})`) : '') : esc(r.message || r.status); return `<div class="li-s" style="padding:3px 0">${when(secs(r.at))} · ${what} · ${esc(String(r.by || '').split('@')[0])}</div>`; };
          hist.innerHTML = docs.length ? `<h4 style="margin:16px 0 6px;font-size:13px">Earlier checks</h4>${docs.map(row).join('')}` : '';
        } catch (e) { hist.innerHTML = ''; }
      };
      loadHist();
      $('#bk-fare-btn', box).addEventListener('click', async ev => {
        const btn = ev.currentTarget; btn.disabled = true; btn.textContent = 'Checking with TripJack…'; out.innerHTML = '';
        try {
          const r = (await firebase.app().functions('asia-south1').httpsCallable('checkBookingFare')({ bookingId: b.id })).data;
          out.innerHTML = line(r); audit('booking.fare_check', b.id, { status: r.status, change: r.change ?? null }); loadHist();
        } catch (e) {
          const code = String(e.code || '').replace('functions/', '');
          out.innerHTML = `<p class="muted" style="margin:10px 0 0">${code === 'not-found' || code === 'unavailable' ? 'The fare service isn’t switched on yet. Deploy the Cloud Functions first.' : esc(e.message || 'That didn’t work.')}</p>`;
        }
        btn.disabled = false; btn.textContent = 'Check current fare';
      });
    },
    /* Step 5 booking engine (functions_py/booking_runner.py): its state for this booking and the "Book now" approval. */
    engine(b, body, engineRec) {
      const box = $('#bk-engine', body); if (!box) return;
      const e = engineRec || {}, lf = b.lockedFare, ref = db().collection('flight_bookings').doc(b.id);
      // The engine's record is team-only (team/engine); the booking's history line (customer-readable) carries no prices.
      const eref = ref.collection('team').doc('engine');
      const engineWrite = async (fields, historyText) => { const batch = db().batch(); batch.set(eref, fields, { merge: true }); batch.update(ref, { history: union(histEntry(historyText)) }); await batch.commit(); };
      const at = t => t ? new Date(Number(t) * 1000).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—';
      const reasons = r => arr(r).length ? `<ul style="margin:6px 0 0;padding-left:18px">${arr(r).map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '';
      const fareLine = lf ? `${esc(arr(lf.flightNumbers).join(' + ') || lf.fareKey || '')} · ${esc(lf.fareName || 'fare')}${lf.checkinKg != null ? ` · check-in ${esc(lf.checkinKg)} kg` : ''} · confirmed ${esc(day(lf.confirmedAt))}` : '';
      const hist = arr(e.history).slice(-6).reverse();
      const ma = e.modelAdvice, modelLine = ma ? `<p class="muted" style="margin:8px 0 0">Model C advice (recorded only, not used to book): <b>${esc(ma.signal === 'WAIT' ? 'wait' : ma.signal === 'BOOK_NOW' ? 'book now' : 'no signal')}</b> · ${esc(ma.reason || '')}</p>` : '';
      const histTable = hist.length ? `<div class="table-wrap" style="margin-top:10px"><table class="tbl"><thead><tr><th>Checked</th><th class="num">Fare / person</th><th class="num">Seats</th><th>Fare classes</th><th>Model C</th></tr></thead><tbody>${hist.map(h => `<tr><td>${at(h.at)}</td><td class="num">${h.found ? inr(h.price) : '<span class="muted">flight missing</span>'}</td><td class="num">${h.seats ?? '—'}</td><td>${h.found ? esc(h.fareClasses) : '—'}</td><td>${h.model === 'WAIT' ? 'wait' : h.model === 'BOOK_NOW' ? 'book now' : '—'}</td></tr>`).join('')}</tbody></table></div>` : '';
      let html = '<h3>Booking engine</h3>';
      if (!lf || lf.source !== 'tripjack') html += '<p class="muted">No confirmed TripJack fare on this booking, so the engine leaves it to the team. Book it by hand below.</p>';
      else if (!e.state) html += `<p class="muted">Locked fare: ${fareLine}</p><p class="muted">The engine picks this up on its next run (every 15 minutes) once the payment is confirmed and the engine is switched on (Fare watch page).</p>`;
      else if (e.state === 'watching') html += `<div class="note info">Watching. Next check ${at(e.nextCheckAt)} · book by ${esc(day(e.bookBy))} at the latest · ${Math.round(num(e.looks) * 10) / 10} searches so far.</div><p class="muted" style="margin:8px 0 0">${fareLine}</p>${e.decision ? `<p style="margin:8px 0 0">Last decision: wait.${reasons(e.decision.reasons)}</p>` : ''}${modelLine}${histTable}`;
      else if (e.state === 'awaiting_approval') {
        // "If booked now" figures come from the engine, worked out from the Price at payment (price_at_payment.py)
        const p = e.pending || {}, nowF = p.ifBookedNow || {}, rise = nowF.priceRisePaise, result = nowF.flyvoResultPaise;
        const riseLine = Number.isSafeInteger(rise) ? (rise > 0 ? ` · TripJack is up <b>${rs(rise)}</b> since payment (Flyvo covers this)` : rise < 0 ? ` · TripJack is down ${rs(-rise)} since payment` : ' · same as at payment') : '';
        const resultLine = Number.isSafeInteger(result) ? ` · Flyvo’s result on this booking: <b>${result < 0 ? '−' + rs(-result) : rs(result)}</b>` : '';
        html += `<div class="note ${e.approvedAt ? 'ok' : 'info'}"><b>${e.approvedAt ? 'Approved: booking within 15 minutes.' : 'Ready to book. Your approval is needed.'}</b><br>${esc(arr(lf.flightNumbers).join(' + '))} · ${esc(p.fareName || '')} · ${inr(p.perTraveller)} × ${esc(p.party || 1)} = <b>${inr(p.total)}</b>${riseLine}${resultLine}${p.seats != null ? ` · ${esc(p.seats)} seats at this fare` : ''} · checked ${at(p.at)}</div>${e.decision ? `<p style="margin:8px 0 0">Why now:${reasons(e.decision.reasons)}</p>` : ''}${modelLine}
          ${e.approvedAt ? '' : '<div class="actions" style="margin-top:10px"><button type="button" class="btn btn-dark" id="eng-approve">Book now</button><span class="muted" style="align-self:center">The engine re-checks the fare with TripJack and books this exact flight.</span></div>'}${histTable}`;
      }
      else if (e.state === 'booking' || e.state === 'awaiting_pnr') html += `<div class="note info">Booked with TripJack${e.tripjackBookingId ? ` (<span class="mono">${esc(e.tripjackBookingId)}</span>)` : ''} for ${inr(e.bookedTotal)}. Waiting for the airline PNR; it appears here and the booking switches to Booked automatically.</div>`;
      else if (e.state === 'booked') html += `<div class="note ok">Booked by the engine${e.tripjackBookingId ? ` · TripJack <span class="mono">${esc(e.tripjackBookingId)}</span>` : ''}.</div>`;
      else if (e.state === 'needs_attention') html += `<div class="note warn"><b>Needs attention:</b> ${esc(e.attention || '')}</div><div class="actions" style="margin-top:10px"><button type="button" class="btn btn-line btn-sm" id="eng-retry">Fixed: let the engine check again</button></div>${histTable}`;
      else if (e.state === 'manual') html += `<p class="muted">${esc(e.attention || 'Left to the team.')}</p>`;
      const engineBooking = lf && lf.source === 'tripjack';
      const canPause = engineBooking && (!e.state || ['watching', 'awaiting_approval', 'needs_attention'].includes(e.state));
      if (e.paused) html = `<div class="note warn"><b>Paused by ${esc(e.pausedBy || 'an admin')}${e.pausedAt ? ` · ${at(e.pausedAt)}` : ''}.</b> The engine will not check or book this booking until you resume it. Book it by hand, or resume it, before <b>${e.bookBy ? esc(day(e.bookBy)) : '14 days before departure'}</b>.</div>` + html;
      if (engineBooking && e.paused) html += '<div class="actions" style="margin-top:10px"><button type="button" class="btn btn-dark btn-sm" id="eng-resume">Resume the engine for this booking</button></div>';
      else if (canPause) html += '<div class="actions" style="margin-top:10px"><button type="button" class="btn btn-line btn-sm" id="eng-pause">Pause the engine for this booking</button><span class="muted" style="align-self:center">The engine stops checking and will not book this one until you resume it.</span></div>';
      box.innerHTML = html;
      const pauseBtn = $('#eng-pause', box), resumeBtn = $('#eng-resume', box);
      if (pauseBtn) pauseBtn.addEventListener('click', async () => {
        pauseBtn.disabled = true; pauseBtn.textContent = 'Pausing…'; willRefresh();
        try { await engineWrite({ paused: true, pausedBy: me(), pausedAt: Date.now() / 1000 }, 'Booking engine paused for this booking'); audit('booking.engine_pause', b.id); toast('Paused. The engine will not check or book this booking.'); }
        catch (err) { failed(err, 'The pause'); pauseBtn.disabled = false; pauseBtn.textContent = 'Pause the engine for this booking'; }
      });
      if (resumeBtn) resumeBtn.addEventListener('click', async () => {
        resumeBtn.disabled = true; resumeBtn.textContent = 'Resuming…'; willRefresh();
        try { await engineWrite({ paused: false, nextCheckAt: 0 }, 'Booking engine resumed for this booking'); audit('booking.engine_resume', b.id); toast('Resumed. The engine checks it within 15 minutes.'); }
        catch (err) { failed(err, 'Resuming'); resumeBtn.disabled = false; resumeBtn.textContent = 'Resume the engine for this booking'; }
      });
      const approve = $('#eng-approve', box);
      if (approve) approve.addEventListener('click', async () => {
        approve.disabled = true; approve.textContent = 'Approving…'; willRefresh();
        try { await engineWrite({ approvedAt: Date.now() / 1000, approvedBy: me() }, 'Approved automatic booking'); audit('booking.engine_approve', b.id, { total: (e.pending || {}).total }); toast('Approved. The engine books it within 15 minutes.'); }
        catch (err) { failed(err, 'The approval'); approve.disabled = false; approve.textContent = 'Book now'; }
      });
      const retry = $('#eng-retry', box);
      if (retry) retry.addEventListener('click', async () => {
        if (e.tripjackBookingId || /before trying again/.test(e.attention || '')) { if (retry.dataset.armed !== '1') { retry.dataset.armed = '1'; retry.textContent = 'Checked TripJack: no booking was made. Tap again'; return; } }
        willRefresh();
        try { await engineWrite({ state: 'watching', nextCheckAt: 0, attention: null }, 'Booking engine asked to check again'); audit('booking.engine_retry', b.id); toast('The engine will check again within 15 minutes.'); }
        catch (err) { failed(err, 'The change'); }
      });
    },
    async payment(b, body, money) {
      const box = $('#bk-pay', body); if (!box) return;
      const drop = Number.isSafeInteger((money || {}).priceRisePaise) && money.priceRisePaise < 0 ? -money.priceRisePaise : null;
      const pv = b.paymentVerified;
      let credit = null;
      try { const c = await db().collection('wallet_credits').doc(b.id).get(); credit = c.exists ? c.data() : null; } catch (e) { }
      const creditLine = credit ? `<p style="margin:10px 0 0">Flyvo Credits for this trip: <b>${rs(credit.amountPaise)}</b>${drop ? ` <span class="muted">(${credit.sharePercent || '—'}% of a ${rs(drop)} saving)</span>` : ''} <span class="pill ${credit.status === 'available' ? 'ok' : credit.status === 'reversed' ? 'bad' : 'wait'}">${esc(credit.status)}</span>${credit.needsReview ? ' <span class="pill bad">needs review</span>' : ''}</p>` : '';
      if (pv && pv.amountPaise) {
        box.innerHTML = `<h3>Payment</h3><div class="note ok">Confirmed: <b>${rs(pv.amountPaise)}</b> received · ref <span class="mono">${esc(pv.reference || '')}</span> · ${esc(pv.by || '')}</div>${creditLine}`;
        return;
      }
      box.innerHTML = `<h3>Payment</h3><div class="note info" style="margin-bottom:12px">Check the payment gateway, then confirm what actually arrived. Credits are only ever worked out from this confirmed amount, never from what the checkout page reported (${inr(paidOf(b))}).</div>
        <div class="form"><div class="f"><label for="pv-amt">Amount received (₹)</label><input id="pv-amt" inputmode="decimal" placeholder="e.g. 24800"></div><div class="f"><label for="pv-ref">Gateway reference</label><input id="pv-ref" class="mono" placeholder="e.g. pay_Nx…"></div></div>
        <div class="actions" style="margin-top:10px"><button type="button" class="btn btn-dark btn-sm" id="pv-save">Confirm payment received</button></div>${creditLine}`;
      $('#pv-save', box).addEventListener('click', async e => {
        const btn = e.currentTarget, amountRupees = $('#pv-amt', box).value.trim(), reference = $('#pv-ref', box).value.trim();
        if (!amountRupees || !reference) return toast('Enter the amount and the gateway reference.', true);
        btn.disabled = true; btn.textContent = 'Confirming…';
        try { const r = await call('walletVerifyPayment', { bookingId: b.id, amountRupees, reference }); willRefresh(); toast(r.priceAtPaymentKnown === false ? `Payment of ${rs(r.amountPaise)} confirmed, but the airline price at payment couldn’t be recorded (${r.priceAtPaymentProblem || 'unknown'}): book this one by hand.` : `Payment of ${rs(r.amountPaise)} confirmed.`, r.priceAtPaymentKnown === false); }
        catch (err) { toast(err.message, true); btn.disabled = false; btn.textContent = 'Confirm payment received'; }
      });
    }
  };

  /* ================= FARE WATCH ================= */
  const VERDICT = { book_now: ['Book now · fares climbing', 'bad'], worth_watching: ['Worth watching · fares easing', 'info'], book_when_ready: ['Steady · book when ready', 'ok'], maybe_wait: ['Could wait · fares easing', 'info'], dont_wait: ['Don’t wait · fares climbing', 'bad'], only_if_needed: ['Steady and high', 'wait'] };
  const verdictCache = {};
  async function verdictFor(b) {
    const key = `${b.origin}-${b.destination}-${b.travelDate}`;
    if (key in verdictCache) return verdictCache[key];
    const per = Math.round((num(b.fareBreakdown?.baseFare) || paidOf(b)) / paxOf(b));
    try {
      const ctl = new AbortController(); setTimeout(() => ctl.abort(), 6000);
      const r = await fetch(`/api/fare-verdict?from=${encodeURIComponent(b.origin)}&to=${encodeURIComponent(b.destination)}&date=${encodeURIComponent(b.travelDate || '')}&current=${per}`, { signal: ctl.signal });
      verdictCache[key] = r.ok ? await r.json() : { status: 'unavailable' };
    } catch (e) { verdictCache[key] = { status: 'unavailable' }; }
    return verdictCache[key];
  }
  /* Price history from the Mac: system_settings/google_history_status, written by flight_ml_collector/upload_google_history.py
     on every run (every 3 hours). How long ago the Mac last reported is worked out here, so a Mac that is off, asleep or
     offline shows up even though it can't send anything. Collector thresholds are judged on the Mac (same file). */
  let macCache = null;
  async function macHealth() {
    if (macCache && Date.now() - macCache.at < 60000) return macCache.v;
    let doc = null, err = null;
    try { const d = await db().collection('system_settings').doc('google_history_status').get(); doc = d.exists ? d.data() : null; }
    catch (e) { err = e.code || 'error'; }
    const v = judgeMac(doc, err, Date.now());
    macCache = { at: Date.now(), v };
    return v;
  }
  const macAgo = h => h === null ? 'never' : h < 1 ? 'less than an hour ago' : h < 48 ? `${Math.round(h)} hour${Math.round(h) === 1 ? '' : 's'} ago` : `${Math.round(h / 24)} days ago`;
  function judgeMac(doc, err, now) {
    const hrs = iso => { const t = Date.parse(iso || ''); return Number.isFinite(t) ? Math.max(0, (now - t) / 36e5) : null; };
    if (err) return { level: 'none', head: 'Couldn’t check', items: [], err, hrs };
    if (!doc) return { level: 'none', head: 'Not set up yet', hrs, items: [{ level: 'info', text: 'The Mac hasn’t sent a report yet. Setup: flight_ml_collector/UPLOADER-SETUP.md.' }] };
    const items = [], run = hrs(doc.lastRunAt);
    if (run === null || run > 12) items.push({ level: 'bad', text: `The Mac last reported ${macAgo(run)}. It may be asleep, switched off or offline, so prices aren’t being collected or uploaded.` });
    else if (run > 6) items.push({ level: 'wait', text: `The Mac last reported ${macAgo(run)}. It normally reports every 3 hours.` });
    for (const p of arr(doc.problems)) items.push({ level: p.level === 'bad' ? 'bad' : 'wait', text: String(p.text || '') });
    const level = items.some(i => i.level === 'bad') ? 'bad' : items.length ? 'wait' : 'ok';
    return { level, run, doc, items, hrs, head: level === 'ok' ? 'Working' : level === 'bad' ? 'Needs attention' : 'Check' };
  }
  const MAC_PILL = { ok: 'ok', wait: 'wait', bad: 'bad', none: 'info' };
  async function renderMacHealth() {
    const box = $('#mac-health'); if (!box) return;
    const h = await macHealth();
    if (!$('#mac-health')) return;
    if (h.err) { box.innerHTML = `<div class="pad"><h3 style="margin:0 0 6px">Price history from the Mac</h3>${denied(h.err)}</div>`; return; }
    const c = h.doc?.collectors || {};
    const line = (name, x) => !x ? '' : x.error ? `<li><b>${name}</b>: <span class="muted">couldn’t read its database</span></li>`
      : `<li><b>${name}</b>: last saved prices ${esc(macAgo(h.hrs(x.lastSavedAt)))}<span class="muted"> · ${num(x.searches24h).toLocaleString('en-IN')} searches in ${num(h.doc?.windowHours) || 24} h${num(x.failed24h) ? `, ${num(x.failed24h).toLocaleString('en-IN')} failed` : ''}</span></li>`;
    box.innerHTML = `<div class="pad"><h3 style="margin:0 0 6px">Price history from the Mac <span class="pill ${MAC_PILL[h.level]}">${esc(h.head)}</span></h3>
      <p class="muted" style="margin:0 0 10px">Google prices collected on the Mac feed the price-history chart, the signals below and the booking engine’s model.${h.doc ? ` Last report ${esc(macAgo(h.run))}; last upload ${esc(macAgo(h.hrs(h.doc.lastUploadAt)))}; newest price ${esc(day(h.doc.newestPriceDay))}.` : ''}</p>
      ${h.items.length ? `<ul style="margin:0 0 10px;padding-left:18px">${h.items.map(i => `<li style="margin:4px 0"><span class="pill ${MAC_PILL[i.level] || 'info'}" style="margin-right:6px">${i.level === 'bad' ? 'Fix' : i.level === 'wait' ? 'Check' : 'Info'}</span>${esc(i.text)}</li>`).join('')}</ul>` : ''}
      ${h.doc ? `<ul class="muted" style="margin:0;padding-left:18px">${c.airline || c.wholeRoute ? `${line('Daily airline collector (14:20)', c.airline)}${line('Whole-route prices (website chart)', c.wholeRoute)}` : `${line('12-hourly collector', c.every12h)}${line('Nightly backfill', c.nightly)}`}${line('Booked flights', c.booked)}</ul>` : ''}</div>`;
  }
  async function renderTodayMac() {
    const box = $('#today-mac'); if (!box) return;
    const h = await macHealth();
    if (!$('#today-mac') || (h.level !== 'bad' && h.level !== 'wait')) return;
    box.innerHTML = `<section class="card pad" style="margin:0 0 18px"><a class="list-item" href="#fare"><div><div class="li-t">Price history from the Mac</div><div class="li-s">${esc(h.items[0]?.text || '')}${h.items.length > 1 ? ` (+${h.items.length - 1} more)` : ''}</div></div><div class="li-r"><span class="pill ${MAC_PILL[h.level]}">${esc(h.head)}</span></div></a></section>`;
  }
  /* Booking engine switch and settings (system_settings/booking_engine, admins only). Read by functions_py/booking_runner.py. */
  async function renderEngineSettings() {
    const box = $('#engine-settings'); if (!box) return;
    const ref = db().collection('system_settings').doc('booking_engine');
    let cfg = {};
    try { const d = await ref.get(); cfg = d.exists ? d.data() : {}; } catch (e) { box.innerHTML = `<div class="pad">${denied(e.code || 'error')}</div>`; return; }
    const on = cfg.enabled === true, mode = cfg.decisionMode || 'book_now', need = cfg.approvalsRequired ?? 20, done = num(cfg.engineBookedCount), far = cfg.farOutWatch !== false;
    // Biggest rise since payment the engine absorbs on its own (functions_py/booking_engine.py over_rise_cap; defaults ₹3,000 / 15%).
    const riseRs = Number.isFinite(cfg.maxRiseRupees) && cfg.maxRiseRupees >= 0 ? cfg.maxRiseRupees : 3000;
    const risePct = Number.isFinite(cfg.maxRisePercent) && cfg.maxRisePercent >= 0 && cfg.maxRisePercent <= 100 ? cfg.maxRisePercent : 15;
    const canEdit = FV().isSuper;
    box.innerHTML = `<div class="pad"><h3 style="margin:0 0 6px">Booking engine <span class="pill ${on ? 'ok' : 'wait'}">${on ? 'On' : 'Off'}</span></h3>
      <p class="muted" style="margin:0 0 12px">Every 15 minutes it checks seats and fares with TripJack for paid bookings and books the exact flight the customer confirmed, at the latest 14 days before departure. ${done} booked by the engine so far; ${Math.max(0, need - done)} more need your "Book now" approval in the booking.</p>
      <div class="form">
        <div class="f"><label for="eng-on">Engine</label><select id="eng-on" ${canEdit ? '' : 'disabled'}><option value="off" ${on ? '' : 'selected'}>Off</option><option value="on" ${on ? 'selected' : ''}>On</option></select></div>
        <div class="f"><label for="eng-mode">When to book</label><select id="eng-mode" ${canEdit ? '' : 'disabled'}><option value="book_now" ${mode === 'book_now' ? 'selected' : ''}>As soon as a booking is ready (until the price model is proven)</option><option value="rule" ${mode === 'rule' ? 'selected' : ''}>Wait using the simple price rule (untested)</option></select></div>
        <div class="f"><label for="eng-need">How many first bookings need my approval</label><input id="eng-need" inputmode="numeric" value="${esc(need)}" ${canEdit ? '' : 'disabled'}></div>
        <div class="f"><label for="eng-far">Flights more than 60 days away</label><select id="eng-far" ${canEdit ? '' : 'disabled'}><option value="watch" ${far ? 'selected' : ''}>Check weekly until 60 days out; book early only if the price rises by the markup or seats run low</option><option value="off" ${far ? '' : 'selected'}>No special rule (use "When to book")</option></select></div>
        <div class="f"><label for="eng-rise-rs">Biggest price rise Flyvo absorbs without asking (₹)</label><input id="eng-rise-rs" inputmode="numeric" value="${esc(riseRs)}" ${canEdit ? '' : 'disabled'}></div>
        <div class="f"><label for="eng-rise-pct">… or % of TripJack's price at payment, whichever is smaller</label><input id="eng-rise-pct" inputmode="decimal" value="${esc(risePct)}" ${canEdit ? '' : 'disabled'}></div>
      </div>
      <p class="muted" style="margin:8px 0 0">A bigger rise since the customer paid, or a booking without TripJack's price at payment, goes to "needs attention" for the team instead of being booked.</p>
      ${canEdit ? '<div class="actions" style="margin-top:10px"><button type="button" class="btn btn-dark btn-sm" id="eng-save">Save</button></div>' : '<p class="muted" style="margin:8px 0 0">Only a super admin can change these.</p>'}
      ${on ? '<div class="actions" style="margin-top:12px"><button type="button" class="btn btn-line btn-sm" id="eng-stop" style="color:#b3261e;border-color:#b3261e">Stop all booking now</button><span class="muted" style="align-self:center">Switches the engine off at once; nothing new is booked. Tickets already placed still get their PNR. Only a super admin can switch it back on.</span></div>' : ''}</div>`;
    const stop = $('#eng-stop', box);
    if (stop) stop.addEventListener('click', async () => {
      if (stop.dataset.armed !== '1') { stop.dataset.armed = '1'; stop.textContent = 'Tap again to stop all booking'; return; }
      stop.disabled = true;
      try { await ref.set({ enabled: false, updatedAt: nowIso(), updatedBy: me(), stoppedAt: nowIso(), stoppedBy: me() }, { merge: true }); audit('settings.booking_engine_stop', 'booking_engine', { stoppedBy: me() }); toast('Booking engine is off.'); renderEngineSettings(); }
      catch (e) { failed(e, 'Stopping the engine'); stop.disabled = false; }
    });
    const save = $('#eng-save', box);
    if (save) save.addEventListener('click', async () => {
      const rsRaw = $('#eng-rise-rs', box).value.replace(/[,\s₹]/g, ''), pctRaw = $('#eng-rise-pct', box).value.replace(/[\s%]/g, '');
      const rs = rsRaw === '' ? NaN : Number(rsRaw), pct = pctRaw === '' ? NaN : Number(pctRaw);
      if (!Number.isInteger(rs) || rs < 0) return toast('Enter the price rise limit in whole rupees (0 or more).', true);
      if (!Number.isFinite(pct) || pct < 0 || pct > 100) return toast('Enter the price rise limit as a percentage between 0 and 100.', true);
      const upd = { enabled: $('#eng-on', box).value === 'on', decisionMode: $('#eng-mode', box).value, approvalsRequired: Math.max(0, parseInt($('#eng-need', box).value, 10) || 0), farOutWatch: $('#eng-far', box).value === 'watch', maxRiseRupees: rs, maxRisePercent: pct, updatedAt: nowIso(), updatedBy: me() };
      try { await ref.set(upd, { merge: true }); audit('settings.booking_engine', 'booking_engine', upd); toast(upd.enabled ? 'Booking engine is on.' : 'Booking engine is off.'); renderEngineSettings(); }
      catch (e) { failed(e, 'The booking engine settings'); }
    });
  }
  VIEWS.fare = {
    async render() {
      const waiting = S.bookings.filter(b => bStatus(b).key === 'waiting').sort((a, b) => String(a.travelDate || '').localeCompare(String(b.travelDate || '')));
      main().innerHTML = pageHead('Trips', 'Fare watch', 'Bookings not yet ticketed, with the fare history Flyvo has recorded for each route.') + `
        <section class="card" id="mac-health" style="margin-bottom:18px"><div class="pad"><h3 style="margin:0 0 6px">Price history from the Mac</h3><p class="muted">Loading…</p></div></section>
        <section class="card" id="engine-settings" style="margin-bottom:18px"><div class="pad"><h3 style="margin:0 0 6px">Booking engine</h3><p class="muted">Loading…</p></div></section>
        <section class="card" style="margin-bottom:18px">${!S.bookingsReady ? '<div class="loading">Loading…</div>' : waiting.length ? `<div class="table-wrap"><table class="tbl"><thead><tr><th>Trip</th><th>Departs</th><th class="num">Paid / person</th><th class="num">Latest recorded</th><th>Signal</th></tr></thead><tbody>${waiting.map(b => `<tr tabindex="0" data-open="${esc(b.id)}"><td><span class="strong">${esc(routeOf(b))}</span><small>${esc(b.customer || '')}</small></td><td>${day(b.travelDate)}<small>${(d => d === null ? '' : d < 0 ? 'date passed' : `in ${d} day${d === 1 ? '' : 's'}`)(daysUntil(b.travelDate))}</small></td><td class="num">${inr((num(b.fareBreakdown?.baseFare) || paidOf(b)) / paxOf(b))}</td><td class="num" data-latest="${esc(b.id)}"><span class="muted">checking…</span></td><td data-signal="${esc(b.id)}"></td></tr>`).join('')}</tbody></table></div>` : empty('Nothing to watch', 'Bookings waiting to be ticketed appear here.')}</section>
`;
      $$('[data-open]').forEach(r => r.addEventListener('click', () => location.hash = `bookings/${encodeURIComponent(r.dataset.open)}`));
      renderEngineSettings();
      renderMacHealth();
      waiting.forEach(async b => {
        const v = await verdictFor(b), cell = $(`[data-latest="${CSS.escape(b.id)}"]`), sig = $(`[data-signal="${CSS.escape(b.id)}"]`);
        if (!cell) return;
        if (v.status !== 'ok') { cell.innerHTML = '<span class="muted">No history yet</span>'; sig.innerHTML = '<span class="muted">—</span>'; return; }
        const last = arr(v.series).at(-1);
        cell.innerHTML = `${inr(last ? last.price : v.current)}<small>low ${inr(v.low)} · ${day(v.asOf)}</small>`;
        const [t, c] = VERDICT[v.verdict] || [v.verdict, 'info']; sig.innerHTML = `<span class="pill ${c}">${esc(t)}</span>`;
      });
    }
  };

  /* ================= MARKUP =================
     Flyvo's margin on TripJack fares: system_settings/markup {rules:[...]} (admins only). The fare service
     (functions_py/markup.py) adds it to every price customers see, within a minute of saving. Same checks as markup.py. */
  const MK_MARKETS = { any: 'Any route', domestic: 'Within India', international: 'International', india_gulf: 'India ↔ Gulf', gulf_gulf: 'Within the Gulf' };
  const MK_STOPS = { any: 'Any', nonstop: 'Non-stop only', connecting: 'Connecting only' };
  const MK_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const MK_GULF = new Set('DXB SHJ AUH DOH MCT BAH KWI RUH JED DMM RKT SLL MED TIF AAN DWC'.split(' '));
  const MK_INDIA = new Set('COK CCJ TRV CNN IXE DEL BOM HYD MAA BLR TRZ LKO AMD CCU GOI GOX JAI PNQ IXC PAT GAU BBI VNS IXB IXR IDR SXR IXM VTZ NAG IXJ ATQ BDQ STV CJB IXZ RPR BHO UDR DED IXA VGA TIR HBX MYQ IXG'.split(' '));
  const mkRef = () => db().collection('system_settings').doc('markup');
  const mkNum = v => (v === '' || v === null || v === undefined || !Number.isFinite(Number(v)) || Number(v) < 0) ? null : Number(v);
  const mkDay = v => /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : null;
  const mkId = () => 'mk_' + Array.from(crypto.getRandomValues(new Uint8Array(6)), b => b.toString(16).padStart(2, '0')).join('');
  function mkClean(r) {   // returns [rule, error]
    const c = v => String(v || '').trim().toUpperCase();
    const o = { id: r.id || mkId(), name: String(r.name || '').trim().slice(0, 80) || 'Markup rule', active: r.active !== false, priority: parseInt(r.priority, 10) || 0, note: String(r.note || '').trim().slice(0, 200) };
    for (const k of ['origin', 'destination']) { o[k] = c(r[k]); if (o[k] && !/^[A-Z]{3}$/.test(o[k])) return [null, `${k === 'origin' ? 'From' : 'To'} must be a 3-letter airport code`]; }
    if (o.origin && o.origin === o.destination) return [null, 'From and To are the same airport'];
    o.bothWays = !!r.bothWays; o.market = MK_MARKETS[r.market] ? r.market : 'any'; o.stops = MK_STOPS[r.stops] ? r.stops : 'any';
    o.airlines = [...new Set((Array.isArray(r.airlines) ? r.airlines : String(r.airlines || '').split(/[\s,]+/)).map(c).filter(a => a.length >= 2 && a.length <= 3))].sort();
    for (const k of ['travelFrom', 'travelTo', 'saleFrom', 'saleTo']) o[k] = mkDay(r[k]);
    if (o.travelFrom && o.travelTo && o.travelFrom > o.travelTo) return [null, 'Travel dates: the start is after the end'];
    if (o.saleFrom && o.saleTo && o.saleFrom > o.saleTo) return [null, 'Booking dates: the start is after the end'];
    for (const k of ['leadMin', 'leadMax', 'fareMin', 'fareMax', 'minAmount', 'maxAmount']) o[k] = mkNum(r[k]);
    for (const [a, b, w] of [['leadMin', 'leadMax', 'Days before departure'], ['fareMin', 'fareMax', 'Fare range'], ['minAmount', 'maxAmount', 'Markup limits']])
      if (o[a] != null && o[b] != null && o[a] > o[b]) return [null, `${w}: the minimum is above the maximum`];
    o.weekdays = [...new Set((r.weekdays || []).map(Number).filter(d => d >= 0 && d <= 6))].sort();
    o.type = r.type === 'percent' ? 'percent' : r.type === 'fixed' ? 'fixed' : null; o.value = mkNum(r.value);
    if (!o.type || o.value === null) return [null, 'Enter a markup of 0 or more'];
    if (o.type === 'percent' && o.value > 50) return [null, 'A percent markup can be at most 50%'];
    if (o.type === 'fixed' && o.value > 50000) return [null, 'A fixed markup can be at most ₹50,000'];
    if (o.type === 'fixed') { o.minAmount = null; o.maxAmount = null; }
    o.updatedAt = nowIso(); o.updatedBy = me();
    return [o, ''];
  }
  const mkMarkets = (a, b) => { const m = ['any', MK_INDIA.has(a) && MK_INDIA.has(b) ? 'domestic' : 'international']; if ((MK_INDIA.has(a) && MK_GULF.has(b)) || (MK_GULF.has(a) && MK_INDIA.has(b))) m.push('india_gulf'); if (MK_GULF.has(a) && MK_GULF.has(b)) m.push('gulf_gulf'); return m; };
  const mkSpecific = r => ['origin', 'destination', 'travelFrom', 'travelTo', 'saleFrom', 'saleTo', 'leadMin', 'leadMax', 'fareMin', 'fareMax'].filter(k => r[k] != null && r[k] !== '' && r[k] !== undefined).length + (r.airlines?.length ? 1 : 0) + (r.weekdays?.length ? 1 : 0) + (r.market && r.market !== 'any' ? 1 : 0) + (r.stops && r.stops !== 'any' ? 1 : 0);
  function mkMatches(r, x) {
    const pairs = [[x.origin, x.destination]].concat(r.bothWays ? [[x.destination, x.origin]] : []);
    if (!pairs.some(([a, b]) => (!r.origin || r.origin === a) && (!r.destination || r.destination === b))) return false;
    if (!mkMarkets(x.origin, x.destination).includes(r.market || 'any')) return false;
    if (r.airlines?.length && !r.airlines.includes(x.airline)) return false;
    if ((r.stops === 'nonstop' && x.stops !== 0) || (r.stops === 'connecting' && x.stops === 0)) return false;
    if ((r.travelFrom && x.date < r.travelFrom) || (r.travelTo && x.date > r.travelTo)) return false;
    if ((r.saleFrom && x.today < r.saleFrom) || (r.saleTo && x.today > r.saleTo)) return false;
    const lead = Math.round((new Date(x.date + 'T12:00:00Z') - new Date(x.today + 'T12:00:00Z')) / 864e5);
    if ((r.leadMin != null && lead < r.leadMin) || (r.leadMax != null && lead > r.leadMax)) return false;
    if (r.weekdays?.length && !r.weekdays.includes((new Date(x.date + 'T12:00:00Z').getUTCDay() + 6) % 7)) return false;
    if ((r.fareMin != null && x.fare < r.fareMin) || (r.fareMax != null && x.fare > r.fareMax)) return false;
    return true;
  }
  function mkPick(rules, x) {
    return rules.filter(r => r.active !== false && mkMatches(r, x)).sort((a, b) => (b.priority - a.priority) || (mkSpecific(b) - mkSpecific(a)) || String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')))[0] || null;
  }
  function mkAmount(r, fare) {
    if (!r) return 0;
    let m = r.type === 'fixed' ? r.value : fare * r.value / 100;
    if (r.type === 'percent') { if (r.minAmount != null) m = Math.max(m, r.minAmount); if (r.maxAmount != null) m = Math.min(m, r.maxAmount); }
    return Math.round(Math.max(0, m));
  }
  const mkTodayIst = () => new Date(Date.now() + 5.5 * 36e5).toISOString().slice(0, 10);
  const mkValue = r => r.type === 'fixed' ? `${inr(r.value) === '—' ? '₹0' : inr(r.value)}` : `${r.value}%` + (r.minAmount != null || r.maxAmount != null ? `<small>${r.minAmount != null ? 'min ' + inr(r.minAmount) : ''}${r.minAmount != null && r.maxAmount != null ? ' · ' : ''}${r.maxAmount != null ? 'max ' + inr(r.maxAmount) : ''}</small>` : '');
  function mkWhere(r) {
    const bits = [];
    if (r.origin || r.destination) bits.push(`${r.origin || 'Any'} ${r.bothWays ? '⇄' : '→'} ${r.destination || 'Any'}`);
    if (r.market && r.market !== 'any') bits.push(MK_MARKETS[r.market]);
    if (r.airlines?.length) bits.push(r.airlines.join(', '));
    if (r.stops && r.stops !== 'any') bits.push(MK_STOPS[r.stops]);
    return bits.length ? bits.join(' · ') : 'All flights';
  }
  function mkWhen(r) {
    const bits = [];
    if (r.travelFrom || r.travelTo) bits.push(`Flying ${r.travelFrom ? day(r.travelFrom) : 'any time'} – ${r.travelTo ? day(r.travelTo) : 'onwards'}`);
    if (r.saleFrom || r.saleTo) bits.push(`Booked ${r.saleFrom ? day(r.saleFrom) : ''} – ${r.saleTo ? day(r.saleTo) : 'onwards'}`);
    if (r.leadMin != null || r.leadMax != null) bits.push(r.leadMin != null && r.leadMax != null ? `${r.leadMin}–${r.leadMax} days before` : r.leadMin != null ? `${r.leadMin}+ days before` : `Up to ${r.leadMax} days before`);
    if (r.weekdays?.length) bits.push(r.weekdays.map(d => MK_DAYS[d]).join(', '));
    if (r.fareMin != null || r.fareMax != null) bits.push(`Fare ${r.fareMin != null ? inr(r.fareMin) : '₹0'} – ${r.fareMax != null ? inr(r.fareMax) : 'any'}`);
    return bits.length ? bits.join(' · ') : 'Any time';
  }
  let mkRules = [];
  async function mkSave(next, action, target) {
    try {
      await mkRef().set({ rules: next, updatedAt: nowIso(), updatedBy: me() });
      mkRules = next; audit('markup.' + action, target || 'markup', { count: next.length });
      return true;
    } catch (e) { failed(e, 'The markup rules'); return false; }
  }
  function mkEditor(rule) {
    const r = rule || { active: true, type: 'fixed', value: '', market: 'any', stops: 'any', priority: 0, weekdays: [] };
    const v = k => esc(r[k] ?? ''), sel = (id, opts, cur) => `<select id="${id}">${Object.entries(opts).map(([k, t]) => `<option value="${k}" ${k === cur ? 'selected' : ''}>${t}</option>`).join('')}</select>`;
    openDrawer({
      kicker: 'Markup', title: rule ? 'Edit rule' : 'New markup rule', meta: '<span class="muted">Added per traveller to the fare TripJack charges us. Leave a condition empty to match everything.</span>',
      body: `<div class="form" id="mk-form">
        <div class="f full"><label for="mk-name">Rule name</label><input id="mk-name" value="${v('name')}" placeholder="e.g. Kochi–Dubai, December peak"></div>
        <div class="f"><label for="mk-type">Markup type</label>${sel('mk-type', { fixed: 'Fixed amount (₹)', percent: 'Percent of the fare (%)' }, r.type)}</div>
        <div class="f"><label for="mk-value" id="mk-value-l">${r.type === 'percent' ? 'Percent' : 'Amount (₹)'} per traveller</label><input id="mk-value" inputmode="decimal" value="${v('value')}" placeholder="${r.type === 'percent' ? '3' : '500'}"></div>
        <div class="f mk-pct"><label for="mk-min">Lowest markup (₹)</label><input id="mk-min" inputmode="decimal" value="${v('minAmount')}" placeholder="optional"></div>
        <div class="f mk-pct"><label for="mk-max">Highest markup (₹)</label><input id="mk-max" inputmode="decimal" value="${v('maxAmount')}" placeholder="optional"></div>
        <p class="full kicker" style="margin:8px 0 0">Which flights</p>
        <div class="f"><label for="mk-from">From (airport code)</label><input id="mk-from" maxlength="3" value="${v('origin')}" placeholder="Any, e.g. COK"></div>
        <div class="f"><label for="mk-to">To (airport code)</label><input id="mk-to" maxlength="3" value="${v('destination')}" placeholder="Any, e.g. DXB"></div>
        <div class="f full"><label style="display:flex;align-items:center;gap:8px;font-weight:550"><input type="checkbox" id="mk-both" style="width:18px;height:18px;margin:0;flex:none" ${r.bothWays ? 'checked' : ''}> Also the opposite direction (e.g. DXB → COK)</label></div>
        <div class="f"><label for="mk-market">Route type</label>${sel('mk-market', MK_MARKETS, r.market || 'any')}</div>
        <div class="f"><label for="mk-stops">Stops</label>${sel('mk-stops', MK_STOPS, r.stops || 'any')}</div>
        <div class="f full"><label for="mk-air">Airlines (2-letter codes)</label><input id="mk-air" value="${esc((r.airlines || []).join(', '))}" placeholder="Any, e.g. 6E, IX, EK"><p class="hint">The airline operating the first flight.</p></div>
        <p class="full kicker" style="margin:8px 0 0">When</p>
        <div class="f"><label for="mk-tf">Flying from</label><input id="mk-tf" type="date" value="${v('travelFrom')}"></div>
        <div class="f"><label for="mk-tt">Flying until</label><input id="mk-tt" type="date" value="${v('travelTo')}"></div>
        <div class="f"><label for="mk-sf">Booked from</label><input id="mk-sf" type="date" value="${v('saleFrom')}"></div>
        <div class="f"><label for="mk-st">Booked until</label><input id="mk-st" type="date" value="${v('saleTo')}"><p class="hint">For a sale or a limited-time margin.</p></div>
        <div class="f"><label for="mk-lmin">At least … days before departure</label><input id="mk-lmin" inputmode="numeric" value="${v('leadMin')}" placeholder="optional"></div>
        <div class="f"><label for="mk-lmax">At most … days before departure</label><input id="mk-lmax" inputmode="numeric" value="${v('leadMax')}" placeholder="optional"></div>
        <div class="f full"><label>Departure days</label><div class="chips" id="mk-days">${MK_DAYS.map((d, i) => `<button type="button" class="chip" data-day="${i}" aria-pressed="${(r.weekdays || []).includes(i)}">${d}</button>`).join('')}</div><p class="hint">None selected = every day.</p></div>
        <div class="f"><label for="mk-fmin">Only fares from (₹)</label><input id="mk-fmin" inputmode="decimal" value="${v('fareMin')}" placeholder="optional"></div>
        <div class="f"><label for="mk-fmax">Only fares up to (₹)</label><input id="mk-fmax" inputmode="decimal" value="${v('fareMax')}" placeholder="optional"></div>
        <p class="full kicker" style="margin:8px 0 0">If several rules match</p>
        <div class="f"><label for="mk-pri">Priority</label><input id="mk-pri" inputmode="numeric" value="${v('priority')}"><p class="hint">Higher wins. On a tie, the rule with more conditions wins.</p></div>
        <div class="f"><label for="mk-on">Status</label><select id="mk-on"><option value="on" ${r.active !== false ? 'selected' : ''}>Active</option><option value="off" ${r.active === false ? 'selected' : ''}>Paused</option></select></div>
        <div class="f full"><label for="mk-note">Note (team only)</label><input id="mk-note" value="${v('note')}" placeholder="optional"></div>
      </div>
      <div class="note warn" id="mk-err" hidden style="margin-top:12px"></div>
      <div class="actions" style="margin-top:14px"><button type="button" class="btn btn-dark" id="mk-save">${rule ? 'Save changes' : 'Add rule'}</button>${rule ? '<button type="button" class="btn btn-line" id="mk-del">Delete rule</button>' : ''}</div>`
    });
    const body = $('#drawer-body');
    const pct = () => $$('.mk-pct', body).forEach(e => e.hidden = $('#mk-type', body).value !== 'percent');
    pct();
    $('#mk-type', body).addEventListener('change', () => { $('#mk-value-l', body).textContent = ($('#mk-type', body).value === 'percent' ? 'Percent' : 'Amount (₹)') + ' per traveller'; pct(); });
    $$('#mk-days .chip', body).forEach(b => b.addEventListener('click', () => b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') !== 'true')));
    $('#mk-save', body).addEventListener('click', async () => {
      const g = id => $(id, body).value.trim();
      const [clean, err] = mkClean({
        id: rule?.id, name: g('#mk-name'), type: g('#mk-type'), value: g('#mk-value'), minAmount: g('#mk-min'), maxAmount: g('#mk-max'),
        origin: g('#mk-from'), destination: g('#mk-to'), bothWays: $('#mk-both', body).checked, market: g('#mk-market'), stops: g('#mk-stops'), airlines: g('#mk-air'),
        travelFrom: g('#mk-tf'), travelTo: g('#mk-tt'), saleFrom: g('#mk-sf'), saleTo: g('#mk-st'), leadMin: g('#mk-lmin'), leadMax: g('#mk-lmax'),
        weekdays: $$('#mk-days .chip[aria-pressed=true]', body).map(b => Number(b.dataset.day)), fareMin: g('#mk-fmin'), fareMax: g('#mk-fmax'),
        priority: g('#mk-pri'), active: g('#mk-on') === 'on', note: g('#mk-note')
      });
      const box = $('#mk-err', body);
      if (!clean) { box.textContent = err; box.hidden = false; return; }
      const next = rule ? mkRules.map(x => x.id === rule.id ? clean : x) : mkRules.concat([clean]);
      if (await mkSave(next, rule ? 'update' : 'add', clean.id)) { closeDrawer(true); toast(rule ? 'Rule saved. Prices update within a minute.' : 'Rule added. Prices update within a minute.'); VIEWS.markup.render(); }
    });
    $('#mk-del', body)?.addEventListener('click', async () => {
      const b = $('#mk-del', body);
      if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Tap again to delete'; return; }
      if (await mkSave(mkRules.filter(x => x.id !== rule.id), 'delete', rule.id)) { closeDrawer(true); toast('Rule deleted.'); VIEWS.markup.render(); }
    });
  }
  VIEWS.markup = {
    async render() {
      const head = pageHead('Trips', 'Markup', 'Flyvo’s margin on top of the TripJack fare. Customers see the fare with markup included; changes reach the site within a minute.',
        FV().isSuper ? `<button type="button" class="btn btn-dark btn-sm" id="mk-new">${ICON.plus}New rule</button>` : '');
      main().innerHTML = head + '<div class="loading">Loading…</div>';
      let err = '';
      try { const d = await mkRef().get(); mkRules = arr(d.exists ? d.data().rules : []); } catch (e) { err = e.code || 'error'; }
      if (current !== 'markup') return;
      if (err) { main().innerHTML = head + denied(err); return; }
      const sup = FV().isSuper;
      const sorted = mkRules.slice().sort((a, b) => ((b.active !== false) - (a.active !== false)) || (b.priority - a.priority) || (mkSpecific(b) - mkSpecific(a)));
      main().innerHTML = head + `
        <section class="card" style="margin-bottom:18px">${sorted.length ? `<div class="table-wrap"><table class="tbl"><thead><tr><th>Rule</th><th>Flights</th><th class="hide-sm">When</th><th class="num">Markup</th><th>Status</th></tr></thead><tbody>${sorted.map(r => `<tr tabindex="0" data-mk="${esc(r.id)}"><td><span class="strong">${esc(r.name)}</span><small>Priority ${esc(r.priority || 0)}${r.note ? ' · ' + esc(r.note) : ''}</small></td><td>${esc(mkWhere(r))}</td><td class="hide-sm">${esc(mkWhen(r))}</td><td class="num">${mkValue(r)}</td><td><span class="pill ${r.active !== false ? 'ok' : 'wait'}">${r.active !== false ? 'Active' : 'Paused'}</span></td></tr>`).join('')}</tbody></table></div>`
          : empty('No markup yet', 'Customers currently pay exactly the TripJack fare. Add a rule to set Flyvo’s margin.')}</section>
        <section class="card pad" style="margin-bottom:18px;max-width:760px"><h3 style="margin:0 0 4px">Try a fare</h3><p class="muted" style="margin:0 0 12px">See which rule applies and what the customer pays per traveller.</p>
          <div class="form">
            <div class="f"><label for="mt-from">From</label><input id="mt-from" maxlength="3" value="COK"></div>
            <div class="f"><label for="mt-to">To</label><input id="mt-to" maxlength="3" value="DXB"></div>
            <div class="f"><label for="mt-date">Departure date</label><input id="mt-date" type="date" value="${new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10)}"></div>
            <div class="f"><label for="mt-air">Airline code</label><input id="mt-air" maxlength="3" value="IX"></div>
            <div class="f"><label for="mt-stops">Stops</label><select id="mt-stops"><option value="0">Non-stop</option><option value="1">1 or more</option></select></div>
            <div class="f"><label for="mt-fare">TripJack fare per traveller (₹)</label><input id="mt-fare" inputmode="decimal" value="12000"></div>
          </div>
          <div class="note info" id="mt-out" style="margin-top:12px"></div></section>
        <section class="note info" style="max-width:760px">Markup is added per traveller to every price customers see: search results, the date row and the fare check. The booking engine still books at TripJack’s price, so the customer’s payment minus the TripJack price is Flyvo’s margin. ${sup ? '' : 'Only a super admin can change the rules.'}</section>`;
      $('#mk-new')?.addEventListener('click', () => mkEditor(null));
      $$('[data-mk]').forEach(row => row.addEventListener('click', () => { if (!sup) return toast('Only a super admin can change markup rules.', true); mkEditor(mkRules.find(x => x.id === row.dataset.mk)); }));
      const live = mkRules.map(r => mkClean(r)[0] ? { ...mkClean(r)[0], id: r.id, updatedAt: r.updatedAt } : null).filter(Boolean);
      const tryIt = () => {
        const c = id => $(id).value.trim().toUpperCase(), fare = num($('#mt-fare').value);
        const x = { origin: c('#mt-from'), destination: c('#mt-to'), date: $('#mt-date').value, today: mkTodayIst(), airline: c('#mt-air'), stops: Number($('#mt-stops').value), fare };
        const out = $('#mt-out');
        if (!/^[A-Z]{3}$/.test(x.origin) || !/^[A-Z]{3}$/.test(x.destination) || !mkDay(x.date) || !fare) { out.textContent = 'Fill in the route, date and fare.'; return; }
        const r = mkPick(live, x), add = mkAmount(r, fare);
        out.innerHTML = r ? `<b>${esc(r.name)}</b> applies: +${inr(add) === '—' ? '₹0' : inr(add)}. The customer sees <b>${inr(fare + add)}</b> per traveller.` : `No rule applies. The customer sees <b>${inr(fare)}</b> per traveller (no markup).`;
      };
      ['#mt-from', '#mt-to', '#mt-date', '#mt-air', '#mt-stops', '#mt-fare'].forEach(id => $(id).addEventListener('input', tryIt));
      tryIt();
    }
  };

  /* ================= GROUP FARES =================
     Group fares the team gets from agencies for a route and dates. Customers see a "group fare available" card
     on the flight results when their search matches (js/fv-group-fares.js), and ask about it on WhatsApp.
     Nothing here takes a payment.
       group_fares/{id}           what customers see (anyone can read the active ones)
       group_fares_internal/{id}  agency, cost and notes (admins only) */
  const gfRef = () => db().collection('group_fares'), gfInRef = () => db().collection('group_fares_internal');
  let gfList = [], gfIn = {};
  const gfToday = () => new Date(Date.now() + 5.5 * 36e5).toISOString().slice(0, 10);
  const gfDay = iso => { const d = new Date(iso + 'T12:00:00'); return isNaN(d) ? iso : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }); };
  const gfDates = g => g.dateFrom === g.dateTo ? gfDay(g.dateFrom) : `${gfDay(g.dateFrom)} – ${gfDay(g.dateTo)}`;
  function gfState(g) {
    const t = gfToday();
    if (!g.active) return { text: 'Paused', cls: 'wait' };
    if (g.dateTo < t || (g.showUntil && g.showUntil < t)) return { text: 'Ended', cls: 'wait' };
    if (!(g.seats > 0)) return { text: 'Sold out', cls: 'bad' };
    return { text: 'Live', cls: 'ok' };
  }
  function gfClean(r) {
    const c = v => String(v || '').trim().toUpperCase(), txt = (v, n) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, n);
    const o = { origin: c(r.origin), destination: c(r.destination) };
    if (!/^[A-Z]{3}$/.test(o.origin)) return [null, 'From must be a 3-letter airport code, e.g. DEL'];
    if (!/^[A-Z]{3}$/.test(o.destination)) return [null, 'To must be a 3-letter airport code, e.g. DXB'];
    if (o.origin === o.destination) return [null, 'From and To are the same airport'];
    o.route = `${o.origin}-${o.destination}`;
    o.dateFrom = mkDay(r.dateFrom); o.dateTo = mkDay(r.dateTo) || o.dateFrom;
    if (!o.dateFrom) return [null, 'Add the travel date (or the first date of the range)'];
    if (o.dateTo < o.dateFrom) return [null, 'The last travel date is before the first'];
    o.airline = txt(r.airline, 60);
    if (!o.airline) return [null, 'Add the airline'];
    o.flightNumbers = txt(r.flightNumbers, 80);
    o.departTime = txt(r.departTime, 40);
    const price = num(r.price);
    if (!(price > 0) || price > 10000000 || String(r.price).trim() === '') return [null, 'Add the price per person in ₹'];
    o.pricePerPerson = Math.round(price);
    const seats = String(r.seats).trim() === '' ? NaN : Number(r.seats);
    if (!Number.isInteger(seats) || seats < 0 || seats > 999) return [null, 'Seats must be a whole number (0 hides it as sold out)'];
    o.seats = seats;
    o.baggage = txt(r.baggage, 80);
    o.customerNote = txt(r.customerNote, 200);
    o.showUntil = mkDay(r.showUntil) || null;
    o.active = !!r.active;
    o.updatedAt = nowIso(); o.updatedBy = me();
    const inside = { agency: txt(r.agency, 80), cost: r.cost === '' ? null : Math.round(num(r.cost)) || null, note: txt(r.note, 300), updatedAt: o.updatedAt, updatedBy: o.updatedBy };
    return [o, '', inside];
  }
  VIEWS.groupfares = {
    async render() {
      const head = pageHead('Trips', 'Group fares', 'Fares the team gets from agencies for a route and dates. When a customer searches that route for a date in range, the flight results show “Group fare available” and they can ask about it on WhatsApp.',
        `<button type="button" class="btn btn-dark btn-sm" id="gf-new">${ICON.plus}New group fare</button>`);
      main().innerHTML = head + '<div class="loading">Loading…</div>';
      let err = '';
      try {
        const [a, b] = await Promise.all([gfRef().get(), gfInRef().get()]);
        gfList = a.docs.map(d => ({ id: d.id, ...d.data() }));
        gfIn = {}; b.docs.forEach(d => { gfIn[d.id] = d.data(); });
      } catch (e) { err = e.code || 'error'; }
      if (current !== 'groupfares') return;
      if (err) { main().innerHTML = head + denied(err); return; }
      const order = { Live: 0, 'Sold out': 1, Paused: 2, Ended: 3 };
      const rows = gfList.slice().sort((x, y) => (order[gfState(x).text] - order[gfState(y).text]) || String(x.dateFrom).localeCompare(String(y.dateFrom)));
      main().innerHTML = head + `
        <section class="card" style="margin-bottom:18px">${rows.length ? `<div class="table-wrap"><table class="tbl"><thead><tr><th>Route</th><th>Travel dates</th><th class="hide-sm">Airline</th><th class="num">Per person</th><th class="num">Seats</th><th>Status</th></tr></thead><tbody>${rows.map(g => { const s = gfState(g), inn = gfIn[g.id] || {};
          return `<tr tabindex="0" data-gf="${esc(g.id)}"><td><span class="strong">${esc(g.origin)} → ${esc(g.destination)}</span><small>${esc(inn.agency || '')}</small></td><td>${esc(gfDates(g))}${g.departTime ? `<small>${esc(g.departTime)}</small>` : ''}</td><td class="hide-sm">${esc(g.airline)}${g.flightNumbers ? `<small>${esc(g.flightNumbers)}</small>` : ''}</td><td class="num">${inr(g.pricePerPerson)}${inn.cost ? `<small>cost ${inr(inn.cost)}</small>` : ''}</td><td class="num">${esc(g.seats)}</td><td><span class="pill ${s.cls}">${s.text}</span></td></tr>`; }).join('')}</tbody></table></div>`
          : empty('No group fares yet', 'Add one when an agency gives you a group fare. It shows to customers searching that route and date.')}</section>
        <section class="note info" style="max-width:760px">The price you enter is exactly what customers see per person (no markup is added). Agency, cost and notes are for the team only and never reach the website. Customers ask about a group fare on WhatsApp; nothing is charged online.</section>`;
      $('#gf-new')?.addEventListener('click', () => gfEditor(null));
      $$('[data-gf]').forEach(row => { const go = () => gfEditor(gfList.find(x => x.id === row.dataset.gf)); row.addEventListener('click', go); row.addEventListener('keydown', e => { if (e.key === 'Enter') go(); }); });
    }
  };
  function gfEditor(g) {
    const r = g ? { ...g, ...(gfIn[g.id] || {}), note: (gfIn[g.id] || {}).note || '' } : { active: true, seats: '' };
    const v = k => esc(r[k] ?? '');
    openDrawer({
      kicker: 'Group fares', title: g ? `${esc(g.origin)} → ${esc(g.destination)}` : 'New group fare', meta: '<span class="muted">Shown on the flight results for this route when the searched date is in range.</span>',
      body: `<div class="form" id="gf-form">
        <p class="full kicker" style="margin:0">Route and dates</p>
        <div class="f"><label for="gf-from">From (airport code)</label><input id="gf-from" maxlength="3" value="${v('origin')}" placeholder="e.g. DEL"></div>
        <div class="f"><label for="gf-to">To (airport code)</label><input id="gf-to" maxlength="3" value="${v('destination')}" placeholder="e.g. DXB"></div>
        <div class="f"><label for="gf-df">Travel date (or first date)</label><input id="gf-df" type="date" value="${v('dateFrom')}"></div>
        <div class="f"><label for="gf-dt">Last travel date</label><input id="gf-dt" type="date" value="${g && g.dateTo !== g.dateFrom ? v('dateTo') : ''}"><p class="hint">Leave empty for a single date.</p></div>
        <p class="full kicker" style="margin:8px 0 0">The flight</p>
        <div class="f"><label for="gf-air">Airline</label><input id="gf-air" value="${v('airline')}" placeholder="e.g. IndiGo"></div>
        <div class="f"><label for="gf-fn">Flight number(s)</label><input id="gf-fn" value="${v('flightNumbers')}" placeholder="optional, e.g. 6E 1463"></div>
        <div class="f"><label for="gf-time">Timing</label><input id="gf-time" value="${v('departTime')}" placeholder="optional, e.g. 06:10 → 08:25"></div>
        <div class="f"><label for="gf-bag">Baggage</label><input id="gf-bag" value="${v('baggage')}" placeholder="optional, e.g. 30 kg + 7 kg cabin"></div>
        <p class="full kicker" style="margin:8px 0 0">Price and seats</p>
        <div class="f"><label for="gf-price">Price per person the customer pays (₹)</label><input id="gf-price" inputmode="numeric" value="${v('pricePerPerson')}" placeholder="e.g. 14500"></div>
        <div class="f"><label for="gf-seats">Seats available</label><input id="gf-seats" inputmode="numeric" value="${v('seats')}" placeholder="e.g. 20"><p class="hint">Set to 0 when sold out; it stops showing.</p></div>
        <div class="f full"><label for="gf-cnote">Note for customers</label><input id="gf-cnote" value="${v('customerNote')}" placeholder="optional, e.g. Non-refundable. Names needed 10 days before travel."></div>
        <div class="f"><label for="gf-until">Show until</label><input id="gf-until" type="date" value="${v('showUntil')}"><p class="hint">Optional. It also stops showing after the last travel date.</p></div>
        <div class="f"><label for="gf-on">Status</label><select id="gf-on"><option value="on" ${r.active !== false ? 'selected' : ''}>Live</option><option value="off" ${r.active === false ? 'selected' : ''}>Paused</option></select></div>
        <p class="full kicker" style="margin:8px 0 0">Team only (never shown on the website)</p>
        <div class="f"><label for="gf-agency">Agency</label><input id="gf-agency" value="${v('agency')}" placeholder="Who gave us this fare"></div>
        <div class="f"><label for="gf-cost">Our cost per seat (₹)</label><input id="gf-cost" inputmode="numeric" value="${v('cost')}" placeholder="optional"></div>
        <div class="f full"><label for="gf-note">Note</label><input id="gf-note" value="${v('note')}" placeholder="optional, e.g. hold expires 5 Dec"></div>
      </div>
      <div class="note warn" id="gf-err" hidden style="margin-top:12px"></div>
      <div class="actions" style="margin-top:14px"><button type="button" class="btn btn-dark" id="gf-save">${g ? 'Save changes' : 'Add group fare'}</button>${g ? '<button type="button" class="btn btn-line" id="gf-del">Delete</button>' : ''}</div>`
    });
    const body = $('#drawer-body'), box = $('#gf-err', body);
    $('#gf-save', body).addEventListener('click', async () => {
      const f = id => $(id, body).value.trim();
      const [clean, err, inside] = gfClean({ origin: f('#gf-from'), destination: f('#gf-to'), dateFrom: f('#gf-df'), dateTo: f('#gf-dt'), airline: f('#gf-air'), flightNumbers: f('#gf-fn'),
        departTime: f('#gf-time'), baggage: f('#gf-bag'), price: f('#gf-price'), seats: f('#gf-seats'), customerNote: f('#gf-cnote'), showUntil: f('#gf-until'), active: f('#gf-on') === 'on',
        agency: f('#gf-agency'), cost: f('#gf-cost'), note: f('#gf-note') });
      if (!clean) { box.textContent = err; box.hidden = false; return; }
      if (inside.cost && inside.cost > clean.pricePerPerson) { const b = $('#gf-save', body); if (b.dataset.sure !== '1') { b.dataset.sure = '1'; box.textContent = `Heads up: the customer price (${inr(clean.pricePerPerson)}) is below our cost (${inr(inside.cost)}). Tap save again if that’s intended.`; box.hidden = false; return; } }
      const btn = $('#gf-save', body); btn.disabled = true;
      try {
        const ref = g ? gfRef().doc(g.id) : gfRef().doc();
        if (!g) { clean.createdAt = clean.updatedAt; clean.createdBy = clean.updatedBy; }
        await ref.set(clean, { merge: !!g });
        await gfInRef().doc(ref.id).set(inside, { merge: true });
        audit(g ? 'group_fare.update' : 'group_fare.add', ref.id, { route: clean.route, dateFrom: clean.dateFrom, dateTo: clean.dateTo, price: clean.pricePerPerson, seats: clean.seats, active: clean.active });
        closeDrawer(true); toast(g ? 'Group fare saved.' : 'Group fare added. It shows on matching searches straight away.'); VIEWS.groupfares.render();
      } catch (e) { btn.disabled = false; failed(e, 'The group fare'); }
    });
    $('#gf-del', body)?.addEventListener('click', async () => {
      const b = $('#gf-del', body);
      if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Tap again to delete'; return; }
      try { await gfRef().doc(g.id).delete(); await gfInRef().doc(g.id).delete().catch(() => {}); audit('group_fare.delete', g.id, { route: g.route }); closeDrawer(true); toast('Group fare deleted.'); VIEWS.groupfares.render(); }
      catch (e) { failed(e, 'Deleting the group fare'); }
    });
  }

  /* ================= FARE RULES =================
     Flyvo's own fare rules on top of (or instead of) TripJack's: system_settings/fare_policies {rules:[...]} (admins only).
     The fare service (functions_py/policy.py) applies them to "Good to know before you pay". Same checks as policy.py. */
  const FP_KINDS = [['CANCELLATION', 'Cancellation'], ['DATECHANGE', 'Date change'], ['NO_SHOW', 'If you miss the flight'], ['SEAT_CHARGEABLE', 'Seats']];
  const FP_MODES = { keep: 'Keep TripJack’s', add: 'Add ours to TripJack’s', replace: 'Replace with ours', hide: 'Hide' };
  const FP_SHORT = { add: 'Added', replace: 'Replaced', hide: 'Hidden' };
  const fpRef = () => db().collection('system_settings').doc('fare_policies');
  const fpFlight = v => String(v || '').toUpperCase().replace(/[\s-]/g, '');
  const fpText = (v, n = 400) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, n);
  const fpLines = txt => String(txt || '').split('\n').map(l => l.trim()).filter(Boolean).slice(0, 12);
  const fpItems = txt => fpLines(txt).map(l => { const i = l.indexOf('|'); return i > 0 ? { when: fpText(l.slice(0, i), 80) || null, text: fpText(l.slice(i + 1)) } : { when: null, text: fpText(l) }; }).filter(i => i.text);
  const fpItemsText = items => arr(items).map(i => (i.when ? i.when + ' | ' : '') + i.text).join('\n');
  function fpClean(r) {
    const c = v => String(v || '').trim().toUpperCase();
    const o = { id: r.id || mkId().replace('mk_', 'fp_'), name: fpText(r.name, 80) || 'Fare rule', active: r.active !== false, priority: parseInt(r.priority, 10) || 0, note: fpText(r.note, 200) };
    for (const k of ['origin', 'destination']) { o[k] = c(r[k]); if (o[k] && !/^[A-Z]{3}$/.test(o[k])) return [null, `${k === 'origin' ? 'From' : 'To'} must be a 3-letter airport code`]; }
    o.bothWays = !!r.bothWays;
    o.flightNumbers = [...new Set(String(r.flightNumbers || '').split(/[,;\n]+/).map(fpFlight).filter(Boolean))].sort();
    const bad = o.flightNumbers.find(x => !/^(?=[A-Z0-9]?[A-Z])[A-Z0-9]{2}\d{1,5}$/.test(x));
    if (bad) return [null, `Flight number ${bad} doesn’t look right (e.g. IX 435)`];
    o.airlines = [...new Set(String(r.airlines || '').split(/[\s,]+/).map(c).filter(a => a.length >= 2 && a.length <= 3))].sort();
    o.travelFrom = mkDay(r.travelFrom); o.travelTo = mkDay(r.travelTo);
    if (o.travelFrom && o.travelTo && o.travelFrom > o.travelTo) return [null, 'Travel dates: the start is after the end'];
    o.sections = {};
    for (const [k, t] of FP_KINDS) {
      const s = r.sections[k], mode = FP_MODES[s.mode] ? s.mode : 'keep', items = (mode === 'add' || mode === 'replace') ? fpItems(s.text) : [];
      if ((mode === 'add' || mode === 'replace') && !items.length) return [null, `${t}: write Flyvo’s rule, or choose keep / hide`];
      o.sections[k] = { mode, items };
    }
    const nm = FP_MODES[r.notes.mode] ? r.notes.mode : 'keep', ni = (nm === 'add' || nm === 'replace') ? fpLines(r.notes.text).map(l => fpText(l)) : [];
    if ((nm === 'add' || nm === 'replace') && !ni.length) return [null, 'Other notes: write Flyvo’s note, or choose keep / hide'];
    o.notes = { mode: nm, items: ni };
    if (Object.values(o.sections).every(s => s.mode === 'keep') && nm === 'keep') return [null, 'This rule changes nothing: choose add, replace or hide for at least one section'];
    o.updatedAt = nowIso(); o.updatedBy = me();
    return [o, ''];
  }
  const fpSpecific = r => ['origin', 'destination', 'travelFrom', 'travelTo'].filter(k => r[k]).length + (arr(r.flightNumbers).length ? 2 : 0) + (arr(r.airlines).length ? 1 : 0);
  function fpWhere(r) {
    const b = [];
    if (r.origin || r.destination) b.push(`${r.origin || 'Any'} ${r.bothWays ? '⇄' : '→'} ${r.destination || 'Any'}`);
    if (arr(r.flightNumbers).length) b.push(r.flightNumbers.map(x => x.replace(/^([A-Z0-9]{2})/, '$1 ')).join(', '));
    if (arr(r.airlines).length) b.push(r.airlines.join(', '));
    if (r.travelFrom || r.travelTo) b.push(r.travelFrom && r.travelFrom === r.travelTo ? day(r.travelFrom) : `${r.travelFrom ? day(r.travelFrom) : 'Any date'} – ${r.travelTo ? day(r.travelTo) : 'onwards'}`);
    return b.length ? b.join(' · ') : 'All flights';
  }
  function fpChanges(r) {
    const b = FP_KINDS.map(([k, t]) => { const m = r.sections?.[k]?.mode; return FP_SHORT[m] ? `${t}: ${FP_SHORT[m].toLowerCase()}` : ''; }).filter(Boolean);
    if (FP_SHORT[r.notes?.mode]) b.push(`Notes: ${FP_SHORT[r.notes.mode].toLowerCase()}`);
    return b.join(' · ') || '—';
  }
  let fpRules = [];
  async function fpSave(next, action, target) {
    try { await fpRef().set({ rules: next, updatedAt: nowIso(), updatedBy: me() }); fpRules = next; audit('fare_rules.' + action, target || 'fare_policies', { count: next.length }); return true; }
    catch (e) { failed(e, 'The fare rules'); return false; }
  }
  function fpEditor(rule) {
    const r = rule || { active: true, priority: 0, sections: {}, notes: { mode: 'keep', items: [] } };
    const v = k => esc(r[k] ?? '');
    const modeSel = (id, cur) => `<select id="${id}" data-fp-mode>${Object.entries(FP_MODES).map(([k, t]) => `<option value="${k}" ${k === (cur || 'keep') ? 'selected' : ''}>${t}</option>`).join('')}</select>`;
    const section = (k, t) => { const s = r.sections?.[k] || {}; return `<div class="f full fp-sec"><label for="fp-m-${k}">${t}</label>${modeSel('fp-m-' + k, s.mode)}<textarea id="fp-t-${k}" placeholder="One rule per line. Optional time window first, then |&#10;e.g. Up to 24 hours before departure | ₹3,000 per traveller&#10;Within 24 hours of departure | Not refundable">${esc(fpItemsText(s.items))}</textarea></div>`; };
    openDrawer({
      kicker: 'Fare rules', title: rule ? 'Edit fare rule' : 'New fare rule',
      meta: '<span class="muted">Shown to customers in “Good to know before you pay”. TripJack’s own rules still apply to Flyvo’s ticket with TripJack.</span>',
      body: `<div class="form">
        <div class="f full"><label for="fp-name">Rule name</label><input id="fp-name" value="${v('name')}" placeholder="e.g. IX 435 December: Flyvo cancellation"></div>
        <p class="full kicker" style="margin:8px 0 0">Which flights</p>
        <div class="f"><label for="fp-from">From (airport code)</label><input id="fp-from" maxlength="3" value="${v('origin')}" placeholder="Any, e.g. COK"></div>
        <div class="f"><label for="fp-to">To (airport code)</label><input id="fp-to" maxlength="3" value="${v('destination')}" placeholder="Any, e.g. DXB"></div>
        <div class="f full"><label style="display:flex;align-items:center;gap:8px;font-weight:550"><input type="checkbox" id="fp-both" style="width:18px;height:18px;margin:0;flex:none" ${r.bothWays ? 'checked' : ''}> Also the opposite direction (e.g. DXB → COK)</label></div>
        <div class="f"><label for="fp-tf">Flying from</label><input id="fp-tf" type="date" value="${v('travelFrom')}"></div>
        <div class="f"><label for="fp-tt">Flying until</label><input id="fp-tt" type="date" value="${v('travelTo')}"><p class="hint">For one day, pick the same date twice.</p></div>
        <div class="f"><label for="fp-fn">Flight numbers</label><input id="fp-fn" value="${esc(arr(r.flightNumbers).join(', '))}" placeholder="Any, e.g. IX 435, 6E 1403"><p class="hint">Matches if the trip includes any of them.</p></div>
        <div class="f"><label for="fp-air">Airlines (2-letter codes)</label><input id="fp-air" value="${esc(arr(r.airlines).join(', '))}" placeholder="Any, e.g. IX, 6E"></div>
        <p class="full kicker" style="margin:8px 0 0">What customers see</p>
        ${FP_KINDS.map(([k, t]) => section(k, t)).join('')}
        <div class="f full fp-sec"><label for="fp-m-notes">Other notes</label>${modeSel('fp-m-notes', r.notes?.mode)}<textarea id="fp-t-notes" placeholder="One note per line, e.g. Carry a printed copy of your visa.">${esc(arr(r.notes?.items).join('\n'))}</textarea></div>
        <p class="full kicker" style="margin:8px 0 0">If several rules match</p>
        <div class="f"><label for="fp-pri">Priority</label><input id="fp-pri" inputmode="numeric" value="${v('priority')}"><p class="hint">Higher wins. On a tie, the rule with more conditions wins (a flight number counts double).</p></div>
        <div class="f"><label for="fp-on">Status</label><select id="fp-on"><option value="on" ${r.active !== false ? 'selected' : ''}>Active</option><option value="off" ${r.active === false ? 'selected' : ''}>Paused</option></select></div>
        <div class="f full"><label for="fp-note">Note (team only)</label><input id="fp-note" value="${v('note')}" placeholder="optional"></div>
      </div>
      <div class="note warn" id="fp-err" hidden style="margin-top:12px"></div>
      <div class="actions" style="margin-top:14px"><button type="button" class="btn btn-dark" id="fp-save">${rule ? 'Save changes' : 'Add rule'}</button>${rule ? '<button type="button" class="btn btn-line" id="fp-del">Delete rule</button>' : ''}</div>`
    });
    const body = $('#drawer-body');
    const sync = () => $$('.fp-sec', body).forEach(s => { const m = $('[data-fp-mode]', s).value; $('textarea', s).hidden = !(m === 'add' || m === 'replace'); });
    $$('[data-fp-mode]', body).forEach(s => s.addEventListener('change', sync)); sync();
    $('#fp-save', body).addEventListener('click', async () => {
      const g = id => $(id, body).value.trim(), sections = {};
      FP_KINDS.forEach(([k]) => sections[k] = { mode: g('#fp-m-' + k), text: $('#fp-t-' + k, body).value });
      const [clean, err] = fpClean({ id: rule?.id, name: g('#fp-name'), origin: g('#fp-from'), destination: g('#fp-to'), bothWays: $('#fp-both', body).checked,
        travelFrom: g('#fp-tf'), travelTo: g('#fp-tt'), flightNumbers: g('#fp-fn'), airlines: g('#fp-air'), sections,
        notes: { mode: g('#fp-m-notes'), text: $('#fp-t-notes', body).value }, priority: g('#fp-pri'), active: g('#fp-on') === 'on', note: g('#fp-note') });
      const box = $('#fp-err', body);
      if (!clean) { box.textContent = err; box.hidden = false; return; }
      const next = rule ? fpRules.map(x => x.id === rule.id ? clean : x) : fpRules.concat([clean]);
      if (await fpSave(next, rule ? 'update' : 'add', clean.id)) { closeDrawer(true); toast('Saved. Customers see it within a minute.'); VIEWS.farerules.render(); }
    });
    $('#fp-del', body)?.addEventListener('click', async () => {
      const b = $('#fp-del', body);
      if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Tap again to delete'; return; }
      if (await fpSave(fpRules.filter(x => x.id !== rule.id), 'delete', rule.id)) { closeDrawer(true); toast('Rule deleted.'); VIEWS.farerules.render(); }
    });
  }
  VIEWS.farerules = {
    async render() {
      const head = pageHead('Trips', 'Fare rules', 'Add Flyvo’s own cancellation, change and other rules to what TripJack sends, or replace or hide TripJack’s, for a route, dates or a flight.',
        FV().isSuper ? `<button type="button" class="btn btn-dark btn-sm" id="fp-new">${ICON.plus}New rule</button>` : '');
      main().innerHTML = head + '<div class="loading">Loading…</div>';
      let err = '';
      try { const d = await fpRef().get(); fpRules = arr(d.exists ? d.data().rules : []); } catch (e) { err = e.code || 'error'; }
      if (current !== 'farerules') return;
      if (err) { main().innerHTML = head + denied(err); return; }
      const sup = FV().isSuper;
      const sorted = fpRules.slice().sort((a, b) => ((b.active !== false) - (a.active !== false)) || ((b.priority || 0) - (a.priority || 0)) || (fpSpecific(b) - fpSpecific(a)));
      main().innerHTML = head + `
        <section class="card" style="margin-bottom:18px">${sorted.length ? `<div class="table-wrap"><table class="tbl"><thead><tr><th>Rule</th><th>Flights</th><th>Changes</th><th>Status</th></tr></thead><tbody>${sorted.map(r => `<tr tabindex="0" data-fp="${esc(r.id)}"><td><span class="strong">${esc(r.name)}</span><small>Priority ${esc(r.priority || 0)}${r.note ? ' · ' + esc(r.note) : ''}</small></td><td>${esc(fpWhere(r))}</td><td>${esc(fpChanges(r))}</td><td><span class="pill ${r.active !== false ? 'ok' : 'wait'}">${r.active !== false ? 'Active' : 'Paused'}</span></td></tr>`).join('')}</tbody></table></div>`
          : empty('No Flyvo rules yet', 'Customers currently see TripJack’s fare rules as they come.')}</section>
        <section class="note warn" style="max-width:760px;margin-bottom:12px">TripJack’s own rules still decide what TripJack refunds or charges Flyvo. If Flyvo promises a customer more (for example a bigger refund), Flyvo pays the difference.</section>
        <section class="note info" style="max-width:760px">Each booking saves the exact rules the customer was shown before paying. ${sup ? '' : 'Only a super admin can change fare rules.'}</section>`;
      $('#fp-new')?.addEventListener('click', () => fpEditor(null));
      $$('[data-fp]').forEach(row => row.addEventListener('click', () => { if (!sup) return toast('Only a super admin can change fare rules.', true); fpEditor(fpRules.find(x => x.id === row.dataset.fp)); }));
    }
  };

  /* ================= VISA LIST ================= */
  let vQuery = '';
  const VISA_FIELDS = [['country', 'Country'], ['countryCode', 'Country code'], ['visaType', 'Visa type'], ['entryType', 'Entry'], ['fee', 'Fee'], ['processingTime', 'Processing time'], ['validity', 'Validity'], ['purpose', 'Purpose'], ['documents', 'Documents needed', 'area'], ['description', 'Description', 'area'], ['notes', 'Notes', 'area'], ['arrivalCardName', 'Arrival card name'], ['arrivalCardFee', 'Arrival card fee'], ['arrivalCardMaxStay', 'Arrival card max stay']];
  VIEWS.visas = {
    async render(id) {
      main().innerHTML = pageHead('Visas', 'Visa list', 'What customers see on the visa pages. Changes go live straight away.', '') + '<div class="loading">Loading visas…</div>';
      const list = await loadVisas(); if (current !== 'visas') return;
      const q = vQuery.toLowerCase(), rows = list.filter(v => !q || [v.country, v.countryCode, v.visaType].join(' ').toLowerCase().includes(q));
      main().innerHTML = pageHead('Visas', 'Visa list', `${list.length} countries. Changes go live straight away.`, `<button type="button" class="btn btn-dark" id="v-add">${ICON.plus}Add country</button>`) + `
        <div class="toolbar"><div class="search">${ICON.search}<input id="v-q" type="search" placeholder="Search country or visa type" value="${esc(vQuery)}" aria-label="Search visas"></div></div>
        <section class="card">${S.visasError ? `<div class="pad">${denied(S.visasError)}</div>` : rows.length ? `<div class="table-wrap"><table class="tbl"><thead><tr><th>Country</th><th>Visa type</th><th class="num">Fee</th><th class="hide-sm">Processing</th><th>On site</th></tr></thead><tbody>${rows.map(v => `<tr tabindex="0" data-open="${esc(v.id)}"><td><span class="strong">${esc(v.country || '—')}</span><small>${esc(v.countryCode || '')}${v.hasArrivalCard ? ' · arrival card' : ''}</small></td><td>${esc(v.visaType || '—')}</td><td class="num">${esc(v.fee || '—')}</td><td class="hide-sm">${esc(v.processingTime || '—')}</td><td>${v.active === false ? '<span class="pill">Hidden</span>' : '<span class="pill ok">Live</span>'}</td></tr>`).join('')}</tbody></table></div>` : empty('No countries match')}</section>`;
      $('#v-q').addEventListener('input', e => { vQuery = e.target.value; const pos = e.target.selectionStart; this.render(''); setTimeout(() => { const i = $('#v-q'); if (i) { i.focus(); i.setSelectionRange(pos, pos); } }, 0); });
      $('#v-add').addEventListener('click', () => this.edit(null));
      $$('[data-open]').forEach(r => { const go = () => location.hash = `visas/${encodeURIComponent(r.dataset.open)}`; r.addEventListener('click', go); r.addEventListener('keydown', e => { if (e.key === 'Enter') go(); }); });
      if (id) this.edit(list.find(v => v.id === id) || null);
    },
    edit(v) {
      const isNew = !v; v = v || { active: false };
      openDrawer({
        kicker: isNew ? 'New country' : 'Edit visa', title: isNew ? 'Add a country' : v.country || 'Visa',
        meta: isNew ? '<span class="muted">Starts hidden until you switch it live.</span>' : `${v.active === false ? '<span class="pill">Hidden</span>' : '<span class="pill ok">Live on site</span>'}`,
        onClose: () => { if (location.hash.startsWith('#visas/')) history.replaceState(null, '', '#visas'); },
        body: `<div class="sec"><div class="form">${VISA_FIELDS.map(([k, label, kind]) => `<div class="f ${kind ? 'full' : ''}"><label for="vf-${k}">${label}</label>${kind ? `<textarea id="vf-${k}">${esc(v[k] || '')}</textarea>` : `<input id="vf-${k}" value="${esc(v[k] || '')}">`}</div>`).join('')}
          <label class="check full"><input type="checkbox" id="vf-active" ${v.active !== false ? 'checked' : ''}>Live on the site</label>
          <label class="check full"><input type="checkbox" id="vf-featured" ${v.featured ? 'checked' : ''}>Featured</label>
          <label class="check full"><input type="checkbox" id="vf-hasArrivalCard" ${v.hasArrivalCard ? 'checked' : ''}>Offers an arrival card</label></div>
          ${arr(v.validityPricing).length ? `<p class="muted" style="margin:12px 0 0">Price options: ${arr(v.validityPricing).map(p => esc(`${p.entry || ''} ${p.validity || ''} ${p.fee || ''}`.trim())).join(' · ')}</p>` : ''}
          <div class="actions" style="margin-top:14px"><button type="button" class="btn btn-dark" id="vf-save">${isNew ? 'Add country' : 'Save changes'}</button></div></div>`
      });
      const body = $('#drawer-body');
      $('#vf-save', body).addEventListener('click', async () => {
        const data = {};
        VISA_FIELDS.forEach(([k]) => { const val = $(`#vf-${k}`, body).value.trim(); if (isNew ? val : val !== String(v[k] || '')) data[k] = val; });
        ['active', 'featured', 'hasArrivalCard'].forEach(k => { const val = $(`#vf-${k}`, body).checked; if (isNew || val !== (k === 'active' ? v.active !== false : !!v[k])) data[k] = val; });
        if (isNew && !data.country) return toast('Enter the country name.', true);
        if (/refund/i.test(Object.values(data).join(' '))) return toast('Flyvo doesn’t promise refunds. Please remove the refund wording.', true);
        if (!Object.keys(data).length) return toast('Nothing changed.');
        try {
          if (isNew) { const r = await db().collection('visas').add({ ...data, createdAt: nowIso() }); audit('visa.create', r.id, { country: data.country }); }
          else { await db().collection('visas').doc(v.id).update({ ...data, updatedAt: nowIso() }); audit('visa.update', v.id, { country: v.country, fields: Object.keys(data) }); }
          try { localStorage.removeItem('fv_visas_v1'); } catch (e) {}   // public pages in this browser show the change at once (22 Nov 2026)
          S.visas = null; toast(isNew ? 'Country added (hidden until you switch it live).' : 'Saved.'); closeDrawer(true); history.replaceState(null, '', '#visas'); this.render('');
        } catch (e) { failed(e, 'The visa'); }
      });
    }
  };

  /* ================= ARRIVAL CARDS ================= */
  let aFilter = 'open';
  const A_STATUSES = ['Pending', 'In Review', 'Approved', 'Rejected'];
  VIEWS.arrival = {
    render(id, keepDrawer) {
      const rows = S.arrival.filter(a => aFilter === 'all' || (aFilter === 'open' ? aWaiting(a) : !aWaiting(a)));
      const lastMsg = a => arr(a.messages).slice().sort((x, y) => String(y.at).localeCompare(String(x.at)))[0];
      main().innerHTML = pageHead('Visas', 'Arrival cards', 'Every application with full traveller details. Message the traveller by email or WhatsApp. Each message is logged.') + `
        <div class="toolbar"><div class="chips"><button type="button" class="chip" data-f="open" aria-pressed="${aFilter === 'open'}">To handle<i>${S.arrival.filter(aWaiting).length}</i></button><button type="button" class="chip" data-f="done" aria-pressed="${aFilter === 'done'}">Done<i>${S.arrival.filter(a => !aWaiting(a)).length}</i></button><button type="button" class="chip" data-f="all" aria-pressed="${aFilter === 'all'}">All<i>${S.arrival.length}</i></button></div></div>
        <section class="card">${!S.arrivalReady ? '<div class="loading">Loading…</div>' : S.arrivalError ? `<div class="pad">${denied(S.arrivalError)}</div>` : rows.length ? `<div class="table-wrap"><table class="tbl"><thead><tr><th>Lead traveller</th><th>Country</th><th>Arrives</th><th class="hide-sm">Sent</th><th class="hide-sm">Last message</th><th>Status</th></tr></thead><tbody>${rows.map(a => { const m = lastMsg(a); return `<tr tabindex="0" data-open="${esc(a.id)}"><td><span class="strong">${esc(a.leadTraveler || '—')}</span><small>${arr(a.travelers).length} traveller${arr(a.travelers).length === 1 ? '' : 's'} · ${esc(a.contact?.email || '')}</small></td><td>${esc(a.country || '—')}<small>${esc(a.arrivalCardName || '')}</small></td><td>${day(a.arrivalFlight?.date)}<small>${esc(a.arrivalFlight?.number || '')}</small></td><td class="hide-sm">${when(a.createdAt)}</td><td class="hide-sm">${m ? `${m.channel === 'email' ? 'Email' : 'WhatsApp'}<small>${when(m.at)}</small>` : '<span class="muted">None yet</span>'}</td><td><span class="pill ${aStatus(a).cls}">${esc(aStatus(a).text)}</span></td></tr>`; }).join('')}</tbody></table></div>` : empty(S.arrival.length ? 'Nothing here' : 'No applications yet', S.arrival.length ? 'Try another filter.' : 'Applications from the arrival card form on visa pages appear here.')}</section>`;
      $$('[data-f]').forEach(c => c.addEventListener('click', () => { aFilter = c.dataset.f; this.render(''); }));
      $$('[data-open]').forEach(r => { const go = () => location.hash = `arrival/${encodeURIComponent(r.dataset.open)}`; r.addEventListener('click', go); r.addEventListener('keydown', e => { if (e.key === 'Enter') go(); }); });
      if (id) this.open(id); else if (!keepDrawer) closeDrawer(true);
    },
    open(id) {
      const a = S.arrival.find(x => x.id === id);
      if (!a) { if (S.arrivalReady) toast('That application wasn’t found.', true); return; }
      const ref = db().collection('arrival_cards').doc(a.id), st = aStatus(a), card = a.arrivalCardName || 'arrival card';
      const lead = String(a.leadTraveler || '').trim().split(' ')[0] || 'there';
      const tmpl = {
        'Pending': `Hi ${lead}, this is Flyvo. We’ve received your ${card} application for ${a.country || 'your trip'} and we’re working on it. We’ll message you as soon as it’s ready.`,
        'In Review': `Hi ${lead}, quick update from Flyvo: your ${card} for ${a.country || 'your trip'} is being processed. We’ll send it to you as soon as it’s issued.`,
        'Approved': `Hi ${lead}, good news from Flyvo: your ${card} for ${a.country || 'your trip'} is ready. Please keep it handy on arrival. Have a great trip!`,
        'Rejected': `Hi ${lead}, this is Flyvo about your ${card} for ${a.country || 'your trip'}. We couldn’t complete it with the details provided. Please reply and we’ll help you fix it.`
      }[st.text] || `Hi ${lead}, this is Flyvo about your ${card}.`;
      openDrawer({
        kicker: `${a.country || ''} · ${card}`, title: a.leadTraveler || 'Arrival card',
        meta: `<span class="pill ${st.cls}">${esc(st.text)}</span> <span class="muted">· sent ${when(a.createdAt)}</span>`,
        onClose: () => { if (location.hash.startsWith('#arrival/')) history.replaceState(null, '', '#arrival'); },
        body: `
        <div class="sec"><h3>Status</h3><div class="actions"><select id="ac-status" class="btn btn-line" aria-label="Status">${A_STATUSES.map(x => `<option ${x === st.text ? 'selected' : ''}>${x}</option>`).join('')}</select><button type="button" class="btn btn-dark btn-sm" id="ac-status-save">Update status</button></div></div>
        ${composer('ac', a.contact?.email, a.contact?.phone, `Your ${card} for ${a.country || 'your trip'}`, tmpl)}
        <div class="sec"><h3>Travellers (${arr(a.travelers).length})</h3>${arr(a.travelers).map(t => `<div class="pax"><b>${esc([t.firstName, t.lastName].filter(Boolean).join(' ') || '—')}</b><dl class="kv"><div><dt>Passport</dt><dd class="mono">${esc(t.passportNumber || '—')}</dd></div><div><dt>Expires</dt><dd>${day(t.passportExpiry)}</dd></div><div><dt>Issued at</dt><dd>${esc(t.passportPlace || '—')}</dd></div><div><dt>Date of birth</dt><dd>${day(t.dob)}</dd></div><div><dt>Gender</dt><dd>${esc(t.gender || '—')}</dd></div><div><dt>Marital status</dt><dd>${esc(t.maritalStatus || '—')}</dd></div><div><dt>Occupation</dt><dd>${esc(t.occupation || '—')}</dd></div></dl></div>`).join('') || '<p class="muted">No traveller details.</p>'}</div>
        <div class="sec"><h3>Trip</h3><dl class="kv"><div><dt>Arrival flight</dt><dd>${esc(a.arrivalFlight?.number || '—')} · ${day(a.arrivalFlight?.date)}</dd></div><div><dt>Arrival type</dt><dd>${esc(a.arrivalFlight?.type || '—')}</dd></div><div><dt>Return flight</dt><dd>${esc(a.returnFlight?.number || '—')} · ${day(a.returnFlight?.date)}</dd></div><div><dt>Hotel</dt><dd>${esc(a.hotel?.name || '—')}</dd></div><div><dt>Hotel address</dt><dd>${esc(a.hotel?.location || '—')}</dd></div></dl></div>
        <div class="sec"><h3>Contact</h3><dl class="kv"><div><dt>Email</dt><dd>${esc(a.contact?.email || '—')}</dd></div><div><dt>Phone / WhatsApp</dt><dd>${esc(a.contact?.phone || '—')}</dd></div><div><dt>Account</dt><dd>${a.userId ? 'Signed in' : 'Guest'}</dd></div></dl></div>
        <div class="sec"><h3>History</h3>${timeline(a.createdAt, 'Application received', a.history, a.messages)}</div>`
      });
      const body = $('#drawer-body');
      $('#ac-status-save', body).addEventListener('click', async () => {
        const next = $('#ac-status', body).value; if (next === st.text) return toast('Status unchanged.');
        willRefresh();
        try { await ref.update({ status: next, updatedAt: nowIso(), history: union(histEntry(`Status changed to ${next}`)) }); audit('arrival_card.status', a.id, { status: next, about: `${a.leadTraveler || ''} · ${a.country || ''}` }); toast(`Status set to ${next}. Send the customer a message below.`); }
        catch (e) { failed(e, 'The status'); }
      });
      wireComposer(body, 'ac', a.contact?.email, a.contact?.phone, ref, 'arrival_card', `${a.leadTraveler || ''} · ${a.country || ''}`);
    }
  };

  /* ================= VISA APPLICATIONS ================= */
  let vaFilter = 'open', vaQuery = '';
  VIEWS.visaapps = {
    render(id, keepDrawer) {
      const q = vaQuery.toLowerCase();
      const rows = S.visaapps.filter(a => (vaFilter === 'all' || (vaFilter === 'open' ? vaWaiting(a) : !vaWaiting(a)))
        && (!q || [a.applicantName, a.country, a.ref, a.contact?.email, a.contact?.phone, ...arr(a.travelers).map(t => `${t.firstName} ${t.lastName} ${t.passportNumber}`)].join(' ').toLowerCase().includes(q)));
      main().innerHTML = pageHead('Visas', 'Visa applications', 'Applications sent from the visa pages, with every traveller’s details and passport copy. Change the status, message the customer by email or WhatsApp, and keep private notes for the team.') + `
        <div class="toolbar"><div class="chips"><button type="button" class="chip" data-f="open" aria-pressed="${vaFilter === 'open'}">To handle<i>${S.visaapps.filter(vaWaiting).length}</i></button><button type="button" class="chip" data-f="done" aria-pressed="${vaFilter === 'done'}">Done<i>${S.visaapps.filter(a => !vaWaiting(a)).length}</i></button><button type="button" class="chip" data-f="all" aria-pressed="${vaFilter === 'all'}">All<i>${S.visaapps.length}</i></button></div>
        <div class="search">${ICON.search}<input id="va-q" type="search" placeholder="Search name, country, passport or reference" value="${esc(vaQuery)}" aria-label="Search visa applications"></div></div>
        <section class="card">${!S.visaappsReady ? '<div class="loading">Loading…</div>' : S.visaappsError ? `<div class="pad">${denied(S.visaappsError)}</div>` : rows.length ? `<div class="table-wrap"><table class="tbl"><thead><tr><th>Applicant</th><th>Visa</th><th class="hide-sm">Travel date</th><th class="hide-sm">Sent</th><th>Status</th></tr></thead><tbody>${rows.map(a => `<tr tabindex="0" data-open="${esc(a.id)}"><td><span class="strong">${esc(a.applicantName || '—')}</span><small>${arr(a.travelers).length} traveller${arr(a.travelers).length === 1 ? '' : 's'} · ${esc(a.contact?.email || '')}</small></td><td>${esc(a.country || '—')}<small>${esc([a.visaType, a.purpose].filter(Boolean).join(' · '))}</small></td><td class="hide-sm">${a.travelDate ? day(a.travelDate) : '<span class="muted">Not given</span>'}</td><td class="hide-sm">${when(a.createdAt)}<small>${esc(a.ref || '')}</small></td><td><span class="pill ${vaStatus(a).cls}">${esc(vaStatus(a).text)}</span></td></tr>`).join('')}</tbody></table></div>` : empty(S.visaapps.length ? 'Nothing here' : 'No applications yet', S.visaapps.length ? 'Try another filter or search.' : 'Applications from the “Apply online” form on each visa page appear here.')}</section>`;
      $$('[data-f]').forEach(c => c.addEventListener('click', () => { vaFilter = c.dataset.f; this.render(''); }));
      const qi = $('#va-q'); if (qi) qi.addEventListener('input', e => { vaQuery = e.target.value; const pos = e.target.selectionStart; this.render('', true); setTimeout(() => { const i = $('#va-q'); if (i) { i.focus(); i.setSelectionRange(pos, pos); } }, 0); });
      $$('[data-open]').forEach(r => { const go = () => location.hash = `visaapps/${encodeURIComponent(r.dataset.open)}`; r.addEventListener('click', go); r.addEventListener('keydown', e => { if (e.key === 'Enter') go(); }); });
      if (id) this.open(id); else if (!keepDrawer) closeDrawer(true);
    },
    open(id) {
      const a = S.visaapps.find(x => x.id === id);
      if (!a) { if (S.visaappsReady) toast('That application wasn’t found.', true); return; }
      const ref = db().collection('visa_applications').doc(a.id), st = vaStatus(a), country = a.country || 'your trip';
      const trav = arr(a.travelers), lead = String(a.applicantName || trav[0]?.firstName || '').trim().split(' ')[0] || 'there';
      const refTxt = a.ref ? ` (${a.ref})` : '';
      const tmpl = {
        'Submitted': `Hi ${lead}, this is Flyvo. We’ve received your ${country} visa application${refTxt}. We’ll check your details and passport copy and message you if anything is missing.`,
        'In review': `Hi ${lead}, quick update from Flyvo: we’re checking your ${country} visa application${refTxt}. We’ll be in touch if we need anything else.`,
        'Documents needed': `Hi ${lead}, this is Flyvo about your ${country} visa application${refTxt}. We need one more thing from you: `,
        'Sent to embassy': `Hi ${lead}, update from Flyvo: your ${country} visa application${refTxt} has been submitted. We’ll message you as soon as there’s a decision.`,
        'Approved': `Hi ${lead}, good news from Flyvo: your ${country} visa${refTxt} is approved. We’ll send it to you now.`,
        'Rejected': `Hi ${lead}, this is Flyvo about your ${country} visa application${refTxt}. Unfortunately it wasn’t approved. Please reply and we’ll explain the next steps.`,
        'Cancelled': `Hi ${lead}, this is Flyvo. As requested, we’ve cancelled your ${country} visa application${refTxt}.`
      }[st.text] || `Hi ${lead}, this is Flyvo about your ${country} visa application${refTxt}.`;
      openDrawer({
        kicker: `${country} · ${a.visaType || 'Visa'}`, title: a.applicantName || 'Visa application',
        meta: `<span class="pill ${st.cls}">${esc(st.text)}</span> <span class="muted">· sent ${when(a.createdAt)}${a.ref ? ' · ' + esc(a.ref) : ''}</span>`,
        onClose: () => { if (location.hash.startsWith('#visaapps/')) history.replaceState(null, '', '#visaapps'); },
        body: `
        <div class="sec"><h3>Status</h3><div class="actions"><select id="va-status" class="btn btn-line" aria-label="Status">${VA_STATUSES.map(x => `<option ${x === st.text ? 'selected' : ''}>${x}</option>`).join('')}</select><button type="button" class="btn btn-dark btn-sm" id="va-status-save">Update status</button></div><p class="hint">The customer sees this status in their account.</p></div>
        ${composer('va', a.contact?.email, a.contact?.phone, `Your ${country} visa application`, tmpl)}
        <div class="sec"><h3>Visa</h3><dl class="kv"><div><dt>Country</dt><dd>${esc(a.country || '—')}</dd></div><div><dt>Visa type</dt><dd>${esc(a.visaType || '—')}</dd></div><div><dt>Purpose</dt><dd>${esc(a.purpose || '—')}</dd></div><div><dt>Validity and entry</dt><dd>${esc([a.validity, a.entryType].filter(Boolean).join(' · ') || '—')}</dd></div><div><dt>Fee shown to customer</dt><dd>${esc(a.totalShown || a.feeShown || '—')}</dd></div><div><dt>Planned travel date</dt><dd>${a.travelDate ? day(a.travelDate) : '—'}</dd></div></dl></div>
        <div class="sec"><h3>Travellers (${trav.length})</h3><p class="hint" id="va-ret" style="margin:0 0 8px"></p>${trav.map((t, i) => `<div class="pax"><b>${esc([t.firstName, t.lastName].filter(Boolean).join(' ') || '—')}</b><dl class="kv"><div><dt>Passport number</dt><dd class="mono">${esc(t.passportNumber || '—')}</dd></div><div><dt>Passport expires</dt><dd>${day(t.passportExpiry)}</dd></div><div><dt>Date of birth</dt><dd>${day(t.dob)}</dd></div><div><dt>Gender</dt><dd>${esc(t.gender || '—')}</dd></div><div><dt>Nationality</dt><dd>${esc(t.nationality || '—')}</dd></div></dl>${t.storagePath ? `<div class="actions" style="margin-top:8px"><button type="button" class="btn btn-line btn-sm" data-va-file="${i}">View passport copy</button></div><div data-va-out="${i}"></div>` : t.fileRemoved ? '<p class="muted">Passport copy deleted by the automatic clean-up.</p>' : '<p class="muted">No passport copy attached.</p>'}</div>`).join('') || '<p class="muted">No traveller details.</p>'}</div>
        <div class="sec"><h3>Contact</h3><dl class="kv"><div><dt>Name</dt><dd>${esc(a.contact?.name || a.applicantName || '—')}</dd></div><div><dt>Email</dt><dd>${esc(a.contact?.email || '—')}</dd></div><div><dt>Phone / WhatsApp</dt><dd>${esc(a.contact?.phone || '—')}</dd></div></dl>${a.notes ? `<p class="hint">Customer’s note</p><p style="margin:4px 0 0;white-space:pre-wrap">${esc(a.notes)}</p>` : ''}</div>
        <div class="sec"><h3>Private notes</h3><p class="hint">Only the Flyvo team sees these.</p><div id="va-notes"><p class="muted">Loading…</p></div><div class="f full" style="margin-top:8px"><label for="va-note">Add a note</label><textarea id="va-note" maxlength="1000" placeholder="e.g. Called the customer, waiting for a clearer photo"></textarea></div><div class="actions" style="margin-top:8px"><button type="button" class="btn btn-line btn-sm" id="va-note-save">Save note</button></div></div>
        <div class="sec"><h3>History</h3>${timeline(a.createdAt, 'Application received', a.history, a.messages)}</div>`
      });
      const body = $('#drawer-body'), label = `${a.applicantName || ''} · ${a.country || ''}`;
      retentionCfg().then(cfg => {
        const el = $('#va-ret', body); if (!el) return;
        const d = vaPurgeDate(a, cfg);
        el.textContent = a.docsRemovedAt ? `Passport copies deleted on ${day(a.docsRemovedAt)}.` : !cfg.enabled ? 'Automatic deletion of passport copies is switched off.'
          : d ? `Passport copies will be deleted automatically on ${day(d)}.` : `Passport copies are deleted ${cfg.afterDoneDays} days after the application is Approved, Rejected or Cancelled.`;
      });
      $('#va-status-save', body).addEventListener('click', async () => {
        const next = $('#va-status', body).value; if (next === st.text) return toast('Status unchanged.');
        willRefresh();
        try { await ref.update({ status: next, updatedAt: nowIso(), completedAt: VA_DONE.test(next) ? nowIso() : null, history: union(histEntry(`Status changed to ${next}`)) }); audit('visa_application.status', a.id, { status: next, about: label }); toast(`Status set to ${next}. Send the customer a message below.`); }
        catch (e) { failed(e, 'The status'); }
      });
      $$('[data-va-file]', body).forEach(btn => btn.addEventListener('click', async () => {
        const i = +btn.dataset.vaFile, t = trav[i], out = $(`[data-va-out="${i}"]`, body); btn.disabled = true;
        await showStoredFile(out, t.storagePath, a.userId, { docId: t.docId, category: 'passport', title: `Passport · ${t.firstName || ''} ${t.lastName || ''}`.trim(), fileName: t.fileName, fileType: t.fileType, about: label });
        btn.disabled = false;
      }));
      const notes = ref.collection('internal');
      const loadNotes = async () => {
        const box = $('#va-notes', body); if (!box) return;
        try {
          const list = (await notes.get()).docs.map(d => d.data()).sort((x, y) => String(x.at).localeCompare(String(y.at)));
          box.innerHTML = list.length ? list.map(n => `<div class="list-item"><div><div class="li-t" style="white-space:pre-wrap;font-weight:500">${esc(n.text)}</div><div class="li-s">${esc(n.by || '')} · ${when(n.at)}</div></div></div>`).join('') : '<p class="muted">No notes yet.</p>';
        } catch (e) { box.innerHTML = `<p class="muted">Couldn’t load notes (${esc(e.code || 'error')}).</p>`; }
      };
      loadNotes();
      $('#va-note-save', body).addEventListener('click', async () => {
        const ta = $('#va-note', body), text = ta.value.trim(); if (!text) return toast('Write a note first.', true);
        try { await notes.add({ text: text.slice(0, 1000), by: me(), at: nowIso() }); ta.value = ''; audit('visa_application.note', a.id, { about: label }); toast('Note saved.'); loadNotes(); }
        catch (e) { failed(e, 'The note'); }
      });
      wireComposer(body, 'va', a.contact?.email, a.contact?.phone, ref, 'visa_application', label);
    }
  };

  /* ================= CREDITS ================= */
  const CREDIT_DEFAULTS = { enabled: false, maxCreditPaise: 0, minSavingPaise: 10000, holdDaysAfterTravel: 1, maxAdjustPaise: 500000 };
  VIEWS.credits = {
    async render(id) {
      main().innerHTML = pageHead('Trips', 'Flyvo Credits', '') + '<div class="loading">Loading…</div>';
      let settings = CREDIT_DEFAULTS, wallets = [], credits = [], users = [], err = '';
      try {
        const [st, ws, cs] = await Promise.all([db().collection('wallet_settings').doc('config').get(), db().collection('wallets').get(), db().collection('wallet_credits').get()]);
        settings = st.exists ? { ...CREDIT_DEFAULTS, ...st.data() } : CREDIT_DEFAULTS;
        wallets = ws.docs.map(d => ({ id: d.id, ...d.data() }));
        credits = cs.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        users = await loadUsers();
      } catch (e) { err = e.code || 'error'; }
      if (current !== 'credits') return;
      const sup = FV().isSuper, nameOf = uid => { const u = users.find(x => x.id === uid); return u ? (u.name || u.email) : uid; };
      const tot = wallets.reduce((a, w) => ({ available: a.available + (w.available || 0), pending: a.pending + (w.pending || 0) }), { available: 0, pending: 0 });
      const review = credits.filter(c => c.needsReview);
      $('#c-credits').textContent = review.length || '';
      const on = settings.enabled === true;
      main().innerHTML = pageHead('Trips', 'Flyvo Credits', 'When we book a ticket for less than the customer paid, they get a share back as credits (1 credit = ₹1). Only the server changes balances; every change is in a permanent ledger.', sup ? `<button type="button" class="btn btn-line" id="cr-reconcile">Check all balances</button>` : '') + (err ? denied(err) : `
        <div class="tiles">
          <div class="tile ${on ? '' : 'is-hot'}"><b>${on ? 'On' : 'Off'}</b><span>${on ? `100% of the saving (domestic) · 80% (international) · max ${rs(settings.maxCreditPaise)} per booking` : 'No credits are being issued'}</span></div>
          <div class="tile"><b>${rs(tot.available)}</b><span>Customers can spend (what Flyvo owes)</span></div>
          <div class="tile"><b>${rs(tot.pending)}</b><span>Pending until trips are flown</span></div>
          <div class="tile ${review.length ? 'is-hot' : ''}"><b>${review.length}</b><span>Need a person to review</span></div>
        </div>
        <div class="grid2">
          <section class="card pad"><h2>Settings</h2>${sup ? '' : '<p class="muted" style="margin:-4px 0 12px">Only Super Admins can change these.</p>'}
            <div class="form">
              <label class="check full"><input type="checkbox" id="cs-enabled" ${on ? 'checked' : ''} ${sup ? '' : 'disabled'}>Issue credits on new bookings</label>
              <div class="f"><label>Share of the saving</label><p class="hint" style="margin:6px 0 0">100% on domestic flights, 80% on international ones. Set by the refund policy, so it can't be changed here.</p></div>
              <div class="f"><label for="cs-max">Max credit per booking (₹)</label><input id="cs-max" inputmode="numeric" value="${settings.maxCreditPaise / 100}" ${sup ? '' : 'disabled'}></div>
              <div class="f"><label for="cs-min">Ignore savings under (₹)</label><input id="cs-min" inputmode="numeric" value="${settings.minSavingPaise / 100}" ${sup ? '' : 'disabled'}></div>
              <div class="f"><label for="cs-hold">Usable this many days after the flight</label><input id="cs-hold" inputmode="numeric" value="${settings.holdDaysAfterTravel}" ${sup ? '' : 'disabled'}></div>
              <div class="f full"><label for="cs-adj">Max manual adjustment (₹)</label><input id="cs-adj" inputmode="numeric" value="${settings.maxAdjustPaise / 100}" ${sup ? '' : 'disabled'}><p class="hint">Hard limits on the server: ₹50,000 per booking and ₹25,000 per adjustment, whatever is set here.</p></div>
            </div>${sup ? '<div class="actions" style="margin-top:12px"><button type="button" class="btn btn-dark" id="cs-save">Save settings</button></div>' : ''}
            ${settings.updatedBy ? `<p class="muted" style="margin:10px 0 0">Last changed by ${esc(settings.updatedBy)} · ${when(settings.updatedAt)}</p>` : ''}
          </section>
          <section class="card pad"><h2>Customers with credits</h2>${wallets.length ? wallets.sort((a, b) => (b.available + b.pending) - (a.available + a.pending)).map(w => `<a class="list-item" href="#credits/${encodeURIComponent(w.id)}"><div><div class="li-t">${esc(nameOf(w.id))}</div><div class="li-s">earned ${rs(w.lifetimeEarned || 0)} in total</div></div><div class="li-r"><b>${rs(w.available)}</b><div class="li-s">${rs(w.pending)} pending</div></div></a>`).join('') : empty('No credits yet', 'Customers appear here once a saving is shared with them.')}</section>
        </div>
        <section class="card" style="margin-top:16px"><div class="pad" style="padding-bottom:0"><h2>Credits by booking</h2></div>${credits.length ? `<div class="table-wrap"><table class="tbl"><thead><tr><th>Customer</th><th>Booking</th><th class="num">Paid → booked</th><th class="num">Credit</th><th>Status</th></tr></thead><tbody>${credits.map(c => `<tr tabindex="0" data-booking="${esc(c.bookingId)}"><td><span class="strong">${esc(nameOf(c.uid))}</span></td><td class="mono">${esc(c.bookingId)}</td><td class="num">${rs(c.paidPaise)} → ${rs(c.bookedPaise)}<small>${c.sharePercent || ''}% of ${rs(c.savingPaise)}</small></td><td class="num">${rs(c.amountPaise || c.previousAmountPaise)}</td><td><span class="pill ${c.status === 'available' ? 'ok' : c.status === 'reversed' ? 'bad' : 'wait'}">${esc(c.status)}</span>${c.needsReview ? ' <span class="pill bad">review</span>' : ''}<small>${c.status === 'pending' ? `usable from ${day(c.availableAt)}` : ''}</small></td></tr>`).join('')}</tbody></table></div>` : empty('Nothing yet', '')}</section>`);
      $$('[data-booking]').forEach(r => r.addEventListener('click', () => location.hash = `bookings/${encodeURIComponent(r.dataset.booking)}`));
      $('#cs-save')?.addEventListener('click', async e => {
        const n = id => { const v = $(id).value.trim(); return /^\d+$/.test(v) ? Number(v) : NaN; };
        const data = { enabled: $('#cs-enabled').checked, maxCreditPaise: n('#cs-max') * 100, minSavingPaise: n('#cs-min') * 100, holdDaysAfterTravel: n('#cs-hold'), maxAdjustPaise: n('#cs-adj') * 100 };
        if (Object.values(data).some(v => typeof v === 'number' && !Number.isSafeInteger(v))) return toast('Use whole numbers only.', true);
        if (data.enabled && data.maxCreditPaise < 100) return toast('Set a maximum credit of at least ₹1.', true);
        if (data.enabled && !confirmTwice(e.currentTarget, 'Turn on credits (100% domestic, 80% international)?')) return;
        try { await call('walletSaveSettings', data); toast('Credit settings saved.'); this.render(''); } catch (err) { toast(err.message, true); }
      });
      $('#cr-reconcile')?.addEventListener('click', async e => {
        const btn = e.currentTarget; btn.disabled = true; btn.textContent = 'Checking…';
        try { const r = await call('walletReconcile', {}); toast(r.problems.length ? `${r.problems.length} wallet(s) don’t match their ledger. Check the activity log and contact support.` : `All ${r.checked} balances match their ledgers.`, !!r.problems.length); }
        catch (err) { toast(err.message, true); }
        btn.disabled = false; btn.textContent = 'Check all balances';
      });
      if (id) this.open(id, nameOf(id));
    },
    async open(uid, name) {
      let w = null, lines = [];
      try {
        const [ws, ls] = await Promise.all([db().collection('wallets').doc(uid).get(), db().collection('wallets').doc(uid).collection('ledger').orderBy('at', 'desc').limit(200).get()]);
        w = ws.exists ? ws.data() : { available: 0, pending: 0 }; lines = ls.docs.map(d => d.data());
      } catch (e) { return toast('Couldn’t load that wallet.', true); }
      const label = { credit: 'Credit issued', credit_correction: 'Credit corrected', reversal: 'Credit reversed', release: 'Became available', adjustment: 'Manual adjustment' };
      const sup = FV().isSuper;
      openDrawer({
        kicker: 'Flyvo Credits', title: name || uid, meta: `<span class="muted">Available <b>${rs(w.available)}</b> · pending <b>${rs(w.pending)}</b></span>`,
        onClose: () => { if (location.hash.startsWith('#credits/')) history.replaceState(null, '', '#credits'); },
        body: `${sup ? `<div class="sec"><h3>Manual adjustment</h3><div class="form"><div class="f"><label for="ad-amt">Amount (₹)</label><input id="ad-amt" inputmode="numeric" placeholder="500 or -500"><p class="hint">Use a minus sign to remove credits.</p></div><div class="f"><label for="ad-why">Reason</label><input id="ad-why" placeholder="e.g. Goodwill for a 6-hour delay"></div></div><div class="actions" style="margin-top:10px"><button type="button" class="btn btn-dark btn-sm" id="ad-go">Make adjustment</button></div></div>` : ''}
          <div class="sec"><h3>Ledger</h3>${lines.length ? `<div class="table-wrap"><table class="tbl"><thead><tr><th>When</th><th>What</th><th class="num">Change</th><th class="num">Balance after</th></tr></thead><tbody>${lines.map(l => `<tr style="cursor:default"><td>${when(l.at)}</td><td>${esc(label[l.type] || l.type)}<small>${esc(l.reason || '')}${l.bookingId ? ` · ${esc(l.bookingId)}` : ''}${l.by && l.by !== 'system' ? ` · ${esc(l.by)}` : ''}</small></td><td class="num">${l.deltaAvailable ? `${l.deltaAvailable > 0 ? '+' : ''}${rs(l.deltaAvailable)}` : ''}${l.deltaPending ? `<small>${l.deltaPending > 0 ? '+' : ''}${rs(l.deltaPending)} pending</small>` : ''}</td><td class="num">${rs(l.availableAfter)}<small>${rs(l.pendingAfter)} pending</small></td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">No entries.</p>'}</div>`
      });
      const go = $('#ad-go'); if (!go) return;
      const opId = newOpId(); // one id per open panel, so a double-click can't pay twice
      go.addEventListener('click', async () => {
        const raw = $('#ad-amt').value.trim(), reason = $('#ad-why').value.trim();
        if (!/^-?\d+$/.test(raw) || Number(raw) === 0) return toast('Enter a whole number of rupees, e.g. 500 or -500.', true);
        if (reason.length < 8) return toast('Write a reason (at least 8 characters).', true);
        if (!confirmTwice(go, `${Number(raw) > 0 ? 'Add' : 'Remove'} ₹${Math.abs(Number(raw))}?`)) return;
        go.disabled = true;
        try { const r = await call('walletAdjust', { uid, amountPaise: Number(raw) * 100, reason, opId }); toast(r.duplicate ? 'Already done.' : `Done. Available now ${rs(r.availableAfter)}.`); closeDrawer(true); this.render(uid); }
        catch (err) { toast(err.message, true); go.disabled = false; }
      });
    }
  };
  /** Money actions need a second tap within 4 seconds. */
  function confirmTwice(btn, label) {
    if (btn.dataset.armed === '1') { btn.dataset.armed = ''; btn.textContent = btn.dataset.label; return true; }
    btn.dataset.label = btn.textContent; btn.dataset.armed = '1'; btn.textContent = `${label} Tap again to confirm`;
    setTimeout(() => { if (btn.dataset.armed === '1') { btn.dataset.armed = ''; btn.textContent = btn.dataset.label; } }, 4000);
    return false;
  }

  /* ================= CUSTOMERS ================= */
  let cQuery = '';
  VIEWS.customers = {
    async render(id) {
      main().innerHTML = pageHead('People', 'Customers', 'Everyone who has signed in to Flyvo.') + '<div class="loading">Loading…</div>';
      const users = await loadUsers(); if (current !== 'customers') return;
      const q = cQuery.toLowerCase(), rows = users.filter(u => !q || [u.name, u.email, u.phone].join(' ').toLowerCase().includes(q)).sort((a, b) => String(toDate(b.lastLoginAt)?.toISOString() || '').localeCompare(String(toDate(a.lastLoginAt)?.toISOString() || '')));
      main().innerHTML = pageHead('People', 'Customers', `${users.length} signed-in customer${users.length === 1 ? '' : 's'}.`) + `
        <div class="toolbar"><div class="search">${ICON.search}<input id="c-q" type="search" placeholder="Search name, email or phone" value="${esc(cQuery)}" aria-label="Search customers"></div></div>
        <section class="card">${S.usersError ? `<div class="pad">${denied(S.usersError)}</div>` : rows.length ? `<div class="table-wrap"><table class="tbl"><thead><tr><th>Customer</th><th class="hide-sm">Phone</th><th>Bookings</th><th>Last sign-in</th></tr></thead><tbody>${rows.map(u => `<tr tabindex="0" data-open="${esc(u.id)}"><td><span class="strong">${esc(u.name || '—')}</span><small>${esc(u.email || '')}</small></td><td class="hide-sm">${esc(u.phone || '—')}</td><td>${S.bookings.filter(b => b.userId === u.id).length}</td><td>${when(u.lastLoginAt)}</td></tr>`).join('')}</tbody></table></div>` : empty('No customers yet', 'People appear here after they sign in.')}</section>`;
      $('#c-q').addEventListener('input', e => { cQuery = e.target.value; const pos = e.target.selectionStart; this.render(''); setTimeout(() => { const i = $('#c-q'); if (i) { i.focus(); i.setSelectionRange(pos, pos); } }, 0); });
      $$('[data-open]').forEach(r => { const go = () => location.hash = `customers/${encodeURIComponent(r.dataset.open)}`; r.addEventListener('click', go); r.addEventListener('keydown', e => { if (e.key === 'Enter') go(); }); });
      if (id) this.open(users.find(u => u.id === id));
    },
    async open(u) {
      if (!u) return;
      const mine = S.bookings.filter(b => b.userId === u.id);
      openDrawer({
        kicker: 'Customer', title: u.name || u.email || 'Customer', meta: `<span class="muted">Joined ${day(u.createdAt)} · last sign-in ${when(u.lastLoginAt)}</span>`,
        onClose: () => { if (location.hash.startsWith('#customers/')) history.replaceState(null, '', '#customers'); },
        body: `<div class="sec"><h3>Profile</h3><dl class="kv"><div><dt>Email</dt><dd>${esc(u.email || '—')}</dd></div><div><dt>Phone</dt><dd>${esc(u.phone || '—')}</dd></div><div><dt>Home airport</dt><dd>${esc(u.homeAirport || '—')}</dd></div><div><dt>Nationality</dt><dd>${esc(u.nationality || '—')}</dd></div></dl></div>
          <div class="sec"><h3>Bookings (${mine.length})</h3>${mine.length ? mine.map(b => `<a class="list-item" href="#bookings/${encodeURIComponent(b.id)}"><div><div class="li-t">${esc(routeOf(b))}</div><div class="li-s">${day(b.travelDate)} · ${inr(paidOf(b))}</div></div><div class="li-r"><span class="pill ${bStatus(b).cls}">${bStatus(b).text}</span></div></a>`).join('') : '<p class="muted">No bookings yet.</p>'}</div>
          <div class="sec"><h3>Visa applications (${S.visaapps.filter(v => v.userId === u.id).length})</h3>${S.visaapps.filter(v => v.userId === u.id).map(v => `<a class="list-item" href="#visaapps/${encodeURIComponent(v.id)}"><div><div class="li-t">${esc(v.country || 'Visa')} · ${esc(v.visaType || '')}</div><div class="li-s">${arr(v.travelers).length} traveller${arr(v.travelers).length === 1 ? '' : 's'} · sent ${when(v.createdAt)}</div></div><div class="li-r"><span class="pill ${vaStatus(v).cls}">${esc(vaStatus(v).text)}</span></div></a>`).join('') || '<p class="muted">No visa applications.</p>'}</div>
          <div class="sec"><h3>Travel Vault</h3><div id="vault-box"><p class="muted">Loading…</p></div></div>`
      });
      try {
        const docs = (await db().collection('users').doc(u.id).collection('documents').get()).docs.map(d => ({ ...d.data(), id: d.id }));
        const box = $('#vault-box'); if (!box) return;
        box.innerHTML = docs.length ? docs.map(d => `<div class="list-item"><div><div class="li-t">${esc(d.title || d.category || 'Document')}</div><div class="li-s">${esc(d.category || '')}${d.expiryDate ? ` · expires ${day(d.expiryDate)}` : ''}${d.storagePath ? '' : ' · file only on the customer’s device'}</div></div>${d.storagePath ? `<div class="li-r"><button type="button" class="btn btn-line btn-sm" data-vault-view="${esc(d.id)}">View</button></div>` : ''}</div>`).join('') + '<div id="vault-view"></div>' : '<p class="muted">No saved documents.</p>';
        // Customer documents (passport copies): fetched with this admin's sign-in, shown in the drawer only. Each view is audited.
        $$('[data-vault-view]', box).forEach(btn => btn.addEventListener('click', async () => {
          const d = docs.find(x => x.id === btn.dataset.vaultView), out = $('#vault-view'); if (!d || !out) return;
          btn.disabled = true; out.innerHTML = '<p class="muted">Opening…</p>';
          await showStoredFile(out, d.storagePath, u.id, { docId: d.id, category: d.category, title: d.title, fileName: d.fileName, fileType: d.fileType });
          btn.disabled = false;
        }));
      } catch (e) { const box = $('#vault-box'); if (box) box.innerHTML = '<p class="muted">Couldn’t load documents.</p>'; }
    }
  };

  /* ================= TEAM ================= */
  const ROLES = ['Super Admin', 'Lead Admin', 'Flight Desk Admin', 'Visa Admin', 'Support Desk'];
  VIEWS.team = {
    async render() {
      main().innerHTML = pageHead('People', 'Team', 'Who can use this admin.') + '<div class="loading">Loading…</div>';
      const team = await loadTeam(); if (current !== 'team') return;
      const sup = FV().isSuper, self = me();
      main().innerHTML = pageHead('People', 'Team', sup ? 'Add someone by their work email. They then sign in with Google, or choose “Set up your account” on the admin sign-in page.' : 'Only Super Admins and Lead Admins can change the team.', sup ? `<button type="button" class="btn btn-dark" id="t-add">${ICON.plus}Add team member</button>` : '') + `
        <section class="card">${S.teamError ? `<div class="pad">${denied(S.teamError)}</div>` : `<div class="table-wrap"><table class="tbl"><thead><tr><th>Person</th><th>Role</th><th class="hide-sm">Last sign-in</th><th>Access</th>${sup ? '<th></th>' : ''}</tr></thead><tbody>${team.sort((a, b) => (b.isOwner === true) - (a.isOwner === true) || String(a.name || a.id).localeCompare(String(b.name || b.id))).map(t => {
          const locked = t.isOwner === true || t.id === self;
          return `<tr><td><span class="strong">${esc(t.name || t.id)}</span>${t.isOwner ? ' <span class="pill info">Owner</span>' : ''}<small>${esc(t.id)}</small></td>
          <td>${sup && !locked ? `<select class="btn btn-line btn-sm" data-role="${esc(t.id)}" aria-label="Role for ${esc(t.id)}">${ROLES.map(r => `<option ${r === t.role ? 'selected' : ''}>${r}</option>`).join('')}</select>` : esc(t.role || '—')}</td>
          <td class="hide-sm">${t.lastLogin ? when(t.lastLogin) : '<span class="muted">Not yet</span>'}</td>
          <td>${t.status === 'Active' ? '<span class="pill ok">Active</span>' : '<span class="pill">Paused</span>'}</td>
          ${sup ? `<td class="num">${locked ? '' : `<button type="button" class="btn btn-line btn-sm" data-toggle="${esc(t.id)}">${t.status === 'Active' ? 'Pause' : 'Reactivate'}</button> <button type="button" class="btn btn-danger btn-sm" data-remove="${esc(t.id)}">Remove</button>`}</td>` : ''}</tr>`;
        }).join('')}</tbody></table></div>`}</section>`;
      const col = db().collection('admin_users');
      const done = (msg, act, id, d) => { audit(act, id, d); S.team = null; toast(msg); this.render(); };
      $('#t-add')?.addEventListener('click', () => {
        openDrawer({ kicker: 'Team', title: 'Add team member', body: `<div class="sec"><div class="form"><div class="f full"><label for="t-name">Name</label><input id="t-name"></div><div class="f full"><label for="t-email">Work email</label><input id="t-email" type="email" placeholder="name@company.com"><p class="hint">The exact email they’ll sign in with.</p></div><div class="f full"><label for="t-role">Role</label><select id="t-role">${ROLES.slice(2).concat(ROLES.slice(0, 2)).map(r => `<option>${r}</option>`).join('')}</select><p class="hint">Super Admin and Lead Admin can also manage the team.</p></div></div><div class="actions" style="margin-top:14px"><button type="button" class="btn btn-dark" id="t-save">Add to team</button></div></div>` });
        $('#t-save').addEventListener('click', async () => {
          const name = $('#t-name').value.trim(), email = $('#t-email').value.trim().toLowerCase(), role = $('#t-role').value;
          if (!name) return toast('Enter their name.', true);
          if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return toast('Enter a valid work email.', true);
          if (team.some(t => t.id === email)) return toast('That email is already on the team.', true);
          try { await col.doc(email).set({ name, role, status: 'Active', isOwner: false, addedBy: me(), createdAt: nowIso() }); closeDrawer(true); done(`${name} added. They can sign in now.`, 'team.add', email, { role }); }
          catch (e) { failed(e, 'The team member'); }
        });
      });
      $$('[data-role]').forEach(s => s.addEventListener('change', async () => { try { await col.doc(s.dataset.role).update({ role: s.value }); done('Role updated.', 'team.role', s.dataset.role, { role: s.value }); } catch (e) { failed(e, 'The role'); } }));
      $$('[data-toggle]').forEach(b => b.addEventListener('click', async () => { const t = team.find(x => x.id === b.dataset.toggle), next = t.status === 'Active' ? 'Passive' : 'Active'; try { await col.doc(t.id).update({ status: next }); done(next === 'Active' ? 'Access restored.' : 'Access paused.', next === 'Active' ? 'team.activate' : 'team.pause', t.id); } catch (e) { failed(e, 'The change'); } }));
      $$('[data-remove]').forEach(b => b.addEventListener('click', async () => {
        if (b.dataset.armed !== '1') { b.dataset.armed = '1'; b.textContent = 'Tap again to remove'; setTimeout(() => { b.dataset.armed = ''; b.textContent = 'Remove'; }, 4000); return; }
        try { await col.doc(b.dataset.remove).delete(); done('Removed from the team.', 'team.remove', b.dataset.remove); } catch (e) { failed(e, 'The removal'); }
      }));
    }
  };

  /* ================= ACTIVITY ================= */
  const ACT = { 'booking.booked': 'booked', 'booking.ticket_update': 'updated the ticket for', 'booking.cancel': 'cancelled booking', 'booking.notes': 'edited notes on', 'booking.update': 'updated booking', 'booking.create': 'created booking', 'booking.save': 'saved booking', 'booking.manual_update': 'updated booking', 'booking.message_email': 'emailed the customer of', 'booking.message_whatsapp': 'WhatsApped the customer of', 'arrival_card.status': 'changed the status of arrival card', 'arrival_card.message_email': 'emailed the traveller of arrival card', 'arrival_card.message_whatsapp': 'WhatsApped the traveller of arrival card', 'visa.create': 'added visa', 'visa.update': 'edited visa', 'visa.delete': 'deleted visa', 'visa.cleanup_refund_wording': 'removed refund wording from', 'team.add': 'added', 'team.remove': 'removed', 'team.pause': 'paused', 'team.activate': 'reactivated', 'team.role': 'changed the role of', 'team.save': 'saved the team', 'settings.update': 'updated settings', 'payment.verify': 'confirmed payment for', 'credits.settings': 'changed credit settings', 'credits.adjust': 'adjusted credits for', 'credits.reconcile': 'checked all credit balances', 'alert.delete': 'deleted fare alert', 'flight.create': 'added flight', 'flight.update': 'edited flight', 'flight.delete': 'deleted flight' };
  VIEWS.activity = {
    async render() {
      if (!FV().isSuper) { main().innerHTML = pageHead('People', 'Activity', '') + '<div class="note info">Only Super Admins and Lead Admins can see the activity log.</div>'; return; }
      main().innerHTML = pageHead('People', 'Activity', 'Every change made in the admin: who, what and when. Entries can’t be edited or deleted.') + '<div class="loading">Loading…</div>';
      let rows = [], err = '';
      try { rows = (await db().collection('audit_log').orderBy('at', 'desc').limit(300).get()).docs.map(d => d.data()); } catch (e) { err = e.code || 'error'; }
      if (current !== 'activity') return;
      main().innerHTML = pageHead('People', 'Activity', 'Every change made in the admin: who, what and when. Entries can’t be edited or deleted.') + `<section class="card pad">${err ? denied(err) : rows.length ? rows.map(r => {
        const d = r.details || {}, extra = [d.about, d.amount, d.share, d.country || d.status || d.role || (d.pnr ? `PNR ${d.pnr}` : '') ].filter(Boolean).join(' · ') || (d.records ? `${d.records} records` : '');
        return `<div class="list-item"><div><div><b>${esc(r.byName || r.byEmail)}</b> ${esc(ACT[r.action] || r.action)} <span class="mono">${esc(r.target || '')}</span>${extra ? ` <span class="muted">· ${esc(extra)}</span>` : ''}</div><div class="li-s">${when(r.at)}${r.page ? ` · ${esc(r.page)}` : ''}</div></div></div>`;
      }).join('') : empty('No activity yet', 'Changes made in the admin are recorded here.')}</section>`;
    }
  };

  /* ================= SETTINGS ================= */
  VIEWS.settings = {
    async render() {
      main().innerHTML = pageHead('Admin', 'Settings', 'Details the public site uses to contact your team.') + '<div class="loading">Loading…</div>';
      let s = {}, err = '';
      try { const d = await db().collection('settings').doc('admin_info').get(); s = d.exists ? d.data() : {}; } catch (e) { err = e.code || 'error'; }
      let al = {}, logs = [], alErr = '';
      try { const d = await db().collection('system_settings').doc('alerts').get(); al = d.exists ? d.data() : {}; } catch (e) { alErr = e.code || 'error'; }
      const ret = await retentionCfg(true);
      try { logs = (await db().collection('alert_log').orderBy('at', 'desc').limit(8).get()).docs.map(d => d.data()); } catch (e) { logs = []; }
      if (current !== 'settings') return;
      main().innerHTML = pageHead('Admin', 'Settings', 'Details the public site uses to contact your team.') + (err ? denied(err) : `
        <section class="card pad" style="max-width:640px"><div class="form">
          <div class="f full"><label for="s-email">Team email</label><input id="s-email" type="email" value="${esc(s.email || '')}" placeholder="hello@flyvis.com"><p class="hint">Where new arrival-card and booking notices should go.</p></div>
          <div class="f full"><label for="s-phone">Team WhatsApp number</label><input id="s-phone" value="${esc(s.phone || '')}" placeholder="91XXXXXXXXXX"><p class="hint">Country code first, numbers only.</p></div>
        </div><div class="actions" style="margin-top:14px"><button type="button" class="btn btn-dark" id="s-save">Save settings</button></div></section>
        <section class="card pad" style="max-width:640px;margin-top:16px"><h2 style="margin:0 0 4px">Team alerts</h2>
          <p class="hint" style="margin:0 0 12px">An email to your team when something arrives. It says what happened and gives a link, never passport or contact details.</p>
          ${alErr ? denied(alErr) : `<div class="form">
          <label class="check full"><input type="checkbox" id="al-enabled" ${al.enabled !== false ? 'checked' : ''}>Send alert emails</label>
          <div class="f full"><label for="al-emails">Send alerts to</label><textarea id="al-emails" rows="2" placeholder="you@flyvis.com, desk@flyvis.com">${esc(arr(al.emails).join(', '))}</textarea><p class="hint">Up to 10 addresses, separated by commas. If empty, the team email above is used.</p></div>
          <div class="f full"><label for="al-from">Send from</label><input id="al-from" type="email" value="${esc(al.from || '')}" placeholder="alerts@flyvis.com"><p class="hint">Must be an address your email provider allows you to send from.</p></div>
          <div class="f full"><label for="al-url">Admin site address</label><input id="al-url" value="${esc(al.adminUrl || '')}" placeholder="https://flyvis.com"><p class="hint">Used for the “Open it” link in each email. Optional.</p></div>
          <label class="check full"><input type="checkbox" id="al-visa" ${al.visa !== false ? 'checked' : ''}>New visa application</label>
          <label class="check full"><input type="checkbox" id="al-booking" ${al.booking !== false ? 'checked' : ''}>New booking</label>
          <label class="check full"><input type="checkbox" id="al-attention" ${al.attention !== false ? 'checked' : ''}>A booking the engine can’t finish</label>
          <label class="check full"><input type="checkbox" id="al-arrival" ${al.arrival !== false ? 'checked' : ''}>New arrival card</label>
          <label class="check full"><input type="checkbox" id="al-customer" ${al.customerTicket !== false ? 'checked' : ''}>Email the customer when their ticket is booked (PNR, flight, travellers; no prices)</label></div>
          <div class="actions" style="margin-top:14px"><button type="button" class="btn btn-dark" id="al-save">Save alerts</button></div>`}
          <h3 style="margin:18px 0 6px;font-size:14px">Recent alert emails</h3>
          ${logs.length ? logs.map(l => `<div class="list-item"><div><div class="li-t">${esc(l.subject || l.kind || 'Alert')}</div><div class="li-s">${when(l.at)} · ${l.status === 'sent' ? 'sent' : l.status === 'failed' ? 'failed: ' + esc(l.error || '') : l.status === 'no_recipient' ? 'not sent: no address set' : esc(l.status || '')}</div></div></div>`).join('') : '<p class="muted">None yet. Alerts start once the server functions are deployed.</p>'}</section>
        <section class="card pad" style="max-width:640px;margin-top:16px"><h2 style="margin:0 0 4px">Passport copy clean-up</h2>
          <p class="hint" style="margin:0 0 12px">Passport copies sent with a visa application are deleted automatically, every night. Files in a customer’s own wallet are never deleted by this.</p>
          <div class="form">
          <label class="check full"><input type="checkbox" id="rt-enabled" ${ret.enabled !== false ? 'checked' : ''}>Delete old passport copies automatically</label>
          <div class="f"><label for="rt-done">Days after an application is finished</label><input id="rt-done" type="number" min="1" max="365" value="${esc(ret.afterDoneDays)}"><p class="hint">Finished = Approved, Rejected or Cancelled.</p></div>
          <div class="f"><label for="rt-max">Most days to keep any application’s copies</label><input id="rt-max" type="number" min="7" max="730" value="${esc(ret.maxDays)}"><p class="hint">Even if it never finishes.</p></div>
          <div class="f"><label for="rt-book">Days after the trip, for passport copies stored in bookings</label><input id="rt-book" type="number" min="1" max="365" value="${esc(ret.bookingDays)}"></div></div>
          <div class="actions" style="margin-top:14px"><button type="button" class="btn btn-dark" id="rt-save">Save clean-up settings</button></div></section>
        <section class="note info" style="max-width:640px;margin-top:16px">Email sending keys belong on the server, never in a web page: the alert emails use a secret set with the Firebase command line. Messages from this admin open in your own email app or WhatsApp, and each one is logged on the booking or arrival card.</section>`);
      $('#s-save')?.addEventListener('click', async () => {
        const email = $('#s-email').value.trim(), phone = $('#s-phone').value.replace(/\D/g, '');
        if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return toast('That email doesn’t look right.', true);
        try { await db().collection('settings').doc('admin_info').set({ email, phone, updatedAt: nowIso(), updatedBy: me() }, { merge: true }); audit('settings.update', 'admin_info'); toast('Settings saved.'); }
        catch (e) { failed(e, 'Settings'); }
      });
      $('#al-save')?.addEventListener('click', async () => {
        const emails = $('#al-emails').value.split(/[,;\s]+/).map(x => x.trim().toLowerCase()).filter(Boolean), from = $('#al-from').value.trim().toLowerCase(), url = $('#al-url').value.trim();
        const EM = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]{2,}$/;
        if (emails.some(x => !EM.test(x))) return toast('One of the alert addresses doesn’t look right.', true);
        if (emails.length > 10) return toast('Up to 10 alert addresses.', true);
        if (from && !EM.test(from)) return toast('The “send from” address doesn’t look right.', true);
        if (url && !/^https:\/\/[^\s]+$/.test(url)) return toast('The site address must start with https://', true);
        const v = { enabled: $('#al-enabled').checked, emails: [...new Set(emails)], from, adminUrl: url.replace(/\/+$/, ''), visa: $('#al-visa').checked, booking: $('#al-booking').checked, attention: $('#al-attention').checked, arrival: $('#al-arrival').checked, customerTicket: $('#al-customer').checked, updatedAt: nowIso(), updatedBy: me() };
        try { await db().collection('system_settings').doc('alerts').set(v); audit('settings.alerts', 'alerts', { enabled: v.enabled, recipients: v.emails.length }); toast('Alert settings saved.'); }
        catch (e) { failed(e, 'Alert settings'); }
      });
      $('#rt-save')?.addEventListener('click', async () => {
        const n = id => Number($('#' + id).value), done = n('rt-done'), max = n('rt-max'), book = n('rt-book');
        if (!Number.isInteger(done) || done < 1 || done > 365) return toast('Days after finished: a whole number from 1 to 365.', true);
        if (!Number.isInteger(max) || max < 7 || max > 730) return toast('Most days to keep: a whole number from 7 to 730.', true);
        if (!Number.isInteger(book) || book < 1 || book > 365) return toast('Days after the trip: a whole number from 1 to 365.', true);
        if (max < done) return toast('The most days to keep can’t be less than the days after finished.', true);
        const v = { enabled: $('#rt-enabled').checked, afterDoneDays: done, maxDays: max, bookingDays: book, updatedAt: nowIso(), updatedBy: me() };
        try { await db().collection('system_settings').doc('retention').set(v); retCache = { ...RET_DEFAULT, ...v }; audit('settings.retention', 'retention', v); toast('Clean-up settings saved.'); }
        catch (e) { failed(e, 'Clean-up settings'); }
      });
    }
  };

  /* ================= start ================= */
  $('#nav-toggle').addEventListener('click', () => { const open = $('#app').classList.toggle('nav-open'); $('#nav-toggle').setAttribute('aria-expanded', open); });
  $('#sign-out').addEventListener('click', () => (window.FlyvisAdminLogout || window.logoutAdmin)?.());
  window.addEventListener('hashchange', route);
  (window.FlyvisAdminReady || Promise.reject()).then(admin => {
    const p = admin.profile;
    $('#me-name').textContent = p.name || p.email; $('#me-role').textContent = p.role || ''; $('#me-av').textContent = (p.name || p.email || '?').charAt(0).toUpperCase();
    listen(); route();
  });
})();
