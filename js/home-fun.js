/* Homepage personality layer: the roadmap's scroll-flown route, and the light wordmark on the navy header. */
(function () {
  'use strict';
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');

  /* Swap to the white wordmark while the scrolled header is navy. */
  function initHeaderLogo() {
    const header = document.getElementById('flyvis-site-header');
    const logo = header?.querySelector('.fv-brand img');
    if (!header || !logo) return;
    const dark = 'assets/brand/flyvo-wordmark.svg', light = 'assets/brand/flyvo-wordmark-light.svg';
    const sync = () => {
      const want = header.classList.contains('scrolled') ? light : dark;
      if (!logo.getAttribute('src').startsWith(want)) logo.setAttribute('src', want);
    };
    new MutationObserver(sync).observe(header, { attributes: true, attributeFilter: ['class'] });
    sync();
  }

  /* Smooth Catmull-Rom curve through points, as cubic Béziers. */
  function curve(points) {
    if (points.length < 2) return '';
    let d = `M${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
    for (let i = 0; i < points.length - 1; i++) {
      const p0 = points[i - 1] || points[i], p1 = points[i], p2 = points[i + 1], p3 = points[i + 2] || p2;
      const c1x = p1.x + (p2.x - p0.x) / 6, c1y = p1.y + (p2.y - p0.y) / 6;
      const c2x = p2.x - (p3.x - p1.x) / 6, c2y = p2.y - (p3.y - p1.y) / 6;
      d += ` C${c1x.toFixed(1)} ${c1y.toFixed(1)} ${c2x.toFixed(1)} ${c2y.toFixed(1)} ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
    }
    return d;
  }

  function initRoadmap() {
    const track = document.querySelector('.road-track');
    if (!track) return;
    const svg = track.querySelector('.road-svg');
    const base = svg.querySelector('.road-path-base'), done = svg.querySelector('.road-path-done'), mask = svg.querySelector('.road-mask-path');
    const plane = svg.querySelector('.road-plane');
    const stops = [...track.querySelectorAll('.road-stop')];
    const stamp = track.querySelector('.road-stamp');
    let length = 0, marks = [], progress = -1, ticking = false;

    function centre(el, box) {
      const r = el.getBoundingClientRect();
      return { x: r.left - box.left + r.width / 2, y: r.top - box.top + r.height / 2 };
    }

    function build() {
      const box = track.getBoundingClientRect();
      const vertical = window.matchMedia('(max-width: 980px)').matches;
      const pins = stops.map(stop => centre(stop.querySelector('.road-pin'), box));
      const end = centre(stamp, box);
      const start = vertical ? { x: pins[0].x, y: pins[0].y - 70 } : { x: 0, y: pins[0].y + 30 };
      const points = [start, ...pins, end];
      // A gentle extra bend between stops keeps the route from looking ruled.
      const route = [];
      points.forEach((p, i) => {
        route.push(p);
        const next = points[i + 1];
        if (!next || i === 0) return;
        const mid = { x: (p.x + next.x) / 2, y: (p.y + next.y) / 2 };
        // Each leg hops over the gap: up and over on wide screens, out to the left on narrow ones.
        if (vertical) mid.x = Math.min(p.x, next.x) - 34; else mid.y = Math.min(p.y, next.y) - 62;
        route.push(mid);
      });
      const d = curve(route);
      [base, done, mask].forEach(path => path.setAttribute('d', d));
      length = base.getTotalLength();
      mask.style.strokeDasharray = `${length} ${length}`;
      // Where along the route each stop sits, for "reached" states.
      marks = pins.map(pin => {
        let best = 0, bestDist = Infinity;
        for (let l = 0; l <= length; l += 6) {
          const pt = base.getPointAtLength(l), dist = Math.hypot(pt.x - pin.x, pt.y - pin.y);
          if (dist < bestDist) { bestDist = dist; best = l; }
        }
        return best / length;
      });
      progress = -1;
      update();
    }

    function setProgress(p) {
      if (Math.abs(p - progress) < 0.0005) return;
      progress = p;
      mask.style.strokeDashoffset = String(length * (1 - p));
      const at = Math.max(0.5, length * p);
      const pt = base.getPointAtLength(at), ahead = base.getPointAtLength(Math.min(length, at + 2)), behind = base.getPointAtLength(Math.max(0, at - 2));
      const angle = Math.atan2(ahead.y - behind.y, ahead.x - behind.x) * 180 / Math.PI;
      plane.setAttribute('transform', `translate(${pt.x.toFixed(1)} ${pt.y.toFixed(1)}) rotate(${angle.toFixed(1)})`);
      plane.style.opacity = p > 0.985 ? '0' : '1';
      stops.forEach((stop, i) => stop.classList.toggle('is-reached', p >= marks[i] - 0.01));
      track.classList.toggle('is-done', p > 0.97);
    }

    function update() {
      ticking = false;
      if (reduced.matches) { setProgress(1); return; }
      const r = track.getBoundingClientRect(), vh = window.innerHeight;
      const p = (vh * 0.78 - r.top) / (r.height + vh * 0.2);
      setProgress(Math.min(1, Math.max(0, p)));
    }
    const onScroll = () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } };

    window.addEventListener('scroll', onScroll, { passive: true });
    reduced.addEventListener?.('change', update);
    if ('ResizeObserver' in window) new ResizeObserver(() => requestAnimationFrame(build)).observe(track);
    else window.addEventListener('resize', build);
    document.fonts?.ready.then(build);
    build();
  }


  /* The window note and seat tag follow the route and date chosen in the search box. */
  function initWindowDetails() {
    const note = document.getElementById('window-note-date'), tag = document.getElementById('window-tag-route');
    const from = document.getElementById('from-code'), to = document.getElementById('to-code'), date = document.getElementById('demo-date-text');
    if (!note || !tag) return;
    const ordinal = n => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
    function sync() {
      if (from && to) tag.textContent = `${from.textContent.trim()} → ${to.textContent.trim()}`;
      const day = parseInt((date?.textContent || '').match(/\b(\d{1,2})\b/)?.[1], 10);
      note.textContent = day ? `on the ${ordinal(day)}` : 'soon';
    }
    const watch = new MutationObserver(sync);
    [from, to, date].forEach(el => el && watch.observe(el, { childList: true, characterData: true, subtree: true }));
    sync();
  }



  /* Count a number up (or down) to its new value, then settle on the exact text. */
  const motionOK = () => !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function countTo(el, finalText, ms = 900) {
    if (!el) return;
    const target = parseFloat(String(finalText).replace(/[^\d.]/g, ''));
    const from = parseFloat(String(el.dataset.countValue ?? el.textContent).replace(/[^\d.]/g, '')) || 0;
    if (!motionOK() || !isFinite(target)) { el.textContent = finalText; el.dataset.countValue = target; return; }
    const decimals = (String(finalText).match(/\d\.(\d+)/) || [, ''])[1].length;
    const prefix = String(finalText).match(/^[^\d]*/)[0], suffix = String(finalText).match(/[^\d.,]*$/)[0];
    const fmt = v => prefix + (decimals ? v.toFixed(decimals) : Math.round(v).toLocaleString('en-IN')) + suffix;
    const start = performance.now(); cancelAnimationFrame(el._countRaf);
    const step = now => {
      const t = Math.min(1, (now - start) / ms), e = 1 - Math.pow(1 - t, 3);
      el.textContent = fmt(from + (target - from) * e);
      if (t < 1) el._countRaf = requestAnimationFrame(step); else { el.textContent = finalText; el.dataset.countValue = target; }
    };
    el._countRaf = requestAnimationFrame(step);
  }

  /* Fare-o-meter. Reads real recorded fares from data/home-fare-snapshot.json (built by
     flight_ml_collector/build_home_fare_snapshot.py); falls back to clearly labelled samples. */
  const SNAPSHOT_URL = 'data/home-fare-snapshot.json';
  let snapshotPromise;
  const loadSnapshot = () => (snapshotPromise ||= fetch(SNAPSHOT_URL, { cache: 'no-cache' }).then(r => (r.ok ? r.json() : null)).catch(() => null));
  const inr = n => '₹' + Math.round(n).toLocaleString('en-IN');
  const inrK = n => '₹' + (Math.round(n / 100) / 10).toFixed(1).replace(/\.0$/, '') + 'k';
  const shortDate = (iso, opts) => { const d = new Date(iso + 'T00:00:00'); return isNaN(d) ? iso : d.toLocaleDateString('en-IN', opts || { day: 'numeric', month: 'short' }); };

  /* What Flyvo would do with a customer's locked booking, given the reading. */
  function ourMove(zone, trend) {
    if (zone === 'good') return 'Booking it today.';
    if (zone === 'fair') return { climbing: 'Booking it today.', easing: 'Watching. It’s easing.', steady: 'Watching closely.' }[trend] || 'Watching closely.';
    return { climbing: 'Booking before it climbs.', easing: 'Waiting for it to ease.', steady: 'Waiting for a dip.' }[trend] || 'Waiting for a dip.';
  }

  function initFareMeter() {
    const box = document.getElementById('fare-meter');
    if (!box) return;
    const $ = id => document.getElementById(id);
    const samples = [
      { key: 'dubai', from: 'DEL', to: 'DXB', fare: '₹18,400', low: '₹14.7k', high: '₹23.1k', at: .45, zone: 'fair', tag: 'fair, but climbing', note: 'Cheaper than 6 in 10 recent days, but it has started to climb.', verdict: 'Booking it today.' },
      { key: 'singapore', from: 'BOM', to: 'SIN', fare: '₹15,900', low: '₹15.2k', high: '₹24.8k', at: .14, zone: 'good', tag: 'a proper bargain', note: 'Close to the lowest we’ve seen on this route in the last 60 days.', verdict: 'Booking it today.' },
      { key: 'bali', from: 'BLR', to: 'DPS', fare: '₹31,200', low: '₹22.4k', high: '₹33.9k', at: .84, zone: 'pricey', tag: 'on the pricey side', note: 'Higher than usual. Fares here tend to ease once the holiday rush passes.', verdict: 'Waiting for it to ease.' }
    ];
    let routes = samples, real = false;
    const routesBox = box.querySelector('.meter-routes');
    function fromSnapshot(r) {
      const share = r.cheaperThanShare, tenths = Math.round(share * 10);
      let note;
      if (r.today >= r.high) note = 'The highest it’s been since we started tracking this flight.';
      else if (r.today <= r.low) note = 'The lowest it’s been since we started tracking this flight.';
      else if (share >= .5) note = `Cheaper than ${tenths} in 10 days we tracked.`;
      else note = `Pricier than ${10 - tenths} in 10 days we tracked.`;
      note += { climbing: ' And it’s been rising lately.', easing: ' It’s been easing lately.', steady: ' Fairly steady lately.' }[r.trend] || '';
      return {
        key: `${r.from}-${r.to}`, from: r.from, to: r.to, fare: inr(r.today), low: inrK(r.low), high: inrK(r.high), at: Math.min(.97, Math.max(.03, r.position)),
        zone: r.zone, tag: r.tag, note, verdict: ourMove(r.zone, r.trend),
        label: `${r.from} → ${r.to} · FLIGHT ON ${shortDate(r.departure, { weekday: 'short', day: 'numeric', month: 'short' }).toUpperCase()}`,
        source: `Real fares Flyvo recorded for this flight date: ${r.quotes.toLocaleString('en-IN')} quotes across ${r.days} days, ${shortDate(r.since)} to ${shortDate(r.asOf)}. Past prices, not a promise.`,
        range: `lowest & highest · since ${shortDate(r.since)}`,
        search: `/flights?from=${r.from}&to=${r.to}&date=${r.departure}`
      };
    }
    function buttons() {
      routesBox.innerHTML = routes.map((r, i) => `<button aria-pressed="${i === 0}" data-meter-route="${r.key}" type="button">${r.from} → ${r.to}</button>`).join('');
      routesBox.querySelectorAll('button').forEach(b => b.addEventListener('click', () => show(b.dataset.meterRoute)));
    }
    function show(key) {
      const r = routes.find(x => x.key === key) || routes[0];
      box.dataset.zone = r.zone;
      box.style.setProperty('--meter-angle', `${-90 + 180 * r.at}deg`);
      $('meter-route-label').textContent = r.label || `TODAY · ${r.from} → ${r.to}`;
      countTo($('meter-fare'), r.fare, 1000);
      $('meter-tag').textContent = r.tag;
      $('meter-note').textContent = r.note;
      $('meter-verdict').textContent = r.verdict;
      $('meter-low').textContent = r.low; $('meter-high').textContent = r.high;
      const rangeLabel = box.querySelector('.meter-range small'); if (rangeLabel) rangeLabel.textContent = r.range || 'lowest & highest · last 60 days';
      if (r.source) $('meter-source').textContent = r.source;
      const link = $('meter-search');
      link.href = r.search || `/flights?from=${r.from}&to=${r.to}`;
      link.firstChild.textContent = `Search ${r.from} → ${r.to} `;
      routesBox.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.meterRoute === r.key)));
      box.classList.add('dial-in'); box.classList.remove('meter-play'); box.classList.add('redraw'); void box.offsetWidth; box.classList.remove('redraw'); box.classList.add('meter-play');
    }
    box.style.setProperty('--meter-angle', '-90deg');
    const ready = loadSnapshot().then(data => {
      if (data && Array.isArray(data.routes) && data.routes.length) {
        routes = data.routes.map(fromSnapshot); real = true;
        box.classList.add('is-real');
        const stamp = $('meter-stamp'); if (stamp) stamp.textContent = `real fares · ${shortDate(data.routes[0].asOf)}`;
      }
      buttons();
    });
    const go = () => ready.then(() => requestAnimationFrame(() => show(routes[0].key)));
    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver(entries => { if (entries.some(e => e.isIntersecting)) { io.disconnect(); go(); } }, { threshold: .35 });
      io.observe(box);
    } else go();
  }

  /* Trust strip: only figures we can stand behind. */
  function initTrust() {
    const strip = document.querySelector('.trust-strip');
    const finals = {};
    const set = (id, v) => { if (v) finals[id] = v; };
    const visas = new Set((typeof getVisas === 'function' ? getVisas() : (Array.isArray(window.FRESH_ALL_COUNTRIES_DATA) ? window.FRESH_ALL_COUNTRIES_DATA : [])).filter(v => v && v.country && v.active !== false && v.isActive !== false).map(v => v.country)).size;
    const data = loadSnapshot().then(d => {
      if (!d) return;
      if (d.totalObservations) set('trust-fares', d.totalObservations >= 1e6 ? `${(Math.floor(d.totalObservations / 1e5) / 10).toFixed(1)} million` : d.totalObservations.toLocaleString('en-IN'));
      if (d.routesWatched) set('trust-routes', String(d.routesWatched));
    });
    const run = () => data.then(() => Object.entries(finals).forEach(([id, v], i) => {
      const el = document.getElementById(id); if (!el) return;
      if (!motionOK()) { el.textContent = v; return; }
      el.dataset.countValue = 0; el.textContent = v.replace(/[\d.,]+/, '0');
      setTimeout(() => countTo(el, v, 1400), i * 120);
    }));
    if (strip && 'IntersectionObserver' in window) {
      const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { io.disconnect(); run(); } }, { threshold: .4 });
      io.observe(strip);
    } else run();
  }

  /* Destination cards get their visa basics, so one section covers places and visas. */
  function initDestinationVisas() {
    const grid = document.getElementById('destination-grid'), dests = window.FlyvisHomeDemoData?.destinations || [];
    if (!grid || !dests.length) return;
    // Same live visa list as the Visas page (data.js).
    const all = () => (typeof getVisas === 'function' ? getVisas() : (Array.isArray(window.FRESH_ALL_COUNTRIES_DATA) ? window.FRESH_ALL_COUNTRIES_DATA : []));
    function line(country) {
      const v = all().find(r => r && r.country === country && r.active !== false && r.isActive !== false);
      if (!v) return '';
      const type = typeof fvVisaType === 'function' ? fvVisaType(v.visaType) : String(v.visaType || '').replace(/^E-Visa$/i, 'e-Visa').replace(/ Visa$/, ' visa');
      if (/free|not required|no visa/i.test(type)) return 'Visa-free';
      const time = typeof fvTidyUnits === 'function' ? fvTidyUnits(v.processingTime) : String(v.processingTime || '').replace(/\s*-\s*/g, '–').replace(/Working Days/i, 'working days').replace(/Days/, 'days').replace(/Hours/, 'hours');
      return [type, time && `~${time}`, v.fee && `from ${v.fee}`].filter(Boolean).join(' · ');
    }
    function decorate() {
      grid.querySelectorAll('a.destination-card:not([data-visa-done])').forEach(card => {
        card.dataset.visaDone = '1';
        const id = new URL(card.href, location.href).searchParams.get('place'), dest = dests.find(x => x.id === id);
        const text = dest && line(dest.visa); if (!text) return;
        const tag = document.createElement('span'); tag.className = 'destination-visa'; tag.textContent = text;
        card.querySelector('h3')?.after(tag);
        card.setAttribute('aria-label', `${card.getAttribute('aria-label') || ''}. Visa: ${text}`);
      });
    }
    new MutationObserver(decorate).observe(grid, { childList: true });
    decorate();
    // when the live visa list arrives, redo the visa lines
    window.addEventListener('visasUpdated', () => {
      grid.querySelectorAll('a.destination-card[data-visa-done]').forEach(c => { c.querySelector('.destination-visa')?.remove(); c.setAttribute('aria-label', (c.getAttribute('aria-label') || '').replace(/\. Visa: .*$/, '')); delete c.dataset.visaDone; });
      decorate();
    });
  }

  function init() { initHeaderLogo(); initRoadmap(); initWindowDetails(); initFareMeter(); initTrust(); initDestinationVisas(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true }); else init();
})();
