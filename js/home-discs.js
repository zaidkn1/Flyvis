/* Homepage "window seat" section as an endless arc of discs (inspired by a disc-library layout):
   each place is printed on a 3D disc; discs come in from off-screen along an arc, turn on their
   own, and can be nudged by scrolling, dragged, or stepped. Clicking a disc opens its guide. */
(() => {
  'use strict';
  const data = window.FlyvisHomeDemoData, facts = window.FlyvisDestinationFacts || {};
  const section = document.getElementById('destinations');
  if (!data || !section) return;
  const IDS = ['bali', 'japan', 'dubai', 'singapore', 'thailand', 'maldives', 'turkey', 'seoul'];
  const places = IDS.map(id => data.destinations.find(d => d.id === id)).filter(Boolean);
  if (places.length < 3) return;
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const photo = f => /^(https?:\/\/|assets\/)/.test(String(f || '')) ? f : `assets/home-demo/${f}`;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const small = window.matchMedia('(max-width: 760px)');
  const N = places.length;

  function visa(country) {
    // Same live visa list as the Visas page (data.js); the built-in list only if data.js isn't on the page.
    const all = typeof FRESH_ALL_COUNTRIES_DATA !== 'undefined' && Array.isArray(FRESH_ALL_COUNTRIES_DATA) ? FRESH_ALL_COUNTRIES_DATA : [];
    const v = typeof fvVisaFor === 'function' ? fvVisaFor(country) : all.find(r => r && r.country === country && r.active !== false);
    if (!v) return '';
    const t = typeof fvVisaType === 'function' ? fvVisaType(v.visaType) : String(v.visaType || '').replace(/^E-Visa$/i, 'e-Visa').replace(/ Visa$/, ' visa');
    if (/free|not required|no visa/i.test(t)) return 'Visa-free';
    const time = typeof fvTidyUnits === 'function' ? fvTidyUnits(v.processingTime) : String(v.processingTime || '').replace(/\s*-\s*/g, '–').replace(/Working Days/i, 'working days').replace(/Days/, 'days').replace(/Hours/, 'hours');
    return [t, time && `~${time}`].filter(Boolean).join(' · ');
  }
  const fly = id => (facts[id]?.fly || '').replace(/^About /, '').split(/[;,]/)[0];

  /* ---------- markup ---------- */
  const stage = document.createElement('div');
  stage.className = 'disc-scene';
  stage.innerHTML = `<div class="disc-sticky">
    <div class="disc-info" aria-live="polite"></div>
    <div class="disc-track" role="listbox" aria-label="Destinations" tabindex="0">
      ${places.map((d, i) => `<a class="disc" href="/destination?place=${encodeURIComponent(d.id)}" role="option" aria-label="${esc(d.name)}, ${esc(d.country)}: open the guide" data-i="${i}" tabindex="-1" draggable="false">
        <span class="disc-body">
          <span class="disc-edge" style="--z:-9px"></span><span class="disc-edge" style="--z:-6px"></span><span class="disc-edge" style="--z:-3px"></span>
          <span class="disc-face"><img src="${esc(photo(d.image))}" alt="" loading="${i < 3 || i === N - 1 ? 'eager' : 'lazy'}" decoding="async" draggable="false"></span>
          <span class="disc-print"><strong>${esc(d.name)}</strong><em>flyvis</em></span>
          <span class="disc-shine"></span><span class="disc-hub"></span>
        </span><span class="disc-shadow"></span></a>`).join('')}
    </div>
    <div class="disc-foot"><div class="disc-dots" role="tablist" aria-label="Choose a place">${places.map((d, i) => `<button type="button" role="tab" data-go="${i}" aria-label="${esc(d.name)}"></button>`).join('')}</div>
      <p class="disc-quote"></p>
      <div class="disc-arrows"><button type="button" data-step="-1" aria-label="Previous place">←</button><button type="button" data-step="1" aria-label="Next place">→</button></div></div>
  </div>`;
  section.querySelector('.section-heading')?.after(stage);
  document.body.classList.add('has-discs');
  const lede = section.querySelector('.section-heading > p');
  if (lede) lede.innerHTML = `${N} favourites, each with its visa basics. <br>Scroll over the discs to spin them, tap one for the guide.`;

  const sticky = stage.querySelector('.disc-sticky'), track = stage.querySelector('.disc-track'), discs = [...stage.querySelectorAll('.disc')];
  const info = stage.querySelector('.disc-info'), quote = stage.querySelector('.disc-quote');
  const wrap = i => ((i % N) + N) % N;
  let pos = 0, target = 0, active = -1, raf = 0, last = 0;

  function showInfo(i) {
    const d = places[i], f = facts[d.id] || {};
    info.innerHTML = `<p class="disc-count">${String(i + 1).padStart(2, '0')} / ${String(N).padStart(2, '0')}</p>
      <h3>${esc(d.name)}</h3>
      <dl><div><dt>Country</dt><dd>${esc(d.country)}</dd></div>
      ${visa(d.visa) ? `<div><dt>Visa</dt><dd>${esc(visa(d.visa))}</dd></div>` : ''}
      ${fly(d.id) ? `<div><dt>From Delhi</dt><dd>${esc(fly(d.id))}</dd></div>` : ''}
      ${f.best ? `<div><dt>Best time</dt><dd>${esc(f.best)}</dd></div>` : ''}</dl>
      <a class="disc-open" href="/destination?place=${encodeURIComponent(d.id)}">Open the guide <span aria-hidden="true">→</span></a>`;
    quote.innerHTML = `<span>${esc(d.tag)}</span>“${esc(d.headline)}”`;
    stage.querySelectorAll('[data-go]').forEach((b, k) => b.setAttribute('aria-selected', String(k === i)));
    discs.forEach((el, k) => { el.setAttribute('aria-selected', String(k === i)); el.tabIndex = k === i ? 0 : -1; });
  }

  /* ---------- layout: discs ride an arc; the arc wraps round so it never ends ---------- */
  function layout() {
    const m = small.matches, w = sticky.clientWidth, h = sticky.clientHeight;
    const R = m ? w * .95 : Math.max(620, w * .62);       // arc radius
    const step = m ? 40 : 34;                              // degrees between discs
    discs.forEach((el, i) => {
      let k = wrap(i - pos); if (k > N / 2) k -= N;      // signed distance from focus, wrapped
      const a = Math.abs(k), th = k * step * Math.PI / 180;
      const x = R * Math.sin(th) * 1.08, y = R * (1 - Math.cos(th)) * .62 - k * (m ? 6 : 18), z = -a * 220;
      const scale = 1 - Math.min(a, 2) * .17;
      const spin = reduced.matches ? 0 : k * -80;
      el.style.transform = `translate(-50%,-50%) translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,${z.toFixed(1)}px) rotateZ(${(k * step * .55).toFixed(2)}deg) rotateY(${(-22 - k * 10).toFixed(2)}deg) rotateX(6deg) scale(${scale.toFixed(3)})`;
      el.style.setProperty('--spin', `${spin.toFixed(1)}deg`);
      el.style.zIndex = String(100 - Math.round(a * 10));
      // Three on screen; the next ones wait just outside the frame and come in along the arc.
      el.style.opacity = String(Math.max(0, Math.min(1, (2.1 - a) * 1.6)).toFixed(3));
      el.style.visibility = a > 2.1 ? 'hidden' : 'visible';
    });
    const now = wrap(Math.round(pos));
    if (now !== active) { active = now; showInfo(now); warm(now); warm(wrap(now + 1)); }
  }
  function animate(t) {
    raf = 0;
    const dt = last ? Math.min(64, t - last) : 16; last = t;
    const ease = reduced.matches ? 1 : 1 - Math.pow(1 - .07, dt / 16.7);
    pos += (target - pos) * ease;
    if (Math.abs(target - pos) < .0005) { pos = target; last = 0; }
    layout();
    if (pos !== target) raf = requestAnimationFrame(animate);
  }
  const go = t => { target = t; if (!raf) raf = requestAnimationFrame(animate); };
  // Jump to a place by the shortest way round.
  const to = i => { let d = wrap(i - Math.round(target)); if (d > N / 2) d -= N; go(Math.round(target) + d); };

  /* ---------- turning on its own, pausing for people ---------- */
  let hover = false, visible = false, timer = 0, idleUntil = 0;
  const auto = () => { clearInterval(timer); if (reduced.matches) return; timer = setInterval(() => { if (!hover && visible && !dragging && Date.now() > idleUntil && !document.hidden) go(Math.round(target) + 1); }, 3800); };
  const touched = () => { idleUntil = Date.now() + 6000; };
  stage.addEventListener('pointerenter', () => { hover = true; });
  stage.addEventListener('pointerleave', () => { hover = false; });
  stage.addEventListener('focusin', () => { hover = true; }); stage.addEventListener('focusout', () => { hover = false; });
  if ('IntersectionObserver' in window) new IntersectionObserver(es => { visible = es[0].isIntersecting; }, { threshold: .35 }).observe(sticky); else visible = true;

  /* ---------- pinned while the pointer is over the card: the wheel spins the discs instead of
     scrolling the page; move off the card and the page scrolls normally again ---------- */
  let settle = 0, wheelAcc = 0;
  sticky.addEventListener('wheel', e => {
    if (e.ctrlKey) return;                              // leave pinch-zoom alone
    const d = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
    if (!d) return;
    e.preventDefault();
    const px = e.deltaMode === 1 ? d * 32 : e.deltaMode === 2 ? d * 400 : d;
    wheelAcc += px; touched();
    go(target + px / 420);
    clearTimeout(settle); settle = setTimeout(() => { wheelAcc = 0; go(Math.round(target)); }, 180);
  }, { passive: false });

  stage.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => { touched(); to(+b.dataset.go); }));
  stage.querySelectorAll('[data-step]').forEach(b => b.addEventListener('click', () => { touched(); go(Math.round(target) + +b.dataset.step); }));
  track.addEventListener('keydown', e => {
    if (e.key === 'ArrowRight') { e.preventDefault(); touched(); go(Math.round(target) + 1); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); touched(); go(Math.round(target) - 1); }
  });

  /* ---------- drag / swipe; a click (no drag) opens that disc's guide ---------- */
  let dragging = false, startX = 0, startPos = 0, moved = 0;
  track.addEventListener('pointerdown', e => { if (e.button) return; dragging = true; moved = 0; startX = e.clientX; startPos = target; });
  window.addEventListener('pointermove', e => { if (!dragging) return; const dx = e.clientX - startX; moved = Math.max(moved, Math.abs(dx)); if (moved > 6) go(startPos - dx / (small.matches ? 160 : 300)); });
  const end = () => { if (!dragging) return; dragging = false; touched(); if (moved > 6) go(Math.round(target)); };
  window.addEventListener('pointerup', end); window.addEventListener('pointercancel', end);
  // Clicking a disc opens a circle from it, filled with the place's photo, then goes to the guide.
  // Load the guide and its photo ahead of time for the disc in focus, so the hand-over is instant.
  const warmed = new Set();
  function warm(i) {
    const d = places[i]; if (!d || warmed.has(d.id)) return; warmed.add(d.id);
    const l = document.createElement('link'); l.rel = 'prefetch'; l.href = `/destination?place=${encodeURIComponent(d.id)}`; document.head.appendChild(l);
    const im = new Image(); im.decoding = 'async'; im.src = photo(d.hero || d.image);
  }
  // Clicking a disc grows a circle from it (zoom only, so it stays smooth), then opens the guide.
  function openFrom(el, href, img) {
    if (reduced.matches) { location.href = href; return; }
    const r = el.querySelector('.disc-face').getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const R = Math.ceil(Math.hypot(Math.max(cx, innerWidth - cx), Math.max(cy, innerHeight - cy))) + 4;
    const r0 = Math.min(r.width, r.height) / 2;
    const o = document.createElement('div');
    o.className = 'disc-portal';
    o.innerHTML = `<img src="${esc(img)}" alt=""><span>${esc(places[+el.dataset.i].name)}</span>`;
    document.body.appendChild(o);
    el.classList.add('is-opening');
    try { sessionStorage.setItem('flyvis-arrive', JSON.stringify({ id: places[+el.dataset.i].id, img, name: places[+el.dataset.i].name, t: Date.now() })); } catch (_) {}
    const easing = 'cubic-bezier(.76,0,.24,1)', D = 820;
    // A full-screen photo revealed through a growing circle (a clip, not a resize), with a gentle settle.
    const open = o.animate([{ clipPath: `circle(${r0}px at ${cx}px ${cy}px)` }, { clipPath: `circle(${R}px at ${cx}px ${cy}px)` }], { duration: D, easing, fill: 'forwards' });
    o.querySelector('img').animate([{ transform: 'scale(1.14)' }, { transform: 'scale(1)' }], { duration: D, easing, fill: 'forwards' });
    o.querySelector('span').animate([{ opacity: 0, transform: 'translate(-50%,24px)' }, { opacity: 1, transform: 'translate(-50%,0)' }], { duration: 520, delay: 380, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'both' });
    open.onfinish = () => { location.href = href; };
    window.addEventListener('pageshow', ev => { if (ev.persisted) { o.remove(); el.classList.remove('is-opening'); } }, { once: true });
  }
  discs.forEach((el, i) => el.addEventListener('click', e => {
    e.preventDefault();
    if (moved > 6) { moved = 0; return; }
    if (e.metaKey || e.ctrlKey || e.shiftKey) { window.open(el.href, '_blank'); return; }
    openFrom(el, el.href, photo(places[i].hero || places[i].image));
  }));
  track.addEventListener('dragstart', e => e.preventDefault());

  window.addEventListener('resize', layout);
  small.addEventListener?.('change', layout);
  stage.style.setProperty('--n', N);
  layout(); auto();
})();
