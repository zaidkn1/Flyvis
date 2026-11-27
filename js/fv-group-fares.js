/* Flight results (21 Nov 2026): "Group fare available" card.
   When the searched route has a live group fare (added by the team in Admin → Group fares) for the searched date,
   a card shows above the results with the price per person, airline, seats left and a WhatsApp button to ask for it.
   Reads only group_fares where active == true; shows nothing when there's no match. Never takes a payment. */
(() => {
  'use strict';
  const WA = '919207021258';
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const inr = n => '₹' + Math.round(n).toLocaleString('en-IN');
  const day = iso => { const d = new Date(iso + 'T12:00:00'); return isNaN(d) ? iso : d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }); };
  const todayIst = () => new Date(Date.now() + 5.5 * 36e5).toISOString().slice(0, 10);
  const cache = new Map();
  let lastKey = '';

  function host() {
    let h = document.getElementById('group-fare-offer');
    if (h) return h;
    const verdict = document.getElementById('results-verdict');
    if (!verdict) return null;
    h = document.createElement('section');
    h.id = 'group-fare-offer'; h.className = 'gfo'; h.hidden = true; h.setAttribute('aria-live', 'polite');
    verdict.parentNode.insertBefore(h, verdict);
    return h;
  }
  async function fetchRoute(route) {
    if (cache.has(route)) return cache.get(route);
    const p = (async () => {
      try {
        if (!window.firebase?.firestore) return [];
        const snap = await firebase.firestore().collection('group_fares').where('route', '==', route).where('active', '==', true).get();
        return snap.docs.map(d => ({ id: d.id, ...d.data() }));
      } catch (e) { console.warn('Group fares:', e.code || e); return []; }
    })();
    cache.set(route, p);
    return p;
  }
  function card(g, r, others) {
    const msg = `Hi Flyvo, I'm interested in the group fare ${g.origin} → ${g.destination} on ${day(r.departureDate)} (${g.airline}, ${inr(g.pricePerPerson)} per person). Number of travellers: `;
    const href = `https://wa.me/${WA}?text=${encodeURIComponent(msg)}`;
    const bits = [g.airline, g.flightNumbers, g.departTime].filter(Boolean).map(esc).join(' · ');
    return `<div class="gfo-card">
      <span class="gfo-ic" aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3"/><circle cx="17" cy="9" r="2.4"/><path d="M3.5 19c.5-3.4 2.7-5.4 5.5-5.4s5 2 5.5 5.4M15 14c2.6 0 4.6 1.6 5.2 4.6"/></svg></span>
      <div class="gfo-main">
        <p class="gfo-kick">Group fare available</p>
        <p class="gfo-price"><b>${inr(g.pricePerPerson)}</b> per person <span>${esc(g.origin)} → ${esc(g.destination)} · ${esc(day(r.departureDate))}</span></p>
        <p class="gfo-meta">${bits}${g.baggage ? ` · ${esc(g.baggage)}` : ''} · <b>${esc(g.seats)} seat${g.seats === 1 ? '' : 's'} left</b>${others ? ` · ${others} more group fare${others === 1 ? '' : 's'} on this route` : ''}</p>
        ${g.customerNote ? `<p class="gfo-note">${esc(g.customerNote)}</p>` : ''}
      </div>
      <a class="gfo-btn" href="${href}" target="_blank" rel="noopener noreferrer"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 11.5a9 9 0 0 1-13.2 8L3 21l1.5-4.8A9 9 0 1 1 21 11.5Z"/></svg>Ask about this fare</a>
    </div>`;
  }
  async function update() {
    const r = window.FlyvisOtaState?.route, h = host();
    if (!h) return;
    const ok = r && /^[A-Z]{3}$/.test(r.origCode || '') && /^[A-Z]{3}$/.test(r.destCode || '') && /^\d{4}-\d{2}-\d{2}$/.test(r.departureDate || '');
    const key = ok ? `${r.origCode}-${r.destCode}|${r.departureDate}` : '';
    if (key === lastKey) return;
    lastKey = key;
    if (!ok) { h.hidden = true; h.innerHTML = ''; return; }
    const list = await fetchRoute(`${r.origCode}-${r.destCode}`);
    if (key !== lastKey) return;
    const t = todayIst();
    const match = list.filter(g => g.active === true && g.pricePerPerson > 0 && g.seats > 0 && g.dateFrom <= r.departureDate && r.departureDate <= (g.dateTo || g.dateFrom)
      && (g.dateTo || g.dateFrom) >= t && (!g.showUntil || g.showUntil >= t)).sort((a, b) => a.pricePerPerson - b.pricePerPerson);
    if (!match.length) { h.hidden = true; h.innerHTML = ''; return; }
    h.innerHTML = card(match[0], r, match.length - 1);
    h.hidden = false;
  }
  let queued = false;
  const soon = () => { if (!queued) { queued = true; setTimeout(() => { queued = false; update(); }, 120); } };
  function start() {
    const list = document.getElementById('exact-results-list');
    if (list) new MutationObserver(soon).observe(list, { childList: true });
    soon();
  }
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', start) : start();
})();
