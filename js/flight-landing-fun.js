/* Flight start screen: marks the body while the start screen is showing (so the header can
   match the homepage there) and adds two small drawings. Search and booking logic untouched. */
(() => {
  'use strict';
  function init() {
    const pane = document.getElementById('smart-pane-1');
    if (!pane) return;
    const sync = () => document.body.classList.toggle('fl-landing', getComputedStyle(pane).display !== 'none');
    new MutationObserver(sync).observe(pane, { attributes: true, attributeFilter: ['style', 'class', 'hidden'] });
    sync();
    const head = pane.querySelector('.opt4-heading-wrap');
    if (head && !head.querySelector('.fl-doodle')) head.insertAdjacentHTML('beforeend',
      '<svg class="fl-doodle fl-d-plane" viewBox="0 0 170 80" aria-hidden="true"><path class="fl-dash" d="M4 70c26 4 48-6 52-22 4-17-14-24-22-12-9 13 9 27 37 21 26-6 50-24 72-40"/><path d="M166 14l-29 6 9 7-1 11 7-8 10 6zM146 27l11-7"/></svg>');
    const callout = pane.querySelector('.opt4-callout-card');
    if (callout && !callout.querySelector('.fl-doodle')) callout.insertAdjacentHTML('beforeend',
      '<svg class="fl-doodle fl-d-sun" viewBox="0 0 80 80" aria-hidden="true"><circle cx="40" cy="40" r="13" class="fl-fill-sun"/><path d="M40 8v10M40 62v10M8 40h10M62 40h10M17 17l7 7M56 56l7 7M63 17l-7 7M24 56l-7 7"/></svg>');
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true }); else init();
})();
