/**
 * Cloud Functions for Flyvis Credits. Region matches the Firestore database (asia-south1).
 * Deploy:  firebase deploy --only functions   (needs the Blaze plan)
 */
'use strict';
const admin = require('firebase-admin');
const { onDocumentWritten } = require('firebase-functions/v2/firestore');
const { onSchedule } = require('firebase-functions/v2/scheduler');
const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { makeWallet, validateSettingsInput, toPaise } = require('./wallet');
const { makeBookingOps } = require('./booking-ops');

if (!admin.apps.length) admin.initializeApp();
const db = admin.firestore();
const wallet = makeWallet({ admin, db });
const bookingOps = makeBookingOps({ admin, db });
const REGION = 'asia-south1';
const SUPER = ['super admin', 'lead admin'];

/** Who is calling? Must be signed in with a verified email that has an Active admin record. */
async function requireAdmin(request, needSuper) {
  const t = request.auth && request.auth.token;
  if (!t) throw new HttpsError('unauthenticated', 'Sign in first.');
  const email = String(t.email || '').toLowerCase();
  if (!email || t.email_verified !== true) throw new HttpsError('permission-denied', 'A verified email is required.');
  const snap = await db.collection('admin_users').doc(email).get();
  const rec = snap.exists ? snap.data() : null;
  if (!rec || rec.status !== 'Active') throw new HttpsError('permission-denied', 'Not an active admin.');
  const isSuper = SUPER.includes(String(rec.role || '').toLowerCase()) || rec.isOwner === true;
  if (needSuper && !isSuper) throw new HttpsError('permission-denied', 'Only a Super Admin can do this.');
  return { email, name: rec.name || email, isSuper };
}
function audit(by, action, target, details) {
  return db.collection('audit_log').add({ action, target, details: details || {}, byEmail: by.email, byName: by.name, page: 'server', at: admin.firestore.FieldValue.serverTimestamp() }).catch(e => console.error('audit failed', e.message));
}
const plain = e => e && e.message ? e.message : String(e);

/* 1) Every booking change keeps its credit correct (issue, correct, reverse). */
exports.walletOnBookingWrite = onDocumentWritten({ document: 'flight_bookings/{bookingId}', region: REGION, retry: true }, async event => {
  const after = event.data && event.data.after && event.data.after.exists ? event.data.after.data() : null;
  const before = event.data && event.data.before && event.data.before.exists ? event.data.before.data() : null;
  const base = after || (before ? { ...before, status: 'Cancelled' } : null); // a deleted booking counts as cancelled
  try {
    // The Price at payment and the booked fare are on the team-only record (booking-ops.js); credits need both.
    const m = base ? await db.collection('flight_bookings').doc(event.params.bookingId).collection('team').doc('money').get() : null;
    const booking = base && m && m.exists ? { ...base, ...m.data() } : base;
    const r = await wallet.syncBookingCredit(event.params.bookingId, booking);
    if (r.action !== 'none' && r.action !== 'unchanged') console.log('credit', event.params.bookingId, r);
  } catch (e) { console.error('credit sync failed', event.params.bookingId, plain(e)); throw e; } // retry
});

/* 2) Release credits after the trip. Runs every 6 hours. */
exports.walletReleaseDue = onSchedule({ schedule: 'every 6 hours', region: REGION, timeZone: 'Asia/Kolkata' }, async () => {
  const r = await wallet.releaseDueCredits();
  console.log('release', r);
});

/* 3) An admin confirms the payment really arrived (from the payment gateway dashboard). Credits use this amount only. */
exports.walletVerifyPayment = onCall({ region: REGION }, async request => {
  const by = await requireAdmin(request, false);
  const { bookingId, amountRupees, reference } = request.data || {};
  if (typeof bookingId !== 'string' || !/^[A-Za-z0-9_-]{3,80}$/.test(bookingId)) throw new HttpsError('invalid-argument', 'Booking not recognised.');
  const amountPaise = toPaise(amountRupees);
  if (!amountPaise || amountPaise < 100 || amountPaise > 100000000) throw new HttpsError('invalid-argument', 'Enter the amount received, in rupees.');
  const ref = String(reference || '').trim();
  if (ref.length < 4 || ref.length > 80) throw new HttpsError('invalid-argument', 'Enter the payment reference from the gateway.');
  let result;
  try { result = await bookingOps.confirmPayment({ bookingId, amountPaise, reference: ref, by }); }
  catch (e) {
    const m = { not_found: ['not-found', 'Booking not found.'], already_confirmed: ['permission-denied', 'Payment is already confirmed. Only a Super Admin can change it.'] }[plain(e)];
    if (m) throw new HttpsError(m[0], m[1]);
    throw e;
  }
  await audit(by, 'payment.verify', bookingId, { amount: String(amountPaise / 100), reference: ref, priceAtPayment: result.priceAtPaymentKnown ? 'recorded' : `unknown (${result.priceAtPaymentProblem || 'not recorded'})` });
  return result;
});

/* 3b) The team booked the ticket by hand: the server saves the PNR and works out Flyvo covered and the Customer saving
   from the Price at payment (booking-ops.js). Browsers can't write these fields (firestore.rules). */
exports.markBooked = onCall({ region: REGION }, async request => {
  const by = await requireAdmin(request, false);
  const d = request.data || {};
  if (typeof d.bookingId !== 'string' || !/^[A-Za-z0-9_-]{3,80}$/.test(d.bookingId)) throw new HttpsError('invalid-argument', 'Booking not recognised.');
  const bookedFarePaise = toPaise(d.bookedFareRupees);
  try {
    const r = await bookingOps.markBooked({ bookingId: d.bookingId, pnr: d.pnr, ticketNumber: d.ticketNumber, airline: d.airline,
      flightNumber: d.flightNumber, bookedFarePaise, by });
    await audit(by, r.wasBooked ? 'booking.ticket_update' : 'booking.booked', d.bookingId, { pnr: r.pnr, fare: String(bookedFarePaise / 100), covered: String((r.flyvisCoveredPaise || 0) / 100) });
    return r;
  } catch (e) {
    const m = { bad_pnr: ['invalid-argument', 'Enter the PNR from the airline (5–8 letters and numbers).'], bad_fare: ['invalid-argument', 'Enter what we paid the airline, in rupees.'],
      not_found: ['not-found', 'Booking not found.'], cancelled: ['failed-precondition', 'This booking is cancelled.'] }[plain(e)];
    if (m) throw new HttpsError(m[0], m[1]);
    throw e;
  }
});

/* 4) Super Admin: credit settings. */
exports.walletSaveSettings = onCall({ region: REGION }, async request => {
  const by = await requireAdmin(request, true);
  const v = validateSettingsInput(request.data);
  if (!v.ok) throw new HttpsError('invalid-argument', v.error);
  const value = { ...v.value, updatedBy: by.email, updatedAt: admin.firestore.FieldValue.serverTimestamp() };
  const batch = db.batch();
  batch.set(wallet.settingsRef(), value);
  batch.set(db.collection('wallet_settings_history').doc(), { ...value });
  await batch.commit();
  await audit(by, 'credits.settings', 'config', { enabled: String(v.value.enabled), share: "100% domestic / 80% international (refund policy)", max: `₹${v.value.maxCreditPaise / 100}` });
  return { ok: true };
});

/* 5) Super Admin: manual adjustment (goodwill credit or correction). */
exports.walletAdjust = onCall({ region: REGION }, async request => {
  const by = await requireAdmin(request, true);
  const d = request.data || {};
  try {
    const r = await wallet.adjust({ uid: d.uid, amountPaise: d.amountPaise, reason: d.reason, opId: d.opId, byEmail: by.email });
    if (!r.duplicate) await audit(by, 'credits.adjust', d.uid, { amount: `₹${d.amountPaise / 100}`, about: String(d.reason || '').slice(0, 120) });
    return r;
  } catch (e) {
    const msg = { amount_over_limit: 'That is over the adjustment limit in credit settings.', insufficient_available: 'The customer doesn’t have enough available credits for that.', reason_required: 'Write a reason (at least 8 characters).', customer_not_found: 'Customer not found.', amount_must_be_whole_rupees: 'Use whole rupees.', amount_must_be_whole_paise_and_not_zero: 'Enter an amount.' }[plain(e)];
    throw new HttpsError('failed-precondition', msg || 'The adjustment was not made.');
  }
});

/* 6) Super Admin: check every balance against its ledger. */
exports.walletReconcile = onCall({ region: REGION }, async request => {
  const by = await requireAdmin(request, true);
  const r = await wallet.reconcile();
  await audit(by, 'credits.reconcile', 'wallets', { checked: String(r.checked), problems: String(r.problems.length) });
  return r;
});
