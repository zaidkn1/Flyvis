/* Start a refreshed homepage at the opening scene, rather than restoring scroll. */
(function () {
  'use strict';
  const navigation = performance.getEntriesByType('navigation')[0];
  if (navigation?.type !== 'reload') return;

  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  // A section fragment would otherwise move the refreshed page below the hero.
  if (location.hash) history.replaceState(history.state, '', location.pathname + location.search);

  const startAtTop = () => window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  startAtTop();
  window.addEventListener('pageshow', () => {
    startAtTop();
    requestAnimationFrame(startAtTop);
  }, { once: true });
})();
