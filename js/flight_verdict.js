/* Results-page verdict: "book now or wait?" for the searched route and date, from fares Flyvo
   recorded for flights departing around that date (/api/fare-verdict). Same rules as the
   homepage fare-o-meter; it describes past prices and never claims a guaranteed future fare. */
(() => {
  'use strict';
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const inr = n => '₹' + Math.round(n).toLocaleString('en-IN');
  const inrK = n => '₹' + (Math.round(n / 100) / 10).toFixed(1).replace(/\.0$/, '') + 'k';
  const day = (iso, opts = { day: 'numeric', month: 'short' }) => { const d = new Date(iso + 'T12:00:00'); return isNaN(d) ? iso : d.toLocaleDateString('en-IN', opts); };
  const VERDICTS = {
    // Phrased as what Flyvo would do with a booking locked today.
    grab_it: ['We’d book it', 'today.', 'a good price'],
    book_now: ['We’d book it', 'today.', 'fair, but climbing'],
    book_when_ready: ['We’d keep', 'watching.', 'a fair price'],
    worth_watching: ['We’d keep', 'watching.', 'fair, and easing'],
    maybe_wait: ['We’d wait for', 'a dip.', 'pricey, but easing'],
    dont_wait: ['We’d book it', 'today.', 'pricey, and climbing'],
    only_if_needed: ['We’d wait for', 'a dip.', 'on the pricey side']
  };
  // PREVIEW ONLY: when real fare history is missing, show the card with made-up sample numbers
  // so the design can be reviewed. Clearly labelled on the card. Set to false before launch.
  const USE_SAMPLE_WHEN_MISSING = true;
  const cache = new Map();
  let lastKey = '', token = 0;

  function why(v) {
    const share = v.cheaperThanShare, tenths = Math.round(share * 10);
    let s;
    if (v.current <= v.low) s = 'the lowest we’ve recorded';
    else if (v.current >= v.high) s = 'the highest we’ve recorded';
    else if (share >= .5) s = `cheaper than ${tenths} in 10 days we tracked`;
    else s = `pricier than ${10 - tenths} in 10 days we tracked`;
    const trend = { easing: 'and fares have been easing lately', climbing: 'and fares have been rising lately', steady: 'and fares have been fairly steady' }[v.trend] || '';
    return `<b>${inr(v.current)}</b> is ${s} for flights around ${esc(day(v.departure))}, ${trend}. Either way, lock it today and that’s what you pay: if the fare rises before we book, we cover it.`;
  }

  function spark(v) {
    const pts = (v.series || []).filter(p => p && p.price > 0);
    if (pts.length < 2) return '';
    const W = 260, H = 64, pad = 6;
    const lo = Math.min(v.low, v.current), hi = Math.max(v.high, v.current), span = Math.max(1, hi - lo);
    const x = i => pad + (W - pad * 2) * i / (pts.length - 1);
    const y = val => pad + (H - pad * 2) * (1 - (val - lo) / span);
    const d = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.price).toFixed(1)}`).join('');
    const ty = y(v.current).toFixed(1);
    return `<figure class="rv-spark" aria-hidden="true"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
      <line x1="${pad}" x2="${W - pad}" y1="${ty}" y2="${ty}" class="rv-today-line"/>
      <path d="${d}" class="rv-line" pathLength="1"/>
      <circle cx="${W - pad}" cy="${ty}" r="4.5" class="rv-today-dot"/></svg>
      <figcaption><span>${esc(day(v.since))}</span><span class="rv-today-label">today’s fare ${inrK(v.current)}</span><span>${esc(day(v.asOf))}</span></figcaption></figure>`;
  }

  function meter(v) {
    const pos = Math.min(.97, Math.max(.03, 1 - v.cheaperThanShare));
    return `<div class="rv-meter" aria-hidden="true"><svg viewBox="0 0 120 70"><path d="M12 62a48 48 0 0 1 30-44" class="rv-good"/><path d="M45 16a48 48 0 0 1 30 0" class="rv-fair"/><path d="M78 18a48 48 0 0 1 30 44" class="rv-pricey"/>
      <g class="rv-needle" style="--rv-angle:${(-90 + 180 * pos).toFixed(1)}deg"><path d="M57.5 62 60 22 62.5 62Z"/></g><circle cx="60" cy="62" r="6.5" class="rv-hub"/></svg></div>`;
  }

  function markup(v) {
    const [lead, accent, tag] = VERDICTS[v.verdict] || VERDICTS.book_when_ready;
    return `<div class="rv-card${v.sample ? ' rv-is-sample' : ''}" data-zone="${esc(v.zone)}">${v.sample ? '<span class="rv-sample-tag">sample data</span>' : ''}
      ${meter(v)}
      <div class="rv-copy"><span class="rv-says">our move, if you lock it today</span><strong class="rv-verdict">${esc(lead)} <em>${esc(accent)}</em></strong><span class="rv-tag">${esc(tag)}</span><p>${why(v)}</p></div>
      ${spark(v)}
      ${v.sample ? `<p class="rv-source rv-sample-note"><b>Sample preview.</b> These numbers are made up to show the design; real fare history isn’t available for this route yet.</p>` : `<p class="rv-source">Based on ${Number(v.quotes || 0).toLocaleString('en-IN')} fares Flyvo recorded between ${esc(day(v.since))} and ${esc(day(v.asOf))} for ${esc(v.route.replace('-', ' → '))} flights departing within ${v.windowDays} days of ${esc(day(v.departure))}. Past prices, not a promise.</p>`}
    </div>`;
  }

  // Sample history built from today's fare: a seeded random walk, so it stays the same on re-render.
  function sample(route, fare) {
    let seed = 0; for (const ch of `${route.origCode}${route.destCode}${route.departureDate}`) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    const days = 35, asOf = new Date(), series = [];
    let price = fare * (0.92 + rnd() * 0.16);
    for (let i = days - 1; i >= 0; i--) {
      price = Math.max(fare * 0.78, Math.min(fare * 1.28, price * (0.94 + rnd() * 0.12)));
      const d = new Date(asOf); d.setDate(d.getDate() - i);
      series.push({ date: d.toISOString().slice(0, 10), price: Math.round(price) });
    }
    const prices = series.map(p => p.price), low = Math.min(...prices), high = Math.max(...prices);
    const share = prices.filter(p => p > fare).length / prices.length;
    const recent = prices.slice(-7).reduce((a, b) => a + b, 0) / 7, before = prices.slice(-14, -7).reduce((a, b) => a + b, 0) / 7;
    const trend = recent < before * 0.98 ? 'easing' : recent > before * 1.02 ? 'climbing' : 'steady';
    const zone = share >= 0.6 ? 'good' : share >= 0.35 ? 'fair' : 'pricey';
    const verdict = zone === 'good' ? (trend === 'climbing' ? 'book_now' : 'grab_it')
      : zone === 'fair' ? (trend === 'easing' ? 'worth_watching' : 'book_when_ready')
      : (trend === 'climbing' ? 'dont_wait' : 'maybe_wait');
    return { status: 'ok', sample: true, route: `${route.origCode}-${route.destCode}`, departure: route.departureDate, windowDays: 3,
      current: fare, low, high, cheaperThanShare: share, trend, zone, verdict, series, quotes: 0,
      since: series[0].date, asOf: series[series.length - 1].date };
  }

  function quiet(text) {
    return `<div class="rv-card rv-quiet"><span class="rv-says">Book now or wait?</span><p>${esc(text)}</p></div>`;
  }

  async function render(route, fare) {
    const host = document.getElementById('results-verdict');
    if (!host) return;
    if (!route || !route.origCode || !route.destCode || !route.departureDate || !(fare > 0)) { host.hidden = true; host.innerHTML = ''; lastKey = ''; return; }
    const key = `${route.origCode}-${route.destCode}|${route.departureDate}|${Math.round(fare)}`;
    if (key === lastKey && host.innerHTML) return;
    lastKey = key; host.hidden = false;
    const mine = ++token;
    if (!cache.has(key)) {
      host.innerHTML = `<div class="rv-card rv-loading"><span class="rv-says">Flyvo says</span><p>Checking the fares we’ve recorded for this route…</p></div>`;
      const params = new URLSearchParams({ from: route.origCode, to: route.destCode, date: route.departureDate, current: String(Math.round(fare)) });
      cache.set(key, fetch(`/api/fare-verdict?${params}`).then(r => (r.ok ? r.json() : null)).catch(() => null));
    }
    const v = await cache.get(key);
    if (mine !== token) return;
    if (!v || v.status !== 'ok') {
      cache.delete(key);
      if (USE_SAMPLE_WHEN_MISSING) {
        host.innerHTML = markup(sample(route, fare));
        requestAnimationFrame(() => host.querySelector('.rv-card')?.classList.add('is-in'));
        return;
      }
      host.innerHTML = quiet(v && v.reason === 'not_enough_history'
        ? 'We haven’t recorded enough fares for this route and date to call it yet. The prices below are live.'
        : 'Fare history isn’t available right now. The prices below are live.');
      return;
    }
    host.innerHTML = markup(v);
    requestAnimationFrame(() => host.querySelector('.rv-card')?.classList.add('is-in'));
  }

  window.FlyvisVerdict = { render, _markup: markup };
})();
