/* Admin page guard. Load it in the <head> of every admin page, after the Firebase scripts.
   The page stays hidden until Firebase confirms the signed-in user has an Active record in
   admin_users/{email}. Anyone else is sent to the admin sign-in page.
   The Firestore rules enforce the same check on the server, so this is about not showing an
   empty or broken page to non-admins. The real protection is the rules. */
(function () {
  'use strict';
  var CONFIG = {
    apiKey: "AIzaSyBPGTMgZtu37v8IWy6P_iPqsJIZNC8cw2o",
    authDomain: (/^(www\.)?flyvo\.co$/.test(location.hostname) ? location.hostname : "fly-s-8baec.firebaseapp.com"),   // see js/data.js (24 Nov 2026)
    projectId: "fly-s-8baec",
    storageBucket: "fly-s-8baec.firebasestorage.app",
    messagingSenderId: "783074951735",
    appId: "1:783074951735:web:8880bd5a1a15fe3b43f5b2"
  };
  var SUPER = ['super admin', 'lead admin'];
  var doc = document.documentElement;
  doc.classList.add('fvadm-checking');
  var css = document.createElement('style');
  css.textContent = 'html.fvadm-checking body{visibility:hidden}html.fvadm-checking::after{content:"Checking your access…";position:fixed;inset:0;display:grid;place-items:center;font:600 14px/1.4 system-ui,sans-serif;color:#0e2d37;background:#f6f8f8;visibility:visible;z-index:2147483647}';
  (document.head || doc).appendChild(css);

  var here = location.pathname.split('/').pop() + location.search;
  function leave(reason) {
    try { localStorage.removeItem('fareos_current_admin'); localStorage.removeItem('flyvis_current_admin'); } catch (e) {}
    location.replace('/admin-login?reason=' + reason + '&redirect=' + encodeURIComponent(here));
  }
  var resolveReady;
  window.FlyvisAdminReady = new Promise(function (r) { resolveReady = r; });

  if (typeof firebase === 'undefined' || !firebase.auth || !firebase.firestore) { leave('offline'); return; }
  if (!firebase.apps || !firebase.apps.length) firebase.initializeApp(CONFIG);

  function signOutTo(reason) { firebase.auth().signOut().catch(function () {}).then(function () { leave(reason); }); }

  firebase.auth().onAuthStateChanged(function (user) {
    if (!user) { leave('signin'); return; }
    var email = String(user.email || '').toLowerCase();
    var usesPassword = (user.providerData || []).some(function (p) { return p && p.providerId === 'password'; });
    if (!email) { signOutTo('denied'); return; }
    if (usesPassword && !user.emailVerified) { signOutTo('verify'); return; }
    firebase.firestore().collection('admin_users').doc(email).get().then(function (snap) {
      if (!snap.exists) { signOutTo('denied'); return; }
      var rec = snap.data() || {};
      if (rec.status !== 'Active') { signOutTo('suspended'); return; }
      var role = String(rec.role || '');
      var profile = Object.assign({}, rec, { email: email, uid: user.uid, name: rec.name || user.displayName || email.split('@')[0], avatar: (rec.name || email).charAt(0).toUpperCase(), role: role });
      try {
        localStorage.setItem('fareos_current_admin', JSON.stringify(profile));
        localStorage.setItem('flyvis_current_admin', JSON.stringify(profile));
      } catch (e) {}
      window.FlyvisAdmin = { user: user, profile: profile, isSuper: SUPER.indexOf(role.toLowerCase()) > -1 || rec.isOwner === true };
      // Show the real signed-in admin in each page's header.
      [['header-user-name', profile.name], ['header-user-role', profile.role], ['header-user-avatar', profile.avatar]].forEach(function (x) { var n = document.getElementById(x[0]); if (n && x[1]) n.textContent = x[1]; });
      doc.classList.remove('fvadm-checking'); doc.classList.add('fvadm-ok');
      resolveReady(window.FlyvisAdmin);
      document.dispatchEvent(new CustomEvent('flyvis:admin-ready', { detail: window.FlyvisAdmin }));
    }).catch(function () { signOutTo('denied'); });
  });

  // Audit log: one line per admin change (who, what, when). Admins can add lines; only Super Admins can read them;
  // nobody can edit or delete them (see firestore.rules).
  window.FlyvisAudit = function (action, target, details) {
    try {
      var a = window.FlyvisAdmin; if (!a) return;
      var safe = {};
      if (details && typeof details === 'object') Object.keys(details).slice(0, 10).forEach(function (k) { var v = details[k]; safe[k] = Array.isArray(v) ? v.slice(0, 20).map(String) : String(v).slice(0, 200); });
      firebase.firestore().collection('audit_log').add({
        action: String(action || '').slice(0, 60), target: String(target || '').slice(0, 120), details: safe,
        byEmail: a.profile.email, byName: a.profile.name || '', page: location.pathname.split('/').pop(),
        at: firebase.firestore.FieldValue.serverTimestamp()
      }).catch(function (e) { console.warn('Audit log not saved:', e && e.code); });
    } catch (e) {}
  };

  // Every "Sign out" button on admin pages ends the Firebase session, not just the local note.
  function logout() {
    try { ['fareos_current_admin', 'flyvis_current_admin', 'fareos_admin_session', 'flyvis_admin_session', 'fareos_active_admin'].forEach(function (k) { localStorage.removeItem(k); }); } catch (e) {}
    firebase.auth().signOut().catch(function () {}).then(function () { location.href = '/admin-login?logout=true'; });
  }
  window.addEventListener('load', function () { window.logoutAdmin = logout; window.handleLogout = logout; window.FlyvisAdminLogout = logout; });
})();
