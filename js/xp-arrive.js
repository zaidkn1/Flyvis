/* Explore page arrival after the homepage scene opened out: the same title card is on screen,
   then the photos drift away, the words lift, and the page shows through. Loaded early in <head>. */
(() => {
  let a = null;
  try { a = JSON.parse(sessionStorage.getItem('flyvis-explore-arrive') || 'null'); sessionStorage.removeItem('flyvis-explore-arrive'); } catch (_) {}
  if (!a || Date.now() - a.t > 6000 || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const root = document.documentElement;
  root.classList.add('xp-arriving');
  const esc = v => String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const SPOT = a.small ? [[-.2, -.3, -7], [.2, -.2, 6], [-.2, .2, 5], [.2, .3, -5]] : [[-.34, -.22, -7], [.31, -.25, 6], [-.29, .25, 5], [.33, .22, -5]];
  const start = () => {
    const o = document.createElement('div'); o.className = 'wk-to-explore';
    const k = 1;
    o.innerHTML = `<div class="wk-te-pics">${(a.pics || []).map((src, i) => `<img src="${esc(src)}" alt="" style="transform:translate(${(SPOT[i][0] * innerWidth * k).toFixed(0)}px,${(SPOT[i][1] * innerHeight).toFixed(0)}px) rotate(${SPOT[i][2]}deg)">`).join('')}</div><p><em>Explore</em> all ${Number(a.n) || ''} places</p>`;
    document.body.appendChild(o);
    root.classList.remove('xp-arriving');
    const ease = 'cubic-bezier(.65,0,.35,1)';
    o.querySelectorAll('img').forEach((im, i) => {
      const [x, y, r] = SPOT[i];
      im.animate([{ transform: im.style.transform, opacity: 1 },
        { transform: `translate(${(x * innerWidth * k * 1.7).toFixed(0)}px,${(y * innerHeight * 1.9).toFixed(0)}px) rotate(${r * 2}deg) scale(.85)`, opacity: 0 }],
        { duration: 700, delay: 60 + i * 40, easing: ease, fill: 'forwards' });
    });
    o.querySelector('p').animate([{ transform: 'none', opacity: 1 }, { transform: 'translateY(-46px)', opacity: 0 }], { duration: 560, delay: 120, easing: ease, fill: 'forwards' });
    o.animate([{ clipPath: 'inset(0 0 0 0)' }, { clipPath: 'inset(0 0 100% 0)' }], { duration: 760, delay: 380, easing: 'cubic-bezier(.76,0,.24,1)', fill: 'forwards' }).onfinish = () => o.remove();
  };
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start, { once: true });
})();
