/* Visa detail page, new look: a photo hero with one facts strip, a "pick your visa" chooser,
   and a "Before you land" section for countries whose data says they have an arrival card.
   Builds on the page detail.js renders; it never changes the visa data itself. */
(() => {
  'use strict';
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const visa = () => (typeof currentVisaData !== 'undefined' ? currentVisaData : null);
  const tiers = () => (typeof calculatorValidityTiers !== 'undefined' && Array.isArray(calculatorValidityTiers) ? calculatorValidityTiers : []);
  const tierIndex = () => (typeof selectedCalculatorValidityIndex !== 'undefined' ? selectedCalculatorValidityIndex : 0);
  const truthy = x => x === true || x === 1 || String(x).toLowerCase() === 'true';
  const hasArrivalCard = v => truthy(v.hasArrivalCard);
  const isVisaFree = v => /visa[\s-]*free|no visa|not required|exempt/i.test(v.visaType || '');
  const stay = v => String(typeof getVisaStay === 'function' ? getVisaStay(v) : (v.arrivalCardMaxStay || '')).replace(/\s*\((visa[\s-]*free|visa on arrival)\)/i, '');

  // "5 - 7 Working Days" -> "5–7 working days"; "Up to 15 or 30 Days" -> "up to 15 or 30 days"
  const tidy = s => String(s || '').replace(/(\d)\s*-\s*(\d)/g, '$1–$2').replace(/\s+/g, ' ').trim().toLowerCase();
  function typeLabel(t) {
    const s = String(t || 'Visa').trim(), l = s.toLowerCase();
    if (/^e[\s-]?visa$/.test(l)) return 'e-Visa';
    if (l === 'eta') return 'ETA';
    return s.charAt(0).toUpperCase() + l.slice(1);
  }
  const icon = d => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
  const I = {
    clock: icon('M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z'),
    cal: icon('M4 7h16v13H4zM4 11h16M8 4v4M16 4v4'),
    pass: icon('M6 3h12v18H6zM9 17h6M12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z')
  };

  // "Switzerland (Schengen)" -> ["Switzerland", "Schengen"]
  function splitName(c) { const m = String(c || '').match(/^(.*?)\s*\(([^)]+)\)\s*$/); return m ? [m[1], m[2]] : [String(c || ''), '']; }
  // "15 working days" -> {n:'15', unit:'days', working:true, rest:''}; anything unusual -> null (shown as written)
  function amount(s) {
    const m = tidy(s).match(/^(?:up to\s+)?(\d+(?:\.\d+)?(?:\s*(?:–|or|to)\s*\d+)?)\s*(working\s+|business\s+)?(hours?|days?|weeks?|months?|years?)\b(.*)$/);
    return m ? { n: m[1], unit: m[3], working: !!m[2], rest: m[4].trim() } : null;
  }
  const big = (a, raw) => a ? `<span class="vh-num">${esc(a.n)}</span> ${esc(a.unit)}` : esc(raw.charAt(0).toUpperCase() + raw.slice(1));

  // The visa facts as small cards: number up top, what it means underneath. Only facts the data has.
  function strip(v) {
    const free = isVisaFree(v), t = tiers()[tierIndex()], cards = [];
    const card = (ic, val, label, attr = '') => cards.push(`<div class="vh-tile" style="--i:${cards.length}">${I[ic]}<b${attr}>${val}</b><span>${esc(label)}</span></div>`);
    if (!free && v.processingTime) { const raw = tidy(v.processingTime), a = amount(raw); card('clock', big(a, raw), a && a.working ? 'Working days to process' : 'To process'); }
    const st = stay(v);
    if (st) { const raw = tidy(st), a = amount(raw), w = raw.match(/(\d+)[\s-]*day\s*period/);
      card('cal', big(a, raw), a && w ? `Stay, in any ${w[1]} days` : a && !a.rest ? 'Longest stay' : 'Stay'); }
    if (!free && t && t.validity) { const raw = tidy(t.validity); card('pass', esc(raw), 'Visa valid for', ' data-vd-valid'); }
    let html = cards.length ? `<div class="vh-tiles" data-n="${cards.length}">${cards.join('')}</div>` : '';
    if (hasArrivalCard(v)) html += `<a class="vd-ac-note" href="#vd-land"><i aria-hidden="true">+</i> ${free ? 'Just an arrival card before you land' : 'Arrival card before you land'} <span aria-hidden="true">→</span></a>`;
    return html;
  }

  // Count the numbers up as the cards arrive (skipped for reduced motion and for ranges like 5–7).
  function countUp(root) {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    root.querySelectorAll('.vh-num').forEach((el, k) => {
      const end = +el.textContent; if (!Number.isFinite(end) || end < 2) return;
      el.textContent = '0';
      const t0 = performance.now() + 750 + k * 120, dur = 900;
      const tick = now => {
        if (!el.isConnected) return;
        const p = Math.min(1, Math.max(0, (now - t0) / dur));
        el.textContent = Math.round(end * (1 - Math.pow(1 - p, 3)));
        if (p < 1) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
  }

  function hero(v) {
    const content = document.querySelector('.atl-hero-content');
    if (!content) return;
    const free = isVisaFree(v), [name, zone] = splitName(v.country);
    const crumb = content.querySelector('.visa-breadcrumb');
    if (crumb) crumb.innerHTML = `← <b>All visas</b> / ${esc(v.country)}`;
    content.querySelectorAll('.vd-tag,.vh-eyebrow,.vh-sub').forEach(el => el.remove());
    const h1 = document.getElementById('main-hero-title');
    if (h1) {
      h1.insertAdjacentHTML('beforebegin', `<div class="vh-eyebrow"><span class="vd-type">${esc(free ? 'No visa needed' : typeLabel(v.visaType))}</span><span>${esc(name)}${zone ? ' · ' + esc(zone) : ''}</span></div>`);
      h1.innerHTML = free ? `${esc(name)}, no visa<br><em>needed.</em>` : `Your ${esc(name)} visa,<br><em>sorted.</em>`;
      const line = (content.querySelector('.visa-hero-description')?.textContent || '').trim() || 'The details you need. The support to get you there.';
      h1.insertAdjacentHTML('afterend', `<p class="vh-sub">${esc(line)}</p>`);
    }
    content.querySelector('.vd-facts')?.remove();
    content.insertAdjacentHTML('beforeend', `<div class="vd-facts">${strip(v)}</div>`);
    countUp(content);
  }

  function tabs(v) {
    const nav = document.querySelector('.atl-nav-strip');
    if (!nav) return;
    const names = { '#section-details': 'At a glance', '#section-overview': 'Overview', '#section-requirements': 'Documents', '#section-how-to-apply': 'How it works', '#section-faq': 'Questions' };
    nav.querySelectorAll('a').forEach(a => { const n = names[a.getAttribute('href')]; if (n) a.textContent = n; });
    nav.querySelector('[href="#vd-land"]')?.remove();
    if (hasArrivalCard(v)) nav.querySelector('[href="#section-details"]')?.insertAdjacentHTML('afterend', '<a class="atl-nav-link" href="#vd-land">Before you land</a>');
  }

  function glance(v) {
    const head = document.querySelector('.visa-summary-heading');
    if (head) head.innerHTML = `<div><span class="vd-hand vd-sec-tag">the short version</span><h2>Your ${isVisaFree(v) ? 'trip' : 'visa'}, <em>at a glance.</em></h2></div>`;
    const host = document.getElementById('section-details');
    if (!host) return;
    host.classList.add('vd-glance-host');
    host.querySelector('.vd-glance')?.remove();
    const list = tiers(), cur = tierIndex(), t = list[cur] || {};
    const opts = list.map((o, i) => `<button type="button" class="vd-opt${i === cur ? ' on' : ''}" data-i="${i}" aria-pressed="${i === cur}"><i aria-hidden="true"></i><span><b>${esc(o.validity)}</b><small>${esc(o.entry)}</small></span><strong>${esc(o.fee)}</strong></button>`).join('');
    const facts = [
      ['Type', isVisaFree(v) ? 'No visa needed' : typeLabel(v.visaType)],
      ...(isVisaFree(v) ? [] : [['Processing', v.processingTime ? tidy(v.processingTime) : '']]),
      ['Stay per visit', tidy(stay(v))],
      ['Entries', t.entry || v.entryType || ''],
      ...(hasArrivalCard(v) ? [['Arrival card', `Online · ${v.arrivalCardFee || 'see below'}`, 'ac']] : [])
    ].filter(f => f[1]);
    host.insertAdjacentHTML('beforeend', `<div class="vd-glance">
      <div class="vd-g-head"><b>${list.length > 1 ? 'Pick your option' : 'Your option'}</b><span>${esc(v.purpose || 'Tourism')} · Indian passport</span></div>
      <div class="vd-opts${list.length === 1 ? ' one' : ''}">${opts}</div>
      <dl class="vd-facts-grid">${facts.map(([k, val, c]) => `<div><dt>${esc(k)}</dt><dd${c ? ` class="${c}"` : ''}${k === 'Entries' ? ' data-vd-entry' : ''}>${esc(val)}</dd></div>`).join('')}</dl>
    </div>`);
    host.querySelectorAll('.vd-opt').forEach(b => b.addEventListener('click', () => {
      if (typeof selectFvVisaValidity === 'function') selectFvVisaValidity(b.dataset.i);
    }));
  }

  function land(v) {
    document.getElementById('vd-land')?.remove();
    if (!hasArrivalCard(v)) return;
    const name = v.arrivalCardName || `${v.country} arrival card`;
    const free = isVisaFree(v);
    const tags = [v.arrivalCardFee, 'Online'].filter(Boolean).map(x => `<span>${esc(x)}</span>`).join('');
    const html = `<section class="vd-land" id="vd-land" aria-labelledby="vd-land-title">
      <span class="vd-hand vd-sec-tag">${free ? 'the one thing to sort' : 'one more thing'}</span><h2 id="vd-land-title">Before you <em>land.</em></h2>
      <div class="vd-acard"><div class="vd-ac-stub" aria-hidden="true"><span>ARRIVAL<br>CARD</span><b>${esc(String(v.countryCode || '').toUpperCase())}</b></div>
        <div class="vd-ac-main"><small>${esc(v.country)}’s arrival form</small><h3>${esc(name)}</h3>
          <p>${free ? `No visa for ${esc(v.country)}, but there’s this form to fill in online before you arrive.` : 'Your arrival details, filled in online before you arrive. It’s separate from your visa.'}</p>
          <div class="vd-ac-tags">${tags}</div></div>
        <div class="vd-ac-go"><button type="button" class="vd-ac-btn" onclick="openArrivalCardModal()">Fill it with Flyvo <span aria-hidden="true">→</span></button><p>Send us your trip details and we fill it in for you.</p></div>
      </div></section>`;
    document.getElementById('section-details')?.insertAdjacentHTML('afterend', html);
  }

  function checklist(v) {
    const badge = document.getElementById('cboard-dest-badge');
    if (badge) { badge.className = 'paper-dest-badge vd-hand vd-sec-tag'; badge.textContent = 'tick as you go'; }
    const title = document.querySelector('.paper-main-title');
    if (title) title.innerHTML = 'What to <em>gather.</em>';
    const sub = document.querySelector('.paper-sub-note');
    if (sub) sub.textContent = `Tick each one off as you get it ready for your ${v.country} application.`;
  }

  function extras() {
    const intro = document.querySelector('.process-intro');
    if (intro && !intro.dataset.vd) {
      intro.dataset.vd = '1';
      const eb = intro.querySelector('.detail-eyebrow'); if (eb) { eb.className = 'vd-hand vd-sec-tag'; eb.textContent = 'how it works'; }
      const h = intro.querySelector('h2'); if (h) h.innerHTML = 'One less thing to <em>worry about.</em>';
    }
    const fq = document.querySelector('#section-faq .detail-section-title');
    if (fq) fq.innerHTML = 'Questions, <em>answered.</em>';
    const side = document.querySelector('.visa-application-heading');
    if (side && !side.dataset.vd) { side.dataset.vd = '1'; const eb = side.querySelector('.detail-eyebrow'); if (eb) { eb.className = 'vd-hand'; eb.textContent = 'ready when you are'; } }
  }

  function syncTier() {
    const v = visa(); if (!v) return;
    const i = tierIndex(), t = tiers()[i];
    document.querySelectorAll('.vd-opt').forEach(b => { const on = +b.dataset.i === i; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    if (t) {
      document.querySelectorAll('[data-vd-valid]').forEach(el => { el.textContent = tidy(t.validity); });
      document.querySelectorAll('[data-vd-entry]').forEach(el => { el.textContent = t.entry; });
    }
  }


  /* ---------- Document icons: small coloured objects, same family as the 3D nav icons ---------- */
  const g = (id, a, b) => `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`;
  const shadow = '<ellipse cx="24" cy="44" rx="12" ry="2.4" fill="#0e2d37" opacity=".14"/>';
  const wrap = (defs, body) => `<svg class="vd-doc-svg" viewBox="0 0 48 48" aria-hidden="true" focusable="false"><defs>${defs}</defs>${shadow}${body}</svg>`;
  const DOC_ICONS = {
    passport: wrap(g('vdi-pa', '#1d6d6a', '#0b3a40') + g('vdi-pb', '#ffe38f', '#d99a1e'),
      '<path fill="#e9e3d2" d="M16 8h18c2 0 3.5 1.5 3.5 3.5v26c0 2-1.5 3.5-3.5 3.5H16Z"/><rect x="10" y="6" width="25" height="35" rx="4" fill="url(#vdi-pa)"/><path fill="#fff" opacity=".16" d="M14 6h17c-6 6-11 17-21 23V10c0-2.2 1.8-4 4-4Z"/><circle cx="22.5" cy="20" r="6.5" fill="none" stroke="url(#vdi-pb)" stroke-width="2.2"/><path fill="none" stroke="url(#vdi-pb)" stroke-width="1.6" d="M16.5 20h12M22.5 13.5c-2.6 3.6-2.6 9.4 0 13 2.6-3.6 2.6-9.4 0-13"/><rect x="16" y="31" width="13" height="2.4" rx="1.2" fill="url(#vdi-pb)"/>'),
    photo: wrap(g('vdi-ha', '#ffffff', '#dfe8f1') + g('vdi-hb', '#7cc3ff', '#2f7de1') + g('vdi-hc', '#ffd2a8', '#f0a46a'),
      '<rect x="9" y="7" width="30" height="34" rx="4" fill="url(#vdi-ha)" stroke="#c9d6e2"/><rect x="13" y="11" width="22" height="22" rx="2.5" fill="url(#vdi-hb)"/><circle cx="24" cy="19.5" r="4.6" fill="url(#vdi-hc)"/><path fill="#0e3e6b" d="M15.5 33c.8-5 4.3-7.6 8.5-7.6s7.7 2.6 8.5 7.6Z"/><rect x="15" y="36" width="18" height="2" rx="1" fill="#c9d6e2"/>'),
    bank: wrap(g('vdi-ba', '#ffe38f', '#e9a923') + g('vdi-bb', '#ffffff', '#e4ece9'),
      '<path fill="url(#vdi-ba)" d="M24 5 6 14.5V18h36v-3.5Z"/><rect x="6" y="36" width="36" height="5" rx="1.5" fill="url(#vdi-ba)"/><g fill="url(#vdi-bb)" stroke="#c7d6d1"><rect x="10" y="19" width="5" height="16" rx="1"/><rect x="21.5" y="19" width="5" height="16" rx="1"/><rect x="33" y="19" width="5" height="16" rx="1"/></g><circle cx="24" cy="12.5" r="2.3" fill="#fff" opacity=".85"/>'),
    tax: wrap(g('vdi-ta', '#ffffff', '#e6eef0') + g('vdi-tb', '#ff9b73', '#e2603a'),
      '<path fill="url(#vdi-ta)" stroke="#c9d8d6" d="M11 5h18l9 9v25a3 3 0 0 1-3 3H11a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3Z"/><path fill="#d6e3e1" d="M29 5v6a3 3 0 0 0 3 3h6Z"/><rect x="13" y="19" width="16" height="2.4" rx="1.2" fill="#b9cbc8"/><rect x="13" y="24.5" width="20" height="2.4" rx="1.2" fill="#b9cbc8"/><circle cx="31" cy="34" r="7" fill="url(#vdi-tb)"/><path fill="#fff" d="M28 31.2h6v1.4h-2.1c.6.4 1 1 1.1 1.6h1v1.4h-1c-.3 1.3-1.4 2.1-2.9 2.2l3.1 2.6h-2.1l-3-2.6v-1.2h1.4c.8 0 1.4-.4 1.6-1H28v-1.4h3.1c-.2-.6-.8-1-1.6-1H28Z"/>'),
    flight: wrap(g('vdi-fa', '#ffffff', '#dde7f4') + g('vdi-fb', '#5aa8ff', '#1f5fd1'),
      '<path fill="url(#vdi-fa)" stroke="#c6d3e6" d="M6 14a3 3 0 0 1 3-3h30a3 3 0 0 1 3 3v4a3.5 3.5 0 0 0 0 7v4a3 3 0 0 1-3 3H9a3 3 0 0 1-3-3v-4a3.5 3.5 0 0 0 0-7Z"/><path stroke="#c6d3e6" stroke-dasharray="2 2" d="M31 13v18"/><path fill="url(#vdi-fb)" d="M12 22.5l5-1.2 4-5.3h2.4l-2.2 4.6 4.6-1.1 1.6-2h1.6l-1 3.4 1 3.4h-1.6l-1.6-2-4.6-1.1 2.2 4.6H21l-4-5.3-5-1.2Z"/><rect x="34" y="17" width="4" height="2" rx="1" fill="#1f5fd1"/><rect x="34" y="22" width="4" height="2" rx="1" fill="#9fb6dd"/>'),
    hotel: wrap(g('vdi-oa', '#a98bff', '#6b46d9') + g('vdi-ob', '#fff3c4', '#ffe38f'),
      '<rect x="11" y="9" width="26" height="32" rx="2.5" fill="url(#vdi-oa)"/><path fill="#fff" opacity=".16" d="M13.5 9h21c-5 5-12 13-23.5 18V11.5A2.5 2.5 0 0 1 13.5 9Z"/><g fill="url(#vdi-ob)"><rect x="15" y="14" width="5" height="4" rx="1"/><rect x="21.5" y="14" width="5" height="4" rx="1"/><rect x="28" y="14" width="5" height="4" rx="1"/><rect x="15" y="21" width="5" height="4" rx="1"/><rect x="28" y="21" width="5" height="4" rx="1"/><rect x="15" y="28" width="5" height="4" rx="1"/><rect x="28" y="28" width="5" height="4" rx="1"/></g><path fill="#3f2a8f" d="M21 41v-9.5a3 3 0 0 1 6 0V41Z"/><rect x="8" y="40" width="32" height="2.5" rx="1.2" fill="#3f2a8f"/>'),
    work: wrap(g('vdi-wa', '#c98a52', '#8a4f24') + g('vdi-wb', '#ffe38f', '#d99a1e'),
      '<path fill="none" stroke="#6b3b17" stroke-width="2.6" d="M18 14v-3a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v3"/><rect x="6" y="14" width="36" height="26" rx="4" fill="url(#vdi-wa)"/><path fill="#fff" opacity=".14" d="M10 14h28c-8 4-20 8-32 10v-6a4 4 0 0 1 4-4Z"/><rect x="6" y="24" width="36" height="2.2" fill="#6b3b17" opacity=".5"/><rect x="20.5" y="21.5" width="7" height="7" rx="1.6" fill="url(#vdi-wb)"/>'),
    letter: wrap(g('vdi-la', '#ffffff', '#e5edf0') + g('vdi-lb', '#ff9b73', '#e2603a'),
      '<rect x="6" y="11" width="36" height="27" rx="3.5" fill="url(#vdi-la)" stroke="#c9d8d6"/><path fill="none" stroke="#b9cbc8" stroke-width="2" d="m7.5 13 16.5 13 16.5-13"/><circle cx="35" cy="33" r="5.5" fill="url(#vdi-lb)"/><path fill="#fff" d="M35 30.2l.9 1.9 2 .2-1.5 1.4.4 2-1.8-1-1.8 1 .4-2-1.5-1.4 2-.2Z"/>'),
    shield: wrap(g('vdi-sa', '#5fd3a4', '#14857c'),
      '<path fill="url(#vdi-sa)" d="M24 5 9 10.5v11C9 31 15.4 38.6 24 42c8.6-3.4 15-11 15-20.5v-11Z"/><path fill="#fff" opacity=".2" d="M24 5 9 10.5v11c0 2.4.4 4.6 1.2 6.7C17 22 21 15 24 5Z"/><path fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" d="m17.5 23.5 4.6 4.6 8.6-9.2"/>'),
    id: wrap(g('vdi-ia', '#7cc3ff', '#2f7de1') + g('vdi-ib', '#ffd2a8', '#f0a46a'),
      '<rect x="5" y="11" width="38" height="26" rx="4" fill="url(#vdi-ia)"/><path fill="#fff" opacity=".16" d="M9 11h30c-9 6-20 10-34 12v-8a4 4 0 0 1 4-4Z"/><circle cx="16" cy="22" r="4.5" fill="url(#vdi-ib)"/><path fill="#0e3e6b" d="M9.5 32c.6-3.6 3.3-5.6 6.5-5.6s5.9 2 6.5 5.6Z"/><g fill="#fff" opacity=".85"><rect x="26" y="18" width="12" height="2.4" rx="1.2"/><rect x="26" y="23.5" width="9" height="2.4" rx="1.2"/><rect x="26" y="29" width="11" height="2.4" rx="1.2"/></g>'),
    globe: wrap(g('vdi-ga', '#7fe0c9', '#1f9c8c') + g('vdi-gb', '#bdf2a8', '#5bbf4a'),
      '<circle cx="24" cy="23" r="16" fill="url(#vdi-ga)"/><path fill="url(#vdi-gb)" d="M14 13c4 1 5 4 3 6s-1 5 2 6 2 5-1 7c-3-1-7-6-7-11 0-3 1-6 3-8Zm16-3c3 1 6 4 7 8-3 0-5-1-6-3s-3-3-1-5Z"/><path fill="#fff" opacity=".22" d="M14 11c-4 4-6 11-3 17C9 21 11 15 14 11Z"/>'),
    doc: wrap(g('vdi-da', '#ffffff', '#e6eef0') + g('vdi-db', '#5eb7af', '#0f6b66'),
      '<path fill="url(#vdi-da)" stroke="#c9d8d6" d="M11 5h18l9 9v25a3 3 0 0 1-3 3H11a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3Z"/><path fill="#d6e3e1" d="M29 5v6a3 3 0 0 0 3 3h6Z"/><rect x="13" y="19" width="16" height="2.4" rx="1.2" fill="#b9cbc8"/><rect x="13" y="24.5" width="20" height="2.4" rx="1.2" fill="#b9cbc8"/><rect x="13" y="30" width="12" height="2.4" rx="1.2" fill="#b9cbc8"/><circle cx="33" cy="35" r="5.5" fill="url(#vdi-db)"/><path fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" d="m30.6 35 1.6 1.6 3.2-3.3"/>')
  };
  function docKind(t) {
    const d = t.toLowerCase();
    if (/photo/.test(d)) return 'photo';
    if (/passport/.test(d)) return 'passport';
    if (/flight|ticket|itinerary/.test(d)) return 'flight';
    if (/hotel|accommodation|stay/.test(d)) return 'hotel';
    if (/itr|tax|form 16/.test(d)) return 'tax';
    if (/bank|statement|financial|salary slip/.test(d)) return 'bank';
    if (/employment|noc|salary|leave|job|business/.test(d)) return 'work';
    if (/invitation|sponsor|letter/.test(d)) return 'letter';
    if (/insurance|medical/.test(d)) return 'shield';
    if (/national id|aadhaar|resident|id card|pan/.test(d)) return 'id';
    if (/previous|history/.test(d)) return 'globe';
    return 'doc';
  }
  function docIcons() {
    document.querySelectorAll('#cboard-items-list .paper-check-row').forEach(row => {
      const badge = row.querySelector('.doc-icon-badge'), title = row.querySelector('.paper-item-title');
      if (!badge || !title || badge.dataset.vd) return;
      badge.dataset.vd = '1';
      badge.classList.add('vd-doc-icon');
      badge.innerHTML = DOC_ICONS[docKind(title.textContent)];
    });
  }

  /* ---------- A little celebration when every document is ticked ---------- */
  function watchChecklist() {
    const list = document.getElementById('cboard-items-list');
    if (!list || list.dataset.vdWatch) return;
    list.dataset.vdWatch = '1';
    const paper = list.closest('.clipboard-paper') || list.parentElement;
    paper.insertAdjacentHTML('beforeend', '<div class="vd-allset" aria-hidden="true"><span>all set!</span></div>');
    const stamp = paper.querySelector('.vd-allset');
    list.addEventListener('click', () => requestAnimationFrame(() => {
      const rows = list.querySelectorAll('.paper-check-row'), done = list.querySelectorAll('.is-checked').length;
      const all = rows.length > 0 && done === rows.length;
      if (all && !stamp.classList.contains('on')) { stamp.classList.add('on'); confetti(paper); }
      if (!all) stamp.classList.remove('on');
    }));
  }
  function confetti(host) {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const colors = ['#ffe38f', '#e8704f', '#5eb7af', '#0f6b66', '#7cc3ff'];
    const box = document.createElement('div'); box.className = 'vd-confetti'; box.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < 26; i++) {
      const s = document.createElement('i');
      s.style.cssText = `--x:${(Math.random() * 2 - 1) * 180}px;--y:${-60 - Math.random() * 140}px;--r:${Math.random() * 540 - 270}deg;background:${colors[i % colors.length]};animation-delay:${Math.random() * 120}ms`;
      box.appendChild(s);
    }
    host.appendChild(box); setTimeout(() => box.remove(), 1600);
  }

  /* ---------- Object doodles beside a few headings ---------- */
  const DOODLES = {
    plane: '<svg class="vd-doodle vd-d-plane" viewBox="0 0 150 70" aria-hidden="true"><path class="vd-dash" d="M4 60c22 4 42-4 46-18 4-15-12-21-19-11-8 11 8 24 32 19 22-5 44-20 64-34"/><path d="M146 12l-26 5 8 6-1 10 6-7 9 5zM128 23l10-6"/></svg>',
    stamp: '<svg class="vd-doodle vd-d-stamp" viewBox="0 0 90 90" aria-hidden="true"><circle cx="45" cy="45" r="36"/><circle cx="45" cy="45" r="28" stroke-dasharray="3 5"/><path d="M28 47l10 10 24-24"/></svg>',
    suitcase: '<svg class="vd-doodle vd-d-case" viewBox="0 0 90 90" aria-hidden="true"><rect x="14" y="26" width="62" height="48" rx="8" class="fill-sun"/><path d="M34 26v-8a5 5 0 0 1 5-5h12a5 5 0 0 1 5 5v8M30 26v48M60 26v48"/><circle cx="26" cy="80" r="3.5"/><circle cx="64" cy="80" r="3.5"/></svg>',
    pin: '<svg class="vd-doodle vd-d-pin" viewBox="0 0 80 90" aria-hidden="true"><path class="fill-coral" d="M40 84S12 54 12 34a28 28 0 0 1 56 0c0 20-28 50-28 50Z"/><circle cx="40" cy="34" r="10"/></svg>'
  };
  function doodles() {
    const put = (sel, key) => { const el = document.querySelector(sel); if (el && !el.querySelector('.vd-doodle')) { el.classList.add('vd-has-doodle'); el.insertAdjacentHTML('beforeend', DOODLES[key]); } };
    put('.visa-summary-heading', 'plane');
    put('.paper-header-left', 'stamp');
    put('.process-intro', 'suitcase');
    put('#section-faq', 'pin');
  }

  let builtFor = '';
  function build() {
    const v = visa();
    if (!v || !document.getElementById('main-hero-title')) return false;
    const key = (v.id || v.country) + '|' + tiers().length;
    if (builtFor === key) return true;
    builtFor = key;
    hero(v); tabs(v); glance(v); land(v); checklist(v); extras(); docIcons(); watchChecklist(); doodles();
    document.body.classList.toggle('vd-visa-free', isVisaFree(v));
    return true;
  }

  // Keep the chooser and the side panel in step, whichever one changes.
  if (typeof window.onCalculatorValidityChange === 'function') {
    const orig = window.onCalculatorValidityChange;
    window.onCalculatorValidityChange = function (i) { orig.apply(this, arguments); syncTier(); };
  }

  function init() {
    const content = document.getElementById('detail-content');
    const tryBuild = () => { if (content && content.style.display !== 'none') build(); };
    if (content) new MutationObserver(tryBuild).observe(content, { attributes: true, attributeFilter: ['style'] });
    const title = document.getElementById('main-hero-title');
    // detail.js may re-render (data arrives from Firestore after the seed data); rebuild then.
    if (title) new MutationObserver(() => { if (!title.querySelector('em')) { builtFor = ''; tryBuild(); } }).observe(title, { childList: true, characterData: true, subtree: true });
    tryBuild();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true }); else init();
})();
