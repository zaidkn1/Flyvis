/**
 * Flyvis Credits — server-side only.
 *
 * What it does
 *   When the team books a customer's ticket for LESS than the customer paid, a share of that saving
 *   becomes Flyvis Credits (1 credit = ₹1), usable only on Flyvis. Credits are "pending" until the trip
 *   date has passed, then "available". Cancelling the booking reverses a pending credit.
 *
 * Money safety rules (do not relax these)
 *   1. All amounts are whole PAISE (integers). Never floats.
 *   2. Only this server code changes balances. Firestore rules forbid any browser write to wallets,
 *      ledgers, credits or wallet operations.
 *   3. Every change is a transaction that writes the new balance AND an immutable ledger entry
 *      with the before/after values. A balance can never go below zero; the transaction aborts instead.
 *   4. One credit per booking (document id = booking id), so retries and duplicate triggers can't pay twice.
 *   5. Credits use the payment amount an ADMIN confirmed (paymentVerified), never the amount the
 *      customer's browser reported.
 *   6. Nothing is issued until a Super Admin switches credits on and sets the share. Hard caps apply.
 *   7. Manual adjustments: Super Admin only, reason required, capped, idempotent, audited.
 *   9. (25 Nov 2026, Zaid) The customer's share is fixed by the refund policy, not an admin setting: 100% of the saving
 *      on domestic flights, 80% on international ones (airType "Domestic" = domestic; anything else = international,
 *      the smaller share). The Smart Booking fee is never part of the saving: a booking that carries a Smart Booking
 *      record must have the TripJack cost at payment, otherwise it waits for review instead of using the amount paid.
 *   8. (8 Nov 2026, markup) The saving is TripJack's price when the customer paid (costAtPaymentPaise, written by the
 *      booking engine from the fare check's quote) minus what we booked at. Flyvo's markup is never a saving. A booking
 *      with a TripJack fare but no recorded cost gets no automatic credit (needs review) rather than a guess.
 */
'use strict';

const HARD_MAX_SHARE = 100;                 // percent
const POLICY_SHARE_PERCENT = Object.freeze({ domestic: 100, international: 80 });   // refund policy 2.1 (Zaid, 24 Nov 2026)
const isDomesticBooking = b => String((b && b.airType) || '').trim().toLowerCase() === 'domestic';
const sharePercentFor = b => (isDomesticBooking(b) ? POLICY_SHARE_PERCENT.domestic : POLICY_SHARE_PERCENT.international);
const HARD_MAX_CREDIT_PAISE = 5000000;      // ₹50,000 per booking, absolute ceiling regardless of settings
const HARD_MAX_ADJUST_PAISE = 2500000;      // ₹25,000 per manual adjustment, absolute ceiling
const DAY = 864e5;

/* ---------------- pure helpers (unit-tested) ---------------- */
const isInt = n => Number.isSafeInteger(n);
function toPaise(rupees) {
  if (rupees === null || rupees === undefined || rupees === '') return null;
  const cleaned = typeof rupees === 'number' ? null : String(rupees).replace(/[^\d.]/g, '');
  if (cleaned !== null && (!cleaned || (cleaned.match(/\./g) || []).length > 1)) return null;
  const n = typeof rupees === 'number' ? rupees : Number(cleaned);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n * 100);
}
function cleanSettings(raw) {
  const s = raw || {};
  const maxCredit = isInt(s.maxCreditPaise) ? s.maxCreditPaise : NaN;
  return {
    enabled: s.enabled === true && maxCredit > 0,
    maxCreditPaise: Math.min(maxCredit > 0 ? maxCredit : 0, HARD_MAX_CREDIT_PAISE),
    minSavingPaise: isInt(s.minSavingPaise) && s.minSavingPaise >= 0 ? s.minSavingPaise : 10000, // ₹100 default
    holdDaysAfterTravel: isInt(s.holdDaysAfterTravel) && s.holdDaysAfterTravel >= 0 && s.holdDaysAfterTravel <= 60 ? s.holdDaysAfterTravel : 1,
    maxAdjustPaise: Math.min(isInt(s.maxAdjustPaise) && s.maxAdjustPaise > 0 ? s.maxAdjustPaise : 500000, HARD_MAX_ADJUST_PAISE) // ₹5,000 default
  };
}
/** Validates a settings write coming from the admin page. Returns { ok, value | error }. */
function validateSettingsInput(input) {
  const v = input || {};
  const out = {};
  if (typeof v.enabled !== 'boolean') return { ok: false, error: 'enabled must be true or false' };
  out.enabled = v.enabled;
  for (const [k, lo, hi] of [['maxCreditPaise', 0, HARD_MAX_CREDIT_PAISE], ['minSavingPaise', 0, HARD_MAX_CREDIT_PAISE], ['holdDaysAfterTravel', 0, 60], ['maxAdjustPaise', 0, HARD_MAX_ADJUST_PAISE]]) {
    if (!isInt(v[k]) || v[k] < lo || v[k] > hi) return { ok: false, error: `${k} must be a whole number between ${lo} and ${hi}` };
    out[k] = v[k];
  }
  if (out.enabled && out.maxCreditPaise === 0) return { ok: false, error: 'To switch credits on, set a maximum credit above ₹0' };
  return { ok: true, value: out };
}
function travelTime(b) {
  const d = String(b.travelDate || '');
  const t = /^\d{4}-\d{2}-\d{2}$/.test(d) ? Date.parse(d + 'T23:59:59+05:30') : Date.parse(d);
  return Number.isFinite(t) ? t : null;
}
const isCancelled = b => /cancel|void|refund/i.test(`${b && b.status || ''} ${b && b.ticketingStatus || ''}`);
/**
 * Decides the credit a booking should carry right now.
 * Returns { amountPaise, reason, paidPaise, bookedPaise, savingPaise, availableAt } (+ costAtPaymentPaise when known).
 */
function creditFor(booking, settingsRaw) {
  const s = cleanSettings(settingsRaw);
  const none = reason => ({ amountPaise: 0, reason });
  if (!booking) return none('booking_missing');
  if (isCancelled(booking)) return none('cancelled');
  if (!s.enabled) return none('credits_off');
  if (!booking.userId || typeof booking.userId !== 'string') return none('no_customer_account');
  if (!/^(booked|issued|ticketed)$/i.test(String(booking.status || '')) || !booking.pnr) return none('not_booked');
  const pv = booking.paymentVerified || {};
  const paidPaise = isInt(pv.amountPaise) && pv.amountPaise > 0 ? pv.amountPaise : null;
  if (!paidPaise) return none('payment_not_verified');
  const bookedPaise = isInt(booking.bookedFarePaise) && booking.bookedFarePaise > 0 ? booking.bookedFarePaise : toPaise(booking.bookedFare);
  if (!bookedPaise) return none('booked_fare_missing');
  const cost = booking.costAtPaymentPaise;
  const tripjackFare = !!(booking.lockedFare && booking.lockedFare.source === 'tripjack' && booking.lockedFare.quoteId);
  if (!(isInt(cost) && cost > 0) && tripjackFare) return { ...none('cost_at_payment_missing'), paidPaise, bookedPaise };
  // The amount paid includes any Smart Booking fee, so it can never stand in for the fare (25 Nov 2026).
  if (!(isInt(cost) && cost > 0) && booking.smartBooking) return { ...none('cost_at_payment_missing'), paidPaise, bookedPaise };
  // Older bookings (before markup) have no recorded cost: the customer's payment was the fare.
  const basePaise = isInt(cost) && cost > 0 ? cost : paidPaise;
  const savingPaise = basePaise - bookedPaise;
  if (savingPaise <= 0) return { ...none('no_saving'), paidPaise, bookedPaise, savingPaise };
  if (savingPaise < s.minSavingPaise) return { ...none('saving_below_minimum'), paidPaise, bookedPaise, savingPaise };
  const t = travelTime(booking);
  if (t === null) return none('travel_date_missing');
  const sharePercent = sharePercentFor(booking);
  let amountPaise = Math.floor(savingPaise * sharePercent / 100);
  amountPaise = Math.min(amountPaise, s.maxCreditPaise, HARD_MAX_CREDIT_PAISE);
  amountPaise = Math.floor(amountPaise / 100) * 100; // whole rupees only
  if (amountPaise <= 0) return { ...none('rounds_to_zero'), paidPaise, bookedPaise, savingPaise };
  return { amountPaise, reason: 'ok', paidPaise, bookedPaise, savingPaise, sharePercent, availableAt: t + s.holdDaysAfterTravel * DAY, ...(basePaise !== paidPaise ? { costAtPaymentPaise: basePaise } : {}) };
}
/** Applies deltas to a wallet, refusing anything that would make a bucket negative or non-integer. */
function applyDelta(wallet, dAvailable, dPending) {
  const w = { available: 0, pending: 0, lifetimeEarned: 0, lifetimeSpent: 0, ...(wallet || {}) };
  for (const k of ['available', 'pending', 'lifetimeEarned', 'lifetimeSpent']) if (!isInt(w[k]) || w[k] < 0) throw new Error(`wallet_corrupt_${k}`);
  if (!isInt(dAvailable) || !isInt(dPending)) throw new Error('delta_not_integer');
  const next = { ...w, available: w.available + dAvailable, pending: w.pending + dPending };
  if (next.available < 0) throw new Error('insufficient_available');
  if (next.pending < 0) throw new Error('insufficient_pending');
  return next;
}

/* ---------------- Firestore operations ---------------- */
function makeWallet({ admin, db }) {
  const FV = admin.firestore.FieldValue;
  const walletRef = uid => db.collection('wallets').doc(uid);
  const creditRef = bookingId => db.collection('wallet_credits').doc(bookingId);
  const settingsRef = () => db.collection('wallet_settings').doc('config');

  /** Writes the new wallet state and one ledger line inside a transaction. */
  function post(tx, uid, wallet, dAvail, dPend, entry) {
    const next = applyDelta(wallet, dAvail, dPend);
    // Lifetime earned = credits issued minus credits reversed, plus manual adjustments. Releases don't change it.
    const earned = ['credit', 'credit_correction', 'reversal'].includes(entry.type) ? dAvail + dPend : entry.type === 'adjustment' ? dAvail : 0;
    next.lifetimeEarned = Math.max(0, (next.lifetimeEarned || 0) + earned);
    next.updatedAt = FV.serverTimestamp();
    next.version = ((wallet && wallet.version) || 0) + 1;
    tx.set(walletRef(uid), next);
    const line = walletRef(uid).collection('ledger').doc();
    tx.set(line, {
      type: entry.type, deltaAvailable: dAvail, deltaPending: dPend,
      availableAfter: next.available, pendingAfter: next.pending,
      bookingId: entry.bookingId || null, reason: entry.reason || '', by: entry.by || 'system',
      opId: entry.opId || null, at: FV.serverTimestamp()
    });
    return next;
  }

  /** Called on every booking change. Idempotent: running it twice gives the same result. */
  async function syncBookingCredit(bookingId, booking) {
    const settingsSnap = await settingsRef().get();
    const want = creditFor(booking, settingsSnap.exists ? settingsSnap.data() : null);
    return db.runTransaction(async tx => {
      const cSnap = await tx.get(creditRef(bookingId));
      const credit = cSnap.exists ? cSnap.data() : null;
      // The credit always stays with the customer it was first issued to.
      const uid = credit ? credit.uid : (booking && booking.userId);
      if (!uid) return { action: 'none', reason: want.reason };
      const wSnap = await tx.get(walletRef(uid));
      const wallet = wSnap.exists ? wSnap.data() : null;
      const now = Date.now();

      if (!credit) {
        if (!want.amountPaise) return { action: 'none', reason: want.reason };
        post(tx, uid, wallet, 0, want.amountPaise, { type: 'credit', bookingId, reason: `Saving shared: ₹${want.savingPaise / 100} saving, ${want.sharePercent}%` });   // no prices: customers can read their own ledger
        tx.set(creditRef(bookingId), { uid, bookingId, amountPaise: want.amountPaise, status: 'pending', paidPaise: want.paidPaise, bookedPaise: want.bookedPaise, savingPaise: want.savingPaise, sharePercent: want.sharePercent, availableAt: want.availableAt, createdAt: now, updatedAt: now });
        return { action: 'credited', amountPaise: want.amountPaise };
      }
      if (credit.status === 'pending') {
        if (!want.amountPaise) {
          post(tx, uid, wallet, 0, -credit.amountPaise, { type: 'reversal', bookingId, reason: `Credit reversed (${want.reason})` });
          tx.update(creditRef(bookingId), { status: 'reversed', reversedReason: want.reason, amountPaise: 0, previousAmountPaise: credit.amountPaise, updatedAt: now });
          return { action: 'reversed', amountPaise: credit.amountPaise };
        }
        const delta = want.amountPaise - credit.amountPaise;
        if (delta !== 0) {
          post(tx, uid, wallet, 0, delta, { type: 'credit_correction', bookingId, reason: `Credit recalculated: ₹${want.savingPaise / 100} saving, ${want.sharePercent}%` });   // no prices (customer-readable)
          tx.update(creditRef(bookingId), { amountPaise: want.amountPaise, paidPaise: want.paidPaise, bookedPaise: want.bookedPaise, savingPaise: want.savingPaise, availableAt: want.availableAt, updatedAt: now });
          return { action: 'corrected', deltaPaise: delta };
        }
        if (credit.availableAt !== want.availableAt) tx.update(creditRef(bookingId), { availableAt: want.availableAt, updatedAt: now });
        return { action: 'unchanged' };
      }
      if (credit.status === 'available' && !want.amountPaise && want.reason === 'cancelled') {
        // Already spendable: never claw back automatically. Flag it for a person to decide.
        if (!credit.needsReview) tx.update(creditRef(bookingId), { needsReview: true, reviewReason: 'Booking cancelled after the credit became available', updatedAt: now });
        return { action: 'flagged_for_review' };
      }
      return { action: 'unchanged' };
    });
  }

  /** Moves pending credits to available once the trip (plus the hold days) has passed. */
  async function releaseDueCredits(limit = 300) {
    const now = Date.now();
    // Needs the composite index in firestore.indexes.json (status + availableAt).
    const due = await db.collection('wallet_credits').where('status', '==', 'pending').where('availableAt', '<=', now).limit(limit).get();
    let released = 0, skipped = 0;
    for (const doc of due.docs) {
      if (doc.data().status !== 'pending') continue;
      try {
        const r = await db.runTransaction(async tx => {
          const cSnap = await tx.get(doc.ref); const c = cSnap.data();
          if (!c || c.status !== 'pending' || c.availableAt > Date.now()) return false;
          const bSnap = await tx.get(db.collection('flight_bookings').doc(c.bookingId));
          if (!bSnap.exists || isCancelled(bSnap.data())) return false; // the booking trigger will reverse it
          const wSnap = await tx.get(walletRef(c.uid));
          post(tx, c.uid, wSnap.exists ? wSnap.data() : null, c.amountPaise, -c.amountPaise, { type: 'release', bookingId: c.bookingId, reason: 'Trip completed: credit is now available' });
          tx.update(doc.ref, { status: 'available', releasedAt: Date.now(), updatedAt: Date.now() });
          return true;
        });
        r ? released++ : skipped++;
      } catch (e) { skipped++; console.error('release failed', doc.id, e.message); }
    }
    return { released, skipped };
  }

  /** Super Admin manual adjustment. opId makes a retried request safe. */
  async function adjust({ uid, amountPaise, reason, opId, byEmail }) {
    const settingsSnap = await settingsRef().get();
    const s = cleanSettings(settingsSnap.exists ? settingsSnap.data() : null);
    if (typeof uid !== 'string' || !uid || uid.includes('/')) throw new Error('bad_customer');
    if (!isInt(amountPaise) || amountPaise === 0) throw new Error('amount_must_be_whole_paise_and_not_zero');
    if (amountPaise % 100 !== 0) throw new Error('amount_must_be_whole_rupees');
    if (Math.abs(amountPaise) > s.maxAdjustPaise) throw new Error('amount_over_limit');
    if (typeof reason !== 'string' || reason.trim().length < 8) throw new Error('reason_required');
    if (typeof opId !== 'string' || !/^[A-Za-z0-9_-]{12,64}$/.test(opId)) throw new Error('bad_request_id');
    const userSnap = await db.collection('users').doc(uid).get();
    if (!userSnap.exists) throw new Error('customer_not_found');
    const opRef = db.collection('wallet_ops').doc(opId);
    return db.runTransaction(async tx => {
      const op = await tx.get(opRef);
      if (op.exists) return { duplicate: true, ...op.data().result };
      const wSnap = await tx.get(walletRef(uid));
      const next = post(tx, uid, wSnap.exists ? wSnap.data() : null, amountPaise, 0, { type: 'adjustment', reason: reason.trim().slice(0, 300), by: byEmail, opId });
      const result = { availableAfter: next.available };
      tx.set(opRef, { kind: 'adjustment', uid, amountPaise, reason: reason.trim().slice(0, 300), by: byEmail, at: FV.serverTimestamp(), result });
      return result;
    });
  }

  /** Rebuilds balances from the ledger and reports any wallet that doesn't match. */
  async function reconcile(uids) {
    const list = uids && uids.length ? uids : (await db.collection('wallets').limit(1000).get()).docs.map(d => d.id);
    const problems = [];
    for (const uid of list) {
      const [w, lines] = await Promise.all([walletRef(uid).get(), walletRef(uid).collection('ledger').get()]);
      const sum = lines.docs.reduce((a, d) => { const x = d.data(); return { available: a.available + (x.deltaAvailable || 0), pending: a.pending + (x.deltaPending || 0) }; }, { available: 0, pending: 0 });
      const cur = w.exists ? w.data() : { available: 0, pending: 0 };
      if (cur.available !== sum.available || cur.pending !== sum.pending) problems.push({ uid, wallet: { available: cur.available, pending: cur.pending }, ledger: sum });
    }
    return { checked: list.length, problems };
  }

  return { syncBookingCredit, releaseDueCredits, adjust, reconcile, settingsRef };
}

module.exports = { makeWallet, creditFor, sharePercentFor, POLICY_SHARE_PERCENT, cleanSettings, validateSettingsInput, applyDelta, toPaise, HARD_MAX_CREDIT_PAISE, HARD_MAX_ADJUST_PAISE };
