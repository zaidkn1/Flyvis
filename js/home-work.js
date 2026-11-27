/* Homepage places, as a 3D card stream (inspired by huyml.co's work section):
   the next card rises from the bottom-left behind a rolling number, settles flat in the middle,
   then flies up to the top-right where past cards stack as angled slices. A list of names on the
   right and details on the left follow along. Scroll over it (or drag / arrows) to move; it loops.
   Clicking the middle card opens the guide with the circular opening. */
(() => {
  'use strict';
  const data = window.FlyvisHomeDemoData, facts = window.FlyvisDestinationFacts || {};
  const section = document.getElementById('destinations');
  if (!data || !section) return;
  const places = data.destinations.slice();
  const N = places.length;
  if (N < 3) return;
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const photo = f => /^(https?:\/\/|assets\/)/.test(String(f || '')) ? f : `assets/home-demo/${f}`;
  // Photo descriptions for screen readers and search engines (described from the photos themselves).
  const ALT = { bali: 'Lakeside temple in Bali with tiered roofs reflected in the water',
    japan: 'Two people in kimonos on a wooden lane in Kyoto, with a pagoda at dusk',
    dubai: 'Dubai skyline at sunrise, with the Burj Khalifa and highway interchanges',
    singapore: 'Marina Bay Sands and the waterfront in Singapore at sunset' };
  const altOf = d => d.photoAlt || ALT[d.id] || `Travel photo of ${d.name}`;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const small = window.matchMedia('(max-width: 760px)');
  const wrap = i => ((i % N) + N) % N;
  const pad = n => String(n).padStart(2, '0');

  function visa(country) {
    // Same live visa list as the Visas page (data.js); the built-in list only if data.js isn't on the page.
    const all = typeof FRESH_ALL_COUNTRIES_DATA !== 'undefined' && Array.isArray(FRESH_ALL_COUNTRIES_DATA) ? FRESH_ALL_COUNTRIES_DATA : [];
    const v = typeof fvVisaFor === 'function' ? fvVisaFor(country) : all.find(r => r && r.country === country && r.active !== false);
    if (!v) return '';
    const t = typeof fvVisaType === 'function' ? fvVisaType(v.visaType) : String(v.visaType || '').replace(/^E-Visa$/i, 'e-Visa').replace(/ Visa$/, ' visa');
    return /free|not required|no visa/i.test(t) ? 'Visa-free' : t;
  }
  const fly = id => (facts[id]?.fly || '').replace(/^About /, '').split(/[;,]/)[0];

  /* ---------- 20 Nov: each place has its own colour, icon and little corner drawing ---------- */
  const ACC = { bali:'#2f8f57', japan:'#c2463b', dubai:'#c9711f', singapore:'#11897c', thailand:'#b98309', malaysia:'#3b8a3e',
    maldives:'#1590a6', srilanka:'#20885f', vietnam:'#2c8a6e', turkey:'#2a6fb0', london:'#3a58b0', mauritius:'#16989e',
    nepal:'#1f8585', seoul:'#9a4bad', sydney:'#2a78bd', egypt:'#b07a22', philippines:'#cf5c45', newzealand:'#3b8b4c', kenya:'#b65d2c', doha:'#9a3d4b' };
  const CAT_ACC = { city:'#11897c', culture:'#c2463b', nature:'#2f8f57', beach:'#1590a6' };
  const accent = d => ACC[d.id] || CAT_ACC[d.category] || '#0f6b66';
  const ROW = {
    Country:'<circle cx="12" cy="10" r="2.6"/><path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z"/>',
    Region:'<path d="m12 3 9 5-9 5-9-5z"/><path d="m3 13 9 5 9-5"/>',
    Visa:'<rect x="5" y="3" width="14" height="18" rx="2"/><circle cx="12" cy="10" r="3"/><path d="M9 17h6"/>',
    'From Delhi':'<path d="M10.5 13.5 3 11l1-2 8 1 4-5c1-1 3-1 3 0s0 2-1 3l-5 4 1 8-2 1-2.5-7.5z"/>',
    'Best time':'<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M8 3v4M16 3v4"/>' };
  const MARK = {
    city:'<path d="M4 27h24"/><path d="M8 27V14h6v13M14 27V8l3-3 3 3v19M20 27V16h5v11"/><path d="M10.5 18v1M10.5 22v1M22.5 20v1"/>',
    culture:'<path d="M4 27h24M6 12h20M16 5 5 11h22z"/><path d="M8 13v12M13 13v12M19 13v12M24 13v12"/>',
    nature:'<path d="M3 26 12 12l5 7 3-4 9 11z"/><circle cx="23" cy="8" r="3"/>',
    beach:'<path d="M3 24c3-2 5-2 8 0s5 2 8 0 5-2 8 0"/><path d="M14 20c0-6 1-10 4-13M18 7c-3-2-7-1-9 2M18 7c1-3 5-4 8-2M18 7c3 0 6 3 6 6"/>',
    japan:'<path d="M4 8c8 2.5 16 2.5 24 0M7 13h18M10 9v18M22 9v18"/>',
    nepal:'<path d="M2 26 11 10l5 8 4-6 10 14z"/><path d="m9 13 2-3 2 3"/>',
    egypt:'<path d="M3 26h26M5 26 14 10l9 16M17 15l3-5 7 16"/>',
    dubai:'<path d="M4 27h24"/><path d="M16 3v24M13.5 27V12l2.5-4 2.5 4v15M7 27v-9h4v9M21 27V15h4v12"/>' };
  const mark = d => `<svg viewBox="0 0 32 32" aria-hidden="true">${MARK[d.id] || MARK[d.category] || MARK.city}</svg>`;
  const DECO = {
    city:'<path class="d1" d="M0 84V60h14V46h12v14h10V34h14v26h8V48h14v12h12V40h16v20h10V52h14v32z"/><path class="d2" d="M0 84V72h20V64h16v8h22V58h18v14h20V66h18v6h18V62h18v22z"/>',
    culture:'<path class="d1" d="M0 84V64c26-10 52-12 80-4s50 2 70-6v30z"/><g class="d2"><circle cx="110" cy="38" r="10"/><circle cx="123" cy="32" r="7"/><circle cx="99" cy="30" r="7"/></g><path class="d3" d="M112 44v22" stroke-width="3" stroke-linecap="round"/>',
    nature:'<path class="d1" d="M0 84V54l26-24 22 18 26-30 34 34 18-12 24 20v24z"/><path class="d2" d="M0 84V70c30-10 60-12 90-4s46 2 60-6v24z"/>',
    beach:'<circle class="d2" cx="112" cy="26" r="11"/><path class="d1" d="M0 84V62c14-8 26-8 40 0s26 8 40 0 26-8 40 0 22 8 30 2v20z"/><path class="d2" d="M0 84V74c14-6 28-6 44 0s30 6 46 0 30-6 44 0 12 4 16 2v8z"/>',
    dubai:'<circle class="d2" cx="112" cy="26" r="11"/><path class="d1" d="M0 84V58c22-14 44-16 66-6s42 6 60-6 24-6 24-6v44z"/><path class="d2" d="M0 84V70c30-12 60-10 90 0s50 2 60-4v18z"/>' };
  const deco = d => `<svg class="wk-deco" viewBox="0 0 150 84" aria-hidden="true">${DECO[d.id] || DECO[d.category] || DECO.city}</svg>`;

  /* ---------- markup ---------- */
  const track = document.createElement('div');
  track.className = 'wk-track';
  track.style.setProperty('--n', N);
  const stage = document.createElement('div');
  stage.className = 'wk';
  track.appendChild(stage);
  stage.innerHTML = `
    <div class="wk-meta" aria-live="polite"></div>
    <div class="wk-deck" tabindex="0" role="listbox" aria-label="Places">
      ${places.map((d, i) => `<a class="wk-card" role="option" href="/destination?place=${encodeURIComponent(d.id)}" data-i="${i}" aria-label="${esc(d.name)}, ${esc(d.country)}: open the guide" tabindex="-1" draggable="false">
        <img src="${esc(photo(d.hero || d.image))}" alt="${esc(altOf(d))}" loading="${i < 3 || i > N - 3 ? 'eager' : 'lazy'}" decoding="async" draggable="false"><i class="wk-shade"></i><span class="wk-cta">Open the guide →</span></a>`).join('')}
    </div>
    <div class="wk-count" aria-hidden="true"><span class="wk-label">Places we love</span>
      <span class="wk-digits"><span class="wk-roll" data-roll="t">${'0123456789'.split('').map(d => `<b>${d}</b>`).join('')}</span><span class="wk-roll" data-roll="o">${'01234567890'.split('').map(d => `<b>${d}</b>`).join('')}</span></span>
      <span class="wk-of">/${pad(N)}</span></div>
    <div class="wk-list" aria-hidden="true"><div class="wk-list-inner">${places.map((d, i) => `<div class="wk-item" data-i="${i}" style="--wk-c:${accent(d)}"><span class="wk-mk">${mark(d)}</span><small>${esc(d.tag)}</small><b>${esc(d.name)}</b><i></i><p>${esc(d.intro)}</p></div>`).join('')}</div></div>
    <div class="wk-foot" aria-hidden="true"><b class="wk-n">01</b><span>/ ${pad(N)} · Places we love</span><span class="wk-bar"><i></i></span></div>
    <span class="wk-follow" aria-hidden="true">See all ${N} places <b>→</b></span>
    <a class="wk-all" href="/explore">See all ${N} places →</a>
    <div class="wk-hint"><span>Scroll</span><div class="wk-arrows"><button type="button" data-step="-1" aria-label="Previous place">↑</button><button type="button" data-step="1" aria-label="Next place">↓</button></div></div>`;
  const heading = section.querySelector('.section-heading');
  heading?.after(track);
  document.body.classList.add('has-work');
  const lede = section.querySelector('.section-heading > p');
  if (lede) lede.innerHTML = `${N} destinations to discover, with visa information to help you plan.<br><a class="dest-link" href="/explore">Explore destinations <span aria-hidden="true">→</span></a>`;

  const cards = [...stage.querySelectorAll('.wk-card')], items = [...stage.querySelectorAll('.wk-item')];
  const meta = stage.querySelector('.wk-meta'), listInner = stage.querySelector('.wk-list-inner'), deck = stage.querySelector('.wk-deck');
  const footN = stage.querySelector('.wk-n'), footBar = stage.querySelector('.wk-bar i');
  const rollT = stage.querySelector('[data-roll="t"]'), rollO = stage.querySelector('[data-roll="o"]');
  let pos = 0, target = 0, active = -1, raf = 0, last = 0, tiltX = 0, tiltY = 0, tx = 0, ty = 0;

  function showMeta(i) {
    const d = places[i], f = facts[d.id] || {};
    const rows = [['Country', d.country], ['Region', d.region], ['Visa', visa(d.visa)], ['From Delhi', fly(d.id)], ['Best time', f.best]].filter(r => r[1]);
    meta.innerHTML = `<dl>${rows.map(([k, v]) => `<div><dt><span class="wk-ic"><svg viewBox="0 0 24 24" aria-hidden="true">${ROW[k] || ''}</svg></span>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
      <a class="wk-open" href="/destination?place=${encodeURIComponent(d.id)}">Open the ${esc(d.name)} guide <span aria-hidden="true">→</span></a>${deco(d)}`;
    stage.style.setProperty('--wk-acc', accent(d));
    meta.classList.remove('in'); void meta.offsetWidth; meta.classList.add('in');
    cards.forEach((c, k) => { c.setAttribute('aria-selected', String(k === i)); c.tabIndex = k === i ? 0 : -1; });
    warm(i); warm(wrap(i + 1));
  }

  /* ---------- poses along the path (k = distance from the middle card) ---------- */
  // Past cards (k < 0) fly up to the top-right and stack as angled slices; upcoming (k > 0) rise from the bottom-left.
  function poses(W, H) {
    const m = small.matches;
    // The way out stays flat: the card slides up and off the top with a slight turn.
    return [
      { k: -2, x: (m ? .10 : .14) * W, y: -1.02 * H, z: 0, rx: 0, ry: 0, rz: -9, s: .86, o: 0 },
      { k: -1, x: (m ? .06 : .09) * W, y: -.56 * H, z: 0, rx: 0, ry: 0, rz: -5, s: .92, o: 1 },
      { k: 0, x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, s: 1, o: 1 },
      { k: 1, x: -.18 * W, y: .42 * H, z: 260, rx: 64, ry: 16, rz: -14, s: 1, o: 1 },
      { k: 2, x: -.30 * W, y: .84 * H, z: 400, rx: 72, ry: 18, rz: -16, s: 1, o: 0 }
    ];
  }
  const KEYS = ['x', 'y', 'z', 'rx', 'ry', 'rz', 's', 'o'];
  function poseAt(P, k) {
    if (k <= P[0].k) return P[0];
    if (k >= P[P.length - 1].k) return P[P.length - 1];
    for (let j = 0; j < P.length - 1; j++) {
      const a = P[j], b = P[j + 1];
      if (k >= a.k && k <= b.k) { const e = (k - a.k) / (b.k - a.k), r = {}; KEYS.forEach(n => r[n] = a[n] + (b[n] - a[n]) * e); return r; }
    }
    return P[0];
  }

  function layout() {
    const W = stage.clientWidth, H = stage.clientHeight, P = poses(W, H);
    cards.forEach((el, i) => {
      const k = i - pos;
      const p = poseAt(P, k), centre = Math.max(0, 1 - Math.abs(k));
      el.style.transform = `translate(-50%,-50%) translate3d(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px,${p.z.toFixed(1)}px) rotateX(${(p.rx - ty * centre).toFixed(2)}deg) rotateY(${(p.ry + tx * centre).toFixed(2)}deg) rotateZ(${p.rz.toFixed(2)}deg) scale(${p.s.toFixed(3)})`;
      el.style.opacity = p.o.toFixed(3);
      el.style.zIndex = String(500 - Math.round(Math.abs(k) * 100));
      el.style.visibility = p.o < .01 ? 'hidden' : 'visible';
      // Light falls from the top-left: a card turning away from you darkens.
      el.style.setProperty('--shade', Math.min(.55, (Math.abs(p.ry) + Math.abs(p.rx) * .8) / 130).toFixed(3));
      const settled = Math.abs(k) < .08 && Math.abs(target - pos) < .02;
      el.style.pointerEvents = Math.abs(k) < .5 ? 'auto' : 'none';
      el.classList.toggle('is-ready', settled);
    });
    // rolling digits (continuous)
    const shown = Math.max(0, Math.min(N - 1, pos)) + 1;
    const h = rollO.firstElementChild?.offsetHeight || 1;
    const frac = shown - Math.floor(shown);
    rollO.style.transform = `translateY(${(-(Math.floor(shown) % 10 + frac) * h).toFixed(1)}px)`;
    rollT.style.transform = `translateY(${(-(Math.floor(shown / 10) + (Math.floor(shown) % 10 === 9 ? frac : 0)) * h).toFixed(1)}px)`;
    // the list on the right keeps the current place in the middle
    const ih = items[0]?.offsetHeight || 1;   // item height (smaller on phones)
    listInner.style.transform = `translateY(${(-pos * ih - ih / 2).toFixed(1)}px)`;
    items.forEach((it, i) => { const k = i - pos; it.style.opacity = String(Math.max(.18, 1 - Math.abs(k) * .8).toFixed(3)); it.classList.toggle('on', Math.abs(k) < .5); });
    const now = Math.max(0, Math.min(N - 1, Math.round(pos)));
    footN.textContent = pad(now + 1);
    footBar.style.width = ((pos + 1) / N * 100).toFixed(2) + '%';
    if (now !== active) { active = now; showMeta(now); }
  }
  function animate(t) {
    raf = 0;
    const dt = last ? Math.min(64, t - last) : 16; last = t;
    const ease = reduced.matches ? 1 : 1 - Math.pow(1 - .1, dt / 16.7);
    pos += (target - pos) * ease;
    if (Math.abs(target - pos) < .0008) { pos = target; last = 0; }
    tx += (tiltX - tx) * .12; ty += (tiltY - ty) * .12;
    layout();
    if (pos !== target || Math.abs(tiltX - tx) > .01 || Math.abs(tiltY - ty) > .01) raf = requestAnimationFrame(animate);
  }
  const go = t => { target = t; if (!raf) raf = requestAnimationFrame(animate); };
  const settleSoon = (() => { let s = 0; return () => { clearTimeout(s); s = setTimeout(() => go(Math.round(target)), 170); }; })();

  /* ---------- scrolling: over the scene it moves the cards; anywhere else it moves the page ---------- */
  const clampI = i => Math.max(0, Math.min(N - 1, i));
  const goTo = i => go(clampI(i));
  const TOP = () => (small.matches ? 80 : 96);
  let aligning = 0;
  stage.addEventListener('wheel', e => {
    if (e.ctrlKey) return;                                   // pinch-zoom
    const dy = (e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? innerHeight : 1) * e.deltaY;
    if (Math.abs(dy) < Math.abs(e.deltaX)) return;
    const atEnd = (dy > 0 && target >= N - 1 - .001) || (dy < 0 && target <= .001);
    if (atEnd) return;                                       // first/last place: let the page carry on
    const off = stage.getBoundingClientRect().top - TOP();
    if (Date.now() < aligning) { e.preventDefault(); return; }
    if (Math.abs(off) > 3) {
      // Not lined up yet: bring the whole scene into view first (it "pins"), then the cards move.
      if ((dy > 0 && off > 0 && off < innerHeight * .6) || (dy < 0 && off < 0 && off > -innerHeight * .6)) {
        e.preventDefault(); aligning = Date.now() + 520;
        window.scrollTo({ top: scrollY + off, behavior: reduced.matches ? 'auto' : 'smooth' });
      }
      return;
    }
    e.preventDefault();
    go(clampI(target + dy / 420));
    settleSoon();
  }, { passive: false });
  // phones: swipe sideways to move through places; vertical swipes scroll the page as usual
  let sx = 0, sy = 0, swiping = false;
  stage.addEventListener('touchstart', e => { const t = e.touches[0]; sx = t.clientX; sy = t.clientY; swiping = true; }, { passive: true });
  stage.addEventListener('touchend', e => {
    if (!swiping) return; swiping = false;
    const t = e.changedTouches[0], dx = t.clientX - sx, dy2 = t.clientY - sy;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy2) * 1.3) goTo(Math.round(target) + (dx < 0 ? 1 : -1));
  }, { passive: true });
  stage.querySelectorAll('[data-step]').forEach(b => b.addEventListener('click', () => goTo(Math.round(target) + +b.dataset.step)));
  items.forEach(it => it.addEventListener('click', () => goTo(+it.dataset.i)));
  deck.addEventListener('keydown', e => {
    if (['ArrowDown', 'ArrowRight'].includes(e.key)) { e.preventDefault(); goTo(Math.round(target) + 1); }
    if (['ArrowUp', 'ArrowLeft'].includes(e.key)) { e.preventDefault(); goTo(Math.round(target) - 1); }
  });
  // gentle tilt of the middle card towards the pointer
  stage.addEventListener('pointermove', e => {
    if (reduced.matches) return;
    const r = stage.getBoundingClientRect();
    tiltX = ((e.clientX - r.left) / r.width - .5) * 8; tiltY = ((e.clientY - r.top) / r.height - .5) * 6;
    if (!raf) raf = requestAnimationFrame(animate);
  });
  stage.addEventListener('pointerleave', () => { tiltX = 0; tiltY = 0; if (!raf) raf = requestAnimationFrame(animate); });
  stage.querySelector('.wk-list').removeAttribute('aria-hidden');
  let moved = 0;

  /* ---------- open: circle from the card, then the guide (continues on the guide page) ---------- */
  const warmed = new Set();
  function warm(i) {
    const d = places[i]; if (!d || warmed.has(d.id)) return; warmed.add(d.id);
    const l = document.createElement('link'); l.rel = 'prefetch'; l.href = `/destination?place=${encodeURIComponent(d.id)}`; document.head.appendChild(l);
    const im = new Image(); im.decoding = 'async'; im.src = photo(d.hero || d.image);
  }
  function openFrom(el, d) {
    const href = el.href, img = photo(d.hero || d.image);
    if (reduced.matches) { location.href = href; return; }
    const r = el.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const R = Math.ceil(Math.hypot(Math.max(cx, innerWidth - cx), Math.max(cy, innerHeight - cy))) + 4, r0 = Math.min(r.width, r.height) / 2;
    const o = document.createElement('div'); o.className = 'disc-portal';
    o.innerHTML = `<img src="${esc(img)}" alt=""><span>${esc(d.name)}</span>`;
    document.body.appendChild(o);
    try { sessionStorage.setItem('flyvis-arrive', JSON.stringify({ id: d.id, img, name: d.name, t: Date.now() })); } catch (_) {}
    const easing = 'cubic-bezier(.76,0,.24,1)', D = 820;
    const open = o.animate([{ clipPath: `circle(${r0}px at ${cx}px ${cy}px)` }, { clipPath: `circle(${R}px at ${cx}px ${cy}px)` }], { duration: D, easing, fill: 'forwards' });
    o.querySelector('img').animate([{ transform: 'scale(1.14)' }, { transform: 'scale(1)' }], { duration: D, easing, fill: 'forwards' });
    o.querySelector('span').animate([{ opacity: 0, transform: 'translate(-50%,24px)' }, { opacity: 1, transform: 'translate(-50%,0)' }], { duration: 520, delay: 380, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'both' });
    open.onfinish = () => { location.href = href; };
    window.addEventListener('pageshow', ev => { if (ev.persisted) o.remove(); }, { once: true });
  }
  cards.forEach((el, i) => el.addEventListener('click', e => {
    e.preventDefault();
    // Only the card that has settled in the middle opens; clicks on a moving card do nothing.
    if (!el.classList.contains('is-ready')) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey) { window.open(el.href, '_blank'); return; }
    openFrom(el, places[i]);
  }));

  // Click anywhere in the scene that isn't a photo, link or control: the scene opens out into the Explore page.
  const follow = stage.querySelector('.wk-follow');
  const isEmpty = t => !t.closest('.wk-card,a,button,.wk-item,.wk-meta dl');
  stage.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse') return;
    const r = stage.getBoundingClientRect(), on = isEmpty(e.target);
    follow.style.transform = `translate(${(e.clientX - r.left).toFixed(0)}px,${(e.clientY - r.top).toFixed(0)}px)`;
    follow.classList.toggle('on', on); stage.classList.toggle('is-open-hint', on);
  });
  stage.addEventListener('pointerleave', () => { follow.classList.remove('on'); stage.classList.remove('is-open-hint'); });
  function openExplore(x, y) {
    const href = '/explore';
    
    if (reduced.matches) { location.href = href; return; }
    const l = document.createElement('link'); l.rel = 'prefetch'; l.href = href; document.head.appendChild(l);
    const r = stage.getBoundingClientRect();
    const o = document.createElement('div'); o.className = 'wk-to-explore';
    const pics = [wrap(Math.round(pos) - 1), Math.round(pos), wrap(Math.round(pos) + 1), wrap(Math.round(pos) + 2)].map(i => places[i]);
    o.innerHTML = `<div class="wk-te-pics">${pics.map((d, i) => `<img src="${esc(photo(d.image))}" alt="" style="--i:${i}">`).join('')}</div><p><em>Explore</em> all ${N} places</p>`;
    document.body.appendChild(o);
    const from = `inset(${r.top.toFixed(0)}px ${(innerWidth - r.right).toFixed(0)}px ${(innerHeight - r.bottom).toFixed(0)}px ${r.left.toFixed(0)}px round 32px)`;
    try { sessionStorage.setItem('flyvis-explore-arrive', JSON.stringify({ t: Date.now(), n: N, pics: pics.map(d => photo(d.image)), small: small.matches })); } catch (_) {}
    const SPOT = small.matches ? [[-.2, -.3, -7], [.2, -.2, 6], [-.2, .2, 5], [.2, .3, -5]] : [[-.34, -.22, -7], [.31, -.25, 6], [-.29, .25, 5], [.33, .22, -5]];
    const easing = 'cubic-bezier(.76,0,.24,1)';
    const grow = o.animate([{ clipPath: from }, { clipPath: 'inset(0px 0px 0px 0px round 0px)' }], { duration: 760, easing, fill: 'forwards' });
    o.querySelectorAll('img').forEach((im, i) => im.animate(
      [{ opacity: 0, transform: `translate(${(x - innerWidth / 2).toFixed(0)}px,${(y - innerHeight / 2).toFixed(0)}px) scale(.4) rotate(0deg)` },
       { opacity: 1, transform: `translate(${(SPOT[i][0] * innerWidth ).toFixed(0)}px,${(SPOT[i][1] * innerHeight).toFixed(0)}px) rotate(${SPOT[i][2]}deg)` }],
      { duration: 820, delay: 120 + i * 60, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'both' }));
    o.querySelector('p').animate([{ opacity: 0, transform: 'translateY(30px)' }, { opacity: 1, transform: 'none' }], { duration: 600, delay: 300, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'both' });
    grow.onfinish = () => setTimeout(() => { location.href = href; }, 260);
    window.addEventListener('pageshow', ev => { if (ev.persisted) o.remove(); }, { once: true });
  }
  stage.addEventListener('click', e => { if (isEmpty(e.target)) openExplore(e.clientX, e.clientY); });
  stage.querySelector('.wk-all').addEventListener('click', e => { e.preventDefault(); const r = e.currentTarget.getBoundingClientRect(); openExplore(r.left + r.width / 2, r.top + r.height / 2); });

  window.addEventListener('resize', layout);
  small.addEventListener?.('change', layout);
  layout(); showMeta(0);
})();
