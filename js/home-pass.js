/* Boarding pass slides in along its dashed line, then gets stamped. */
(() => {
  const bp = document.getElementById('boarding-pass');
  if (!bp) return;
  if (!('IntersectionObserver' in window) || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { bp.classList.add('in'); return; }
  const io = new IntersectionObserver(es => { if (es[0].isIntersecting) { bp.classList.add('in'); io.disconnect(); } }, { threshold: .3 });
  io.observe(bp);
})();
