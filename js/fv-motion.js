/* Site-wide entrance motion. Each kind of element gets its own movement as it scrolls into view
   (rise, pop, swing, cascade, sweep, fill...), so pages don't all move the same way. Works on
   content other scripts add later. Skipped entirely for reduced motion. */
(() => {
  'use strict';
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window)) return;
  const root = document.documentElement;
  // [selector, animation, stagger between siblings in ms]
  const MAP = [
    // Why Flyvo
    ['.why-hero h1', 'rise'], ['.why-lede', 'fade-up', 0, 150], ['.why-ctas', 'fade-up', 0, 260],
    ['.why-promise', 'swing', 0, 200], ['.wp-cover', 'pop', 0, 700],
    ['.why .why-hand', 'scribble'], ['.why h2', 'rise'],
    ['.why-road', 'road'], ['.why-road li', 'pop', 140, 300],
    ['.vs-alone', 'fade-left'], ['.vs-flyvis', 'slide-r', 0, 150], ['.vs-flyvis li', 'tick', 110, 500],
    ['.why-watch li', 'rise', 120], ['.why-card', 'fan', 110],
    // Visa catalog
    ['.visa-assurance .visa-shell > *', 'slide-l', 110], ['.visa-help', 'swing'],
    // Visa country page
    ['.vd-strip > span', 'slide-l', 90, 300], ['.vd-ac-note', 'fade-up', 0, 700],
    ['.vd-glance', 'rise'], ['.vd-opt', 'flip', 120, 150], ['.vd-facts-grid > div', 'fade-up', 80, 300],
    ['.vd-land h2', 'rise'], ['.vd-acard', 'slide-r'], ['.paper-check-row', 'cascade', 70],
    ['.visa-process-steps li', 'pop', 140], ['.visa-flight-card', 'swing'], ['.detail-sidebar-card', 'fade-up'],
    // Place guides
    ['.dg-facts > div', 'pop', 80, 250], ['.guide-planner', 'sweep'], ['.dg-months li', 'fill', 45],
    ['.guide-highlights article', 'slide-r', 120], ['.guide-notes', 'swing'], ['.dg-tips li', 'rise', 110, 250],
    ['.more-places .destination-card', 'fan', 110],
    // Flight start page
    ['#smart-pane-1 .opt4-trust-cell', 'rise', 110, 400], ['#smart-pane-1 .opt4-callout-card', 'swing', 0, 500],
    ['#smart-pane-1 .opt4-logo-item', 'fade-up', 60, 300],
    // Explore
    ['.xp-col', 'slide-l', 90], ['.xp-head', 'rise'],
    // Homepage (only parts that don't already have their own motion)
    ['.sky-home .why-notebook', 'swing', 0, 200], ['.sky-home .why-question-tabs button', 'pop', 90, 150],
    ['.sky-home .faq-list details', 'cascade', 80], ['.sky-home .meter-dial-wrap', 'pop', 0, 150],
    ['.sky-home .meter-routes > *', 'slide-r', 80, 250], ['.sky-home .why-handwritten', 'scribble', 0, 400],
    ['.sky-home .faq-heading .fun-hand-tag', 'scribble'],
    // Flight results and booking steps
    ['#results-date-strip', 'fade-up'], ['#results-verdict .rv-card', 'rise'], ['.fr-row', 'cascade', 60],
    ['.rf-lock-banner', 'sweep'], ['.boarding-review-ticket', 'swing', 0, 150], ['.fare-history-panel', 'rise'],
    ['.traveler-page-header', 'rise'], ['.traveler-contact', 'fade-up', 0, 200], ['.traveler-page-actions', 'fade-up', 0, 300],
    ['.payment-page-header', 'rise'], ['.payment-method-tabs', 'slide-l', 0, 150], ['.payment-summary', 'swing', 0, 250],
    // My flights, wallet, arrival card
    ['.mf-header', 'rise'], ['.mf-toolbar', 'fade-up', 0, 150], ['.mf-trip', 'fan', 100],
    ['.mw-header', 'rise'], ['.mw-tabs', 'fade-up', 0, 150], ['.mw-advisory-banner', 'sweep'], ['.mw-doc-card', 'fan', 90], ['.mw-empty-hero', 'pop'],
    ['.ac-hero-content', 'rise'], ['.ac-stat-pill', 'slide-l', 90, 200], ['.ac-mini-card', 'pop', 90], ['.ac-req-card', 'fan', 90],
    ['.ac-overview-section', 'fade-up'], ['.ac-form-box', 'rise']
  ];
  root.classList.add('fm-on');
  const io = new IntersectionObserver(entries => entries.forEach(e => {
    if (!e.isIntersecting) return;
    arrive(e.target);
  }), { threshold: 0, rootMargin: '0px 0px -6% 0px' });
  function arrive(el) {
    io.unobserve(el);
    el.classList.add('fm-in');
    // Hand the element back to its own styles (hover transitions etc.) once it has arrived.
    const done = (parseFloat(el.style.getPropertyValue('--fm-d')) || 0) * 1000 + 1400;
    setTimeout(() => { el.classList.remove('fm', ...[...el.classList].filter(c => c.startsWith('fm-'))); el.style.removeProperty('--fm-d'); }, done);
  }
  // Tall sections and fast scrolling: anything already above the bottom of the screen is shown straight away,
  // so nothing stays faded after you've scrolled to (or past) it.
  let sweep = 0;
  const showPassed = () => { sweep = 0; document.querySelectorAll('.fm:not(.fm-in)').forEach(el => { if (el.getBoundingClientRect().top < innerHeight) arrive(el); }); };
  addEventListener('scroll', () => { if (!sweep) sweep = requestAnimationFrame(showPassed); }, { passive: true });

  function scan() {
    MAP.forEach(([sel, kind, step = 0, base = 0]) => {
      const counts = new Map();
      document.querySelectorAll(sel).forEach(el => {
        if (el.dataset.fm) return;
        el.dataset.fm = '1';
        const n = counts.get(el.parentElement) || 0; counts.set(el.parentElement, n + 1);
        el.classList.add('fm', `fm-${kind}`);
        el.style.setProperty('--fm-d', `${(base + Math.min(n, 8) * step) / 1000}s`);
        io.observe(el);
      });
    });
  }
  let t = 0;
  const later = () => { clearTimeout(t); t = setTimeout(scan, 60); };
  const start = () => { scan(); new MutationObserver(later).observe(document.body, { childList: true, subtree: true }); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true }); else start();
})();
