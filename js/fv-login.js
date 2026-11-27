/* Flyvo sign-in sheet: Google, email + password, and phone (SMS code), all through Firebase Auth.
   Opened by the header "Log in" button and by any feature that needs an account
   (auth.js routes openAuthGateModal here). Errors appear inside the sheet, never as browser pop-ups. */
(() => {
  'use strict';
  if (window.FlyvisLogin) return;
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const auth = () => (typeof firebase !== 'undefined' && firebase.auth) ? firebase.auth() : null;
  const COUNTRIES = [['+91', 'India'], ['+971', 'UAE'], ['+966', 'Saudi Arabia'], ['+974', 'Qatar'], ['+968', 'Oman'], ['+965', 'Kuwait'], ['+973', 'Bahrain'], ['+1', 'USA / Canada'], ['+44', 'United Kingdom'], ['+65', 'Singapore'], ['+60', 'Malaysia'], ['+66', 'Thailand'], ['+61', 'Australia'], ['+977', 'Nepal'], ['+94', 'Sri Lanka']];
  const ICON = {
    mail: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5.2" width="18" height="13.6" rx="2.4"/><path d="m3.8 6.6 8.2 6.2 8.2-6.2"/></svg>',
    phone: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6.5" y="2.8" width="11" height="18.4" rx="2.6"/><path d="M10.5 18h3"/></svg>',
    eye: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="3"/></svg>',
    eyeOff: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4l16 16M9.9 5.8A9.6 9.6 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a17 17 0 0 1-3 3.8M6.4 7.6A16.6 16.6 0 0 0 2.5 12S6 18.5 12 18.5c1.6 0 3-.4 4.2-1"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>',
    back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14.5 6-6 6 6 6"/></svg>',
    x: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>',
    warn: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5 2.8 19.5h18.4z"/><path d="M12 10v4.2M12 17v.2"/></svg>',
    chev: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 10 5 5 5-5"/></svg>',
    plane: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.6c.9 0 1.5 1 1.5 2.4v4.3l7 4.1v1.9l-7-2v4.5l2.2 1.7v1.6L12 20.2l-3.7.9v-1.6l2.2-1.7v-4.5l-7 2v-1.9l7-4.1V5c0-1.4.6-2.4 1.5-2.4z" transform="rotate(45 12 12)"/></svg>'
  };

  /* Firebase error codes in plain words. */
  function friendly(err) {
    const c = String(err?.code || '').replace('auth/', '');
    return ({
      'invalid-email': 'That email address doesn’t look right.',
      'missing-email': 'Enter your email address.',
      'user-disabled': 'This account has been switched off. Contact us and we’ll help.',
      'invalid-credential': 'That email and password don’t match. Try again, or reset your password.',
      'invalid-login-credentials': 'That email and password don’t match. Try again, or reset your password.',
      'wrong-password': 'That email and password don’t match. Try again, or reset your password.',
      'user-not-found': 'That email and password don’t match. Try again, or reset your password.',
      'email-already-in-use': 'There’s already an account with this email.',
      'weak-password': 'Choose a longer password: at least 8 characters.',
      'too-many-requests': 'Too many tries. Wait a few minutes, then try again.',
      'network-request-failed': 'We couldn’t reach the sign-in service. Check your connection and try again.',
      'popup-blocked': 'Your browser blocked the Google window. We’ll open Google in this tab instead.',
      'operation-not-allowed': 'This way of signing in isn’t switched on yet. Try another option.',
      'unauthorized-domain': 'Sign-in isn’t enabled for this web address yet.',
      'invalid-phone-number': 'That phone number doesn’t look right. Check the country code and number.',
      'missing-phone-number': 'Enter your mobile number.',
      'quota-exceeded': 'We can’t send more codes right now. Try email or Google instead.',
      'captcha-check-failed': 'The security check didn’t finish. Please try again.',
      'invalid-verification-code': 'That code isn’t right. Check the SMS and try again.',
      'code-expired': 'That code has expired. Send a new one.',
      'missing-verification-code': 'Enter the 6-digit code.',
      'requires-recent-login': 'Please log in again to do that.',
      'billing-not-enabled': 'Phone sign-in needs the Firebase Blaze (pay-as-you-go) plan switched on. Use email or Google for now.',
      'invalid-app-credential': 'The security check failed. Reload the page and try again.',
      'admin-restricted-operation': 'This way of signing in isn’t switched on yet. Try another option.'
    })[c] || `Something went wrong (${c || 'unknown'}). Please try again.`;
  }

  let root = null, state = {}, last = null, verifier = null, confirmation = null, timer = null;

  function build() {
    root = document.createElement('div');
    root.id = 'fv-login'; root.className = 'fvl'; root.hidden = true;
    root.innerHTML = `<div class="fvl-scrim" data-fvl-close></div><div class="fvl-card" role="dialog" aria-modal="true" aria-labelledby="fvl-title"><button type="button" class="fvl-x" data-fvl-close aria-label="Close">${ICON.x}</button><div class="fvl-body" id="fvl-body"></div><div id="fvl-recaptcha" class="fvl-recaptcha"></div></div>`;
    document.body.appendChild(root);
    root.addEventListener('click', onClick);
    root.addEventListener('submit', onSubmit);
    root.addEventListener('input', onInput);
    root.addEventListener('keydown', onKey);
    root.addEventListener('paste', onPaste);
  }

  /* ---------- Views ---------- */
  const field = (id, label, type, attrs = '', extra = '') => `<div class="fvl-field"><label for="${id}">${label}</label><div class="fvl-input">${extra}<input id="${id}" type="${type}" ${attrs}></div></div>`;
  const pw = (id, label, auto) => `<div class="fvl-field"><label for="${id}">${label}</label><div class="fvl-input has-btn"><input id="${id}" type="password" autocomplete="${auto}" minlength="8" required><button type="button" class="fvl-eye" data-fvl-eye="${id}" aria-label="Show password">${ICON.eye}</button></div></div>`;
  const errBox = '<div class="fvl-err" id="fvl-err" role="alert" hidden></div>';
  const headBack = (to) => `<button type="button" class="fvl-back" data-fvl-go="${to}">${ICON.back}<span>Back</span></button>`;

  // 21 Nov 2026: "Log in" and "Create account" are two equal tabs under one "Welcome to Flyvo" heading.
  const GOOGLE_BTN = `<button type="button" class="fvl-google" data-fvl-google><svg class="fvl-g" viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/><path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/><path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/><path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/></svg><span>Continue with Google</span></button>`;
  const modeTabs = on => `<div class="fvl-mode" role="tablist" aria-label="Log in or create an account"><button type="button" role="tab" aria-selected="${on === 'login'}" data-fvl-go="start">Log in</button><button type="button" role="tab" aria-selected="${on === 'signup'}" data-fvl-go="signup">Create account</button><i class="fvl-mode-ink" style="--x:${on === 'signup' ? 1 : 0}"></i></div>`;
  function view(name, data = {}) {
    state = { ...state, ...data, view: name };
    const b = root.querySelector('#fvl-body'), reason = state.reason;
    let html = '';
    if (name === 'start') {
      const tab = state.tab || 'email';
      html = `<h2 id="fvl-title">Welcome to Flyvo</h2>${modeTabs('login')}<p class="fvl-sub">${reason ? `Log in to ${esc(reason)}.` : 'Keep your trips, fare tracking and passport details in one place.'}</p>
${GOOGLE_BTN}
<div class="fvl-or"><span>or</span></div>
<div class="fvl-tabs" role="tablist" aria-label="Sign-in method"><button type="button" role="tab" aria-selected="${tab === 'email'}" data-fvl-tab="email">${ICON.mail}Email</button><button type="button" role="tab" aria-selected="${tab === 'phone'}" data-fvl-tab="phone">${ICON.phone}Phone</button><i class="fvl-tab-ink" style="--x:${tab === 'phone' ? 1 : 0}"></i></div>
${errBox}
${tab === 'email' ? `<form class="fvl-form" data-fvl-form="login" novalidate>${field('fvl-email', 'Email', 'email', `autocomplete="email" required value="${esc(state.email || '')}"`)}${pw('fvl-pass', 'Password', 'current-password')}<div class="fvl-row"><button type="button" class="fvl-link" data-fvl-go="forgot">Forgot password?</button></div><button class="fvl-go" type="submit">Log in</button></form>`
        : `<form class="fvl-form" data-fvl-form="phone" novalidate>${phoneField()}<p class="fvl-note">We’ll text you a 6-digit code. Standard SMS rates may apply.</p><button class="fvl-go" type="submit" id="fvl-send">Send code</button></form>`}`;
    } else if (name === 'signup') {
      html = `<h2 id="fvl-title">Welcome to Flyvo</h2>${modeTabs('signup')}<p class="fvl-sub">${reason ? `Create an account to ${esc(reason)}.` : 'It takes a minute. We’ll email you a link to confirm your address.'}</p>
${GOOGLE_BTN}<div class="fvl-or"><span>or sign up with email</span></div>${errBox}
<form class="fvl-form" data-fvl-form="signup" novalidate>${field('fvl-name', 'Your name', 'text', `autocomplete="name" required value="${esc(state.name || '')}"`)}${field('fvl-email', 'Email', 'email', `autocomplete="email" required value="${esc(state.email || '')}"`)}${pw('fvl-pass', 'Password', 'new-password')}<div class="fvl-meter" aria-hidden="true"><i></i><i></i><i></i></div><p class="fvl-note" id="fvl-pw-hint">At least 8 characters. A mix of letters and numbers is stronger.</p><button class="fvl-go" type="submit">Create account</button></form>`;
    } else if (name === 'forgot') {
      html = `${headBack('start')}<p class="fvl-kicker">Reset password</p><h2 id="fvl-title">Forgot your password?</h2><p class="fvl-sub">Enter your email and we’ll send you a link to choose a new one.</p>${errBox}
<form class="fvl-form" data-fvl-form="forgot" novalidate>${field('fvl-email', 'Email', 'email', `autocomplete="email" required value="${esc(state.email || '')}"`)}<button class="fvl-go" type="submit">Send reset link</button></form>`;
    } else if (name === 'sent') {
      html = `<div class="fvl-done"><span class="fvl-done-ico is-mail">${ICON.mail}</span><h2 id="fvl-title">Check your inbox</h2><p class="fvl-sub">If there’s a Flyvo account for <b>${esc(state.email)}</b>, a reset link is on its way. It can take a minute, and it may land in spam.</p><button type="button" class="fvl-go" data-fvl-go="start">Back to log in</button></div>`;
    } else if (name === 'otp') {
      html = `${headBack('start')}<p class="fvl-kicker">Phone sign-in</p><h2 id="fvl-title">Enter the code</h2><p class="fvl-sub">We sent a 6-digit code to <b>${esc(state.phoneFull)}</b>. <button type="button" class="fvl-link" data-fvl-go="start">Change number</button></p>${errBox}
<form class="fvl-form" data-fvl-form="otp" novalidate><div class="fvl-otp" role="group" aria-label="6-digit code">${Array.from({ length: 6 }, (_, i) => `<input inputmode="numeric" maxlength="1" ${i === 0 ? 'autocomplete="one-time-code"' : 'autocomplete="off"'} aria-label="Digit ${i + 1}" data-otp="${i}">`).join('')}</div><button class="fvl-go" type="submit">Verify and continue</button><p class="fvl-foot" id="fvl-resend"></p></form>`;
    } else if (name === 'name') {
      html = `<p class="fvl-kicker">One last thing</p><h2 id="fvl-title">What should we call you?</h2><p class="fvl-sub">We’ll use this on your trips and emails. Use the name on your passport for bookings.</p>${errBox}
<form class="fvl-form" data-fvl-form="name" novalidate>${field('fvl-name', 'Your name', 'text', 'autocomplete="name" required')}<button class="fvl-go" type="submit">Continue</button></form><p class="fvl-foot"><button type="button" class="fvl-link" data-fvl-skip>Skip for now</button></p>`;
    } else if (name === 'done') {
      const first = (state.user?.displayName || '').split(' ')[0];
      html = `<div class="fvl-done"><span class="fvl-done-ico"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg></span><h2 id="fvl-title">You’re in${first ? `, ${esc(first)}` : ''}</h2><p class="fvl-sub">${state.verifySent ? 'We’ve emailed you a link to confirm your address.' : 'Taking you back to where you were.'}</p></div>`;
    }
    b.innerHTML = html;
    b.classList.remove('is-swap'); void b.offsetWidth; b.classList.add('is-swap');
    if (name === 'otp') startResend();
    setTimeout(() => {
      const f = name === 'otp' ? b.querySelector('[data-otp="0"]') : b.querySelector('input:not([type=hidden])') || b.querySelector('.fvl-go');
      if (f && window.matchMedia('(pointer:fine)').matches) f.focus();
      else root.querySelector('.fvl-card').focus();
    }, 60);
  }
  function phoneField() {
    const cc = state.cc || '+91', name = (COUNTRIES.find(c => c[0] === cc) || [cc, ''])[1];
    return `<div class="fvl-field"><label for="fvl-phone">Mobile number</label><div class="fvl-input fvl-phone"><button type="button" class="fvl-cc" data-fvl-cc aria-haspopup="listbox" aria-expanded="false" aria-label="Country code ${esc(name)} ${cc}"><b>${cc}</b>${ICON.chev}</button><input id="fvl-phone" type="tel" inputmode="tel" autocomplete="tel-national" placeholder="98765 43210" required value="${esc(state.phone || '')}"></div><div class="fvl-cc-list" role="listbox" hidden>${COUNTRIES.map(([c, n]) => `<button type="button" role="option" aria-selected="${c === cc}" data-fvl-ccv="${c}"><span>${n}</span><b>${c}</b></button>`).join('')}</div></div>`;
  }

  /* ---------- Feedback ---------- */
  function error(msg, action) {
    const e = root.querySelector('#fvl-err'); if (!e) return;
    e.innerHTML = `${ICON.warn}<span>${esc(msg)}${action ? ` <button type="button" class="fvl-link" data-fvl-go="${action[1]}">${esc(action[0])}</button>` : ''}</span>`;
    e.hidden = false; e.classList.remove('is-in'); void e.offsetWidth; e.classList.add('is-in');
  }
  function clearError() { const e = root?.querySelector('#fvl-err'); if (e) e.hidden = true; root?.querySelectorAll('.fvl-input.is-bad').forEach(x => x.classList.remove('is-bad')); }
  function bad(id) { root.querySelector(`#${id}`)?.closest('.fvl-input')?.classList.add('is-bad'); root.querySelector(`#${id}`)?.focus(); }
  function busy(on, label) {
    const btn = root.querySelector('.fvl-go'); if (!btn) return;
    if (on) { btn.dataset.label = btn.textContent; btn.disabled = true; btn.innerHTML = `<span class="fvl-spin" aria-hidden="true"></span>${esc(label || 'One moment…')}`; }
    else if (btn.dataset.label) { btn.disabled = false; btn.textContent = btn.dataset.label; }
    root.querySelectorAll('.fvl-google,.fvl-tabs button').forEach(b => b.disabled = on);
  }

  /* ---------- Finishing ---------- */
  async function finished(user, isNew) {
    state.user = user;
    if (isNew && !user.displayName) { view('name'); return; }
    view('done');
    const first = (user.displayName || '').split(' ')[0];
    if (first) document.querySelectorAll('[data-fv-account-label]').forEach(el => el.textContent = first);
    try { if (typeof syncUserProfileToFirestore === 'function') await syncUserProfileToFirestore(user); } catch (e) { }
    setTimeout(() => { const cb = state.onDone; close(true); try { cb?.(user); } catch (e) { console.warn(e); } }, 1100);
  }

  /* ---------- Actions ---------- */
  async function google() {
    const a = auth(); if (!a) return error('Sign-in is still loading. Try again in a moment.');
    clearError();
    const provider = new firebase.auth.GoogleAuthProvider(); provider.setCustomParameters?.({ prompt: 'select_account' });
    try {
      root.querySelector('.fvl-google')?.classList.add('is-busy');
      const res = await a.signInWithPopup(provider);
      await finished(res.user, res.additionalUserInfo?.isNewUser);
    } catch (e) {
      root.querySelector('.fvl-google')?.classList.remove('is-busy');
      const c = String(e?.code || '');
      if (c.endsWith('popup-closed-by-user') || c.endsWith('cancelled-popup-request')) return;
      if (c.endsWith('popup-blocked') || c.endsWith('operation-not-supported-in-this-environment')) { try { sessionStorage.setItem('flyvis-login-return', location.href); } catch (_) { } return a.signInWithRedirect(provider); }
      error(friendly(e));
    }
  }
  async function login(form) {
    const email = form.querySelector('#fvl-email').value.trim(), pass = form.querySelector('#fvl-pass').value;
    state.email = email;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { error('Enter a valid email address.'); return bad('fvl-email'); }
    if (!pass) { error('Enter your password.'); return bad('fvl-pass'); }
    busy(true, 'Logging in…');
    try { const res = await auth().signInWithEmailAndPassword(email, pass); await finished(res.user, false); }
    catch (e) { busy(false); const c = String(e.code || ''); error(friendly(e), /invalid|wrong|not-found/.test(c) ? ['Reset password', 'forgot'] : null); if (/password|credential/.test(c)) bad('fvl-pass'); }
  }
  async function signup(form) {
    const name = form.querySelector('#fvl-name').value.trim(), email = form.querySelector('#fvl-email').value.trim(), pass = form.querySelector('#fvl-pass').value;
    state.email = email; state.name = name;
    if (name.length < 2) { error('Enter your name.'); return bad('fvl-name'); }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { error('Enter a valid email address.'); return bad('fvl-email'); }
    if (pass.length < 8) { error('Choose a password with at least 8 characters.'); return bad('fvl-pass'); }
    busy(true, 'Creating your account…');
    try {
      const res = await auth().createUserWithEmailAndPassword(email, pass);
      await res.user.updateProfile({ displayName: name }).catch(() => { });
      state.verifySent = await res.user.sendEmailVerification().then(() => true, () => false);
      await finished(res.user, false);
    } catch (e) { busy(false); error(friendly(e), String(e.code || '').endsWith('email-already-in-use') ? ['Log in instead', 'start'] : null); if (/email/.test(e.code)) bad('fvl-email'); else if (/password/.test(e.code)) bad('fvl-pass'); }
  }
  async function forgot(form) {
    const email = form.querySelector('#fvl-email').value.trim(); state.email = email;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { error('Enter a valid email address.'); return bad('fvl-email'); }
    busy(true, 'Sending…');
    try { await auth().sendPasswordResetEmail(email); view('sent'); }
    catch (e) { busy(false); if (String(e.code).endsWith('user-not-found')) view('sent'); else error(friendly(e)); }
  }
  function makeVerifier() {
    try { verifier?.clear?.(); } catch (e) { }
    const holder = root.querySelector('#fvl-recaptcha'); holder.innerHTML = '<div></div>';
    verifier = new firebase.auth.RecaptchaVerifier(holder.firstChild, { size: 'invisible' });
    return verifier;
  }
  async function sendCode(form) {
    const raw = form ? form.querySelector('#fvl-phone').value : state.phone, digits = String(raw || '').replace(/\D/g, '').replace(/^0+/, '');
    const cc = state.cc || '+91'; state.phone = raw;
    if (digits.length < (cc === '+91' ? 10 : 6) || digits.length > 14 || (cc === '+91' && digits.length !== 10)) { error(cc === '+91' ? 'Enter your 10-digit mobile number.' : 'Enter a valid mobile number.'); return bad('fvl-phone'); }
    state.phoneFull = `${cc} ${digits}`;
    if (form) busy(true, 'Sending code…');
    try {
      confirmation = await auth().signInWithPhoneNumber(`${cc}${digits}`, makeVerifier());
      if (form) view('otp'); else { startResend(); error('A new code is on its way.'); root.querySelector('#fvl-err')?.classList.add('is-ok'); }
    } catch (e) { busy(false); error(friendly(e)); try { verifier?.clear?.(); } catch (_) { } verifier = null; }
  }
  async function verify(form) {
    const code = [...form.querySelectorAll('[data-otp]')].map(i => i.value).join('');
    if (!/^\d{6}$/.test(code)) { error('Enter all 6 digits.'); form.querySelector('[data-otp]:placeholder-shown,[data-otp]')?.focus(); return; }
    if (!confirmation) { error('Send a new code first.'); return; }
    busy(true, 'Checking…');
    try { const res = await confirmation.confirm(code); await finished(res.user, res.additionalUserInfo?.isNewUser); }
    catch (e) { busy(false); error(friendly(e)); form.querySelectorAll('[data-otp]').forEach(i => { i.value = ''; i.classList.add('is-bad'); }); form.querySelector('[data-otp="0"]').focus(); }
  }
  async function saveName(form) {
    const name = form.querySelector('#fvl-name').value.trim();
    if (name.length < 2) { error('Enter your name, or skip for now.'); return bad('fvl-name'); }
    busy(true, 'Saving…');
    try { await state.user.updateProfile({ displayName: name }); } catch (e) { }
    finished(state.user, false);
  }
  function startResend() {
    clearInterval(timer); let left = 30;
    const tick = () => { const p = root.querySelector('#fvl-resend'); if (!p) return clearInterval(timer); p.innerHTML = left > 0 ? `Didn’t get it? You can resend in <b>${left}s</b>.` : 'Didn’t get it? <button type="button" class="fvl-link" data-fvl-resend>Send a new code</button>'; if (left-- <= 0) clearInterval(timer); };
    tick(); timer = setInterval(tick, 1000);
  }

  /* ---------- Events ---------- */
  function onSubmit(e) {
    e.preventDefault(); clearError();
    const f = e.target, kind = f.dataset.fvlForm;
    ({ login, signup, forgot, phone: sendCode, otp: verify, name: saveName })[kind]?.(f);
  }
  function onClick(e) {
    const t = e.target.closest('button,[data-fvl-close]'); if (!t) return;
    if (t.matches('[data-fvl-close]')) return close();
    if (t.matches('[data-fvl-google]')) return google();
    if (t.dataset.fvlTab) { const em = root.querySelector('#fvl-email'); if (em) state.email = em.value; const ph = root.querySelector('#fvl-phone'); if (ph) state.phone = ph.value; return view('start', { tab: t.dataset.fvlTab }); }
    if (t.dataset.fvlGo) { const em = root.querySelector('#fvl-email'); if (em) state.email = em.value.trim(); return view(t.dataset.fvlGo); }
    if (t.dataset.fvlEye) { const i = root.querySelector(`#${t.dataset.fvlEye}`), show = i.type === 'password'; i.type = show ? 'text' : 'password'; t.innerHTML = show ? ICON.eyeOff : ICON.eye; t.setAttribute('aria-label', show ? 'Hide password' : 'Show password'); return; }
    if (t.matches('[data-fvl-cc]')) { const l = root.querySelector('.fvl-cc-list'), open = l.hidden; l.hidden = !open; t.setAttribute('aria-expanded', open); if (open) (l.querySelector('[aria-selected=true]') || l.firstChild).focus(); return; }
    if (t.dataset.fvlCcv) { state.phone = root.querySelector('#fvl-phone')?.value || ''; state.cc = t.dataset.fvlCcv; view('start', { tab: 'phone' }); root.querySelector('#fvl-phone')?.focus(); return; }
    if (t.matches('[data-fvl-resend]')) { clearError(); return sendCode(null); }
    if (t.matches('[data-fvl-skip]')) return finished(state.user, false);
  }
  function onInput(e) {
    const t = e.target;
    t.closest('.fvl-input')?.classList.remove('is-bad');
    if (t.id === 'fvl-pass' && state.view === 'signup') {
      const v = t.value, score = (v.length >= 8) + (v.length >= 12) + (/[a-z]/i.test(v) && /\d/.test(v)) + (/[^a-z0-9]/i.test(v));
      const lvl = v ? Math.min(3, Math.max(1, score)) : 0, m = root.querySelector('.fvl-meter');
      if (m) m.dataset.lvl = lvl;
      const h = root.querySelector('#fvl-pw-hint'); if (h) h.textContent = !v ? 'At least 8 characters. A mix of letters and numbers is stronger.' : v.length < 8 ? `${8 - v.length} more character${8 - v.length === 1 ? '' : 's'} to go.` : lvl >= 3 ? 'Strong password.' : 'Good. Add numbers or symbols to make it stronger.';
    }
    if (t.dataset.otp !== undefined) {
      const d = t.value.replace(/\D/g, ''); t.classList.remove('is-bad');
      if (d.length > 1) return spread(d, +t.dataset.otp);
      t.value = d;
      if (d && +t.dataset.otp < 5) root.querySelector(`[data-otp="${+t.dataset.otp + 1}"]`).focus();
      if ([...root.querySelectorAll('[data-otp]')].every(i => i.value)) root.querySelector('[data-fvl-form="otp"]').requestSubmit();
    }
  }
  function spread(digits, from = 0) {
    const boxes = [...root.querySelectorAll('[data-otp]')];
    digits.slice(0, 6 - from).split('').forEach((d, i) => boxes[from + i].value = d);
    boxes[Math.min(5, from + digits.length)]?.focus();
    if (boxes.every(i => i.value)) root.querySelector('[data-fvl-form="otp"]').requestSubmit();
  }
  function onPaste(e) { const t = e.target; if (t.dataset?.otp === undefined) return; const d = (e.clipboardData?.getData('text') || '').replace(/\D/g, ''); if (!d) return; e.preventDefault(); spread(d, 0); }
  function onKey(e) {
    if (e.key === 'Escape') { const l = root.querySelector('.fvl-cc-list:not([hidden])'); if (l) { l.hidden = true; root.querySelector('[data-fvl-cc]').focus(); } else close(); e.preventDefault(); return; }
    const t = e.target;
    if (t.dataset?.otp !== undefined && e.key === 'Backspace' && !t.value && +t.dataset.otp > 0) { const p = root.querySelector(`[data-otp="${+t.dataset.otp - 1}"]`); p.value = ''; p.focus(); e.preventDefault(); }
    if (t.closest?.('.fvl-cc-list') && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); const it = [...root.querySelectorAll('[data-fvl-ccv]')], i = it.indexOf(t); it[(i + (e.key === 'ArrowDown' ? 1 : -1) + it.length) % it.length].focus(); }
    if (e.key === 'Tab') { const f = [...root.querySelectorAll('.fvl-card button:not([disabled]),.fvl-card input')].filter(x => x.getClientRects().length), a = f[0], z = f[f.length - 1]; if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); } else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); } }
  }

  /* ---------- Open / close ---------- */
  function open(opts = {}) {
    if (!root) build();
    const a = auth();
    if (a?.currentUser && !opts.force) { try { opts.onDone?.(a.currentUser); } catch (e) { } return; }
    last = document.activeElement; state = { reason: opts.reason || '', onDone: opts.onDone || null, tab: opts.tab || 'email', cc: '+91' };
    root.hidden = false; document.documentElement.classList.add('fvl-open');
    root.querySelector('.fvl-card').tabIndex = -1;
    view(opts.view || 'start');
    requestAnimationFrame(() => root.classList.add('is-in'));
  }
  function close(silent) {
    if (!root || root.hidden) return;
    clearInterval(timer); root.classList.remove('is-in'); document.documentElement.classList.remove('fvl-open');
    setTimeout(() => { root.hidden = true; }, 260);
    if (!silent) state.onDone = null;
    last?.focus?.();
  }

  window.FlyvisLogin = { open, close, friendly };
})();
