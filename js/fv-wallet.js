/* Wallet button in the site header (Zaid, 13 Nov 2026): top right, next to Log in. Shown only when signed in.
   Opens a panel with the customer's Flyvo Credits (ready to use / after your trip) and every transaction:
   flight payments (flight_bookings where userId == them) and credit movements (wallets/{uid}/ledger).
   Read-only: balances and ledger lines are written only by the server (functions/wallet.js); Firestore rules let a
   customer read only their own. Ledger "reason" text is internal and never shown here. */
(() => {
  'use strict';
  if (window.FlyvoWallet) return;
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const rupees = n => '₹' + Math.round(Math.abs(Number(n) || 0)).toLocaleString('en-IN');
  const paise = p => rupees((Number(p) || 0) / 100);
  const toDate = v => { if (!v) return null; const d = v.toDate ? v.toDate() : new Date(v); return isNaN(d) ? null : d; };
  const day = d => d ? d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
  const LEDGER = { credit: 'Saving shared with you', credit_correction: 'Credit updated', reversal: 'Credit removed (trip cancelled)',
    release: 'Credits ready to use', adjustment: 'From the Flyvo team', spend: 'Used on a booking' };

  const ICON = `<svg class="fvw-ic" viewBox="0 0 32 32" aria-hidden="true" focusable="false"><ellipse cx="16.5" cy="29.6" rx="10" ry="1.7" fill="#0e2d37" opacity=".16"/><rect x="5.6" y="9.4" width="22.4" height="16.6" rx="3.4" fill="#0b4f4b" stroke="#0e2d37" stroke-width="1.6" stroke-linejoin="round"/><path d="M7.5 9.6 20.8 4.4c1.1-.4 2.2.3 2.4 1.4l.7 3.6" fill="#ffe38f" stroke="#0e2d37" stroke-width="1.6" stroke-linejoin="round"/><rect x="4" y="8" width="22.4" height="16.6" rx="3.4" fill="#14857c" stroke="#0e2d37" stroke-width="1.6" stroke-linejoin="round"/><path d="M6.8 11v9.6" stroke="#fff" stroke-width="1.3" stroke-linecap="round" opacity=".4"/><rect x="18.4" y="13.2" width="9.6" height="6.4" rx="2" fill="#ffe38f" stroke="#0e2d37" stroke-width="1.6"/><circle cx="21.8" cy="16.4" r="1.3" fill="#0e2d37"/></svg>`;

  // Page-level CSS: only the button shell and the dialog box. Everything inside lives in shadow roots,
  // so the many page stylesheets (which restyle header buttons, sections, icons) can't change it.
  const CSS = `
#flyvis-site-header .fvw-btn{appearance:none;display:flex;align-items:center;flex:none;margin:0;padding:0;border:0;background:none;box-shadow:none;cursor:pointer;min-height:0;min-width:0}
#flyvis-site-header .fvw-btn[hidden]{display:none!important}
#flyvis-site-header .fvw-btn:focus-visible{outline:3px solid #5eb7af;outline-offset:4px;border-radius:12px}
dialog.fvw-dlg{margin:0 0 0 auto;height:100%;max-height:100%;width:min(440px,100%);max-width:100%;padding:0;border:0;border-radius:22px 0 0 22px;background:#fbf8f1;box-shadow:-20px 0 80px #0a29373d;overflow:hidden}
dialog.fvw-dlg::backdrop{background:#06263066;backdrop-filter:blur(4px)}
@media(max-width:680px){dialog.fvw-dlg{margin:auto 0 0;width:100%;height:auto;max-height:88vh;border-radius:22px 22px 0 0}}
@media(prefers-reduced-motion:no-preference){dialog.fvw-dlg[open]{animation:fvw-in .28s cubic-bezier(.2,.7,.2,1)}@keyframes fvw-in{from{transform:translateX(30px);opacity:0}to{transform:none;opacity:1}}}
@media(prefers-reduced-motion:no-preference) and (max-width:680px){dialog.fvw-dlg[open]{animation-name:fvw-up}@keyframes fvw-up{from{transform:translateY(40px);opacity:0}to{transform:none;opacity:1}}}`;
  const BTN_CSS = `:host{all:initial;display:inline-flex;font-family:'Flyvis Sans',system-ui,sans-serif}
.b{position:relative;display:flex;align-items:center;gap:8px;color:#0e2d37}
.ic{display:grid;place-items:center;width:38px;height:38px;border-radius:12px;background:#fff;box-shadow:0 2px 10px #0e2d3714;transition:transform .2s}
.ic svg{width:30px;height:30px;display:block}
.l{font-size:13px;font-weight:600;white-space:nowrap}
:host([data-dark]) .l{color:#fff}:host([data-dark]) .ic{box-shadow:0 0 0 1px #ffffff40}
.amt{position:absolute;top:-7px;left:24px;min-width:20px;padding:2px 6px;border-radius:20px;background:#ffe38f;color:#0e2d37;font-size:10px;font-weight:700;line-height:1.3;box-shadow:0 0 0 2px #fff;white-space:nowrap}
.amt[hidden]{display:none}
:host(:hover) .ic{transform:translateY(-1px)}
@media(max-width:680px){.l{display:none}.ic{width:34px;height:34px;border-radius:11px}.ic svg{width:27px;height:27px}.amt{left:auto;right:-8px}}`;
  const PANEL_CSS = `:host{all:initial;display:block;height:100%;font-family:'Flyvis Sans',system-ui,sans-serif;color:#0e2d37}
*{box-sizing:border-box}
.in{display:flex;flex-direction:column;height:100%;max-height:88vh}
@media(min-width:681px){.in{max-height:100vh}}
.head{display:flex;justify-content:space-between;align-items:center;padding:22px 22px 6px}
h2{margin:0;font-size:22px;font-weight:650;letter-spacing:-.5px}
.x{appearance:none;border:0;background:#fff;width:36px;height:36px;border-radius:50%;font-size:22px;line-height:1;color:#0e2d37;cursor:pointer;box-shadow:0 2px 8px #0e2d3714}
button:focus-visible,a:focus-visible{outline:3px solid #5eb7af;outline-offset:3px}
.body{flex:1;overflow:auto;padding:12px 22px 28px}
.card{padding:20px;border-radius:18px;background:#0e2d37;color:#fbf6ea;box-shadow:0 4px 0 #ffe38f}
.card p{margin:0}.k{font-size:11px;font-weight:650;letter-spacing:1.2px;text-transform:uppercase;color:#ffe38f}
.big{margin-top:6px!important;font-size:34px;font-weight:650;letter-spacing:-.8px;line-height:1.1;color:#fff}
.big span{font-size:14px;font-weight:500;color:#cfe3e1;letter-spacing:0}
.row{display:flex;gap:10px;margin-top:14px}
.row div{flex:1;padding:10px 12px;border-radius:12px;background:#ffffff14}
.row b{display:block;font-size:16px;color:#fff}.row small{font-size:11.5px;color:#a9c7c8}
.note{margin:12px 0 0!important;font-size:12.5px;line-height:1.55;color:#cfe3e1}
.tabs{display:flex;gap:6px;margin:20px 0 10px}
.tabs button{appearance:none;height:34px;padding:0 14px;border-radius:20px;border:1px solid #d6e4df;background:#fff;color:#284750;font:inherit;font-size:13px;font-weight:600;cursor:pointer}
.tabs button[aria-pressed=true]{background:#0e2d37;border-color:#0e2d37;color:#fbf6ea}
ul{list-style:none;margin:0;padding:0;display:grid;gap:8px}
li{display:flex;align-items:center;gap:12px;padding:12px 14px;border-radius:14px;background:#fff;border:1px solid #e6eeea}
.dot{flex:none;display:grid;place-items:center;width:36px;height:36px;border-radius:11px;font-size:16px}
.dot.pay{background:#e3f3ef}.dot.cr{background:#fff3cf}.dot.neg{background:#ffe6de}
.txt{flex:1;min-width:0}.txt b{display:block;font-size:14px;font-weight:600}
.txt small{display:block;font-size:12px;color:#617b83;margin-top:2px;line-height:1.45}
.a{font-size:14px;font-weight:650;white-space:nowrap;text-align:right}
.a.plus{color:#0f6b66}.a small{display:block;font-size:11px;font-weight:500;color:#617b83}
.empty{padding:26px 10px;text-align:center;color:#617b83;font-size:13.5px;line-height:1.6;margin:0}
.links{display:flex;gap:16px;margin-top:18px;flex-wrap:wrap}
.links a{font-size:13px;font-weight:600;color:#0f6b66;text-decoration:none;border-bottom:1px solid #0f6b6655}
@media(max-width:680px){.big{font-size:30px}}`;

  let user = null, wallet = null, stopWallet = null, filter = 'all', items = null, dlg = null;

  function button() {
    const actions = document.querySelector('#flyvis-site-header .fv-header-actions');
    if (!actions) return null;
    let b = actions.querySelector('.fvw-btn');
    if (b) return b;
    b = document.createElement('button');
    b.type = 'button'; b.className = 'fvw-btn'; b.hidden = true;
    b.setAttribute('aria-haspopup', 'dialog'); b.setAttribute('aria-label', 'My wallet');
    const host = document.createElement('span');
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>${BTN_CSS}</style><span class="b"><span class="ic">${ICON}</span><span class="l">Wallet</span><span class="amt" hidden></span></span>`;
    b.appendChild(host);
    // The header turns navy once the page scrolls: switch the label to white with it.
    const header = document.getElementById('flyvis-site-header');
    const tone = () => host.toggleAttribute('data-dark', !!header && header.classList.contains('scrolled'));
    if (header) new MutationObserver(tone).observe(header, { attributes: true, attributeFilter: ['class'] });
    tone();
    actions.appendChild(b);          // the far right of the header
    b.addEventListener('click', open);
    return b;
  }

  function badge() {
    const b = button(); if (!b) return;
    b.hidden = !user;
    const n = wallet && Number.isSafeInteger(wallet.available) ? wallet.available : 0;
    const a = b.firstElementChild.shadowRoot.querySelector('.amt');
    a.hidden = n <= 0; a.textContent = n > 0 ? paise(n) : '';
    b.setAttribute('aria-label', n > 0 ? `My wallet: ${paise(n)} in credits ready to use` : 'My wallet');
  }

  let panel = null;   // the dialog's shadow root
  function dialog() {
    if (dlg) return dlg;
    dlg = document.createElement('dialog');
    dlg.className = 'fvw-dlg';
    const host = document.createElement('div');
    host.style.height = '100%';
    panel = host.attachShadow({ mode: 'open' });
    panel.innerHTML = `<style>${PANEL_CSS}</style><div class="in"><div class="head"><h2 id="fvw-title">My wallet</h2><button type="button" class="x" data-close aria-label="Close wallet">×</button></div><div class="body" id="body"></div></div>`;
    dlg.setAttribute('aria-label', 'My wallet');
    dlg.appendChild(host);
    document.body.appendChild(dlg);
    panel.addEventListener('click', e => {
      if (e.target.closest('[data-close]')) return dlg.close();
      const t = e.target.closest('[data-filter]');
      if (t) { filter = t.dataset.filter; render(); }
    });
    dlg.addEventListener('click', e => {
      if (e.target !== dlg) return;
      const r = dlg.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dlg.close();
    });
    return dlg;
  }

  function bookingStatus(b) {
    const s = `${b.status || ''} ${b.ticketingStatus || ''}`;
    if (/cancel|void|refund/i.test(s)) return 'Cancelled';
    if (/^(booked|issued|ticketed|confirmed)$/i.test(b.status || '')) return 'Ticket booked';
    return b.paymentVerified ? 'Payment received · ticket on the way' : 'Payment being confirmed';
  }

  async function load() {
    const db = firebase.firestore(), uid = user.uid;
    const [bookings, ledger] = await Promise.all([
      db.collection('flight_bookings').where('userId', '==', uid).get().catch(() => null),
      db.collection('wallets').doc(uid).collection('ledger').orderBy('at', 'desc').limit(100).get().catch(() => null)
    ]);
    const out = [];
    (bookings ? bookings.docs : []).forEach(d => {
      const b = d.data() || {};
      const amt = b.paymentVerified && Number.isSafeInteger(b.paymentVerified.amountPaise) ? b.paymentVerified.amountPaise / 100 : Number(b.amount);
      if (!Number.isFinite(amt) || amt <= 0) return;
      const route = b.origin && b.destination ? `${b.origin} → ${b.destination}` : (b.route || 'Flight');
      const cancelled = /cancel|void|refund/i.test(`${b.status || ''} ${b.ticketingStatus || ''}`);
      out.push({ kind: 'pay', at: toDate(b.paymentVerified && b.paymentVerified.at) || toDate(b.bookingDate) || toDate(b.createdAt),
        title: `Flight ${route}`, sub: [b.travelDateDisplay || b.travelDate ? `Flying ${b.travelDateDisplay || day(toDate(b.travelDate + 'T12:00:00')) || b.travelDate}` : '', bookingStatus(b)].filter(Boolean).join(' · '),
        amount: -amt, note: cancelled ? 'see booking for refund' : '' });
    });
    (ledger ? ledger.docs : []).forEach(d => {
      const l = d.data() || {};
      if (l.type === 'release') {
        out.push({ kind: 'cr', at: toDate(l.at), title: LEDGER.release, sub: 'Moved from "after your trip" to ready to use', amount: 0, release: (l.deltaAvailable || 0) / 100 });
        return;
      }
      const delta = ((l.deltaAvailable || 0) + (l.deltaPending || 0)) / 100;
      if (!delta) return;
      out.push({ kind: delta < 0 ? 'neg' : 'cr', at: toDate(l.at), title: LEDGER[l.type] || 'Credits updated',
        sub: [l.bookingId ? `Booking ${l.bookingId}` : '', l.deltaPending && !l.deltaAvailable ? 'usable after your trip' : ''].filter(Boolean).join(' · '),
        amount: delta, credits: true });
    });
    out.sort((a, b) => (b.at ? b.at.getTime() : 0) - (a.at ? a.at.getTime() : 0));
    return out;
  }

  function render() {
    const body = panel && panel.getElementById('body'); if (!body) return;
    const w = wallet || {};
    const avail = Number.isSafeInteger(w.available) ? w.available : 0, pend = Number.isSafeInteger(w.pending) ? w.pending : 0;
    const card = `<section class="card" aria-label="Flyvo Credits"><p class="k">Flyvo Credits</p><p class="big">${paise(avail)} <span>ready to use</span></p>
      <div class="row"><div><b>${paise(pend)}</b><small>usable after your trip</small></div><div><b>${paise(w.lifetimeEarned || 0)}</b><small>earned so far</small></div></div>
      <p class="note">When we book your flight for less than you paid, you get a share of the saving as credits. 1 credit = ₹1, for Flyvo bookings only. Using credits at checkout is coming soon.</p></section>`;
    const tabs = `<div class="tabs" role="group" aria-label="Show">${[['all', 'All'], ['pay', 'Payments'], ['cr', 'Credits']].map(([k, t]) => `<button type="button" data-filter="${k}" aria-pressed="${filter === k}">${t}</button>`).join('')}</div>`;
    let list;
    if (items === null) list = '<p class="empty" role="status">Loading your transactions…</p>';
    else if (items === false) list = '<p class="empty">We couldn’t load your transactions right now. Please try again in a moment.</p>';
    else {
      const shown = items.filter(i => filter === 'all' || (filter === 'pay' ? i.kind === 'pay' : i.kind !== 'pay'));
      list = shown.length ? `<ul class="">${shown.map(i => {
        const amt = i.release !== undefined ? `<span class="a plus">${rupees(i.release)}<small>ready</small></span>`
          : `<span class="a ${i.amount > 0 ? 'plus' : 'minus'}">${i.amount > 0 ? '+' : '−'}${rupees(i.amount)}${i.credits ? '<small>credits</small>' : (i.note ? `<small>${esc(i.note)}</small>` : '<small>paid</small>')}</span>`;
        const dot = i.kind === 'pay' ? '<span class="dot pay" aria-hidden="true">✈</span>' : i.kind === 'neg' ? '<span class="dot neg" aria-hidden="true">↺</span>' : '<span class="dot cr" aria-hidden="true">★</span>';
        return `<li>${dot}<span class="txt"><b>${esc(i.title)}</b><small>${esc([day(i.at), i.sub].filter(Boolean).join(' · '))}</small></span>${amt}</li>`;
      }).join('')}</ul>` : `<p class="empty">${filter === 'cr' ? 'No credits yet. When we book a flight for less than you paid, your share of the saving shows up here.' : 'No transactions yet. Your flight payments will show up here.'}</p>`;
    }
    body.innerHTML = card + tabs + list + `<div class="links"><a href="/my-flights">My Flights</a><a href="/documents">Travel documents</a></div>`;
  }

  async function open() {
    if (!user) return window.openAuthGateModal?.('see your wallet');
    const d = dialog(); items = null; filter = 'all'; render();
    if (!d.open) d.showModal();
    panel.querySelector('[data-close]')?.focus();
    try { items = await load(); } catch (_) { items = false; }
    render();
  }

  function watch(u) {
    user = u || null; wallet = null; items = null;
    if (stopWallet) { stopWallet(); stopWallet = null; }
    if (dlg && dlg.open && !user) dlg.close();
    badge();
    if (!user) return;
    stopWallet = firebase.firestore().collection('wallets').doc(user.uid).onSnapshot(s => { wallet = s.exists ? s.data() : null; badge(); if (dlg && dlg.open) render(); }, () => { });
  }

  function start() {
    if (typeof firebase === 'undefined' || !firebase.auth || !firebase.firestore) return;
    const css = document.createElement('style'); css.id = 'fvw-css'; css.textContent = CSS; document.head.appendChild(css);
    let tries = 0;
    const ready = () => { if (button()) firebase.auth().onAuthStateChanged(watch); else if (tries++ < 40) setTimeout(ready, 150); };
    ready();
  }
  window.FlyvoWallet = { open };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
