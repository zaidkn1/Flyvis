/* Flight search box fixes (r88, r89). */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const catalog = () => (typeof OTA_AIRPORTS !== 'undefined' ? OTA_AIRPORTS : []);
  const byCode = code => catalog().find(a => a.code === code) || null;
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // One-way only: whatever asks for a round trip, keep the search one-way.
  if (typeof window.selectFvTripType === 'function') {
    const orig = window.selectFvTripType;
    window.selectFvTripType = function () { return orig.call(this, 'oneway', 'One-way'); };
    try { if (window.FlyvisOtaState && FlyvisOtaState.route) FlyvisOtaState.route.tripType = 'oneway'; } catch (e) { }
  }

  // Better ranking: exact code, then cities that start with what was typed, then words that start with it,
  // and only then matches in the middle of a word (so "Lon" shows London before Shillong).
  const words = s => s.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  function score(a, q, tokens) {
    const city = a.city.toLowerCase(), code = a.code.toLowerCase();
    if (code === q) return 0;
    if (city === q) return 1;
    if (city.startsWith(q)) return 2;
    const all = [...words(a.city), ...words(a.name), ...words(a.country), code];
    const starts = tokens.every(t => all.some(w => w.startsWith(t)));
    if (starts && words(a.city).some(w => w.startsWith(tokens[0]))) return 3;
    if (starts && words(a.name).some(w => w.startsWith(tokens[0]))) return 4;
    if (starts) return 5;
    const full = `${a.city} ${a.code} ${a.name} ${a.country}`.toLowerCase();
    return tokens.every(t => full.includes(t)) ? 6 : -1;
  }
  window.handleAirportSearch = function (query, type) {
    const dropdown = $(`${type}-airport-dropdown`);
    if (!dropdown) return;
    const q = String(query || '').trim().toLowerCase().replace(/[()]/g, ' ').replace(/\s+/g, ' ').trim();
    let matches;
    if (q.length < 2) matches = catalog().slice(0, 10);
    else {
      const tokens = q.split(' ');
      matches = catalog().map((a, i) => ({ a, i, s: score(a, q, tokens) }))
        .filter(x => x.s >= 0).sort((x, y) => x.s - y.s || x.i - y.i).slice(0, 12).map(x => x.a);
    }
    if (!matches.length) {
      dropdown.innerHTML = '<div style="padding:12px; text-align:center; color:#64748B; font-size:12px;">No airports found</div>';
      dropdown.style.display = 'block';
      return;
    }
    dropdown.innerHTML = matches.map(a => `
    <div class="airport-item" data-code="${esc(a.code)}">
      <div class="airport-item-code">${esc(a.code)}</div>
      <div style="flex:1;">
        <div class="airport-item-city">${esc(a.city)} <span style="font-size:11px; font-weight:500; color:#64748B;">• ${esc(a.country)}</span></div>
        <div class="airport-item-name">${esc(a.name)}</div>
      </div>
    </div>`).join('');
    dropdown.querySelectorAll('.airport-item').forEach(item => item.addEventListener('click', () => {
      const a = byCode(item.dataset.code);
      if (a && typeof selectOtaAirport === 'function') selectOtaAirport(a.code, a.city, type);
    }));
    dropdown.style.display = 'block';
  };

  // Each field remembers the airport that is really chosen (the hidden code), so the text never disagrees with it.
  const fresh = { orig: false, dest: false };
  function showChosen(type) {
    const input = $(`ota-${type}-input`), sub = $(`ota-${type}-subname`), a = byCode(($(`ota-${type}-code`) || {}).value);
    if (!input || !a) return;
    input.value = `${a.city} (${a.code})`;
    if (sub) { sub.textContent = a.name; sub.classList.remove('fv-sub-hint'); }
  }
  if (typeof window.selectOtaAirport === 'function') {
    const origSelect = window.selectOtaAirport;
    window.selectOtaAirport = function (code, city, type) {
      const r = origSelect.apply(this, arguments);
      showChosen(type); fresh[type] = document.activeElement === $(`ota-${type}-input`);
      return r;
    };
  }

  function wire(type) {
    const input = $(`ota-${type}-input`), sub = $(`ota-${type}-subname`);
    if (!input || input.dataset.fvClear) return;
    input.dataset.fvClear = '1';
    input.placeholder = 'City or airport';
    input.addEventListener('focus', () => { fresh[type] = !!input.value; });
    input.addEventListener('input', e => {
      if (e.isTrusted) fresh[type] = false;
      // While the customer is typing a new airport, don't keep showing the old airport's name underneath.
      if (sub) { sub.textContent = input.value.trim() ? 'Pick an airport from the list' : 'Type a city or airport'; sub.classList.add('fv-sub-hint'); }
    });
    // One Backspace (or Delete) clears the chosen airport, so the customer can type a new one straight away.
    input.addEventListener('keydown', e => {
      if ((e.key !== 'Backspace' && e.key !== 'Delete') || e.ctrlKey || e.metaKey || e.altKey) return;
      if (!fresh[type] || !input.value) return;
      e.preventDefault();
      fresh[type] = false;
      input.value = '';
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    // Leaving the field without picking a new airport puts the chosen one back.
    input.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== input) showChosen(type); }, 250));
  }

  function start() {
    const css = document.createElement('style');
    css.textContent = '.opt4-subname.fv-sub-hint{color:#94A3B8!important;font-style:normal}';
    document.head.appendChild(css);
    wire('orig'); wire('dest');
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
