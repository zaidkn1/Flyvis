/* Homepage motion: headings that rise line by line, a hero window that responds to the
   pointer and the scroll, parallax photos, tilting destination cards, smooth FAQ answers
   and a footer flight path that draws itself. Everything stops for reduced motion. */
(function () {
  'use strict';
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)');
  const ease = 'cubic-bezier(.2,.7,.2,1)';
  if (reduced.matches) { document.documentElement.classList.add('motion-off'); return; }
  document.documentElement.classList.add('motion-on');

  const onView = (els, fn, opts = { threshold: .25 }) => {
    if (!('IntersectionObserver' in window)) { els.forEach(fn); return; }
    const io = new IntersectionObserver(entries => entries.forEach(e => { if (e.isIntersecting) { io.unobserve(e.target); fn(e.target); } }), opts);
    els.forEach(el => io.observe(el));
  };

  /* 1. Section headings rise in, one line at a time. */
  function splitHeadings() {
    const heads = [...document.querySelectorAll('main h2')].filter(h => !h.closest('.fare-meter'));
    heads.forEach(h => {
      // Decorative drawings that sit directly in the heading stay outside the animated lines.
      const extras = [...h.children].filter(el => el.tagName.toLowerCase() === 'svg');
      extras.forEach(el => el.remove());
      const parts = h.innerHTML.split(/<br\s*\/?>/i);
      h.innerHTML = parts.map((p, i) => `<span class="mline" style="--i:${i}">${p}</span>`).join('<br>');
      extras.forEach(el => h.append(el));
      h.classList.add('mlines');
    });
    onView(heads, h => h.classList.add('mlines-in'), { threshold: .4 });
  }

  /* 2. Hero window: a gentle tilt towards the pointer, and a slower scroll than the page. */
  function heroWindow() {
    const win = document.querySelector('.hero-window'), frame = win?.querySelector('.window-frame'), tag = win?.querySelector('.window-tag');
    if (!win || !frame) return;
    let tx = 0, ty = 0, cx = 0, cy = 0, raf = 0;
    const hero = document.querySelector('.sky-opening');
    function loop() {
      cx += (tx - cx) * .08; cy += (ty - cy) * .08;
      frame.style.setProperty('--tilt-x', `${(-cy * 5).toFixed(2)}deg`);
      frame.style.setProperty('--tilt-y', `${(cx * 7).toFixed(2)}deg`);
      if (tag) tag.style.setProperty('--swing', `${(cx * 6).toFixed(2)}deg`);
      raf = Math.abs(tx - cx) + Math.abs(ty - cy) > .001 ? requestAnimationFrame(loop) : 0;
    }
    if (finePointer.matches && hero) {
      hero.addEventListener('pointermove', e => {
        const r = win.getBoundingClientRect();
        tx = Math.max(-1, Math.min(1, (e.clientX - (r.left + r.width / 2)) / (window.innerWidth / 2)));
        ty = Math.max(-1, Math.min(1, (e.clientY - (r.top + r.height / 2)) / (window.innerHeight / 2)));
        if (!raf) raf = requestAnimationFrame(loop);
      });
      hero.addEventListener('pointerleave', () => { tx = 0; ty = 0; if (!raf) raf = requestAnimationFrame(loop); });
    }
  }

  /* 3. Parallax: hero window drifts slower than the page; the Singapore photo pans. */
  function parallax() {
    const win = document.querySelector('.hero-window');
    const escImg = document.querySelector('.escape-image>img'), esc = document.querySelector('.escape-image');
    let ticking = false;
    function update() {
      ticking = false;
      const y = window.scrollY;
      if (win && y < window.innerHeight * 1.2) win.style.setProperty('--para', `${(y * .12).toFixed(1)}px`);
      if (escImg && esc) {
        const r = esc.getBoundingClientRect(), vh = window.innerHeight;
        if (r.bottom > 0 && r.top < vh) {
          const p = (r.top + r.height / 2 - vh / 2) / vh;
          escImg.style.setProperty('--pan', `${(p * -60).toFixed(1)}px`);
        }
      }
    }
    window.addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
    update();
  }

  /* 4. Destination cards tilt towards the pointer, with a soft light following it. */
  function cardTilt() {
    const grid = document.getElementById('destination-grid');
    if (!grid || !finePointer.matches) return;
    grid.addEventListener('pointermove', e => {
      const card = e.target.closest('.destination-card'); if (!card) return;
      const r = card.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
      card.style.setProperty('--rx', `${((.5 - y) * 8).toFixed(2)}deg`);
      card.style.setProperty('--ry', `${((x - .5) * 10).toFixed(2)}deg`);
      card.style.setProperty('--gx', `${(x * 100).toFixed(1)}%`); card.style.setProperty('--gy', `${(y * 100).toFixed(1)}%`);
      card.classList.add('is-tilting');
    });
    grid.addEventListener('pointerout', e => {
      const card = e.target.closest('.destination-card');
      if (card && !card.contains(e.relatedTarget)) { card.classList.remove('is-tilting'); card.style.removeProperty('--rx'); card.style.removeProperty('--ry'); }
    });
  }

  /* 5. FAQ answers open and close smoothly instead of snapping. */
  function smoothFaq() {
    document.querySelectorAll('.faq-list details').forEach(d => {
      const summary = d.querySelector('summary'), body = summary?.nextElementSibling;
      if (!summary || !body) return;
      let anim = null;
      summary.addEventListener('click', e => {
        e.preventDefault();
        anim?.cancel();
        if (!d.open) {
          d.open = true;
          const h = body.scrollHeight;
          anim = body.animate([{ height: '0px', opacity: 0 }, { height: `${h}px`, opacity: 1 }], { duration: 380, easing: ease });
        } else {
          const h = body.scrollHeight;
          anim = body.animate([{ height: `${h}px`, opacity: 1 }, { height: '0px', opacity: 0 }], { duration: 300, easing: ease });
          anim.onfinish = () => { d.open = false; };
        }
      });
    });
  }

  /* 6. Footer: the dotted flight path draws across, then the plane lands on it. */
  function footerTrail() {
    const trail = document.querySelector('.fun-footer-trail');
    const footer = document.querySelector('.site-footer');
    if (trail && footer) onView([footer], () => trail.classList.add('trail-in'), { threshold: .3 });
  }

  /* 7. Roadmap stops and trust figures settle in with a little stagger. */
  function staggers() {
    const strip = document.querySelector('.trust-strip');
    if (strip) onView([strip], el => el.classList.add('trust-in'), { threshold: .4 });
  }

  function init() { splitHeadings(); heroWindow(); parallax(); cardTilt(); smoothFaq(); footerTrail(); staggers(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true }); else init();
  reduced.addEventListener?.('change', e => { if (e.matches) { document.documentElement.classList.remove('motion-on'); document.documentElement.classList.add('motion-off'); } });
})();
