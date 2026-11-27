/* "Apply online" for a visa (/visa). 13 Nov 2026.

   The customer signs in, fills in each traveller's details, attaches the passport photo page and sends the application.
   - Passport copies go to Firebase Storage users/{uid}/applications/{appId}/... through window.FlyvoVault.putApplicationFile
     (js/fv-vault-store.js), readable only by the customer and active admins. They are kept apart from the wallet so the
     daily clean-up (functions/alerts.js) can delete them after the application is finished. "Also keep a copy in my wallet"
     (unticked by default) adds a normal wallet document.
   - The application itself is one document in Firestore visa_applications (status "Submitted"), see firestore.rules.
     The admin page "Visa applications" lists it; the customer sees it in their account under My visas.
   - Sending an application is not a payment. The team confirms the documents and the final fee first.
   The WhatsApp button stays as the other way to start. */
(() => {
  'use strict';
  if (window.FlyvoVisaApply) return;

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const authUser = () => { try { return (firebase.auth && firebase.auth().currentUser) || null; } catch (e) { return null; } };
  const V = () => window.FlyvoVault;
  const today = () => new Date().toISOString().slice(0, 10);
  const prettySize = b => b >= 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB';
  const OK_TYPE = /^(application\/pdf|image\/(jpeg|png|webp))$/i, OK_NAME = /\.(pdf|jpe?g|png|webp)$/i;

  let overlay = null, ctx = null, travellers = [], sending = false, lastFocus = null;

  /* ---------- what the customer chose on the page ---------- */
  function readChoice() {
    const v = (typeof currentVisaData !== 'undefined' && currentVisaData) || null; if (!v) return null;
    const count = Math.min(6, Math.max(1, (typeof calculatorTravellerCount !== 'undefined' && Number(calculatorTravellerCount)) || 1));
    let tier = null;
    try { tier = (typeof calculatorValidityTiers !== 'undefined' && calculatorValidityTiers[selectedCalculatorValidityIndex]) || null; } catch (e) { }
    const purpose = (typeof selectedCalculatorPurpose !== 'undefined' && selectedCalculatorPurpose) || ($('#calc-type-select') || {}).value || '';
    const total = ($('#calc-total-price') || {}).textContent || '';
    return {
      visaId: String(v.id || ''), country: v.country || '', countryCode: v.countryCode || '', visaType: v.visaType || '',
      purpose, validity: (tier && tier.validity) || v.validity || '', entryType: (tier && tier.entry) || v.entryType || '',
      feeShown: String((tier && tier.fee) || v.fee || ''), totalShown: total.trim(), count
    };
  }

  /* ---------- the form ---------- */
  function travellerHtml(t, i) {
    const n = i + 1, id = k => `va-${k}-${i}`;
    const saved = t.saved;
    return `<fieldset class="va-card" data-i="${i}">
      <legend>Traveller ${n}${i === 0 ? ' (lead)' : ''}</legend>
      ${i === 0 && ctx.walletPassport && !saved ? `<button type="button" class="va-link" data-use-wallet>Use the passport saved in my travel documents</button>` : ''}
      <div class="va-grid">
        <div class="va-f"><label for="${id('fn')}">First name</label><input id="${id('fn')}" data-k="firstName" autocomplete="${i === 0 ? 'given-name' : 'off'}" maxlength="60" value="${esc(t.firstName)}"><p class="va-err" data-e="firstName"></p></div>
        <div class="va-f"><label for="${id('ln')}">Last name</label><input id="${id('ln')}" data-k="lastName" autocomplete="${i === 0 ? 'family-name' : 'off'}" maxlength="60" value="${esc(t.lastName)}"><p class="va-err" data-e="lastName"></p></div>
        <div class="va-f"><label for="${id('dob')}">Date of birth</label><input id="${id('dob')}" data-k="dob" type="date" max="${today()}" value="${esc(t.dob)}"><p class="va-err" data-e="dob"></p></div>
        <div class="va-f"><label for="${id('g')}">Gender</label><select id="${id('g')}" data-k="gender"><option value="">Choose</option>${['Female', 'Male', 'Other'].map(x => `<option ${t.gender === x ? 'selected' : ''}>${x}</option>`).join('')}</select><p class="va-err" data-e="gender"></p></div>
        <div class="va-f"><label for="${id('nat')}">Nationality</label><input id="${id('nat')}" data-k="nationality" maxlength="60" value="${esc(t.nationality)}"><p class="va-err" data-e="nationality"></p></div>
        <div class="va-f"><label for="${id('pn')}">Passport number</label><input id="${id('pn')}" data-k="passportNumber" autocapitalize="characters" autocomplete="off" maxlength="14" value="${esc(t.passportNumber)}"><p class="va-err" data-e="passportNumber"></p></div>
        <div class="va-f"><label for="${id('pe')}">Passport expires</label><input id="${id('pe')}" data-k="passportExpiry" type="date" min="${today()}" value="${esc(t.passportExpiry)}"><p class="va-err" data-e="passportExpiry"></p></div>
      </div>
      <div class="va-f va-file"><span class="va-lab">Passport photo page</span>
        ${saved ? `<div class="va-picked"><b>${esc(saved.fileName || 'Passport')}</b><span>From your travel documents</span><button type="button" class="va-link" data-clear-file>Choose a different file</button></div>`
          : `<label class="va-drop ${t.file ? 'has' : ''}" for="${id('file')}"><input id="${id('file')}" data-file type="file" accept=".pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/jpeg,image/png,image/webp">
              <span>${t.file ? `<b>${esc(t.file.name)}</b> · ${prettySize(t.file.size)}` : 'Choose the page with your photo (PDF, JPG, PNG or WebP, up to 10 MB)'}</span></label>`}
        <p class="va-err" data-e="file"></p></div>
    </fieldset>`;
  }

  function formHtml() {
    const c = ctx.choice, u = authUser();
    return `
      <div class="va-sum"><b>${esc(c.country)}</b> · ${esc([c.visaType, c.purpose].filter(Boolean).join(' · '))}<br>
        <span>${esc([c.validity, c.entryType].filter(Boolean).join(' · '))} · ${c.count} traveller${c.count === 1 ? '' : 's'}${c.totalShown ? ' · ' + esc(c.totalShown) : ''}</span>
        <small>To change the visa details or the number of travellers, close this and change them on the page first.</small></div>
      <form id="va-form" novalidate>
        ${travellers.map(travellerHtml).join('')}
        <fieldset class="va-card"><legend>How we reach you</legend>
          <div class="va-grid">
            <div class="va-f"><label for="va-cname">Your name</label><input id="va-cname" data-c="name" autocomplete="name" maxlength="80" value="${esc(ctx.contact.name)}"><p class="va-err" data-ce="name"></p></div>
            <div class="va-f"><label for="va-cemail">Email</label><input id="va-cemail" data-c="email" type="email" autocomplete="email" maxlength="120" value="${esc(ctx.contact.email)}"><p class="va-err" data-ce="email"></p></div>
            <div class="va-f"><label for="va-cphone">Phone / WhatsApp</label><input id="va-cphone" data-c="phone" type="tel" autocomplete="tel" maxlength="20" placeholder="e.g. +91 98xxxxxx12" value="${esc(ctx.contact.phone)}"><p class="va-err" data-ce="phone"></p></div>
            <div class="va-f"><label for="va-cdate">Planned travel date <i>(optional)</i></label><input id="va-cdate" data-c="travelDate" type="date" min="${today()}" value="${esc(ctx.contact.travelDate)}"></div>
          </div>
          <div class="va-f"><label for="va-cnote">Anything we should know <i>(optional)</i></label><textarea id="va-cnote" data-c="notes" maxlength="1000" rows="3">${esc(ctx.contact.notes)}</textarea></div>
        </fieldset>
        <label class="va-consent"><input type="checkbox" id="va-consent"><span>I agree that Flyvo may use these details and passport copies to process my visa application. Only I and the Flyvo team can open the copies, and Flyvo deletes them a short time after my application is finished.</span></label>
        <label class="va-consent va-keep"><input type="checkbox" id="va-keep" ${ctx.keepCopy ? 'checked' : ''}><span>Also keep a copy of my passport in my Flyvo travel documents for next time <i>(optional)</i>.</span></label>
        <p class="va-err" id="va-consent-err"></p>
        <p class="va-err va-top" id="va-top-err" role="alert"></p>
        <button type="submit" class="va-send" id="va-send">Send my application</button>
        <p class="va-foot">Sending this is not a payment. Our team checks your documents and confirms the final fee with you before you pay anything.</p>
        <p class="va-foot">Signed in as ${esc((u && u.email) || '')}</p>
      </form>`;
  }

  function signInHtml() {
    return `<div class="va-signin"><p>Sign in to send your application. Your details and passport copies are saved to your Flyvo account, so you can follow its progress there.</p>
      <button type="button" class="va-send" id="va-signin">Sign in with Google</button></div>`;
  }

  function doneHtml(ref, email) {
    return `<div class="va-done"><div class="va-tick" aria-hidden="true"><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></div>
      <h3>Application sent</h3><p class="va-ref">Reference <b>${esc(ref)}</b></p>
      <p>We’ve got your details and passport ${travellers.length === 1 ? 'copy' : 'copies'}. Our team will check them and message you${email ? ' at ' + esc(email) : ''} if anything is missing. You can follow it in your account under My visas.</p>
      <button type="button" class="va-send" data-close>Done</button></div>`;
  }

  /* ---------- open / close ---------- */
  function build() {
    if (overlay) return;
    overlay = document.createElement('div');
    overlay.className = 'va-overlay'; overlay.hidden = true;
    overlay.innerHTML = `<div class="va-modal" role="dialog" aria-modal="true" aria-labelledby="va-title"><div class="va-head"><h2 id="va-title">Apply for a visa</h2><button type="button" class="va-x" aria-label="Close" data-close>×</button></div><div class="va-body" id="va-body"></div></div>`;
    document.body.appendChild(overlay);
    overlay.addEventListener('click', e => {
      if (e.target === overlay || e.target.closest('[data-close]')) { close(); return; }
      if (e.target.id === 'va-signin') signIn();
      if (e.target.closest('[data-use-wallet]')) useWallet();
      if (e.target.closest('[data-clear-file]')) { const i = idxOf(e.target); if (i >= 0) { collect(); travellers[i].saved = null; render(); } }
    });
    overlay.addEventListener('change', e => {
      const inp = e.target.closest('[data-file]'); if (!inp) return;
      const i = idxOf(inp), f = inp.files && inp.files[0]; if (i < 0) return;
      const err = $(`[data-i="${i}"] [data-e="file"]`, overlay);
      if (!f) return;
      if (!(OK_TYPE.test(f.type) || OK_NAME.test(f.name))) { inp.value = ''; err.textContent = 'Please choose a PDF, JPG, PNG or WebP file.'; return; }
      if (f.size > 10 * 1024 * 1024) { inp.value = ''; err.textContent = `That file is ${prettySize(f.size)}. The limit is 10 MB.`; return; }
      if (!f.size) { inp.value = ''; err.textContent = 'That file is empty. Please choose another.'; return; }
      collect(); travellers[i].file = f; travellers[i].uploaded = null; err.textContent = '';
      const drop = inp.closest('.va-drop'); drop.classList.add('has'); $('span', drop).innerHTML = `<b>${esc(f.name)}</b> · ${prettySize(f.size)}`;
    });
    // An error goes away as soon as the customer starts fixing that box.
    overlay.addEventListener('input', e => { const f = e.target.closest('.va-f'); const er = f && $('.va-err', f); if (er) er.textContent = ''; if (e.target.id === 'va-consent') $('#va-consent-err', overlay).textContent = ''; });
    overlay.addEventListener('change', e => { if (e.target.id === 'va-consent') $('#va-consent-err', overlay).textContent = ''; if (e.target.id === 'va-keep' && ctx) ctx.keepCopy = e.target.checked; });
    overlay.addEventListener('submit', e => { e.preventDefault(); if (e.target.id === 'va-form') send(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && overlay && !overlay.hidden) close(); });
  }
  const idxOf = el => { const f = el.closest('[data-i]'); return f ? +f.dataset.i : -1; };

  function render() {
    const body = $('#va-body', overlay);
    body.innerHTML = authUser() ? formHtml() : signInHtml();
    const t = $('#va-title', overlay); t.textContent = ctx.choice.country ? `Apply for a ${ctx.choice.country} visa` : 'Apply for a visa';
  }

  function open() {
    const choice = readChoice();
    if (!choice) { if (typeof renderToast === 'function') renderToast('Please wait for the visa details to load.'); return; }
    build();
    const u = authUser(), prof = (typeof FlyvisAuthState !== 'undefined' && FlyvisAuthState.userProfile) || {};
    ctx = { choice, walletPassport: null, contact: { name: (u && u.displayName) || prof.name || '', email: (u && u.email) || prof.email || '', phone: prof.phone || (u && u.phoneNumber) || '', travelDate: '', notes: '' } };
    travellers = Array.from({ length: choice.count }, (_, i) => ({ firstName: '', lastName: '', dob: '', gender: '', nationality: i === 0 ? (prof.nationality || '') : '', passportNumber: '', passportExpiry: '', file: null, saved: null, uploaded: null }));
    lastFocus = document.activeElement; sending = false;
    overlay.hidden = false; document.body.style.overflow = 'hidden';
    render();
    refreshWallet();
    setTimeout(() => { const f = $('#va-form input, #va-signin', overlay); if (f) f.focus({ preventScroll: true }); }, 60);
  }
  function close() {
    if (sending) return;
    if (overlay) overlay.hidden = true;
    document.body.style.overflow = '';
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }

  async function refreshWallet() {
    if (!V() || !authUser()) return;
    try { await V().ready(); await V().refresh(); } catch (e) { }
    const p = V().passportDoc();
    if (p && p.where === 'cloud' && p.storagePath && ctx && !overlay.hidden && !travellers[0].saved && !travellers[0].file) { ctx.walletPassport = p; collect(); render(); }
  }
  function useWallet() {
    const p = ctx.walletPassport; if (!p) return; collect();
    const d = p.travelerDetails || {}, t = travellers[0];
    for (const k of ['firstName', 'lastName', 'dob', 'gender', 'nationality', 'passportNumber', 'passportExpiry']) if (d[k] && !t[k]) t[k] = d[k];
    if (!t.passportNumber && p.passportNumber) t.passportNumber = p.passportNumber;
    if (!t.passportExpiry && p.expiryDate) t.passportExpiry = p.expiryDate;
    t.saved = { id: p.id, storagePath: p.storagePath, fileName: p.fileName || '', fileType: p.fileType || '' }; t.file = null; t.uploaded = null;
    render();
  }

  function signIn() {
    if (typeof signInWithGoogle !== 'function') { if (typeof renderToast === 'function') renderToast('Sign-in isn’t available right now. Please refresh the page.'); return; }
    signInWithGoogle(u => { if (u || authUser()) { const prof = (typeof FlyvisAuthState !== 'undefined' && FlyvisAuthState.userProfile) || {}; const au = authUser();
      if (au) { ctx.contact.name = ctx.contact.name || au.displayName || prof.name || ''; ctx.contact.email = ctx.contact.email || au.email || ''; ctx.contact.phone = ctx.contact.phone || prof.phone || ''; }
      render(); refreshWallet(); } });
  }

  /* ---------- reading + checking ---------- */
  function collect() {
    $$('.va-card[data-i]', overlay).forEach(card => {
      const t = travellers[+card.dataset.i]; if (!t) return;
      $$('[data-k]', card).forEach(el => { t[el.dataset.k] = el.value.trim(); });
    });
    $$('[data-c]', overlay).forEach(el => { ctx.contact[el.dataset.c] = el.value.trim(); });
  }
  function validate() {
    collect(); let first = null; const bad = (sel, msg) => { const e = $(sel, overlay); if (e) { e.textContent = msg; if (!first) first = e; } };
    $$('.va-err', overlay).forEach(e => { e.textContent = ''; });
    travellers.forEach((t, i) => {
      const at = k => `[data-i="${i}"] [data-e="${k}"]`;
      if (!t.firstName) bad(at('firstName'), 'Enter the first name as on the passport.');
      if (!t.lastName) bad(at('lastName'), 'Enter the last name as on the passport.');
      if (!t.dob || t.dob >= today() || t.dob < '1900-01-01') bad(at('dob'), 'Enter the date of birth.');
      if (!t.gender) bad(at('gender'), 'Choose one.');
      if (!t.nationality) bad(at('nationality'), 'Enter the nationality.');
      t.passportNumber = t.passportNumber.replace(/\s+/g, '').toUpperCase();
      if (!/^[A-Z0-9]{6,14}$/.test(t.passportNumber)) bad(at('passportNumber'), 'Enter the passport number, 6 to 14 letters and numbers.');
      if (!t.passportExpiry || t.passportExpiry <= today()) bad(at('passportExpiry'), 'Enter a passport expiry date that is still ahead.');
      if (!t.file && !t.saved) bad(at('file'), 'Attach the photo page of the passport.');
    });
    const c = ctx.contact;
    if (!c.name) bad('[data-ce="name"]', 'Enter your name.');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(c.email)) bad('[data-ce="email"]', 'Enter a valid email address.');
    if (c.phone.replace(/\D/g, '').length < 10) bad('[data-ce="phone"]', 'Enter a phone number we can WhatsApp, with at least 10 digits.');
    if (!$('#va-consent', overlay).checked) bad('#va-consent-err', 'Please tick the box to continue.');
    if (first) { first.scrollIntoView({ block: 'center', behavior: 'smooth' }); const inp = first.previousElementSibling; if (inp && inp.focus) inp.focus({ preventScroll: true }); return false; }
    return true;
  }

  const uploadError = e => {
    const c = e && e.code;
    if (c === 'not-allowed' || c === 'permission-denied') return 'We couldn’t save the passport copy to your account. Please sign out, sign in again and retry.';
    if (c === 'bad-type') return 'One of the passport files isn’t a PDF, JPG, PNG or WebP.';
    if (c === 'too-big') return 'One of the passport files is over 10 MB.';
    return 'We couldn’t upload a passport copy. Check your connection and try again. Nothing has been sent yet.';
  };

  async function send() {
    if (sending) return;
    if (!validate()) return;
    const top = $('#va-top-err', overlay), btn = $('#va-send', overlay), u = authUser(), c = ctx.choice;
    if (!u || !V()) { top.textContent = 'Please sign in again and retry.'; return; }
    sending = true; btn.disabled = true; btn.textContent = 'Sending…'; top.textContent = '';
    let stage = 'upload';
    try {
      // 1. each passport copy goes into this application's own folder (not the wallet), so it can be deleted after the application is done.
      //    A retry doesn't upload the same file twice. Same application id for every try.
      const docRef = ctx.appRef || (ctx.appRef = firebase.firestore().collection('visa_applications').doc());
      for (let i = 0; i < travellers.length; i++) {
        const t = travellers[i]; if (t.uploaded) continue;
        const file = t.file || (t.saved ? await V().blob(t.saved.id) : null);
        if (!file) throw Object.assign(new Error('no file'), { code: 'missing' });
        t.uploaded = await V().putApplicationFile({ file, appId: docRef.id, fileName: t.file ? t.file.name : (t.saved.fileName || 'passport') });
        // optional: also keep a copy in the wallet (never for a file that already came from the wallet)
        if (t.file && ctx.keepCopy && !t.walletKept) {
          const details = { firstName: t.firstName, lastName: t.lastName, dob: t.dob, gender: t.gender, nationality: t.nationality, passportNumber: t.passportNumber, passportExpiry: t.passportExpiry };
          try { await V().add({ file: t.file, fileName: t.file.name, category: 'passport', title: `Passport · ${t.firstName} ${t.lastName}`.slice(0, 120), expiryDate: t.passportExpiry, passportNumber: t.passportNumber, travelerDetails: details }); t.walletKept = true; }
          catch (e) { console.warn('Wallet copy not saved:', e); }
        }
      }
      // 2. the application
      stage = 'save';
      const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', rnd = crypto.getRandomValues(new Uint8Array(6));
      const ref = 'VA-' + Array.from(rnd, x => ABC[x % ABC.length]).join('');   // short reference the customer and team can quote
      const lead = travellers[0];
      const data = {
        userId: u.uid, status: 'Submitted', ref, source: 'website',
        country: c.country, countryCode: c.countryCode, visaId: c.visaId, visaType: c.visaType, purpose: c.purpose, validity: c.validity, entryType: c.entryType,
        travellerCount: travellers.length, feeShown: c.feeShown, totalShown: c.totalShown,
        applicantName: `${lead.firstName} ${lead.lastName}`.trim(),
        travelers: travellers.map(t => { const f = t.uploaded; return { firstName: t.firstName, lastName: t.lastName, dob: t.dob, gender: t.gender, nationality: t.nationality,
          passportNumber: t.passportNumber, passportExpiry: t.passportExpiry, docId: f.id, storagePath: f.storagePath, fileName: f.fileName || '', fileType: f.fileType || '' }; }),
        contact: { name: ctx.contact.name, email: ctx.contact.email, phone: ctx.contact.phone },
        travelDate: ctx.contact.travelDate || '', notes: (ctx.contact.notes || '').slice(0, 1000),
        consent: { text: 'Flyvo may use these details and passport copies to process this visa application', at: new Date().toISOString() },
        createdAt: new Date().toISOString()
      };
      await docRef.set(data);
      $('#va-body', overlay).innerHTML = doneHtml(ref, ctx.contact.email);
      sending = false;
      if (typeof loadUserActivityData === 'function') { try { loadUserActivityData(u); } catch (e) { } }
    } catch (e) {
      console.warn('Visa application:', e);
      sending = false; btn.disabled = false; btn.textContent = 'Send my application';
      top.textContent = stage === 'upload' ? uploadError(e)
        : e && e.code === 'permission-denied' ? 'We couldn’t send the application. Please sign out, sign in again and retry.'
        : 'We couldn’t send your application. Check your connection and try again. Your details are still here.';
    }
  }

  /* ---------- the button on the page ---------- */
  function addButton() {
    const wa = $('#whatsapp-cta'); if (!wa || $('#va-open')) return;
    const b = document.createElement('button');
    b.type = 'button'; b.id = 'va-open'; b.className = 'va-open'; b.textContent = 'Apply online';
    b.addEventListener('click', open);
    wa.parentNode.insertBefore(b, wa);
    const or = document.createElement('p'); or.className = 'va-or'; or.textContent = 'or start on WhatsApp'; wa.parentNode.insertBefore(or, wa);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addButton); else addButton();

  window.FlyvoVisaApply = { open, close };
})();
