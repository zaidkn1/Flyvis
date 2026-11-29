/* Flight results and flight preview (18 Nov 2026): keep the flight loading screen up until the
   fare graph is ready, so the page appears in one go instead of the graph popping in later.
   Desktop and phone. Watches for the graphs' own "still loading" placeholders:
     results page  -> .rv-card.rv-loading          (Flyvo says / fare verdict)
     flight preview -> .fare-chart-empty.is-loading (fare history chart)
   While one is on the page the loading screen stays; when it's gone (graph drawn, or the graph said
   it has no history) the page shows. Never waits more than 15 seconds, so a slow or failed graph
   can't block the page. Does not change any fare, search or booking logic. */
(() => {
  'use strict';
  const MAX_WAIT = 15000;
  const LOADING = '.rv-card.rv-loading, .fare-chart-empty.is-loading';
  const overlay = document.getElementById('ota-scanner-overlay');
  if (!overlay) return;

  const css = document.createElement('style');
  css.textContent = '#ota-scanner-overlay.fsl-hold{display:flex!important;background:#fbfaf6!important}';
  document.head.appendChild(css);

  let holding = false, openedByUs = false, timer = 0, queued = false;
  const visible = el => !!(el && el.getClientRects().length && !el.closest('[hidden]'));
  const gaveUp = new WeakSet(); // placeholders we already waited 15 s for: don't hold for them again
  const loadingNow = () => [...document.querySelectorAll(LOADING)].filter(el => visible(el) && !gaveUp.has(el));
  const graphLoading = () => loadingNow().length > 0;
  const shownByPage = () => overlay.style.display && overlay.style.display !== 'none';

  function hold() {
    if (holding) return;
    holding = true;
    openedByUs = !shownByPage();
    overlay.classList.add('fsl-hold', 'is-on');
    if (openedByUs) overlay.style.display = 'flex'; // lets the loading screen fill in the route and messages
    clearTimeout(timer);
    timer = setTimeout(() => { loadingNow().forEach(el => gaveUp.add(el)); release(); }, MAX_WAIT);
  }

  function release() {
    if (!holding) return;
    holding = false;
    clearTimeout(timer);
    overlay.classList.remove('fsl-hold');
    if (openedByUs) overlay.style.display = 'none';
    if (!shownByPage()) overlay.classList.remove('is-on');
    openedByUs = false;
  }

  function check() {
    queued = false;
    if (graphLoading()) {
      hold();
      // the flight search has finished but the graph hasn't: say what we're waiting for
      if (!shownByPage() || openedByUs) {
        const m = overlay.querySelector('[data-fsl-msg]');
        if (m && m.textContent !== 'Checking past fares for this route') m.textContent = 'Checking past fares for this route';
      }
    } else release();
  }
  const soon = () => { if (!queued) { queued = true; requestAnimationFrame(check); } };

  new MutationObserver(soon).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'hidden', 'style'] });
  soon();
})();
