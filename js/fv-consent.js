/* Cookie choices for Flyvo (25 Nov 2026).
   - Essential browser storage (sign-in, currency, settings) is always on.
   - Google Analytics loads ONLY after the visitor says yes, and never on Travel documents, My Flights or admin pages.
   - Marketing (Meta Pixel / Google Ads) has a switch that stays hidden until MARKETING is turned on here.
   - The banner only appears once there is something optional to ask about (GA_ID set or MARKETING on).
   "Cookie settings" in the footer (or window.FlyvoCookieSettings()) reopens the choices at any time. */
(function () {
  'use strict';
  var GA_ID = '';            // Google Analytics 4 Measurement ID, e.g. 'G-ABC123XYZ'. Empty = analytics never loads.
  var MARKETING = false;     // true once marketing tags are added below in loadMarketing()
  var POLICY_URL = '';       // '/cookie-policy' once that page exists
  var KEY = 'fv_consent_v1';
  var VERSION = 1;           // raise this to ask everyone again (e.g. when marketing is added)
  var NO_TRACK = /^\/(documents|my-wallet|my-flights|admin)/i;

  function read() {
    try { var c = JSON.parse(localStorage.getItem(KEY) || 'null'); return c && c.v === VERSION ? c : null; } catch (e) { return null; }
  }
  function write(analytics, marketing) {
    var c = { v: VERSION, analytics: !!analytics, marketing: !!(MARKETING && marketing), at: new Date().toISOString() };
    try { localStorage.setItem(KEY, JSON.stringify(c)); } catch (e) {}
    apply(c);
    return c;
  }

  var gaLoaded = false;
  function clearGaCookies() {
    var host = location.hostname, base = host.replace(/^www\./, '');
    document.cookie.split(';').forEach(function (part) {
      var name = part.split('=')[0].trim();
      if (!/^_ga/.test(name)) return;
      ['', host, '.' + base].forEach(function (d) {
        document.cookie = name + '=; Max-Age=0; path=/' + (d ? '; domain=' + d : '');
      });
    });
  }
  function loadAnalytics() {
    if (gaLoaded || !GA_ID || NO_TRACK.test(location.pathname)) return;
    gaLoaded = true;
    window['ga-disable-' + GA_ID] = false;
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () { window.dataLayer.push(arguments); };
    window.gtag('js', new Date());
    window.gtag('config', GA_ID, { allow_google_signals: false, allow_ad_personalization_signals: false });
    var s = document.createElement('script');
    s.async = true;
    s.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(GA_ID);
    document.head.appendChild(s);
  }
  function loadMarketing() { /* Add Meta Pixel / Google Ads here when Flyvo starts advertising. */ }
  function apply(c) {
    window.FlyvoConsent = c;
    if (c && c.analytics) loadAnalytics();
    else {
      if (GA_ID) window['ga-disable-' + GA_ID] = true;   // stops a tag already running on this page
      clearGaCookies();
    }
    if (c && c.marketing) loadMarketing();
  }

  /* ---------- look ---------- */
  var CSS = '' +
    '.fvc-banner{position:fixed;left:16px;bottom:16px;z-index:2147483000;max-width:420px;width:calc(100% - 32px);box-sizing:border-box;background:#fff;color:#0e2d37;border:1px solid #d6e4e2;border-radius:18px;box-shadow:0 18px 50px rgba(14,45,55,.22);padding:18px 18px 16px;font:15px/1.5 "Flyvis Sans",system-ui,sans-serif}' +
    'body.fv-has-tabbar .fvc-banner{bottom:calc(92px + env(safe-area-inset-bottom,0px))}' +
    '@media (min-width:900px){body.fv-has-tabbar .fvc-banner{bottom:16px}}' +
    '#fvc-banner h2,#fvc-dlg h2{margin:0 0 6px;padding:0;font-family:inherit;font-size:17px;line-height:1.3;font-weight:700;font-style:normal;letter-spacing:normal;word-spacing:normal;text-transform:none;color:#0e2d37;display:block}' +
    '.fvc-banner p{margin:0 0 14px;color:#3d5257}' +
    '.fvc-banner a,.fvc-dlg a{color:#1f6667;font-weight:600}' +
    '.fvc-row{display:flex;flex-wrap:wrap;gap:8px}' +
    '.fvc-btn{flex:1 1 auto;min-height:44px;padding:10px 16px;border-radius:999px;border:1.5px solid #1f6667;background:#1f6667;color:#fff;font-family:inherit;font-size:14px;font-weight:600;line-height:1.2;cursor:pointer}' +
    '.fvc-btn.is-plain{background:#fff;color:#1f6667}' +
    '.fvc-btn:focus-visible,.fvc-sw input:focus-visible+span{outline:3px solid #ffb84d;outline-offset:2px}' +
    '.fvc-dlg{position:fixed;inset:0;margin:auto;height:fit-content;max-height:calc(100% - 32px);overflow:auto;box-sizing:border-box;max-width:460px;width:calc(100% - 32px);border:0;border-radius:20px;padding:22px;color:#0e2d37;box-shadow:0 24px 70px rgba(14,45,55,.3);font:15px/1.5 "Flyvis Sans",system-ui,sans-serif}' +
    '.fvc-dlg::backdrop{background:rgba(14,45,55,.45)}' +
    '.fvc-dlg>p{margin:0 0 14px;color:#3d5257}' +
    '.fvc-opt{display:flex;gap:14px;align-items:flex-start;justify-content:space-between;padding:14px 0;border-top:1px solid #e3ecea}' +
    '.fvc-opt b{display:block;font-size:15px}.fvc-opt small{display:block;color:#4e6266;font-size:13.5px;line-height:1.45}' +
    '.fvc-sw{position:relative;flex:none;margin-top:2px}.fvc-sw input{position:absolute;inset:0;z-index:1;opacity:0;width:100%;height:100%;margin:0;cursor:pointer}' +
    '.fvc-sw span{display:block;pointer-events:none;width:46px;height:26px;border-radius:999px;background:#b9c8c6;transition:background .2s}' +
    '.fvc-sw span::after{content:"";position:absolute;top:3px;left:3px;width:20px;height:20px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.25);transition:transform .2s}' +
    '.fvc-sw input:checked+span{background:#1f6667}.fvc-sw input:checked+span::after{transform:translateX(20px)}' +
    '.fvc-sw input:disabled+span{background:#7fa9a7;opacity:.75}' +
    '.fvc-dlg .fvc-row{margin-top:16px}' +
    '@media (prefers-reduced-motion:reduce){.fvc-sw span,.fvc-sw span::after{transition:none}}';
  function addCss() {
    if (document.getElementById('fvc-css')) return;
    var st = document.createElement('style'); st.id = 'fvc-css'; st.textContent = CSS; document.head.appendChild(st);
  }
  function policyLink() { return POLICY_URL ? ' <a href="' + POLICY_URL + '">Cookie policy</a>' : ''; }

  /* ---------- banner ---------- */
  function closeBanner() { var b = document.getElementById('fvc-banner'); if (b) b.remove(); }
  function showBanner() {
    if (document.getElementById('fvc-banner')) return;
    addCss();
    var b = document.createElement('section');
    b.id = 'fvc-banner'; b.className = 'fvc-banner';
    b.setAttribute('role', 'region'); b.setAttribute('aria-labelledby', 'fvc-title');
    b.innerHTML = '<h2 id="fvc-title">Cookies on Flyvo</h2>' +
      '<p>We keep essentials in your browser, like your sign-in and settings. With your OK, we\'d also use Google Analytics to see how people use Flyvo. It never runs on your travel documents, bookings or payments.' + policyLink() + '</p>' +
      '<div class="fvc-row"><button type="button" class="fvc-btn" data-fvc="all">Accept all</button>' +
      '<button type="button" class="fvc-btn" data-fvc="none">Reject non-essential</button>' +
      '<button type="button" class="fvc-btn is-plain" data-fvc="choose">Choose</button></div>';
    b.addEventListener('click', function (e) {
      var t = e.target.closest('[data-fvc]'); if (!t) return;
      var k = t.getAttribute('data-fvc');
      if (k === 'all') { write(true, true); closeBanner(); }
      else if (k === 'none') { write(false, false); closeBanner(); }
      else openSettings();
    });
    document.body.appendChild(b);
  }

  /* ---------- settings ---------- */
  function openSettings() {
    addCss();
    var c = read() || { analytics: false, marketing: false };
    var d = document.getElementById('fvc-dlg');
    if (d) d.remove();
    d = document.createElement('dialog');
    d.id = 'fvc-dlg'; d.className = 'fvc-dlg'; d.setAttribute('aria-labelledby', 'fvc-dlg-title');
    d.innerHTML = '<h2 id="fvc-dlg-title">Cookie settings</h2>' +
      '<p>Choose what Flyvo may use. You can change this any time from "Cookie settings" at the bottom of the page.' + policyLink() + '</p>' +
      '<div class="fvc-opt"><div><b>Essential</b><small>Keeps you signed in, remembers your currency and settings, and makes booking work. Always on.</small></div>' +
      '<label class="fvc-sw"><input type="checkbox" checked disabled aria-label="Essential, always on"><span></span></label></div>' +
      '<div class="fvc-opt"><div><b>Analytics</b><small>Google Analytics counts visits and shows which pages are used, so we can improve Flyvo. Never on travel documents, bookings or payments.</small></div>' +
      '<label class="fvc-sw"><input type="checkbox" role="switch" id="fvc-an" aria-label="Analytics"' + (c.analytics ? ' checked' : '') + '><span></span></label></div>' +
      (MARKETING ? '<div class="fvc-opt"><div><b>Marketing</b><small>Helps us measure our adverts and show you relevant Flyvo offers on other sites.</small></div>' +
        '<label class="fvc-sw"><input type="checkbox" role="switch" id="fvc-mk" aria-label="Marketing"' + (c.marketing ? ' checked' : '') + '><span></span></label></div>' : '') +
      '<div class="fvc-row"><button type="button" class="fvc-btn" data-fvc="save">Save choices</button>' +
      '<button type="button" class="fvc-btn is-plain" data-fvc="cancel">Cancel</button></div>';
    d.addEventListener('click', function (e) {
      var t = e.target.closest('[data-fvc]'); if (!t) return;
      if (t.getAttribute('data-fvc') === 'save') {
        var mk = d.querySelector('#fvc-mk');
        write(d.querySelector('#fvc-an').checked, mk ? mk.checked : false);
        closeBanner();
      }
      d.close();
    });
    d.addEventListener('close', function () { d.remove(); });
    document.body.appendChild(d);
    if (typeof d.showModal === 'function') d.showModal(); else d.setAttribute('open', '');
  }
  window.FlyvoCookieSettings = openSettings;

  function init() {
    document.addEventListener('click', function (e) {
      var t = e.target.closest && e.target.closest('[data-fv-cookie-settings]');
      if (t) { e.preventDefault(); openSettings(); }
    });
    var c = read();
    if (c) apply(c);
    else if (GA_ID || MARKETING) showBanner();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
