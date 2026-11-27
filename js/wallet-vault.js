/* My Wallet: the customer's document vault (/documents). 13 Nov 2026.

   Where things are kept: see js/fv-vault-store.js (window.FlyvoVault).
   - Signed in: in the customer's Flyvo account (Firebase Storage + Firestore users/{uid}/documents).
     Only the customer and active Flyvo admins can open the files (storage.rules, firestore.rules).
   - Signed out: on this device only, as before.
   - Files that older versions kept on this device show a "Move to my account" button. Nothing is uploaded
     without the customer pressing it.

   The PIN is a screen lock for this device, not encryption. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const authUser = () => { try { if (typeof firebase !== 'undefined' && firebase.auth && firebase.auth().currentUser) return firebase.auth().currentUser; } catch (e) { } return (typeof FlyvisAuthState !== 'undefined' && FlyvisAuthState.currentUser) || null; };
  const activeUid = () => { const u = authUser(); return u ? u.uid : 'current_user'; };   // 'current_user' = signed out on this device
  const V = () => window.FlyvoVault;
  const toast = m => { if (typeof renderToast === 'function') renderToast(m); };
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const prettyDate = v => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v || ''); return m ? `${+m[3]} ${MONTHS[+m[2] - 1]} ${m[1]}` : (v || ''); };
  const prettySize = b => b >= 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB';
  const MAX_BYTES = 10 * 1024 * 1024;
  const OK_TYPES = /^(application\/pdf|image\/(jpeg|png|webp))$/i;
  const OK_NAMES = /\.(pdf|jpe?g|png|webp)$/i;

  const ICON = {
    lock: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="11" width="16" height="10" rx="3"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
    plus: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
    doc: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/></svg>',
    key: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="15" r="4"/><path d="M11 12l8-8M16 7l3 3"/></svg>',
    cloud: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 18a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 18 9.5a4 4 0 0 1-.5 8.5z"/></svg>',
    device: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M11 18h2"/></svg>',
    warn: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17.5v.01"/></svg>'
  };

  /* ---------- PIN ---------- */
  async function hashVaultPIN(pin) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(pin + '_flyvis_sec_vault_2026'));
    return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
  }
  const isVaultUnlocked = uid => sessionStorage.getItem('flyvis_vault_unlocked_' + uid) === 'true';
  const getSavedVaultPIN = uid => localStorage.getItem('flyvis_vault_pin_' + uid);
  const savedPin = () => getSavedVaultPIN(activeUid());     // each account's own PIN; no shared slot
  const unlocked = () => isVaultUnlocked(activeUid());

  /* PIN boxes: one small box per digit. The joined value lives in a hidden input with the old id. */
  function pinBoxes(id, label, auto) {
    return `<div class="wv-pin" data-pin="${id}"${auto ? ' data-auto="1"' : ''} role="group" aria-label="${esc(label)}">`
      + [1, 2, 3, 4].map(i => `<input class="wv-pin-box" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="1" autocomplete="off" aria-label="${esc(label)}, digit ${i} of 4"/>`).join('')
      + `</div><input type="hidden" id="${id}"/>`;
  }
  const pinGroup = id => document.querySelector(`.wv-pin[data-pin="${id}"]`);
  const pinValue = id => ($(id) && $(id).value) || '';
  function pinSync(group) {
    const boxes = [...group.querySelectorAll('.wv-pin-box')];
    boxes.forEach(b => b.classList.toggle('is-filled', !!b.value));
    const hidden = $(group.dataset.pin); if (hidden) hidden.value = boxes.map(b => b.value).join('');
    return boxes;
  }
  function pinClear(id, focus) {
    const g = pinGroup(id); if (!g) return;
    g.querySelectorAll('.wv-pin-box').forEach(b => { b.value = ''; }); pinSync(g);
    if (focus) g.querySelector('.wv-pin-box').focus();
  }
  function pinError(id, errId, msg) {
    const g = pinGroup(id), e = $(errId);
    if (e) e.textContent = msg || '';
    if (g && msg) { g.classList.remove('is-wrong'); void g.offsetWidth; g.classList.add('is-wrong'); }
  }
  document.addEventListener('input', e => {
    const box = e.target; if (!box.classList || !box.classList.contains('wv-pin-box')) return;
    const group = box.closest('.wv-pin'); const boxes = [...group.querySelectorAll('.wv-pin-box')];
    const digits = box.value.replace(/\D/g, ''); let i = boxes.indexOf(box);
    box.value = '';
    for (const ch of digits) { if (i >= boxes.length) break; boxes[i++].value = ch; }
    pinSync(group); group.classList.remove('is-wrong');
    if (digits) (boxes[Math.min(i, boxes.length - 1)]).focus();
    if (boxes.every(b => b.value)) {
      const next = group.dataset.next && pinGroup(group.dataset.next);
      if (next) next.querySelector('.wv-pin-box').focus();
      else if (group.dataset.auto) { const f = group.closest('form'); if (f) f.requestSubmit ? f.requestSubmit() : f.dispatchEvent(new Event('submit', { cancelable: true })); }
    }
  });
  document.addEventListener('keydown', e => {
    const box = e.target; if (!box.classList || !box.classList.contains('wv-pin-box')) return;
    const group = box.closest('.wv-pin'); const boxes = [...group.querySelectorAll('.wv-pin-box')]; const i = boxes.indexOf(box);
    if (e.key === 'Backspace' && !box.value && i > 0) { boxes[i - 1].value = ''; boxes[i - 1].focus(); pinSync(group); e.preventDefault(); }
    else if (e.key === 'ArrowLeft' && i > 0) { boxes[i - 1].focus(); e.preventDefault(); }
    else if (e.key === 'ArrowRight' && i < boxes.length - 1) { boxes[i + 1].focus(); e.preventDefault(); }
  });
  document.addEventListener('paste', e => {
    const box = e.target; if (!box.classList || !box.classList.contains('wv-pin-box')) return;
    const digits = ((e.clipboardData && e.clipboardData.getData('text')) || '').replace(/\D/g, ''); if (!digits) return;
    e.preventDefault(); const group = box.closest('.wv-pin'); const boxes = [...group.querySelectorAll('.wv-pin-box')];
    boxes.forEach((b, k) => { b.value = digits[k] || ''; }); pinSync(group);
    boxes[Math.min(digits.length, boxes.length) - 1].focus();
    if (boxes.every(b => b.value) && group.dataset.auto) { const f = group.closest('form'); if (f && f.requestSubmit) f.requestSubmit(); }
  });
  document.addEventListener('focusin', e => { if (e.target.classList && e.target.classList.contains('wv-pin-box')) e.target.select(); });

  function lockVault() {
    sessionStorage.removeItem('flyvis_vault_unlocked_' + activeUid());
    toast('Documents locked.');
    renderWalletPage();
  }

  function openPinModal(isReset = false) {
    const modal = $('mw-pin-modal'); if (!modal) return;
    const user = authUser(), has = !!savedPin();
    pinClear('modal-new-pin'); pinClear('modal-confirm-pin'); pinError('modal-confirm-pin', 'wv-pin-err', '');
    $('pin-modal-title').textContent = has ? (isReset ? 'Reset your PIN' : 'Change your PIN') : 'Set a PIN';
    $('pin-input-desc').textContent = has ? 'Choose a new 4-digit PIN.' : 'Choose a 4-digit PIN to lock your documents on this device.';
    $('pin-verify-email-label').textContent = (user && user.email) ? user.email : 'Your Google account';
    $('pin-verify-step').style.display = has ? 'block' : 'none';       // changing an existing PIN: confirm it's you first
    $('pin-inputs-step').style.display = has ? 'none' : 'block';
    modal.style.display = 'flex';
    if (!has) setTimeout(() => { const g = pinGroup('modal-new-pin'); if (g) g.querySelector('.wv-pin-box').focus(); }, 60);
  }
  function closePinModal() { const m = $('mw-pin-modal'); if (m) m.style.display = 'none'; }

  function unlockPinInputsAfterVerification(verifiedUser) {
    $('pin-verify-step').style.display = 'none';
    $('pin-inputs-step').style.display = 'block';
    $('pin-input-desc').innerHTML = `<span class="wv-ok">Confirmed: ${esc((verifiedUser && verifiedUser.email) || 'account owner')}</span><br/>Choose a new 4-digit PIN.`;
    const g = pinGroup('modal-new-pin'); if (g) g.querySelector('.wv-pin-box').focus();
  }

  async function verifyEmailBeforePinChange() {
    const user = authUser(), err = $('wv-verify-err'); if (err) err.textContent = '';
    if (!user) {
      if (typeof signInWithGoogle === 'function') await signInWithGoogle(u => { if (u) unlockPinInputsAfterVerification(u); });
      return;
    }
    const activeEmail = (user.email || '').trim().toLowerCase();
    try {
      if (typeof firebase !== 'undefined' && firebase.auth) {
        const provider = new firebase.auth.GoogleAuthProvider();
        if (activeEmail) provider.setCustomParameters({ login_hint: activeEmail, prompt: 'select_account' });
        const res = await firebase.auth().signInWithPopup(provider);
        if (res && res.user) {
          const got = (res.user.email || '').trim().toLowerCase();
          // Only the account that owns this wallet may change its PIN.
          if (activeEmail && got && activeEmail !== got) { if (err) err.textContent = `These documents belong to ${activeEmail}. You signed in as ${got}, so the PIN wasn't changed.`; return; }
          unlockPinInputsAfterVerification(res.user);
        }
      } else unlockPinInputsAfterVerification(user);
    } catch (e) {
      console.error('PIN change verification:', e);
      if (e.code === 'auth/popup-closed-by-user' || e.code === 'auth/cancelled-popup-request') return;   // closed the pop-up: do nothing
      if (err) err.textContent = 'We couldn’t confirm your account. Please try again.';
    }
  }

  async function handleSaveNewPIN() {
    const p1 = pinValue('modal-new-pin'), p2 = pinValue('modal-confirm-pin');
    if (!/^\d{4}$/.test(p1)) { pinError('modal-new-pin', 'wv-pin-err', 'Enter 4 digits.'); return; }
    if (p1 !== p2) { pinError('modal-confirm-pin', 'wv-pin-err', 'The two PINs don’t match.'); pinClear('modal-confirm-pin', true); return; }
    const user = authUser(), uid = activeUid(), hashed = await hashVaultPIN(p1);
    localStorage.setItem('flyvis_vault_pin_' + uid, hashed);
    sessionStorage.setItem('flyvis_vault_unlocked_' + uid, 'true');
    if (user && typeof db !== 'undefined') { try { await db.collection('users').doc(user.uid).set({ vaultPinHash: hashed }, { merge: true }); } catch (e) {} }
    toast('PIN saved. Your documents are unlocked.');
    closePinModal(); renderWalletPage();
  }

  async function handleUnlockVaultSubmit(e) {
    if (e) e.preventDefault();
    const pin = pinValue('vault-unlock-pin');
    if (!/^\d{4}$/.test(pin)) { pinError('vault-unlock-pin', 'wv-unlock-err', 'Enter your 4-digit PIN.'); return; }
    if (await hashVaultPIN(pin) === savedPin()) {
      sessionStorage.setItem('flyvis_vault_unlocked_' + activeUid(), 'true');
      toast('Documents unlocked.'); renderWalletPage();
    } else { pinError('vault-unlock-pin', 'wv-unlock-err', 'That PIN isn’t right. Try again.'); pinClear('vault-unlock-pin', true); }
  }
  const resetVaultPinWithGoogle = () => openPinModal(true);

  /* ---------- add a document ---------- */
  let picked = null;          // { file, fileName, fileSize, fileType }
  let previewUrl = null;      // object URL for the thumbnail in the form
  let currentWalletFilter = 'all';

  function selectDocPreset(btn, category, defaultTitle, requiresExpiry) {
    document.querySelectorAll('#doc-type-grid .doc-preset-btn').forEach(b => { b.classList.toggle('active', b === btn); b.setAttribute('aria-pressed', b === btn ? 'true' : 'false'); });
    $('selected-doc-category').value = category;
    $('doc-title-input').value = defaultTitle;
    $('doc-expiry-wrap').style.display = requiresExpiry ? 'block' : 'none';
  }
  function switchWalletCategory(cat) {
    currentWalletFilter = cat;
    document.querySelectorAll('#wallet-category-tabs .mw-tab-btn').forEach(b => b.classList.toggle('active', b.getAttribute('data-cat') === cat));
    renderWalletPage();
  }
  const uploadError = msg => { const e = $('wv-upload-err'); if (e) e.textContent = msg || ''; };
  function resetFilePreviewUI() {
    const fi = $('doc-file-input'); if (fi) fi.value = '';
    if (previewUrl) { URL.revokeObjectURL(previewUrl); previewUrl = null; }
    const zone = $('drop-zone'); if (zone) zone.classList.remove('has-file', 'is-over', 'is-error');
    $('doc-file-label').textContent = 'Choose a file, or drop it here';
    $('doc-file-subtext').textContent = 'PDF, JPG, PNG or WebP, up to 10 MB';
    $('doc-file-preview-wrap').style.display = 'none';
    const thumb = $('doc-thumb-preview'); thumb.removeAttribute('src'); thumb.style.display = 'none';
    $('doc-pdf-preview').style.display = 'none';
    $('doc-file-icon').style.display = 'block';
  }
  function openUploadDocumentModal() {
    // 21 Nov 2026: documents are only added to an account (never kept only in a browser).
    if (!authUser()) { signIn(); return; }
    picked = null; resetFilePreviewUI(); uploadError('');
    const exp = $('doc-expiry-input'); if (exp) { exp.value = ''; exp.max = `${new Date().getFullYear() + 20}-12-31`; exp.dispatchEvent(new Event('change', { bubbles: true })); }
    const first = document.querySelector('#doc-type-grid .doc-preset-btn'); if (first) first.click();
    const btn = $('wv-save-btn'); if (btn) { btn.disabled = false; btn.querySelector('span').textContent = 'Save to my documents'; }
    const note = $('wv-upload-note'); if (note) note.innerHTML = authUser()
      ? 'Saved to your Flyvo account, so it’s there on any device you sign in on. Only you and the Flyvo team can open it, and you can delete it at any time.'
      : 'Log in to save documents to your Flyvo account.';
    $('mw-upload-modal').style.display = 'flex';
  }
  function closeUploadDocumentModal() { $('mw-upload-modal').style.display = 'none'; picked = null; resetFilePreviewUI(); }
  const triggerFileSelect = () => { const fi = $('doc-file-input'); if (fi) fi.click(); };
  function handleDocumentFilePick(input) { if (input.files && input.files[0]) processFile(input.files[0]); }

  function processFile(file) {
    const zone = $('drop-zone'); uploadError(''); zone.classList.remove('is-error');
    const reject = msg => { picked = null; resetFilePreviewUI(); zone.classList.add('is-error'); uploadError(msg); };
    if (!(OK_TYPES.test(file.type) || OK_NAMES.test(file.name))) { reject('Please choose a PDF, JPG, PNG or WebP file.'); return; }
    if (file.size > MAX_BYTES) { reject(`That file is ${prettySize(file.size)}. The limit is 10 MB, so please choose a smaller copy.`); return; }
    if (!file.size) { reject('That file is empty. Please choose another.'); return; }
    const isPdf = /pdf/i.test(file.type) || /\.pdf$/i.test(file.name);
    picked = { file, fileName: file.name, fileSize: prettySize(file.size), fileType: isPdf ? 'pdf' : 'image' };
    zone.classList.add('has-file');
    $('doc-file-label').textContent = file.name;
    $('doc-file-subtext').textContent = `${picked.fileSize} · ready to save`;
    $('doc-file-icon').style.display = 'none';
    $('doc-file-preview-wrap').style.display = 'block';
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    const thumb = $('doc-thumb-preview'), pdf = $('doc-pdf-preview');
    if (isPdf) { pdf.style.display = 'flex'; thumb.style.display = 'none'; previewUrl = null; }
    else { previewUrl = URL.createObjectURL(file); thumb.src = previewUrl; thumb.style.display = 'block'; pdf.style.display = 'none'; }
  }

  const saveError = e => {
    const c = e && e.code;
    if (c === 'store-unavailable') return 'This browser isn’t letting the site keep files (this can happen in a private window). Try a normal window, or sign in.';
    if (c === 'device-full') return 'This device’s browser storage is full. Sign in to keep documents in your account instead.';
    if (c === 'bad-type') return 'Please choose a PDF, JPG, PNG or WebP file.';
    if (c === 'too-big') return 'The limit is 10 MB. Please choose a smaller copy.';
    if (c === 'not-allowed' || c === 'permission-denied') return 'We couldn’t save this to your account. Please sign out, sign in again and retry.';
    if (c === 'no-bucket') return 'Saving documents isn’t switched on yet. Please try again later.';
    return 'We couldn’t upload this. Check your connection and try again.';
  };

  async function saveDocumentToVault() {
    const btn = $('wv-save-btn'), zone = $('drop-zone');
    if (btn.disabled) return;
    if (!picked || !picked.file) { zone.classList.add('is-error'); uploadError('Choose the file you want to keep first.'); return; }
    if (!V()) { uploadError('The page didn’t load properly. Please refresh and try again.'); return; }
    uploadError('');
    const label = btn.querySelector('span'); btn.disabled = true; label.textContent = authUser() ? 'Uploading…' : 'Saving…';
    const done = () => { btn.disabled = false; label.textContent = 'Save to my documents'; };
    const expiryShown = $('doc-expiry-wrap').style.display !== 'none';
    try {
      await V().add({
        file: picked.file, fileName: picked.fileName, category: $('selected-doc-category').value || 'passport',
        title: ($('doc-title-input').value || '').trim() || 'Travel document',
        expiryDate: expiryShown ? ($('doc-expiry-input').value || '') : ''
      });
    } catch (e) { console.warn('Wallet save failed:', e); uploadError(saveError(e)); done(); return; }
    done(); toast(authUser() ? 'Saved to your account.' : 'Saved on this device.');
    closeUploadDocumentModal(); renderWalletPage();
  }

  /* ---------- view / move / remove ---------- */
  let viewUrl = null, isPreviewFullscreen = false;
  const findDoc = id => (V() ? V().list() : []).find(x => x.id === id);
  async function openDocumentPreviewModal(docId) {
    const d = findDoc(docId); if (!d) return;
    $('pv-doc-title').textContent = d.title || 'Document';
    $('pv-doc-meta').textContent = [d.fileName, d.fileSize, d.expiryDate ? 'valid until ' + prettyDate(d.expiryDate) : ''].filter(Boolean).join(' · ');
    const body = $('pv-content'), dl = $('pv-btn-download');
    body.innerHTML = '<div class="wv-pv-note">Opening…</div>'; dl.style.display = 'none';
    $('mw-preview-modal').style.display = 'flex';
    let blob = null;
    try { blob = await V().blob(d.id); } catch (e) { console.warn('Open document:', e); }
    if ($('mw-preview-modal').style.display !== 'flex') return;          // closed while loading
    if (!blob) {
      body.innerHTML = `<div class="wv-pv-note"><strong>${esc(d.fileName || d.title || 'This document')}</strong>${d.where === 'cloud' ? 'We couldn’t open this just now. Check your connection and try again.' : 'The file isn’t on this device.'}</div>`;
      return;
    }
    const isPdf = /pdf/i.test(blob.type) || d.fileType === 'pdf' || /\.pdf$/i.test(d.fileName || '');
    if (viewUrl) URL.revokeObjectURL(viewUrl);
    viewUrl = URL.createObjectURL(blob);
    dl.href = viewUrl; dl.download = d.fileName || 'document'; dl.style.display = 'inline-flex';
    body.innerHTML = isPdf ? `<iframe src="${esc(viewUrl)}" title="${esc(d.title)}"></iframe>` : `<img src="${esc(viewUrl)}" alt="${esc(d.title)}"/>`;
  }
  function togglePreviewFullscreen() {
    const card = $('pv-modal-card'); if (!card) return;
    isPreviewFullscreen = !isPreviewFullscreen; card.classList.toggle('is-full', isPreviewFullscreen);
    $('pv-fs-text').textContent = isPreviewFullscreen ? 'Exit full screen' : 'Full screen';
  }
  function closeDocumentPreviewModal() {
    $('mw-preview-modal').style.display = 'none'; $('pv-content').innerHTML = '';
    if (viewUrl) { URL.revokeObjectURL(viewUrl); viewUrl = null; }
    if (isPreviewFullscreen) togglePreviewFullscreen();
  }
  // Two taps, so nothing is removed by accident.
  function armed(btn, text, reset) {
    if (!btn || btn.dataset.sure) return true;
    btn.dataset.sure = '1'; btn.textContent = text; btn.classList.add('is-sure');
    setTimeout(() => { if (btn.isConnected) { delete btn.dataset.sure; btn.textContent = reset; btn.classList.remove('is-sure'); } }, 4000);
    return false;
  }
  async function deleteWalletDoc(docId, btn) {
    if (!armed(btn, 'Tap again to delete', 'Delete')) return;
    if (btn) { btn.disabled = true; btn.textContent = 'Deleting…'; }
    try { await V().remove(docId); toast('Deleted.'); }
    catch (e) { console.warn('Delete:', e); toast('We couldn’t delete that just now. Please try again.'); }
    renderWalletPage();
  }
  async function deleteAllWalletDocs(btn) {
    if (!armed(btn, 'Tap again to delete everything', 'Delete all my documents')) return;
    btn.disabled = true; btn.textContent = 'Deleting…';
    try {
      const r = await V().removeAll();
      toast(r.failed ? `${r.failed} document${r.failed === 1 ? '' : 's'} couldn’t be deleted. Please try again.` : 'All your documents are deleted.');
    } catch (e) { console.warn('Delete all:', e); toast('We couldn’t delete your documents just now. Please try again.'); }
    renderWalletPage();
  }
  async function moveWalletDoc(docId, btn) {
    if (btn) { btn.disabled = true; btn.textContent = 'Moving…'; }
    try { await V().moveToAccount(docId); toast('Moved to your account.'); }
    catch (e) { console.warn('Move:', e); toast(saveError(e)); }
    renderWalletPage();
  }
  async function moveAllWalletDocs(btn) {
    if (btn) { btn.disabled = true; btn.textContent = 'Moving…'; }
    const r = await V().moveAll().catch(() => ({ moved: 0, failed: 1 }));
    toast(r.failed ? `Moved ${r.moved}. ${r.failed} couldn’t be moved; please try again.` : `Moved ${r.moved} document${r.moved === 1 ? '' : 's'} to your account.`);
    renderWalletPage();
  }
  const signIn = () => { if (typeof openAuthGateModal === 'function') openAuthGateModal('add and see your travel documents on any device'); else if (typeof signInWithGoogle === 'function') signInWithGoogle(); };

  /* ---------- page ---------- */
  const CAT = { passport: ['badge-passport', 'Passport'], visa: ['badge-visa', 'Visa'], photo: ['badge-id', 'ID / photo'], financial: ['badge-financial', 'Proof'] };
  const WHERE = {
    cloud: [ICON.cloud, 'In your account'],
    device: [ICON.device, 'Only on this device'],
    elsewhere: [ICON.device, 'File is on another device']
  };
  function renderWalletPage() {
    const container = $('my-wallet-content'), tabs = $('wallet-category-tabs'); if (!container) return;
    const user = authUser(), hasPin = !!savedPin(), open = unlocked();

    const actions = document.querySelector('.mw-header .mw-actions');
    if (actions && !user) {
      actions.innerHTML = `<button type="button" class="btn-mw-primary" onclick="walletSignIn()">Log in to add documents</button>`;
    } else if (actions) {
      actions.innerHTML = hasPin && open
        ? `<button type="button" class="btn-mw-secondary" onclick="openPinModal()">${ICON.key} Change PIN</button>
           <button type="button" class="btn-mw-secondary wv-lock-btn" onclick="lockVault()">${ICON.lock.replace(/22/g, '15')} Lock</button>
           <button type="button" class="btn-mw-primary" onclick="openUploadDocumentModal()">${ICON.plus} Add a document</button>`
        : !hasPin
          ? `<button type="button" class="btn-mw-secondary" onclick="openPinModal()">${ICON.lock.replace(/22/g, '15')} Set a PIN</button>
             <button type="button" class="btn-mw-primary" onclick="openUploadDocumentModal()">${ICON.plus} Add a document</button>`
          : '';
    }

    // Locked: ask for the PIN
    if (hasPin && !open) {
      if (tabs) tabs.style.display = 'none';
      container.innerHTML = `
        <div class="wv-lock">
          <div class="wv-lock-icon">${ICON.lock}</div>
          <h2>Your documents are <em>locked.</em></h2>
          <p>Enter your 4-digit PIN to see your documents.</p>
          <form onsubmit="handleUnlockVaultSubmit(event)" novalidate>
            ${pinBoxes('vault-unlock-pin', 'PIN', true)}
            <div class="wv-err" id="wv-unlock-err" role="alert"></div>
            <button type="submit" class="btn-mw-primary wv-wide"><span>Unlock</span></button>
          </form>
          <button type="button" class="wv-text-btn" onclick="resetVaultPinWithGoogle()">Forgot your PIN? Reset it with Google</button>
        </div>`;
      setTimeout(() => { const g = pinGroup('vault-unlock-pin'); if (g && !document.querySelector('.ota-booking-modal-overlay[style*="flex"]')) g.querySelector('.wv-pin-box').focus({ preventScroll: true }); }, 60);
      return;
    }

    if (!V() || !V().loaded()) {
      if (tabs) tabs.style.display = 'none';
      container.innerHTML = '<div style="text-align:center; padding:60px 20px;"><div class="loading-spinner"><div class="spinner"></div></div></div>';
      return;
    }

    if (tabs) tabs.style.display = 'flex';
    const docs = V().list();
    const shown = currentWalletFilter === 'passport' ? docs.filter(d => d.category === 'passport' || d.category === 'visa')
      : currentWalletFilter === 'photo' ? docs.filter(d => d.category === 'photo')
      : currentWalletFilter === 'financial' ? docs.filter(d => d.category === 'financial') : docs;
    const onDevice = docs.filter(d => d.where === 'device').length;

    let banners = '';
    if (user && V().loadError()) banners += `
      <div class="mw-advisory-banner wv-banner is-warn">
        <div class="wv-banner-text">${ICON.warn}<div><strong>We couldn’t load the documents in your account</strong><span>Check your connection, then refresh the page.</span></div></div>
      </div>`;
    if (!user) banners += `
      <div class="mw-advisory-banner wv-banner">
        <div class="wv-banner-text">${ICON.device}<div><strong>You’re not signed in</strong><span>Log in to add your passport and other travel documents. They’re kept in your Flyvo account, so you can see them on any device.</span></div></div>
        <button type="button" onclick="walletSignIn()" class="btn-mw-secondary">Log in</button>
      </div>`;
    else if (onDevice) banners += `
      <div class="mw-advisory-banner wv-banner">
        <div class="wv-banner-text">${ICON.cloud}<div><strong>${onDevice} document${onDevice === 1 ? ' is' : 's are'} only on this device</strong><span>Move ${onDevice === 1 ? 'it' : 'them'} to your account to see ${onDevice === 1 ? 'it' : 'them'} on any device you sign in on.</span></div></div>
        <button type="button" onclick="moveAllWalletDocs(this)" class="btn-mw-secondary">Move to my account</button>
      </div>`;
    const passport = docs.find(d => d.category === 'passport' && d.expiryDate);
    if (passport) {
      const months = Math.round((new Date(passport.expiryDate) - new Date()) / (1000 * 60 * 60 * 24 * 30));
      if (months > 0 && months <= 6) banners += `
        <div class="mw-advisory-banner wv-banner is-warn">
          <div class="wv-banner-text">${ICON.warn}<div><strong>Your passport expires in about ${months} month${months === 1 ? '' : 's'}</strong>
          <span>It runs out on ${esc(prettyDate(passport.expiryDate))}. Many countries and airlines ask for at least 6 months of validity.</span></div></div>
          <a href="https://wa.me/919207021258?text=Hi%20Flyvo%2C%20I%20need%20help%20with%20renewing%20my%20passport" target="_blank" rel="noopener" class="btn-mw-secondary">Ask us about renewal</a>
        </div>`;
    }
    if (!hasPin && (user || docs.length)) banners += `
      <div class="mw-advisory-banner wv-banner">
        <div class="wv-banner-text">${ICON.lock}<div><strong>Add a PIN</strong><span>A 4-digit PIN locks this page on this device, so someone picking up your phone or laptop can’t open your documents.</span></div></div>
        <button type="button" onclick="openPinModal()" class="btn-mw-secondary">Set a PIN</button>
      </div>`;

    const privacy = `
      <section class="wv-privacy" aria-labelledby="wv-privacy-title">
        <h3 id="wv-privacy-title">Your documents and privacy</h3>
        ${user
          ? `<p>Documents you add are kept in your Flyvo account, so they’re there on any device you sign in on. Only you, when signed in, and the Flyvo team handling your bookings and visa applications can open them. They aren’t shared through public links.</p>`
          : `<p>Log in to add documents: they’re kept in your Flyvo account, not in this browser.${docs.length ? ' Documents saved earlier on this device stay in this browser until you move them to your account or delete them. Only people using this device can see them, and they’re lost if you clear your browser data.' : ''}</p>`}
        ${user || docs.length ? `<p>You can delete any document at any time. Deleting removes the file${user ? ' from your account' : ' from this device'} straight away.</p>` : ''}
        ${docs.length ? `<button type="button" class="wv-text-btn wv-danger" onclick="deleteAllWalletDocs(this)">Delete all my documents</button>` : ''}
      </section>`;

    if (!shown.length) {
      container.innerHTML = `${banners}
        <div class="mw-empty-hero wv-empty">
          <div class="mw-empty-icon">${ICON.doc.replace(/20/g, '30')}</div>
          <h3>${docs.length ? 'Nothing in this group yet' : 'No documents yet'}</h3>
          <p>Keep copies of your passport, visas, photos and proofs here, so they’re ready when you book or apply.</p>
          ${user ? `<button type="button" class="btn-mw-primary" onclick="openUploadDocumentModal()">${ICON.plus}<span>Add a document</span></button>` : `<button type="button" class="btn-mw-primary" onclick="walletSignIn()"><span>Log in to add documents</span></button>`}
        </div>${privacy}`;
      return;
    }

    const nCloud = docs.filter(d => d.where === 'cloud').length;
    const whereLine = !user ? 'Kept on this device' : nCloud === docs.length ? 'Kept in your account' : nCloud ? 'In your account and on this device' : 'On this device';
    container.innerHTML = `${banners}
      <div class="wv-count"><strong>${shown.length} document${shown.length === 1 ? '' : 's'}</strong><span>${hasPin ? 'PIN locked · ' : ''}${whereLine}</span></div>
      <div class="mw-grid">${shown.map(d => {
        const [badge, name] = CAT[d.category] || CAT.financial;
        const [wIcon, wText] = WHERE[d.where] || WHERE.device;
        const id = esc(d.id);
        return `<div class="mw-doc-card">
          <div>
            <div class="mw-doc-head"><div class="mw-doc-icon-wrap">${ICON.doc}</div><span class="mw-doc-badge ${badge}">${name}</span></div>
            <div class="mw-doc-name">${esc(d.title)}</div>
            <div class="mw-doc-meta">${esc(d.fileName || '')}${d.fileSize ? ' · ' + esc(d.fileSize) : ''}${d.expiryDate ? `<br/>Valid until <strong>${esc(prettyDate(d.expiryDate))}</strong>` : ''}</div>
            ${user ? `<div class="wv-where is-${esc(d.where)}">${wIcon}<span>${wText}</span></div>` : ''}
          </div>
          <div class="mw-doc-actions">
            ${d.where !== 'elsewhere' ? `<button type="button" onclick="openDocumentPreviewModal('${id}')" class="btn-doc-view">View</button>` : ''}
            ${user && d.where === 'device' ? `<button type="button" onclick="moveWalletDoc('${id}', this)" class="btn-doc-view btn-doc-move">Move to my account</button>` : ''}
            <button type="button" onclick="deleteWalletDoc('${id}', this)" class="btn-doc-del">Delete</button>
          </div>
        </div>`;
      }).join('')}</div>${privacy}`;
  }

  function init() {
    const zone = $('drop-zone');
    if (zone) {
      ['dragenter', 'dragover'].forEach(n => zone.addEventListener(n, e => { e.preventDefault(); zone.classList.add('is-over'); }));
      ['dragleave', 'drop'].forEach(n => zone.addEventListener(n, e => { e.preventDefault(); zone.classList.remove('is-over'); }));
      zone.addEventListener('drop', e => { const f = e.dataTransfer && e.dataTransfer.files; if (f && f[0]) processFile(f[0]); });
      zone.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); triggerFileSelect(); } });
    }
    document.addEventListener('keydown', e => {
      if (e.key !== 'Escape') return;
      if ($('mw-preview-modal').style.display === 'flex') closeDocumentPreviewModal();
      else if ($('mw-upload-modal').style.display === 'flex') closeUploadDocumentModal();
      else if ($('mw-pin-modal').style.display === 'flex') closePinModal();
    });
    renderWalletPage();
    if (V()) V().onChange(() => renderWalletPage());
    if (typeof firebase !== 'undefined' && firebase.auth) {
      firebase.auth().onAuthStateChanged(user => {
        if (user && typeof loadUserActivityData === 'function') loadUserActivityData(user);
        setTimeout(renderWalletPage, 100);
      });
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();

  // Kept for older callers: the documents this page shows (no files, no passport details beyond what the list holds).
  const getLocalWalletDocuments = () => (V() ? V().list() : []);

  Object.assign(window, {
    hashVaultPIN, isVaultUnlocked, getSavedVaultPIN, lockVault, openPinModal, closePinModal, verifyEmailBeforePinChange,
    handleSaveNewPIN, handleUnlockVaultSubmit, resetVaultPinWithGoogle, selectDocPreset, switchWalletCategory,
    togglePreviewFullscreen, triggerFileSelect, openUploadDocumentModal, closeUploadDocumentModal, handleDocumentFilePick,
    saveDocumentToVault, openDocumentPreviewModal, closeDocumentPreviewModal, getLocalWalletDocuments, deleteWalletDoc, renderWalletPage,
    deleteAllWalletDocs, moveWalletDoc, moveAllWalletDocs, walletSignIn: signIn
  });
})();
