/**
 * Flyvo admin sign-in. Firebase Auth only — there are no built-in passwords, test accounts or offline fallbacks.
 *
 * Who is an admin is decided by a Firestore record: admin_users/{work email, lowercase}
 *   { name, role, status: "Active" | "Passive", modules: [...] }
 * A Super Admin adds that record on the Admin Team page (or in the Firebase console for the very first admin).
 * The security rules (firestore.rules) enforce the same check on the server, so changing this file cannot grant access.
 */

let currentAuthMode = "signin";
const SUPER_ROLES = ["super admin", "lead admin"];

function adminDb() { return (typeof db !== "undefined" && db) ? db : (typeof firebase !== "undefined" && firebase.firestore ? firebase.firestore() : null); }
function adminAuth() { return (typeof firebase !== "undefined" && firebase.auth) ? firebase.auth() : null; }

const ADMIN_ERRORS = {
  "auth/invalid-email": "That email address doesn’t look right.",
  "auth/user-disabled": "This account has been switched off. Ask a Super Admin.",
  "auth/invalid-credential": "That email and password don’t match.",
  "auth/invalid-login-credentials": "That email and password don’t match.",
  "auth/wrong-password": "That email and password don’t match.",
  "auth/user-not-found": "That email and password don’t match.",
  "auth/too-many-requests": "Too many attempts. Wait a few minutes and try again.",
  "auth/network-request-failed": "Can’t reach the sign-in service. Check your connection.",
  "auth/email-already-in-use": "This email already has an account. Sign in instead, or use Forgot password.",
  "auth/weak-password": "Use a password with at least 8 characters.",
  "auth/popup-closed-by-user": "",
  "auth/operation-not-allowed": "This sign-in method isn’t switched on in Firebase yet.",
  "auth/unauthorized-domain": "This web address isn’t allowed to sign in yet (Firebase → Authentication → Settings → Authorized domains)."
};
const adminError = (e) => (e && Object.prototype.hasOwnProperty.call(ADMIN_ERRORS, e.code)) ? ADMIN_ERRORS[e.code] : "Something went wrong. Please try again.";

function setBusy(btnId, textId, label) {
  const btn = document.getElementById(btnId), txt = document.getElementById(textId);
  if (!btn || !txt) return () => {};
  const before = txt.textContent; btn.disabled = true;
  txt.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" style="animation:spin 1s linear infinite;vertical-align:-3px;margin-right:6px"><circle cx="12" cy="12" r="10" stroke-opacity="0.25"></circle><path d="M12 2a10 10 0 0 1 10 10" stroke-linecap="round"></path></svg>${label}`;
  return () => { btn.disabled = false; txt.textContent = before; };
}

/** Looks up admin_users/{email}. Returns the record, or a reason it can't be used. */
async function checkAdminAccess(user) {
  const email = String(user.email || "").toLowerCase();
  if (!email) return { ok: false, reason: "This account has no email address, so it can’t be an admin." };
  const usesPassword = (user.providerData || []).some(p => p && p.providerId === "password");
  if (usesPassword && !user.emailVerified) return { ok: false, reason: "Please verify your email first. We’ve sent the link again — check your inbox, then sign in.", verify: true };
  const store = adminDb();
  if (!store) return { ok: false, reason: "The admin database didn’t load. Refresh the page." };
  let snap;
  try { snap = await store.collection("admin_users").doc(email).get(); }
  catch (e) { return { ok: false, reason: "We couldn’t check your access. Ask a Super Admin to confirm you’ve been added." }; }
  if (!snap.exists) return { ok: false, reason: `${email} hasn’t been added to the admin team. Ask a Super Admin to add you.` };
  const rec = snap.data() || {};
  if (rec.status !== "Active") return { ok: false, reason: "Your admin access is paused. Ask a Super Admin to reactivate it." };
  return { ok: true, ref: snap.ref, profile: { ...rec, email, uid: user.uid, name: rec.name || user.displayName || email.split("@")[0], avatar: (rec.name || email).charAt(0).toUpperCase() } };
}

async function finishAdminSignIn(user, rememberEmail) {
  const access = await checkAdminAccess(user);
  if (!access.ok) {
    if (access.verify) { try { await user.sendEmailVerification(); } catch (e) {} }
    await adminAuth().signOut().catch(() => {});
    showToast(access.reason, "error");
    return false;
  }
  access.ref.update({ lastLogin: new Date().toISOString(), uid: user.uid }).catch(() => {});
  try {
    if (rememberEmail) localStorage.setItem("flyvis_remembered_email", user.email); else localStorage.removeItem("flyvis_remembered_email");
    // Display only (name/role in the admin header). Access is checked from Firebase on every admin page.
    localStorage.setItem("fareos_current_admin", JSON.stringify(access.profile));
    localStorage.setItem("flyvis_current_admin", JSON.stringify(access.profile));
  } catch (e) {}
  showToast(`Welcome back, ${access.profile.name}.`, "success");
  const target = new URLSearchParams(location.search).get("redirect") || "";
  // Only same-site admin pages are allowed as a redirect target.
  const safe = /^admin(-[a-z0-9-]+)?(\.html)?(\?[^#]*)?$/i.test(target) ? target : "/admin";
  setTimeout(() => { location.href = safe; }, 700);
  return true;
}

async function handleAdminSignIn(event) {
  event.preventDefault();
  const email = document.getElementById("signin-email").value.trim().toLowerCase();
  const password = document.getElementById("signin-password").value;
  const remember = document.getElementById("signin-remember")?.checked;
  if (!email || !password) { showToast("Enter your work email and password.", "error"); return; }
  const auth = adminAuth();
  if (!auth) { showToast("The sign-in service didn’t load. Refresh the page.", "error"); return; }
  const done = setBusy("btn-signin", "btn-signin-text", "Checking…");
  try {
    const cred = await auth.signInWithEmailAndPassword(email, password);
    const ok = await finishAdminSignIn(cred.user, remember);
    if (!ok) done();
  } catch (e) { done(); showToast(adminError(e), "error"); }
}

async function handleAdminGoogle() {
  const auth = adminAuth();
  if (!auth) { showToast("The sign-in service didn’t load. Refresh the page.", "error"); return; }
  try {
    const provider = new firebase.auth.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });
    const res = await auth.signInWithPopup(provider);
    await finishAdminSignIn(res.user, false);
  } catch (e) { const m = adminError(e); if (m) showToast(m, "error"); }
}

/** Invited admins create their password here. Their role comes from the invite, never from this form. */
async function handleAdminSignUp(event) {
  event.preventDefault();
  const name = document.getElementById("signup-name").value.trim();
  const email = document.getElementById("signup-email").value.trim().toLowerCase();
  const password = document.getElementById("signup-password").value;
  if (!name || !email || !password) { showToast("Fill in your name, work email and a password.", "error"); return; }
  if (password.length < 8) { showToast("Use a password with at least 8 characters.", "error"); return; }
  const auth = adminAuth();
  if (!auth) { showToast("The sign-in service didn’t load. Refresh the page.", "error"); return; }
  const done = setBusy("btn-signup", "btn-signup-text", "Setting up…");
  try {
    const cred = await auth.createUserWithEmailAndPassword(email, password);
    const user = cred.user;
    await user.updateProfile({ displayName: name }).catch(() => {});
    // Only keep the account if this email was invited; otherwise remove it straight away.
    let invited = false;
    try { invited = (await adminDb().collection("admin_users").doc(email).get()).exists; } catch (e) { invited = false; }
    if (!invited) {
      await user.delete().catch(() => auth.signOut());
      done(); showToast(`${email} hasn’t been invited. Ask a Super Admin to add you first.`, "error"); return;
    }
    await user.sendEmailVerification().catch(() => {});
    await auth.signOut();
    done(); switchAuthMode("signin");
    document.getElementById("signin-email").value = email;
    showToast("Account set up. We’ve emailed you a link — verify your email, then sign in.", "success");
  } catch (e) { done(); showToast(adminError(e), "error"); }
}

async function handleForgotPassword() {
  const email = (document.getElementById("signin-email")?.value || "").trim();
  if (!email) { showToast("Type your work email above first.", "error"); return; }
  const auth = adminAuth();
  if (!auth) { showToast("The sign-in service didn’t load. Refresh the page.", "error"); return; }
  try { await auth.sendPasswordResetEmail(email); }
  catch (e) { if (e.code !== "auth/user-not-found") { showToast(adminError(e), "error"); return; } }
  showToast(`If ${email} has an account, a reset link is on its way.`, "success");
}

document.addEventListener("DOMContentLoaded", () => {
  const params = new URLSearchParams(location.search);
  const reason = params.get("reason");
  if (params.get("logout") === "true") {
    try { ["fareos_current_admin", "flyvis_current_admin", "fareos_admin_session", "flyvis_admin_session", "fareos_authorized_admins_v1"].forEach(k => localStorage.removeItem(k)); } catch (e) {}
    adminAuth()?.signOut().catch(() => {});
    showToast("You’ve been signed out.", "success");
  } else if (reason) {
    const text = { signin: "Please sign in to open that page.", denied: "That account isn’t on the admin team.", suspended: "Your admin access is paused. Ask a Super Admin.", verify: "Please verify your email, then sign in.", offline: "The sign-in service didn’t load. Check your connection and refresh." }[reason];
    if (text) showToast(text, reason === "signin" ? "success" : "error");
  }
  try { const rem = localStorage.getItem("flyvis_remembered_email"); if (rem && !params.get("logout")) document.getElementById("signin-email").value = rem; } catch (e) {}
  try { localStorage.removeItem("fareos_authorized_admins_v1"); } catch (e) {}
});

function togglePasswordVisibility(inputId, btn) {
  const input = document.getElementById(inputId);
  if (!input) return;
  const show = input.type === "password";
  input.type = show ? "text" : "password";
  btn.innerHTML = show
    ? `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"></path><line x1="1" y1="1" x2="23" y2="23"></line></svg>`
    : `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>`;
  btn.setAttribute("title", show ? "Hide password" : "Show password");
}

function switchAuthMode(mode) {
  currentAuthMode = mode;
  const signin = document.getElementById("signin-form"), signup = document.getElementById("signup-form");
  const tag = document.getElementById("hero-tag"), heading = document.getElementById("hero-heading"), desc = document.getElementById("hero-desc");
  const up = mode === "signup";
  if (signin) signin.style.display = up ? "none" : "block";
  if (signup) signup.style.display = up ? "block" : "none";
  if (tag) tag.innerHTML = up ? "<span>&mdash;</span> SET UP YOUR ACCOUNT" : "<span>&mdash;</span> WELCOME BACK";
  if (heading) heading.innerHTML = up ? "Set up your<br/>admin account" : "Sign in to your<br/>admin dashboard";
  if (desc) desc.innerText = up ? "For team members a Super Admin has already invited. Use the work email they added." : "Enter your credentials to access the Flyvo admin console.";
}

let toastTimeout = null;
function showToast(message, type = "success") {
  const toast = document.getElementById("auth-toast"), msgEl = document.getElementById("toast-message"), iconEl = document.getElementById("toast-icon");
  if (!toast || !msgEl) return;
  clearTimeout(toastTimeout);
  msgEl.textContent = message;
  toast.className = `auth-toast show ${type}`;
  if (iconEl) iconEl.innerHTML = type === "success"
    ? `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`
    : `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`;
  toastTimeout = setTimeout(() => toast.classList.remove("show"), type === "error" ? 6000 : 3500);
}

const spinStyle = document.createElement("style");
spinStyle.textContent = "@keyframes spin{from{transform:rotate(0)}to{transform:rotate(360deg)}}";
document.head.appendChild(spinStyle);

window.SUPER_ROLES = SUPER_ROLES;
