/* Destination guide extras: quick facts beside the intro, a when-to-go month strip, local tips
   and a visa snapshot from the visa data. Builds on the page home-demo.js renders. */
(() => {
  'use strict';
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const MONTHS = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];
  const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const I = {
    sun: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M19.1 4.9l-1.4 1.4M6.3 17.7l-1.4 1.4"/></svg>',
    plane: '<svg viewBox="0 0 24 24"><path d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5Z"/></svg>',
    clock: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
    cash: '<svg viewBox="0 0 24 24"><rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M7 9.5v5M17 9.5v5"/></svg>',
    chat: '<svg viewBox="0 0 24 24"><path d="M21 11.5a8.5 8.5 0 0 1-12.6 7.4L3 20l1.2-4.8A8.5 8.5 0 1 1 21 11.5Z"/></svg>'
  };
  function visaSnap(country) {
    // Live visa list (Admin → Visas) when it's loaded, so the guide matches the Visas page; built-in list as fallback.
    const live = typeof getVisas === 'function' ? getVisas() : [];
    const all = live.length ? live : (typeof FRESH_ALL_COUNTRIES_DATA !== 'undefined' && Array.isArray(FRESH_ALL_COUNTRIES_DATA) ? FRESH_ALL_COUNTRIES_DATA : []);
    const v = all.find(r => r && r.country === country && r.active !== false);
    if (!v) return null;
    const type = typeof fvVisaType === 'function' ? fvVisaType(v.visaType) : String(v.visaType || '').replace(/^E-?Visa$/i, 'e-Visa').replace(/ Visa$/, ' visa').replace(/ on Arrival$/, ' on arrival');
    const time = typeof fvTidyUnits === 'function' ? fvTidyUnits(v.processingTime) : String(v.processingTime || '').replace(/\s*-\s*/g, '–').replace(/Working Days/i, 'working days').replace(/Days/, 'days').replace(/Hours/, 'hours').replace(/Minutes/, 'minutes');
    return { type, free: /free|not required|no visa/i.test(type), time, fee: v.fee };
  }

  function build() {
    const data = window.FlyvisHomeDemoData, facts = window.FlyvisDestinationFacts || {};
    const id = new URLSearchParams(location.search).get('place');
    const d = data?.destinations.find(x => x.id === id), f = facts[id];
    const guide = document.getElementById('destination-guide');
    if (!d || !guide || !guide.querySelector('.guide-intro') || guide.dataset.fun) return;
    guide.dataset.fun = '1';
    document.body.classList.add('dg-fun');

    // Headline: the last word gets the serif accent.
    const h1 = guide.querySelector('.guide-copy h1');
    if (h1) h1.innerHTML = esc(d.headline).replace(/(\S+)$/, '<em>$1</em>');
    const eb = guide.querySelector('.guide-copy .eyebrow'); if (eb) eb.classList.add('dg-tag');

    if (f) {
      // 1. Quick facts under the intro (fills the space beside the photo)
      guide.querySelector('.guide-country')?.insertAdjacentHTML('afterend', `<dl class="dg-facts">
        <div class="dg-f-best"><dt>${I.sun}Best time</dt><dd>${esc(f.best)}</dd></div>
        <div class="dg-f-fly"><dt>${I.plane}From Delhi</dt><dd>${esc(f.fly)}</dd></div>
        <div class="dg-f-tz"><dt>${I.clock}Local time</dt><dd>${esc(f.tz)}</dd></div>
        <div class="dg-f-cash"><dt>${I.cash}Money</dt><dd>${esc(f.money)}</dd></div>
        <div class="dg-f-lang"><dt>${I.chat}Language</dt><dd>${esc(f.lang)}</dd></div>
      </dl>`);
      // 2. When to go: a month strip under the highlights heading
      const left = guide.querySelector('.guide-section > div:first-child');
      left?.insertAdjacentHTML('beforeend', `<div class="dg-months" aria-label="Best months to visit: ${esc(f.best)}">
        <p class="dg-hand dg-mini">when to go</p>
        <ol>${MONTHS.map((m, i) => `<li class="${f.months.includes(i + 1) ? 'on' : ''}" title="${MONTH_NAMES[i]}${f.months.includes(i + 1) ? ': a good time to go' : ''}"><span>${m}</span></li>`).join('')}</ol>
        <p class="dg-months-note"><i></i> best months · ${esc(f.best)}</p></div>`);
      // 3. Good-to-know tips in the notes card
      const notes = guide.querySelector('.guide-notes');
      if (notes) {
        notes.querySelector('h2').innerHTML = 'Good to <em>know.</em>';
        notes.querySelector('p')?.insertAdjacentHTML('afterend', `<ul class="dg-tips">${f.tips.map(t => `<li>${esc(t)}</li>`).join('')}</ul>`);
      }
    }
    // 4. Visa snapshot in the planner
    const plannerText = guide.querySelector('.guide-planner > div:first-child');
    const drawVisa = () => {
      const snap = visaSnap(d.visa); plannerText?.querySelector('.dg-visa')?.remove();
      if (snap && plannerText) plannerText.insertAdjacentHTML('beforeend', `<p class="dg-visa${snap.free ? ' is-free' : ''}"><b>${esc(snap.free ? 'Visa-free' : snap.type)}</b>${!snap.free && snap.time ? ` · about ${esc(snap.time)}` : ''}${!snap.free && snap.fee ? ` · from ${esc(snap.fee)}` : ''}</p>`);
    };
    drawVisa();
    // data.js loads after this file: redraw once the live visa list arrives.
    window.addEventListener('visasUpdated', drawVisa);
    const live = () => { if (typeof loadVisasFromDB === 'function' && window.firebase?.firestore) loadVisasFromDB().catch(() => {}); };
    document.readyState === 'complete' ? live() : window.addEventListener('load', live, { once: true });
    // Voice for the remaining headings
    const pe = guide.querySelector('.guide-planner .eyebrow'); if (pe) { pe.className = 'eyebrow dg-hand'; pe.textContent = 'turn the idea into a plan'; }
    const ph = guide.querySelector('.guide-planner h2'); if (ph) ph.innerHTML = `Next stop, <em>${esc(d.name)}.</em>`;
    const se = guide.querySelector('.guide-section .eyebrow'); if (se) { se.className = 'eyebrow dg-hand'; se.textContent = 'a few ways in'; }
    const sh = guide.querySelector('.guide-section h2'); if (sh) sh.innerHTML = 'Come for the view.<br>Stay for the <em>details.</em>';
    const me = guide.querySelector('.more-places .eyebrow'); if (me) { me.className = 'eyebrow dg-hand'; me.textContent = 'keep the possibilities open'; }
    const mh = guide.querySelector('.more-places h2'); if (mh) mh.innerHTML = 'Or perhaps somewhere <em>else?</em>';
    const tag = guide.querySelector('.guide-photo > span'); if (tag) { tag.classList.add('dg-hand'); tag.textContent = d.name; }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(build, 0), { once: true }); else setTimeout(build, 0);
})();
