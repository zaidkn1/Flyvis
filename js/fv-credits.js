/* "Flyvo Credits" card on My wallet. Read-only: balances come from the server (wallets/{uid}).
   Shows nothing until the customer has actually received credits, so we never promise what isn't there. */
(() => {
  'use strict';
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const rs = p => Number.isSafeInteger(p) ? '₹' + (p / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 }) : '₹0';
  const when = v => { const d = v && v.toDate ? v.toDate() : new Date(v); return isNaN(d) ? '' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }); };
  const LABEL = { credit: 'Saving shared with you', credit_correction: 'Credit updated', reversal: 'Credit removed (trip cancelled)', release: 'Ready to use', adjustment: 'From the Flyvo team' };
  let stop = [];

  function mount() {
    let box = document.getElementById('fv-credits');
    if (box) return box;
    box = document.createElement('section');
    box.id = 'fv-credits'; box.className = 'fvc'; box.hidden = true; box.setAttribute('aria-labelledby', 'fvc-title');
    const anchor = document.getElementById('wallet-category-tabs') || document.getElementById('my-wallet-content');
    if (!anchor) return null;
    anchor.parentNode.insertBefore(box, anchor);
    return box;
  }
  function render(box, w, lines) {
    const has = w && ((w.available || 0) + (w.pending || 0) + (w.lifetimeEarned || 0)) > 0;
    box.hidden = !has; if (!has) return;
    box.innerHTML = `<div class="fvc-top"><div><p class="fvc-kicker">Flyvo Credits</p><h2 id="fvc-title">${rs(w.available)} <span>ready to use</span></h2>
      <p class="fvc-sub">${w.pending ? `${rs(w.pending)} more becomes usable after your trip. ` : ''}When we book your flight for less than you paid, you get a share of the saving back as credits. 1 credit = ₹1, for Flyvo bookings only. Using credits at checkout is coming soon.</p></div>
      <div class="fvc-badge" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="3" y="6" width="18" height="13" rx="2.5"/><path d="M3 10h18"/><circle cx="16.5" cy="14.5" r="1.4"/></svg></div></div>
      ${lines.length ? `<details class="fvc-hist"><summary>History</summary><ul>${lines.map(l => { const d = (l.deltaAvailable || 0) + (l.type === 'release' ? 0 : (l.deltaPending || 0)); return `<li><span>${esc(LABEL[l.type] || 'Update')}<small>${when(l.at)}</small></span><b class="${d < 0 ? 'neg' : ''}">${l.type === 'release' ? rs(l.deltaAvailable) + ' ready' : (d > 0 ? '+' : d < 0 ? '−' : '') + rs(Math.abs(d))}</b></li>`; }).join('')}</ul></details>` : ''}`;
  }
  function watch(user) {
    stop.forEach(f => f()); stop = [];
    const box = mount(); if (!box) return;
    if (!user || typeof firebase === 'undefined' || !firebase.firestore) { box.hidden = true; return; }
    const db = firebase.firestore(), ref = db.collection('wallets').doc(user.uid);
    let w = null, lines = [];
    stop.push(ref.onSnapshot(s => { w = s.exists ? s.data() : null; render(box, w, lines); }, () => { box.hidden = true; }));
    stop.push(ref.collection('ledger').orderBy('at', 'desc').limit(20).onSnapshot(s => { lines = s.docs.map(d => d.data()); render(box, w, lines); }, () => { }));
  }
  function start() {
    const css = document.createElement('style');
    css.textContent = `.fvc{margin:0 0 22px;padding:20px 22px;border-radius:20px;background:#0e2d37;color:#fbf6ea;box-shadow:0 4px 0 #ffe38f}
.fvc-top{display:flex;gap:16px;align-items:flex-start;justify-content:space-between}
.fvc-kicker{margin:0 0 4px;font-size:11.5px;font-weight:650;letter-spacing:1.2px;text-transform:uppercase;color:#ffe38f}
.fvc h2{margin:0;font-size:30px;letter-spacing:-.6px;line-height:1.1;color:#fff}.fvc h2 span{font-size:15px;font-weight:500;color:#cfe3e1;letter-spacing:0}
.fvc-sub{margin:8px 0 0;color:#cfe3e1;font-size:13.5px;line-height:1.55;max-width:60ch}
.fvc-badge{flex:none;display:grid;place-items:center;width:52px;height:52px;border-radius:16px;background:#ffe38f}
.fvc-badge svg{width:26px;height:26px;fill:none;stroke:#0e2d37;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}
.fvc-hist{margin-top:14px;border-top:1px solid #ffffff22;padding-top:10px}
.fvc-hist summary{cursor:pointer;font-weight:600;color:#fff}
.fvc-hist ul{list-style:none;margin:10px 0 0;padding:0;display:grid;gap:8px}
.fvc-hist li{display:flex;justify-content:space-between;gap:12px;font-size:13.5px}
.fvc-hist small{display:block;color:#9fbdbf;font-size:12px}
.fvc-hist b{color:#a6d9cf;white-space:nowrap}.fvc-hist b.neg{color:#ffb39c}`;
    document.head.appendChild(css);
    if (typeof firebase !== 'undefined' && firebase.auth) firebase.auth().onAuthStateChanged(watch);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
