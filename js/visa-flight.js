/* Visa detail: "lock today's fare" card. Links the destination's main airport into the flight search. */
(function () {
  'use strict';
  // Main gateway per country, limited to airports the flight search knows (unknown codes would fall back elsewhere).
  const GATEWAY = {
    AE: ['DXB', 'Dubai'], QA: ['DOH', 'Doha'], BH: ['BAH', 'Bahrain'], KW: ['KWI', 'Kuwait City'], OM: ['MCT', 'Muscat'], SA: ['RUH', 'Riyadh'],
    SG: ['SIN', 'Singapore'], MY: ['KUL', 'Kuala Lumpur'], TH: ['BKK', 'Bangkok'], ID: ['DPS', 'Bali'], VN: ['SGN', 'Ho Chi Minh City'], PH: ['MNL', 'Manila'],
    HK: ['HKG', 'Hong Kong'], TW: ['TPE', 'Taipei'], JP: ['NRT', 'Tokyo'], KR: ['ICN', 'Seoul'], CN: ['PEK', 'Beijing'],
    MV: ['MLE', 'Malé'], LK: ['CMB', 'Colombo'], NP: ['KTM', 'Kathmandu'], BD: ['DAC', 'Dhaka'],
    GB: ['LHR', 'London'], FR: ['CDG', 'Paris'], DE: ['FRA', 'Frankfurt'], NL: ['AMS', 'Amsterdam'], CH: ['ZRH', 'Zurich'], IT: ['FCO', 'Rome'],
    ES: ['MAD', 'Madrid'], AT: ['VIE', 'Vienna'], BE: ['BRU', 'Brussels'], IE: ['DUB', 'Dublin'], DK: ['CPH', 'Copenhagen'], SE: ['ARN', 'Stockholm'], TR: ['IST', 'Istanbul'],
    US: ['JFK', 'New York'], CA: ['YYZ', 'Toronto'], AU: ['SYD', 'Sydney'], NZ: ['AKL', 'Auckland'],
    EG: ['CAI', 'Cairo'], ZA: ['JNB', 'Johannesburg'], KE: ['NBO', 'Nairobi'], MU: ['MRU', 'Mauritius']
  };
  const ORIGINS = [['DEL', 'New Delhi'], ['BOM', 'Mumbai'], ['BLR', 'Bengaluru'], ['MAA', 'Chennai'], ['HYD', 'Hyderabad'], ['CCU', 'Kolkata'], ['COK', 'Kochi'], ['AMD', 'Ahmedabad'], ['PNQ', 'Pune'], ['GOI', 'Goa']];
  const KEY = 'flyvis_home_airport';
  const store = { get() { try { return localStorage.getItem(KEY); } catch (_) { return null; } }, set(v) { try { localStorage.setItem(KEY, v); } catch (_) {} } };
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function countryCode() {
    try { if (typeof currentVisaData !== 'undefined' && currentVisaData && currentVisaData.countryCode) return String(currentVisaData.countryCode).toUpperCase(); } catch (_) {}
    return '';
  }
  function iso(d) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }

  function render(host) {
    const code = countryCode(), gate = GATEWAY[code];
    if (!gate) { host.hidden = true; host.innerHTML = ''; host.dataset.for = ''; return; }
    if (host.dataset.for === code) return;
    host.dataset.for = code;
    const [airport, city] = gate;
    const saved = store.get(), from = ORIGINS.some(o => o[0] === saved) ? saved : 'DEL';
    const tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate() + 1);
    host.hidden = false;
    host.innerHTML = `
      <div class="vf-intro"><span class="vf-tag">flying there?</span>
      <h3>Lock today’s fare to <em>${esc(city)}.</em></h3>
      <p>Pay today’s fare for the flight you want. We watch it and book at the best moment, and if the price rises, we cover it.</p></div>
      <form class="vf-form" novalidate>
        <label><span>From</span><select name="from">${ORIGINS.map(([c, n]) => `<option value="${c}" ${c === from ? 'selected' : ''}>${esc(n)} (${c})</option>`).join('')}</select></label>
        <label><span>To</span><output>${esc(city)} (${airport})</output></label>
        <label class="vf-date"><span>Departure <small>optional</small></span><input type="date" name="date" min="${iso(tomorrow)}"></label>
        <button type="submit">Find flights to ${airport} <span aria-hidden="true">→</span></button>
      </form>`;
    const form = host.querySelector('form');
    form.addEventListener('submit', e => {
      e.preventDefault();
      const f = form.elements.from.value, d = form.elements.date.value;
      store.set(f);
      const q = new URLSearchParams({ from: f, to: airport });
      if (d && d >= iso(tomorrow)) q.set('date', d);
      location.href = `/flights?${q}`;
    });
  }

  function init() {
    const card = document.getElementById('sidebar-card');
    if (!card) return;
    const host = document.createElement('section');
    host.className = 'visa-flight-card'; host.id = 'visa-flight-card'; host.hidden = true; host.setAttribute('aria-label', 'Flights to this destination');
    card.after(host);
    const watch = document.getElementById('sidebar-country');
    const update = () => render(host);
    if (watch) new MutationObserver(update).observe(watch, { childList: true, characterData: true, subtree: true });
    update(); setTimeout(update, 600);
    // The sidebar runs full width on some layouts; lay the card out in one row there.
    const fit = () => host.classList.toggle('vf-wide', host.getBoundingClientRect().width > 860);
    if ('ResizeObserver' in window) new ResizeObserver(fit).observe(host); else { fit(); addEventListener('resize', fit); }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true }); else init();
})();
