/* Flight results (21 Nov 2026): "Visa for <country>" card.
   After a flight search, looks up the destination airport's country (OTA_AIRPORTS) and that country's entry in the
   admin visa list (live Firestore "visas", same data as the visa pages) and shows the visa type, usual processing
   time and listed fee, with a link to the full checklist. For Indian passport holders; final destination only
   (no transit rules). Shows nothing for domestic flights or when the country isn't in the visa list. */
(() => {
  'use strict';
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let visas = null, loading = null, lastKey = '';

  function airportCountry(code) {
    const list = typeof OTA_AIRPORTS !== 'undefined' ? OTA_AIRPORTS : (window.OTA_AIRPORTS || []);
    const a = list.find(x => x && x.code === code);
    return a ? a.country : '';
  }
  async function loadVisas() {
    if (visas) return visas;
    if (loading) return loading;
    loading = (async () => {
      let list = (typeof getActiveVisas === 'function' ? getActiveVisas() : []) || [];
      if (!list.length && window.firebase?.firestore) {
        try { list = (await firebase.firestore().collection('visas').get()).docs.map(d => ({ id: d.id, ...d.data() })).filter(v => v.active !== false); } catch (e) { console.warn('Visa hint:', e.code || e); }
      }
      if (!list.length && Array.isArray(window.FRESH_ALL_COUNTRIES_DATA)) list = window.FRESH_ALL_COUNTRIES_DATA.filter(v => v && v.isActive !== false);
      visas = list; return list;
    })();
    return loading;
  }
  const norm = s => String(s || '').toLowerCase().replace(/\(.*?\)/g, '').replace(/[^a-z]/g, '');
  // Longest processing time in calendar days ("48 Hours" → 2, "3 - 5 Days" → 5, "15 Working Days" → 21).
  function maxDays(t) {
    const s = String(t || '').toLowerCase(), n = (s.match(/\d+(\.\d+)?/g) || []).map(Number);
    if (!n.length) return null;
    const m = Math.max(...n);
    if (/hour/.test(s)) return Math.max(1, Math.ceil(m / 24));
    if (/week/.test(s)) return m * 7;
    if (/month/.test(s)) return m * 30;
    return /working|business/.test(s) ? Math.ceil(m * 7 / 5) : m;
  }
  const daysUntil = iso => { const d = new Date(iso + 'T00:00:00'); if (isNaN(d)) return null; const t = new Date(); t.setHours(0, 0, 0, 0); return Math.round((d - t) / 864e5); };
  const kind = t => /free|not required|no visa/i.test(t) ? 'free' : /arrival/i.test(t) ? 'arrival' : 'needed';

  function host() {
    let h = document.getElementById('visa-hint');
    if (h) return h;
    if (!document.getElementById('exact-results-list')) return null;
    h = document.createElement('aside'); h.id = 'visa-hint'; h.className = 'vh'; h.hidden = true; h.setAttribute('aria-label', 'Visa for this trip');
    document.body.appendChild(h);
    h.addEventListener('click', e => {
      if (e.target.closest('[data-vh-close]')) setOpen(false);
      else if (e.target.closest('[data-vh-open]')) setOpen(true);
    });
    return h;
  }
  const phone = window.matchMedia('(max-width: 680px)');
  // Phones: the "Visa" pill sits in the sticky Filters / sort row, and the card drops down just below that row.
  function placePill() {
    const h = document.getElementById('visa-hint'), pill = document.querySelector('.vh-pill');
    if (!h || !pill) return;
    const bar = document.querySelector('#flight-exact-results .fv-ff-bar'), sort = document.querySelector('#flight-exact-results .results-sort-buttons');
    if (phone.matches && bar) { if (pill.parentElement !== bar) bar.appendChild(pill); }
    else if (sort) { if (pill.nextElementSibling !== sort) sort.parentNode.insertBefore(pill, sort); }
    else if (pill.parentElement !== h) h.insertBefore(pill, h.firstChild);
    placeCard();
  }
  // The card drops down just below the pill's row (phones: the Filters row; laptops: the sort row, right-aligned).
  function placeCard() {
    const h = document.getElementById('visa-hint'), pill = document.querySelector('.vh-pill');
    if (!h) return;
    const row = phone.matches ? document.querySelector('#flight-exact-results .fv-ff-bar') : pill;
    if (!row || !row.isConnected || row.closest('#visa-hint')) { h.style.top = ''; h.style.right = ''; return; }
    const r = row.getBoundingClientRect();
    if (!r.width) { requestAnimationFrame(placeCard); return; }   // results still behind the loading screen
    h.style.top = Math.round(Math.max(r.bottom, 90) + 8) + 'px';
    if (!phone.matches) { const edge = pill.parentElement.getBoundingClientRect().right || r.right; h.style.right = Math.max(12, Math.round(innerWidth - edge)) + 'px'; }
    else h.style.right = '';
  }
  function setOpen(open) {
    const h = document.getElementById('visa-hint'); if (!h) return;
    placeCard();
    document.querySelectorAll('.vh-pill').forEach(p => p.classList.toggle('is-active', open));
    h.classList.toggle('is-open', open);
    h.querySelector('.vh-card')?.setAttribute('aria-hidden', String(!open));
    document.querySelector('.vh-pill')?.setAttribute('aria-expanded', String(open));
    if (open) h.querySelector('[data-vh-close]')?.focus({ preventScroll: true });
  }
  function card(v, country, date) {
    const type = String(v.visaType || 'Visa'), k = kind(type), need = maxDays(v.processingTime), left = daysUntil(date);
    const fee = v.fee && typeof formatCurrencyPrice === 'function' ? formatCurrencyPrice(v.fee) : (v.fee || '');
    const href = `/visa?id=${encodeURIComponent(v.id || country)}&country=${encodeURIComponent(country)}`;
    const title = k === 'free' ? `No visa needed in advance for ${esc(country)}` : k === 'arrival' ? `Visa on arrival in ${esc(country)}` : `You’ll need a visa for ${esc(country)}`;
    const bits = [`<b>${esc(type)}</b>`, v.processingTime && k !== 'free' ? `usually ${esc(String(v.processingTime).toLowerCase())}` : '', fee && k !== 'free' ? `from ${esc(fee)}` : ''].filter(Boolean).join(' · ');
    const late = k === 'needed' && need && left !== null && left >= 0 && need >= left
      ? `<p class="vh-warn">Processing can take ${esc(String(v.processingTime).toLowerCase())}, and this flight is in ${left} day${left === 1 ? '' : 's'}. Apply as soon as you can.</p>` : '';
    const short = k === 'free' ? 'No visa needed' : k === 'arrival' ? 'Visa on arrival' : 'Visa needed';
    return `<button type="button" class="vh-pill is-${k}" data-vh-open aria-expanded="true" aria-label="${short} for ${esc(country)}: show details" aria-controls="vh-card"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="3" width="14" height="18" rx="2.2"/><circle cx="12" cy="10.5" r="3.4"/></svg><span>Visa</span></button>
    <div class="vh-card is-${k}" id="vh-card" role="dialog" aria-label="Visa for ${esc(country)}"><button type="button" class="vh-x" data-vh-close aria-label="Close visa info">×</button>
      <span class="vh-ic" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="5" y="3" width="14" height="18" rx="2.2"/><circle cx="12" cy="10.5" r="3.4"/><path d="M8.6 10.5h6.8M12 7.1c-1.3 1.9-1.3 4.9 0 6.8 1.3-1.9 1.3-4.9 0-6.8M9 17h6"/></svg></span>
      <div class="vh-main"><p class="vh-kick">Visa · for Indian passport holders</p><p class="vh-title">${title}</p><p class="vh-meta">${bits}</p>${late}
        <p class="vh-note">For your destination only, not stopovers. Check the latest rules before you travel.</p></div>
      <a class="vh-btn" href="${href}">See the checklist <span aria-hidden="true">→</span></a></div>`;
  }
  async function update() {
    const r = window.FlyvisOtaState?.route, h = host();
    if (!h) return;
    // Only once the flight results are on screen (not on the search page before a search).
    const res = document.getElementById('flight-exact-results'), rl = document.getElementById('exact-results-list');
    const shown = !!(res && rl && rl.children.length && res.getClientRects().length && !res.closest('[hidden]'));
    const code = shown ? (r?.destCode || '') : '', date = r?.departureDate || '';
    const key = `${code}|${date}`;
    if (key === lastKey) return;
    lastKey = key;
    const country = /^[A-Z]{3}$/.test(code) ? airportCountry(code) : '';
    if (!country || country === 'India') { document.querySelectorAll('.vh-pill').forEach(p => p.remove()); h.hidden = true; h.innerHTML = ''; return; }
    const list = await loadVisas();
    if (key !== lastKey) return;
    const v = list.find(x => norm(x.country) === norm(country)) || list.find(x => norm(x.country).startsWith(norm(country)) || norm(country).startsWith(norm(x.country)));
    if (!v) { document.querySelectorAll('.vh-pill').forEach(p => p.remove()); h.hidden = true; h.innerHTML = ''; return; }
    document.querySelectorAll('.vh-pill').forEach(p => p.remove());
    h.innerHTML = card(v, v.country || country, date);
    h.hidden = false;
    placePill(); setOpen(true);
  }
  let queued = false;
  const soon = () => { if (!queued) { queued = true; setTimeout(() => { queued = false; update(); }, 150); } };
  document.addEventListener('click', e => { if (e.target.closest('[data-vh-open]') && !e.target.closest('#visa-hint')) { const h = document.getElementById('visa-hint'); setOpen(!h?.classList.contains('is-open')); } });
  window.addEventListener('scroll', () => { if (document.getElementById('visa-hint')?.classList.contains('is-open')) placeCard(); }, { passive: true });
  window.addEventListener('resize', placePill);
  // keep the card under its row while the results above it finish loading (the price verdict can grow)
  if ('ResizeObserver' in window) { const ro = new ResizeObserver(() => { if (document.getElementById('visa-hint')?.classList.contains('is-open')) placeCard(); }); const watch = () => { const r = document.getElementById('flight-exact-results'); if (r) ro.observe(r); }; document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', watch) : watch(); }
  phone.addEventListener ? phone.addEventListener('change', placePill) : phone.addListener(placePill);
  function start() {
    const list = document.getElementById('exact-results-list');
    if (list) new MutationObserver(soon).observe(list, { childList: true });
    // also when the results section is shown or hidden (e.g. going back to the search page)
    const watch = document.getElementById('flight-exact-results');
    if (watch) { new MutationObserver(soon).observe(watch, { attributes: true, attributeFilter: ['hidden', 'style', 'class'] }); let p = watch.parentElement; while (p && p !== document.body) { new MutationObserver(soon).observe(p, { attributes: true, attributeFilter: ['hidden', 'style', 'class'] }); p = p.parentElement; } }
    soon();
  }
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', start) : start();
})();
