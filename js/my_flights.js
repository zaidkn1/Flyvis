/* Customer booking dashboard. All cloud reads are scoped to the authenticated UID. */
(function () {
  'use strict';
  const store = window.FlyvisBookings;
  const $ = id => document.getElementById(id);
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const plane = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="m3 13 7 1 5 7 2-1-3-8 6-4c3-2 1-4-1-3l-7 4-6-5-2 1 4 7-4 1-2-2-1 1z"/></svg>';
  let user = null, authReady = false, active = 'upcoming', bookings = [], stops = [], epoch = 0;
  let cloud = {}, syncErrors = new Set(), received = new Set(), connected = false, credits = {};
  const collections = ['flight_bookings'];
  function dateKey(value) {
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value || ''));
    if (!match) return '';
    const d = new Date(Number(match[1]),Number(match[2])-1,Number(match[3]),12);
    return d.getFullYear() === +match[1] && d.getMonth()+1 === +match[2] && d.getDate() === +match[3] ? match[0] : '';
  }
  function today() { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; }
  function date(value) { const key = dateKey(value); return key ? new Date(key+'T12:00:00').toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'}) : 'Date to be confirmed'; }
  function cancelled(b) { return /cancel|refund|void/i.test([b.status,b.ticketingStatus].join(' ')); }
  function group(b) { return cancelled(b) ? 'cancelled' : dateKey(b.travelDate) && dateKey(b.travelDate) < today() ? 'past' : 'upcoming'; }
  function status(b) {
    if (cancelled(b)) return {text:/refund/i.test(b.status) ? 'Refunded' : 'Cancelled',tone:'cancelled'};
    const prototype = b.recordOrigin === 'client_checkout' || (!b.ticketingStatus && ['WEB','SMART_FUNNEL'].includes(b.source));
    const issued = /^(issued|ticketed)$/i.test(b.ticketingStatus || '') && !!(b.pnr || b.ticketNumber || ticketUrl(b));
    if (issued) return {text:'Ticket issued',tone:''};
    if ((!prototype || (b.recordOrigin === 'client_checkout' && b.pnr)) && /^(confirmed|booked)$/i.test(b.status || '')) return {text:'Confirmed',tone:''};
    return {text:'Awaiting confirmation',tone:'pending'};
  }
  function ticketUrl(b) {
    try { const raw = b.ticketUrl || b.eTicketUrl; if (!raw) return ''; const u = new URL(raw,window.location.href); return u.protocol === 'https:' || (u.protocol === 'http:' && u.origin === window.location.origin) ? u.href : ''; } catch (_) { return ''; }
  }
  function money(b) {
    const n = b.amount;
    if (n === '' || n == null || !Number.isFinite(Number(n))) return 'To be confirmed';
    try { return new Intl.NumberFormat('en-IN',{style:'currency',currency:b.currency || 'INR',maximumFractionDigits:0}).format(Number(n)); } catch (_) { return String(Number(n)); }
  }
  // The fare went up between payment and ticketing; the customer's price was locked. customerSavingPaise (written by the
  // server, GLOSSARY.md "Customer saving") is Flyvo's price today minus what they paid, so it never reveals the markup.
  function saved(b) {
    const n = Number.isSafeInteger(b.customerSavingPaise) ? b.customerSavingPaise / 100 : NaN;
    if (cancelled(b) || !/^(booked|confirmed)$/i.test(b.status || '') || !Number.isFinite(n) || n < 1) return '';
    const amt = new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:0}).format(Math.round(n));
    return `<p class="mf-notice mf-saved"><strong>You saved ${amt}.</strong> The fare went up by ${amt} after you paid. Your price was locked, so Flyvo covered the difference.</p>`;
  }
  // Smart Booking savings (25 Nov 2026): the server's credit record for this booking (wallet_credits, read-only here).
  const rupees = n => new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:0}).format(n);
  function creditOf(b) {
    const c = credits[b.id];
    return c && Number.isSafeInteger(c.amountPaise) && c.amountPaise > 0 && /^(pending|available)$/.test(c.status || '') && !cancelled(b) ? c : null;
  }
  function creditNote(b) {
    const c = creditOf(b); if (!c) return '';
    const drop = Number.isSafeInteger(c.savingPaise) && c.savingPaise > 0 ? `The fare dropped by ${rupees(c.savingPaise / 100)} before we booked, so ` : 'We booked your ticket for less, so ';
    return `<p class="mf-notice mf-credit-note"><strong>${drop}${rupees(c.amountPaise / 100)} was added to your Flyvo Credits.</strong> ${c.status === 'available' ? 'They are ready to use.' : 'They become usable after your trip.'}</p>`;
  }
  function creditTag(b) {
    const c = creditOf(b);
    return c ? ` · <b class="mf-credit-tag">${rupees(c.amountPaise / 100)} in Flyvo Credits</b>` : '';
  }
  function mergeRecords() {
    bookings = store.merge(store.load(user), ...collections.map(name => cloud[name] || [])).filter(b => store.owns(b,user));
    store.cache(bookings,user);
  }
  function updateSync() {
    const el = $('mf-sync'); if (!el) return;
    el.textContent = !authReady ? 'Loading bookings…' : !user ? 'Not signed in · Log in to see your bookings on any device' : syncErrors.size ? 'Showing saved bookings · Live sync unavailable' : received.size === collections.length ? 'Bookings up to date' : connected ? 'Syncing your bookings…' : 'Showing saved bookings';
  }
  function card(b,i) {
    const s = status(b), pax = Number(b.paxCount) || b.passengers?.length || 1;
    const amountLabel = s.tone === 'pending' ? 'Recorded total' : cancelled(b) ? 'Booking total' : 'Total fare';
    return `<article class="mf-trip" style="animation-delay:${Math.min(i,4)*55}ms" aria-label="${esc(b.origin)} to ${esc(b.destination)}, ${esc(date(b.travelDate))}">
      <div class="mf-trip-head"><p><strong>${esc(b.airline || 'Airline to be confirmed')}</strong>${esc(b.flightNumber || '')}</p><span class="mf-status ${s.tone}">${s.text}</span></div>
      <div class="mf-trip-body">
        <div class="mf-trip-date"><time class="mf-date" ${dateKey(b.travelDate) ? `datetime="${esc(dateKey(b.travelDate))}"` : ''}>${esc(date(b.travelDate))}</time><span class="mf-small">${pax} ${pax === 1 ? 'traveler' : 'travelers'}${b.cabin ? ' · '+esc(b.cabin.toLowerCase().replace(/^./,c=>c.toUpperCase())) : ''}</span></div>
        <div class="mf-route"><div class="mf-airport"><strong>${esc(b.origin || '—')}</strong><span>${esc(b.originName || '')}</span><time>${esc(b.departureTime || '—')}</time></div><div class="mf-path">${esc(b.duration || '')}<div class="mf-path-line">${plane}</div>${esc(b.stops || '')}</div><div class="mf-airport"><strong>${esc(b.destination || '—')}</strong><span>${esc(b.destinationName || '')}</span><time>${esc(b.arrivalTime || '—')}</time></div></div>
        <div class="mf-trip-end"><div><span class="mf-small">${amountLabel}</span><strong class="mf-amount">${esc(money(b))}</strong></div><button type="button" class="mf-detail-button" data-booking="${esc(b.id)}">View booking <span aria-hidden="true">→</span></button></div>
      </div><div class="mf-trip-foot"><span>Booking reference <b>${esc(b.bookingId || b.id)}</b></span><span>${esc(b.baggageAllowance || 'Baggage details at confirmation')}${b.pnr && s.tone !== 'pending' ? ' · PNR '+esc(b.pnr) : ''}${creditTag(b)}</span></div></article>`;
  }
  function renderSaved() {
    const target = $('mf-saved-searches'); if (!target || !authReady) return;
    const uid = user?.uid || 'guest';
    const read = key => { try { const a = JSON.parse(localStorage.getItem(key) || '[]'); return Array.isArray(a) ? a : []; } catch (_) { return []; } };
    const saved = [...read(`flyvis_saved_alerts_${uid}`), ...read(`flyvis_preview_plans_${uid}`).filter(p => p && p.previewOnly === true)].filter(p => p && typeof p === 'object');
    target.innerHTML = saved.length ? `<details class="mf-saved"><summary>Saved searches <span class="mf-small">(${saved.length})</span></summary><p>Earlier searches and plans. These are separate from your flight bookings.</p>${saved.map(p => {
      const from = p.from || p.origin || p.route?.origCode || '', to = p.to || p.destination || p.route?.destCode || '';
      const params = new URLSearchParams({from,to,date:p.date || p.travelDate || p.departureDate || ''});
      return `<div class="mf-search-row"><span><b>${esc(from || 'Origin')} → ${esc(to || 'Destination')}</b> <span class="mf-small">${esc(date(p.date || p.travelDate || p.departureDate))}</span></span><a href="/flights?${esc(params.toString())}">Search route →</a></div>`;
    }).join('')}</details>` : '';
  }
  function render() {
    const target = $('my-flights-content'); if (!target) return;
    const dialog = $('mf-booking-dialog');
    // Close a detail view immediately when its account or record is no longer visible.
    if (dialog?.open && !bookings.some(b => b.id === dialog.dataset.bookingId)) dialog.close();
    const tabs = [['upcoming','Upcoming'],['past','Past'],['cancelled','Cancelled'],['all','All flights']];
    $('mf-tabs').innerHTML = tabs.map(([key,label]) => `<button type="button" data-filter="${key}" aria-current="${key === active}">${label}<span>${key === 'all' ? bookings.length : bookings.filter(b => group(b) === key).length}</span></button>`).join('');
    if (!authReady) { updateSync(); return; }
    const list = bookings.filter(b => active === 'all' || group(b) === active).sort((a,b) => active === 'upcoming' ? String(a.travelDate || '9999').localeCompare(String(b.travelDate || '9999')) : String(b.travelDate || b.bookingDate || '').localeCompare(String(a.travelDate || a.bookingDate || '')));
    const title = bookings.length ? `No ${active === 'all' ? '' : active+' '}flights` : 'Your next journey starts here';
    const desc = bookings.length ? 'Your other bookings are available in All flights.' : user ? 'Flights you book with this account will appear here, with their itinerary and booking status.' : 'Log in to see your bookings. Every booking is saved to your Flyvo account, so it follows you to any phone or browser.';
    target.innerHTML = list.length ? `<div class="mf-list">${list.map(card).join('')}</div>` : `<section class="mf-empty"><div class="mf-empty-icon">${plane}</div><h2>${title}</h2><p>${desc}</p><div class="mf-actions">${bookings.length ? '<button type="button" class="mf-outline" data-filter="all">View all flights</button>' : ''}<a class="mf-primary" href="/flights">Find a flight <span aria-hidden="true">→</span></a></div></section>`;
    target.setAttribute('aria-busy','false');
    renderSaved(); updateSync();
  }
  function details(id) {
    const b = bookings.find(b => b.id === id), dialog = $('mf-booking-dialog'); if (!b || !dialog) return;
    const s = status(b), ticket = ticketUrl(b);
    const field = (label,value) => `<div><dt>${label}</dt><dd>${esc(value || 'To be confirmed')}</dd></div>`;
    $('mf-dialog-content').innerHTML = `<div class="mf-dialog-top"><div><span class="mf-status ${s.tone}">${s.text}</span><h2 id="mf-dialog-title">${esc(b.origin || 'Origin')} → ${esc(b.destination || 'Destination')}</h2><p class="mf-small">${esc(date(b.travelDate))} · ${esc(b.airline || 'Airline to be confirmed')}</p></div><button class="mf-close" type="button" data-close aria-label="Close booking details">×</button></div><div class="mf-dialog-body"><dl class="mf-details">${field('Booking reference',b.bookingId || b.id)}${field('Flight',b.flightNumber)}${field('Departure',b.departureTime)}${field('Arrival',b.arrivalTime)}${field('Travelers',(b.passengers || []).join(', ') || b.passengerName || String(b.paxCount || 1))}${field('Cabin',b.cabin)}${field('Baggage',b.baggageAllowance)}${field(s.tone === 'pending' ? 'Recorded total' : 'Booking total',money(b))}${s.tone !== 'pending' && b.pnr ? field('Airline PNR',b.pnr) : ''}${b.ticketNumber ? field('Ticket number',b.ticketNumber) : ''}</dl>${saved(b)}${creditNote(b)}<p class="mf-notice">${s.tone === 'pending' ? 'Your booking record has been saved. Airline confirmation, payment verification and an issued ticket are still required before you travel.' : cancelled(b) ? 'This booking is no longer active. Contact Flyvo for cancellation or refund assistance.' : ticket ? 'Your itinerary and ticket are available below. Check your airline’s latest travel and check-in requirements.' : 'Your booking is saved. Your e-ticket will appear here when it is added to this booking.'}</p><div class="mf-dialog-actions"><button class="mf-outline" type="button" data-close>Close</button>${ticket ? `<a class="mf-primary" href="${esc(ticket)}" target="_blank" rel="noopener noreferrer">View e-ticket ↗</a>` : ''}</div></div>`;
    dialog.dataset.bookingId = id; dialog.showModal();
  }
  function changeUser(next) {
    epoch++; stops.forEach(stop => stop()); stops = []; cloud = {}; credits = {}; syncErrors.clear(); received.clear(); connected = false;
    user = next || null; authReady = true; bookings = store.load(user);
    // Never carry a detail dialog across an account switch, even if IDs collide.
    const dialog = $('mf-booking-dialog'); if (dialog?.open) dialog.close();
    render();
    if (!user || typeof db === 'undefined') return;
    const token = epoch, uid = user.uid; connected = true; updateSync();
    collections.forEach(name => {
      try {
        const stop = db.collection(name).where('userId','==',uid).onSnapshot(snapshot => {
          if (token !== epoch) return;
          const rows = []; snapshot.forEach(doc => rows.push({...doc.data(),id:doc.id}));
          cloud[name] = rows.filter(b => store.owns(b,user)); received.add(name); syncErrors.delete(name);
          mergeRecords(); render();
        }, () => { if (token === epoch) { syncErrors.add(name); updateSync(); } });
        stops.push(stop);
      } catch (_) { syncErrors.add(name); updateSync(); }
    });
    // Savings credits for this customer's bookings (only the server writes these).
    try {
      stops.push(db.collection('wallet_credits').where('uid','==',uid).onSnapshot(snapshot => {
        if (token !== epoch) return;
        const next = {}; snapshot.forEach(doc => { next[doc.id] = doc.data(); }); credits = next; render();
      }, () => {}));
    } catch (_) {}
  }
  async function refresh() {
    const button = $('btn-refresh-status'); if (button.getAttribute('aria-busy') === 'true') return;
    button.setAttribute('aria-busy','true');
    const token = epoch;
    try {
      if (user && typeof db !== 'undefined') {
        const uid = user.uid;
        await Promise.all(collections.map(async name => { try {
          const snap = await db.collection(name).where('userId','==',uid).get();
          if (token !== epoch) return;
          const rows = []; snap.forEach(doc => rows.push({...doc.data(),id:doc.id})); cloud[name] = rows.filter(b => store.owns(b,user)); received.add(name); syncErrors.delete(name);
        } catch (_) { if (token === epoch) syncErrors.add(name); } }));
      }
      if (token === epoch) { mergeRecords(); render(); }
    } finally { button.setAttribute('aria-busy','false'); }
  }
  window.renderMyFlightsPage = () => { if (authReady) { mergeRecords(); render(); } };
  window.triggerRefreshAnimation = refresh;
  function init() {
    document.addEventListener('click',event => {
      const button = event.target.closest('[data-filter],[data-booking],[data-close]'); if (!button) return;
      if (button.hasAttribute('data-filter')) { active = button.dataset.filter; render(); }
      else if (button.hasAttribute('data-booking')) details(button.dataset.booking);
      else $('mf-booking-dialog').close();
    });
    $('btn-refresh-status').addEventListener('click',refresh);
    $('hamburger')?.addEventListener('click',() => $('mobile-nav')?.classList.toggle('open'));
    $('mf-booking-dialog').addEventListener('click',event => { if (event.target === $('mf-booking-dialog')) { const r = event.target.getBoundingClientRect(); if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) event.target.close(); } });
    window.addEventListener('storage',event => { if (event.key?.startsWith('flyvis_bookings_') || event.key === 'flyvis_confirmed_bookings') window.renderMyFlightsPage(); });
    window.addEventListener('flyvis:booking-saved',window.renderMyFlightsPage);
    try { firebase.auth().onAuthStateChanged(changeUser); } catch (_) { changeUser(null); }
    render();
  }
  window.FlyvisMyFlights = {dateKey,group,status,ticketUrl,money};
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded',init); else init();
})();
