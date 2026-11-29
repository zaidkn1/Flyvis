/* Explore page: a rail of collections, then the places scattered around a heading that drift at
   slightly different speeds as you scroll. Cards show visa type and flight time instead of ratings. */
(() => {
  'use strict';
  const data = window.FlyvisHomeDemoData, facts = window.FlyvisDestinationFacts || {};
  const board = document.getElementById('xp-board'), rail = document.getElementById('xp-rail');
  if (!data || !board) return;
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const photo = f => /^(https?:\/\/|assets\/)/.test(String(f || '')) ? f : `assets/home-demo/${f}`;
  const norm = v => String(v || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const places = data.destinations;

  // Visa label from the live visa list (Admin → Visas, same as the Visas page); the built-in list is only a fallback.
  function visa(country) {
    const live = typeof getVisas === 'function' ? getVisas() : [];
    const all = live.length ? live : (typeof FRESH_ALL_COUNTRIES_DATA !== 'undefined' && Array.isArray(FRESH_ALL_COUNTRIES_DATA) ? FRESH_ALL_COUNTRIES_DATA : []);
    const v = all.find(r => r && r.country === country && r.active !== false);
    if (!v) return '';
    const t = typeof fvVisaType === 'function' ? fvVisaType(v.visaType) : String(v.visaType || '').replace(/^E-?Visa$/i, 'e-Visa').replace(/ Visa$/, ' visa').replace(/ on Arrival$/, ' on arrival');
    return /free|not required|no visa/i.test(t) ? 'Visa-free' : t;
  }
  // "About 4 h 15 min to Bangkok" -> "4 h 15 min"; ranges and "or more" are kept short.
  // Kept honest: a range only where the guide gives one ("8 h 30 min–9 h"), "· 1 stop" where it says there's a stop,
  // and "to Tokyo" for Kyoto because that's the flight the guide's time is for.
  function flight(id) {
    const f = facts[id]?.fly || '';
    const m = f.match(/(\d+(?:–\d+)?\s*h(?:\s*\d+\s*min)?)(?:\s+to\s+(\d+\s*h(?:\s*\d+\s*min)?))?(\s+or more)?/);
    if (!m) return '';
    let out = m[1] + (m[2] ? '–' + m[2] : '') + (m[3] ? '+' : '');
    if (/to Tokyo/.test(f)) out += ' to Tokyo';
    if (/with a stop/.test(f)) out += ' · 1 stop';
    return out.replace(/\s+/g, ' ');
  }
  const hours = id => { const m = (facts[id]?.fly || '').match(/(\d+)(?:–\d+)?\s*h(?:\s*(\d+)\s*min)?/); return m ? +m[1] + (m[2] ? +m[2] / 60 : 0) : 99; };

  /* ---------- Collections (each one is a real filter over the places) ---------- */
  const COLLECTIONS = [
    { key: 'short', kicker: 'Short hop', title: 'Under 5 hours from Delhi', test: d => hours(d.id) <= 5 },
    { key: 'free', kicker: 'Passport ready?', title: 'No visa needed', test: d => visa(d.visa) === 'Visa-free' },
    { key: 'beach', kicker: 'Sand in your shoes', title: 'Beaches & islands', test: d => d.category === 'beach' },
    { key: 'city', kicker: 'Big city', title: 'Lights & late nights', test: d => d.category === 'city' },
    { key: 'nature', kicker: 'Breathe out', title: 'Slow escapes', test: d => d.category === 'nature' },
    { key: 'culture', kicker: 'Old streets', title: 'Culture & curiosity', test: d => d.category === 'culture' }
  ];
  const COVER = { short: 'dubai', free: 'thailand', beach: 'maldives', city: 'singapore', nature: 'bali', culture: 'japan' };
  let active = null, query = '';

  // Collections rail (21 Nov): an endless loop. The cards are drawn three times (the outer two copies are hidden
  // from screen readers and keyboard); whenever you scroll into an outer copy, the rail jumps silently by one full set,
  // so the arrows and swiping never reach an end.
  let railBound = false, setW = 0, jumping = false, settle = 0;
  function measureSet() {
    const first = rail.querySelector('.xp-col[data-set="1"]'), next = rail.querySelector('.xp-col[data-set="2"]');
    setW = first && next ? next.offsetLeft - first.offsetLeft : 0;
  }
  function wrap() {
    if (!setW || jumping) return;
    const x = rail.scrollLeft;
    let to = null;
    if (x < setW * 0.5) to = x + setW;
    else if (x > setW * 1.5) to = x - setW;
    if (to === null) return;
    jumping = true;
    const snap = rail.style.scrollSnapType;
    rail.style.scrollSnapType = 'none';
    rail.scrollTo({ left: to, behavior: 'instant' });
    requestAnimationFrame(() => { rail.style.scrollSnapType = snap; jumping = false; });
  }
  function renderRail() {
    if (!rail) return;
    const cards = COLLECTIONS.map(c => {
      const list = places.filter(c.test), cover = places.find(p => p.id === COVER[c.key]) || list[0];
      if (!list.length) return null;
      return { c, n: list.length, img: photo(cover.image) };
    }).filter(Boolean);
    const card = (k, set) => `<button type="button" class="xp-col" data-col="${k.c.key}" data-set="${set}" aria-pressed="false"${set === 1 ? ` aria-label="${esc(k.c.title)}: ${k.n} places"` : ' aria-hidden="true" tabindex="-1"'}>
        <img src="${esc(k.img)}" alt="" loading="${set === 1 ? 'lazy' : 'lazy'}" decoding="async">
        <span class="xp-col-text"><em>${esc(k.c.kicker)}</em><strong>${esc(k.c.title)}</strong></span>
        <span class="xp-col-meta">${k.n} places</span></button>`;
    const keep = setW ? rail.scrollLeft - setW : 0;   // stay on the same card when the rail is redrawn
    rail.innerHTML = [0, 1, 2].map(set => cards.map(k => card(k, set)).join('')).join('');
    rail.querySelectorAll('.xp-col').forEach(b => b.addEventListener('click', () => {
      active = active === b.dataset.col ? null : b.dataset.col;
      render();
      document.getElementById('destinations')?.scrollIntoView({ behavior: reduced.matches ? 'auto' : 'smooth', block: 'start' });
    }));
    measureSet();
    rail.style.scrollSnapType = 'none';
    rail.scrollLeft = setW + Math.max(0, keep);
    requestAnimationFrame(() => { rail.style.scrollSnapType = ''; });
    if (railBound) return;
    railBound = true;
    const step = () => { const c = rail.querySelector('.xp-col'); return c ? c.offsetWidth + (parseFloat(getComputedStyle(rail).columnGap) || 16) : rail.clientWidth * .8; };
    document.querySelectorAll('[data-rail]').forEach(a => a.addEventListener('click', () => {
      wrap();
      rail.scrollBy({ left: +a.dataset.rail * step(), behavior: reduced.matches ? 'auto' : 'smooth' });
    }));
    rail.addEventListener('scroll', () => { clearTimeout(settle); settle = setTimeout(wrap, 120); }, { passive: true });
    window.addEventListener('resize', () => { const off = rail.scrollLeft - setW; measureSet(); rail.scrollLeft = setW + off; });
  }

  /* ---------- Scattered spots ---------- */
  // Rows of cards around the heading (12-column grid): [column start, shape, nudge in px].
  // Row 2 leaves the left half free for the heading.
  const ROWS = [
    [[1, 'land', 0], [6, 'tall', -24], [10, 'land', 24]],
    [[8, 'tall', 0], [11, 'tall', 30]],
    [[2, 'tall', 10], [5, 'land', -10], [10, 'land', 20]],
    [[1, 'land', 0], [7, 'land', 24], [11, 'tall', -10]],
    [[3, 'tall', -10], [6, 'land', 20], [10, 'land', 0]]
  ];
  function slot(i, few) {
    if (few) return { c: 0, s: 'land', y: 0, r: 0 };
    let n = i, r = 0;
    while (true) { const row = ROWS[r < ROWS.length ? r : 2 + ((r - 2) % 3)]; if (n < row.length) { const [c, s, y] = row[n]; return { c, s, y, r: r + 1 }; } n -= row.length; r++; }
  }
  function card(d, i, few) {
    const p = slot(i, few), v = visa(d.visa), f = flight(d.id);
    const speed = [0.92, 1.08, 1, 1.12, 0.95, 1.05][i % 6];
    return `<a class="xp-spot is-${p.s}" href="/destination?place=${encodeURIComponent(d.id)}" style="${p.c ? `--col:${p.c};--row:${p.r};--nudge:${p.y}px` : ''}" data-speed="${speed}">
      <span class="xp-spot-img"><img src="${esc(photo(d.image))}" alt="${esc(d.alt)}" loading="lazy" decoding="async"></span>
      <span class="xp-spot-name">${esc(d.name)}</span>
      <span class="xp-spot-meta">${v ? `<span class="${v === 'Visa-free' ? 'is-free' : ''}">${esc(v)}</span>` : ''}${f ? `<span>✈ ${esc(f)}</span>` : ''}</span></a>`;
  }
  function render() {
    const col = COLLECTIONS.find(c => c.key === active);
    const q = norm(query).trim();
    const list = places.filter(d => (!col || col.test(d)) && (!q || norm(`${d.name} ${d.country} ${d.region || ''} ${d.tag} ${d.airport}`).includes(q)));
    board.querySelectorAll('.xp-spot').forEach(n => n.remove());
    const few = list.length < 6;
    board.insertAdjacentHTML('beforeend', list.map((d, i) => card(d, i, few)).join(''));
    board.classList.toggle('is-few', few);
    rail?.querySelectorAll('.xp-col').forEach(b => { const on = b.dataset.col === active; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    const sub = document.getElementById('xp-sub');
    if (sub) sub.textContent = col ? `${col.title}: ${list.length} ${list.length === 1 ? 'place' : 'places'}. Every spot links to its guide, visa details and flights.` : 'Every spot links to its own guide, visa details and flights from India.';
    const reset = document.getElementById('xp-reset'); if (reset) reset.hidden = !col && !q;
    const empty = document.getElementById('destination-empty'); if (empty) empty.hidden = list.length > 0;
    const status = document.getElementById('destination-status'); if (status) status.textContent = `${list.length} ${list.length === 1 ? 'place' : 'places'} shown`;
    const count = document.getElementById('destination-count'); if (count) count.textContent = places.length;
    drift();
  }
  const search = document.getElementById('destination-search');
  search?.addEventListener('input', () => { query = search.value; render(); });
  const clearAll = () => { active = null; query = ''; if (search) search.value = ''; render(); };
  document.getElementById('xp-reset')?.addEventListener('click', clearAll);
  document.querySelector('[data-clear-destination-search]')?.addEventListener('click', () => { clearAll(); search?.focus(); });


  /* ---------- Big words behind the photos, sliding sideways as you scroll ---------- */
  function backdrop() {
    if (board.querySelector('.xp-words')) return;
    const names = places.map(d => d.name);
    const half = Math.ceil(names.length / 2);
    const lines = [
      { t: 'somewhere new', k: 'serif', dir: -1 },
      { t: names.slice(0, half).join(' · '), k: 'bold', dir: 1 },
      { t: 'pay today’s fare · go when it’s right', k: 'hand', dir: -1 },
      { t: names.slice(half).join(' · '), k: 'bold', dir: 1 },
      { t: 'window seat, please', k: 'serif', dir: -1 }
    ];
    board.insertAdjacentHTML('afterbegin', `<div class="xp-words" aria-hidden="true">${lines.map((l, i) =>
      `<p class="xp-word is-${l.k}" data-dir="${l.dir}" style="--i:${i}"><span>${esc(l.t)} · ${esc(l.t)} · ${esc(l.t)}</span></p>`).join('')}</div>`);
  }
  function slide() {
    const words = board.querySelector('.xp-words'); if (!words) return;
    if (reduced.matches) return;
    const r = board.getBoundingClientRect(), p = (window.innerHeight - r.top) / (window.innerHeight + r.height);
    words.querySelectorAll('.xp-word').forEach(w => w.style.setProperty('--x', `${(Number(w.dataset.dir) * (p - .5) * 34).toFixed(2)}%`));
  }

  /* ---------- Gentle parallax: each card drifts at its own speed ---------- */
  let ticking = false;
  function drift() {
    ticking = false;
    slide();
    const spots = board.querySelectorAll('.xp-spot');
    if (reduced.matches || window.innerWidth < 760 || board.classList.contains('is-few')) { spots.forEach(s => s.style.removeProperty('--drift')); return; }
    const mid = window.innerHeight / 2;
    spots.forEach(s => {
      const r = s.getBoundingClientRect();
      if (r.bottom < -200 || r.top > window.innerHeight + 200) return;
      const off = (r.top + r.height / 2 - mid) * (1 - Number(s.dataset.speed || 1)) * .55;
      s.style.setProperty('--drift', `${off.toFixed(1)}px`);
    });
  }
  window.addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(drift); } }, { passive: true });
  window.addEventListener('resize', drift);

  // The sticker hides itself while the footer is on screen, and fades while it sits over a photo.
  const sticker = document.querySelector('.xp-sticker');
  if (sticker) {
    let over = 0;
    const check = () => {
      over = 0;
      const s = sticker.getBoundingClientRect();
      if (!s.width) return;
      const hit = [...document.querySelectorAll('.xp-spot-img, .xp-col')].some(el => { const r = el.getBoundingClientRect(); return r.bottom > s.top + 8 && r.top < s.bottom - 8 && r.right > s.left + 8 && r.left < s.right - 8; });
      sticker.classList.toggle('is-over', hit);
    };
    window.addEventListener('scroll', () => { if (!over) over = requestAnimationFrame(check); }, { passive: true });
    window.addEventListener('resize', check);
    setTimeout(check, 400);
  }
  if (sticker && 'IntersectionObserver' in window) {
    const watch = () => { const f = document.getElementById('flyvis-site-footer') || document.querySelector('footer'); if (f) new IntersectionObserver(es => sticker.classList.toggle('is-away', es[0].isIntersecting), { threshold: 0 }).observe(f); };
    setTimeout(watch, 300);
  }

  backdrop(); renderRail(); render();
  // When the live visa list arrives, refresh the labels (and the "No visa needed" collection).
  window.addEventListener('visasUpdated', () => { renderRail(); render(); });
  // data.js loads after this file, so look for the live list once the page has finished loading.
  window.addEventListener('load', () => {
    renderRail(); render();
    if (typeof loadVisasFromDB === 'function' && window.firebase?.firestore) loadVisasFromDB().catch(() => {});
  }, { once: true });
})();
