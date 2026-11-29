// Run:  cd functions && node --test test/
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { makeWallet, creditFor, validateSettingsInput, applyDelta, toPaise } = require('../wallet');
const { makeFake } = require('./fake-firestore');

const ON = { enabled: true, maxCreditPaise: 1000000, minSavingPaise: 10000, holdDaysAfterTravel: 1, maxAdjustPaise: 500000 };
const future = d => new Date(Date.now() + d * 864e5).toISOString().slice(0, 10);
// A booked booking merged with its team/money record, as the credit trigger sees it (wallet-functions.js).
// bookedFare is given in rupees for readability; the record stores whole paise.
const price = (costRupees, markupRupees = 0) => ({ costPaise: costRupees * 100, markupPaise: markupRupees * 100, customerPricePaise: (costRupees + markupRupees) * 100, quoteId: 'q1' });
function booking(extra = {}) {
  const { bookedFare = 20000, ...rest } = extra;
  return { userId: 'cust1', status: 'Booked', pnr: 'AB12CD', travelDate: future(10), airType: 'International', paymentVerified: { amountPaise: 2500000 },
    priceAtPayment: price(25000), bookedFarePaise: Math.round(bookedFare * 100), ...rest };
}
async function setup(settings = ON) {
  const f = makeFake();
  if (settings) await f.db.collection('wallet_settings').doc('config').set(settings);
  await f.db.collection('users').doc('cust1').set({ name: 'Asha' });
  return { ...f, w: makeWallet({ admin: f.admin, db: f.db }) };
}
const wallet = (f, uid = 'cust1') => f.raw(`wallets/${uid}`) || { available: 0, pending: 0 };
const ledger = (f, uid = 'cust1') => [...f.docs.keys()].filter(k => k.startsWith(`wallets/${uid}/ledger/`)).map(k => f.raw(k));
const sumLedger = (f, uid) => ledger(f, uid).reduce((a, l) => ({ available: a.available + l.deltaAvailable, pending: a.pending + l.deltaPending }), { available: 0, pending: 0 });

/* ---------- pure rules ---------- */
test('credit = share of the verified saving, in whole rupees', () => {
  const c = creditFor(booking(), ON);
  assert.equal(c.reason, 'ok');
  assert.equal(c.savingPaise, 500000);           // ₹25,000 Price at payment − ₹20,000 booked
  assert.equal(c.amountPaise, 400000);           // international: 80% = ₹4,000
  assert.equal(c.sharePercent, 80);
});
test('share comes from the refund policy: 100% domestic, 80% international (or unknown)', () => {
  assert.equal(creditFor(booking({ airType: 'Domestic' }), ON).amountPaise, 500000);
  assert.equal(creditFor(booking({ airType: 'Domestic' }), ON).sharePercent, 100);
  assert.equal(creditFor(booking({ airType: undefined }), ON).amountPaise, 400000);    // unknown: the smaller share
  assert.equal(creditFor(booking(), { ...ON, sharePercent: 100 }).amountPaise, 400000); // an old admin setting is ignored
});
test('the saving is the Price at payment − booked: never the Markup or the Smart Booking fee', () => {
  // paid ₹26,399 = TripJack ₹25,000 + ₹500 markup + ₹899 Smart Booking fee; booked at ₹24,300 → real drop ₹700 → 80% = ₹560
  const b = booking({ paymentVerified: { amountPaise: 2639900 }, priceAtPayment: price(25000, 500), bookedFare: 24300, smartBooking: { applies: true, feePaise: 89900 } });
  const c = creditFor(b, ON);
  assert.equal(c.savingPaise, 70000); assert.equal(c.amountPaise, 56000);
  // booked at exactly the Price at payment: the ₹500 markup is not a saving
  assert.equal(creditFor({ ...b, bookedFarePaise: 2500000 }, ON).reason, 'no_saving');
  // price rose: Flyvo covered it, no credit
  assert.equal(creditFor({ ...b, bookedFarePaise: 2530000 }, ON).reason, 'no_saving');
});
test('Price at payment unknown: no automatic credit, and never a fallback to the amount paid', () => {
  for (const bad of [undefined, null, {}, { costPaise: 0, markupPaise: 0, customerPricePaise: 0 }, { costPaise: 25000.5, markupPaise: 0, customerPricePaise: 25000.5 }]) {
    assert.equal(creditFor(booking({ priceAtPayment: bad }), ON).reason, 'price_at_payment_unknown');
  }
  // a booked fare in rupees only (no bookedFarePaise from the server) is not used either
  const { bookedFarePaise, ...noPaise } = booking();
  assert.equal(creditFor({ ...noPaise, bookedFare: 20000 }, ON).reason, 'booked_fare_missing');
});
test('never pays when the browser-reported amount is all we have', () => {
  const b = booking({ paymentVerified: undefined, amount: 999999 });
  assert.equal(creditFor(b, ON).amountPaise, 0);
  assert.equal(creditFor(b, ON).reason, 'payment_not_verified');
});
test('no credit when credits are off, not booked, cancelled, no saving, or no account', () => {
  assert.equal(creditFor(booking(), null).reason, 'credits_off');
  assert.equal(creditFor(booking(), { ...ON, enabled: false }).reason, 'credits_off');
  assert.equal(creditFor(booking({ status: 'Awaiting booking' }), ON).reason, 'not_booked');
  assert.equal(creditFor(booking({ pnr: '' }), ON).reason, 'not_booked');
  assert.equal(creditFor(booking({ status: 'Cancelled' }), ON).reason, 'cancelled');
  assert.equal(creditFor(booking({ bookedFare: 25000 }), ON).reason, 'no_saving');
  assert.equal(creditFor(booking({ bookedFare: 26000 }), ON).reason, 'no_saving');   // Flyvis covered a rise
  assert.equal(creditFor(booking({ bookedFare: 24950 }), ON).reason, 'saving_below_minimum');
  assert.equal(creditFor(booking({ userId: null }), ON).reason, 'no_customer_account');
});
test('caps: settings cap and the hard ceiling', () => {
  assert.equal(creditFor(booking({ bookedFare: 1000 }), { ...ON, maxCreditPaise: 100000 }).amountPaise, 100000);
  assert.equal(creditFor(booking({ bookedFare: 1000, priceAtPayment: price(900000) }), { ...ON, maxCreditPaise: 99999999 }).amountPaise, 5000000);
});
test('bad settings are treated as off', () => {
  assert.equal(creditFor(booking(), { ...ON, maxCreditPaise: '300000' }).reason, 'credits_off');
  assert.equal(creditFor(booking(), { ...ON, enabled: 'true' }).reason, 'credits_off');
  assert.equal(creditFor(booking(), { ...ON, maxCreditPaise: 0 }).reason, 'credits_off');
});
test('settings validation rejects nonsense', () => {
  assert.equal(validateSettingsInput({ ...ON }).ok, true);
  assert.equal(validateSettingsInput({ ...ON, maxCreditPaise: 500.5 }).ok, false);
  assert.equal(validateSettingsInput({ ...ON, maxCreditPaise: -1 }).ok, false);
  assert.equal(validateSettingsInput({ ...ON, enabled: 'yes' }).ok, false);
  assert.equal(validateSettingsInput({ ...ON, maxCreditPaise: 0 }).ok, false);
  assert.equal(validateSettingsInput({ ...ON, enabled: false, maxCreditPaise: 0 }).ok, true);
  assert.equal('sharePercent' in validateSettingsInput({ ...ON, sharePercent: 50 }).value, false);   // not a setting any more
  assert.equal(validateSettingsInput({ ...ON, maxAdjustPaise: 99999999 }).ok, false);
});
test('balances can never go negative or fractional', () => {
  assert.throws(() => applyDelta({ available: 100, pending: 0 }, -200, 0), /insufficient_available/);
  assert.throws(() => applyDelta({ available: 0, pending: 0 }, 0, -1), /insufficient_pending/);
  assert.throws(() => applyDelta({ available: 0, pending: 0 }, 0.5, 0), /delta_not_integer/);
  assert.throws(() => applyDelta({ available: -5, pending: 0 }, 1, 0), /wallet_corrupt/);
  assert.equal(toPaise('₹1,234.50'), 123450);
  assert.equal(toPaise('abc'), null);
});

/* ---------- with the database ---------- */
test('issues a pending credit once, even if the trigger runs three times', async () => {
  const f = await setup();
  const b = booking();
  for (let i = 0; i < 3; i++) await f.w.syncBookingCredit('B1', b);
  assert.deepEqual([wallet(f).available, wallet(f).pending], [0, 400000]);
  assert.equal(ledger(f).length, 1);
  assert.equal(f.raw('wallet_credits/B1').status, 'pending');
});
test('a corrected fare adjusts the pending credit by the difference only', async () => {
  const f = await setup();
  await f.w.syncBookingCredit('B1', booking());
  await f.w.syncBookingCredit('B1', booking({ bookedFare: 22000 }));      // saving now ₹3,000 → 80% = ₹2,400
  assert.equal(wallet(f).pending, 240000);
  assert.deepEqual(sumLedger(f, 'cust1'), { available: 0, pending: 240000 });
});
test('cancelling reverses a pending credit; nothing left behind', async () => {
  const f = await setup();
  await f.w.syncBookingCredit('B1', booking());
  await f.w.syncBookingCredit('B1', booking({ status: 'Cancelled' }));
  assert.deepEqual([wallet(f).available, wallet(f).pending], [0, 0]);
  assert.equal(f.raw('wallet_credits/B1').status, 'reversed');
  await f.w.syncBookingCredit('B1', booking({ status: 'Cancelled' }));    // again: no double reversal
  assert.equal(ledger(f).length, 2);
});
test('credit stays with the original customer even if userId is edited later', async () => {
  const f = await setup();
  await f.w.syncBookingCredit('B1', booking());
  await f.w.syncBookingCredit('B1', booking({ userId: 'someoneElse', status: 'Cancelled' }));
  assert.equal(wallet(f, 'someoneElse').pending, 0);
  assert.equal(wallet(f).pending, 0);
  assert.equal(f.raw('wallets/someoneElse'), undefined);
});
test('release only after the trip, and only once', async () => {
  const f = await setup();
  await f.w.syncBookingCredit('B1', booking());
  await f.db.collection('flight_bookings').doc('B1').set(booking());
  assert.deepEqual(await f.w.releaseDueCredits(), { released: 0, skipped: 0 }); // trip not done yet
  await f.db.collection('wallet_credits').doc('B1').update({ availableAt: Date.now() - 1000 });
  assert.equal((await f.w.releaseDueCredits()).released, 1);
  assert.equal((await f.w.releaseDueCredits()).released, 0);
  assert.deepEqual([wallet(f).available, wallet(f).pending], [400000, 0]);
  assert.deepEqual(sumLedger(f, 'cust1'), { available: 400000, pending: 0 });
});
test('release skips a booking that was cancelled in the meantime', async () => {
  const f = await setup();
  await f.w.syncBookingCredit('B1', booking());
  await f.db.collection('flight_bookings').doc('B1').set(booking({ status: 'Cancelled' }));
  await f.db.collection('wallet_credits').doc('B1').update({ availableAt: Date.now() - 1000 });
  assert.equal((await f.w.releaseDueCredits()).released, 0);
  assert.equal(wallet(f).available, 0);
});
test('cancellation after release is flagged for a person, never clawed back automatically', async () => {
  const f = await setup();
  await f.w.syncBookingCredit('B1', booking());
  await f.db.collection('flight_bookings').doc('B1').set(booking());
  await f.db.collection('wallet_credits').doc('B1').update({ availableAt: Date.now() - 1000 });
  await f.w.releaseDueCredits();
  await f.w.syncBookingCredit('B1', booking({ status: 'Cancelled' }));
  assert.equal(wallet(f).available, 400000);
  assert.equal(f.raw('wallet_credits/B1').needsReview, true);
});
test('adjustments: limits, reasons, no negatives, and a retried request pays once', async () => {
  const f = await setup();
  const base = { uid: 'cust1', reason: 'Goodwill for delay', byEmail: 'boss@flyvis.com' };
  await assert.rejects(f.w.adjust({ ...base, amountPaise: 600000, opId: 'op_aaaaaaaaaaaa1' }), /over_limit/);
  await assert.rejects(f.w.adjust({ ...base, amountPaise: 10050, opId: 'op_aaaaaaaaaaaa2' }), /whole_rupees/);
  await assert.rejects(f.w.adjust({ ...base, reason: 'x', amountPaise: 10000, opId: 'op_aaaaaaaaaaaa3' }), /reason_required/);
  await assert.rejects(f.w.adjust({ ...base, amountPaise: -10000, opId: 'op_aaaaaaaaaaaa4' }), /insufficient_available/);
  await assert.rejects(f.w.adjust({ ...base, uid: 'ghost', amountPaise: 10000, opId: 'op_aaaaaaaaaaaa5' }), /customer_not_found/);
  await assert.rejects(f.w.adjust({ ...base, amountPaise: 10000, opId: 'short' }), /bad_request_id/);
  const r1 = await f.w.adjust({ ...base, amountPaise: 50000, opId: 'op_bbbbbbbbbbbb1' });
  const r2 = await f.w.adjust({ ...base, amountPaise: 50000, opId: 'op_bbbbbbbbbbbb1' });
  assert.equal(r1.availableAfter, 50000);
  assert.equal(r2.duplicate, true);
  assert.equal(wallet(f).available, 50000);
  assert.equal(ledger(f).length, 1);
});
test('reconcile finds a tampered balance', async () => {
  const f = await setup();
  await f.w.syncBookingCredit('B1', booking());
  assert.equal((await f.w.reconcile()).problems.length, 0);
  await f.db.collection('wallets').doc('cust1').update({ available: 999900 });
  const r = await f.w.reconcile();
  assert.equal(r.problems.length, 1);
  assert.equal(r.problems[0].uid, 'cust1');
});
test('a failed transaction writes nothing at all', async () => {
  const f = await setup();
  await f.db.collection('wallets').doc('cust1').set({ available: -1, pending: 0 }); // corrupt on purpose
  await assert.rejects(f.w.syncBookingCredit('B1', booking()), /wallet_corrupt/);
  assert.equal(f.raw('wallet_credits/B1'), undefined);
  assert.equal(ledger(f).length, 0);
});
