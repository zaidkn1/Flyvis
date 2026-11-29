/* Flight results on phones (18 Nov 2026), with css/flight-results-phone.css.
   Folds the search form into a one-line summary and puts the fare chart behind a tap.
   Only reads what the page already shows; never changes the search or the fares. */
(() => {
  'use strict';
  const mq = window.matchMedia('(max-width: 680px)');
  const $ = s => document.querySelector(s);
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ARROW = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';
  const PEN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>';
  const CHEV = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';

  function summaryHTML() {
    const oc = ($('#quick-origin-code')?.textContent || '').trim();
    const dc = ($('#quick-destination-code')?.textContent || '').trim();
    const oCity = ($('#quick-origin')?.dataset.airportValue || $('#quick-origin')?.value || '').trim();
    const dCity = ($('#quick-destination')?.dataset.airportValue || $('#quick-destination')?.value || '').trim();
    const date = ($('#quick-departure-label')?.textContent || '').trim().replace(/\s\d{4}$/, '');
    const route = oc && dc ? `${esc(oc)} ${ARROW} ${esc(dc)}` : 'Your search';
    const meta = [date, oCity && dCity ? `${oCity} to ${dCity}` : ''].filter(Boolean).map(esc).join(' · ');
    return `<span class="frp-summary-main"><span class="frp-route">${route}</span><span class="frp-meta">${meta}</span></span><span class="frp-edit">${PEN}<span class="frp-edit-label">Change</span></span>`;
  }

  function setOpen(shell, open) {
    shell.classList.toggle('frp-closed', !open);
    const btn = shell.querySelector('.frp-summary');
    if (!btn) return;
    btn.setAttribute('aria-expanded', String(open));
    const lab = btn.querySelector('.frp-edit-label'); if (lab) lab.textContent = open ? 'Close' : 'Change';
  }

  function refreshSummary() {
    const btn = $('.frp-summary'); if (!btn) return;
    const label = btn.querySelector('.frp-edit-label')?.textContent || 'Change';
    const html = summaryHTML().replace('>Change<', '>' + esc(label) + '<');
    if (btn.dataset.key !== html) { btn.dataset.key = html; btn.innerHTML = html; } // only touch it when something changed (no loop with the observer)
  }

  function setupSearch() {
    const shell = $('#flight-exact-results .results-search-shell'), form = $('#results-quick-search');
    if (!shell || !form || shell.querySelector('.frp-summary')) return;
    const btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'frp-summary';
    btn.setAttribute('aria-controls', 'results-quick-search');
    btn.innerHTML = summaryHTML();
    shell.insertBefore(btn, shell.firstChild);
    btn.addEventListener('click', () => setOpen(shell, shell.classList.contains('frp-closed')));
    setOpen(shell, false);
    // fold again once a new search has been sent
    form.addEventListener('submit', () => setTimeout(() => { setOpen(shell, false); refreshSummary(); }, 50));
    ['input', 'change', 'click'].forEach(t => form.addEventListener(t, () => setTimeout(refreshSummary, 60)));
  }

  function setupVerdict() {
    const card = $('#results-verdict .rv-card');
    if (!card || card.querySelector('.frp-chart-toggle') || !card.querySelector('.rv-spark')) return;
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'frp-chart-toggle'; b.setAttribute('aria-expanded', 'false');
    b.innerHTML = `<span>Why, and past prices</span>${CHEV}`;
    b.addEventListener('click', () => {
      const open = card.classList.toggle('frp-chart-open');
      b.setAttribute('aria-expanded', String(open));
      b.firstElementChild.textContent = open ? 'Show less' : 'Why, and past prices';
    });
    (card.querySelector('.rv-copy') || card).appendChild(b);
  }

  function headerHeight() {
    const h = $('#flyvis-site-header');
    document.documentElement.style.setProperty('--frp-top', (h ? Math.round(h.getBoundingClientRect().height) : 73) + 'px');
  }

  function apply() {
    document.body.classList.toggle('frp-on', mq.matches);
    if (!mq.matches) return;
    headerHeight(); setupSearch(); setupVerdict(); refreshSummary();
  }

  function start() {
    apply();
    mq.addEventListener ? mq.addEventListener('change', apply) : mq.addListener(apply);
    const root = $('#flight-exact-results');
    if (root) new MutationObserver(() => { if (mq.matches) { setupSearch(); setupVerdict(); refreshSummary(); } }).observe(root, { childList: true, subtree: true });
    window.addEventListener('resize', () => mq.matches && headerHeight());
  }
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', start) : start();
})();
