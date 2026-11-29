// Run:  cd functions && node --test test/
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const pap = require('../price-at-payment');
const { makeBookingOps } = require('../booking-ops');
const { makeWallet } = require('../wallet');
const { makeFake } = require('./fake-firestore');

const CASES = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'tests', 'price_at_payment_cases.json'), 'utf8'));
const ADMIN = { email: 'desk@flyvo.co', name: 'Desk', isSuper: false };
const KEY = 'IX435@2026-12-06T05:55';
const QUOTE = { key: KEY, adults: 1, costTotal: 12969.5, markupTotal: 500, priceTotal: 13469.5, pricePerAdult: 13469.5 };

async function setup(booking) {
  const f = makeFake();
  await f.db.collection('flight_bookings').doc('B1').set({
    userId: 'cust1', status: 'Awaiting booking', pnr: '', paxCount: 1, travelDate: '2026-12-06', airType: 'International',
    lockedFare: { source: 'tripjack', fareKey: KEY, quoteId: 'q1', farePerTraveler: 13469.5 }, history: [], ...booking });
  await f.db.collection('fare_quotes').doc('q1').set(QUOTE);
  return { ...f, ops: makeBookingOps({ admin: f.admin, db: f.db }) };
}

/* ---------- the rules shared with functions_py/price_at_payment.py ---------- */
test('shared examples: which records count as a known Price at payment', () => {
  for (const c of CASES.read) assert.equal(pap.read(c.record) !== null, c.known, c.name);
});
test('shared examples: price rise, Flyvo covered, Customer saving and Flyvo result', () => {
  for (const c of CASES.figures) assert.deepEqual(pap.figures(pap.read(c.pricePaise), c.bookedPaise), c.expect, c.name);
});

/* ---------- confirming a payment records the Price at payment in the same step ---------- */
test('confirming the payment records the Price at payment on the team-only record', async () => {
  const f = await setup();
  const r = await f.ops.confirmPayment({ bookingId: 'B1', amountPaise: 1346950, reference: 'pay_123', by: ADMIN });
  assert.equal(r.priceAtPaymentKnown, true);
  const money = f.raw('flight_bookings/B1/team/money');
  assert.deepEqual({ ...money.priceAtPayment, recordedAt: 'x' }, { costPaise: 1296950, markupPaise: 50000, customerPricePaise: 1346950, quoteId: 'q1', recordedAt: 'x' });
  const b = f.raw('flight_bookings/B1');
  assert.equal(b.paymentVerified.amountPaise, 1346950);
  assert.equal(JSON.stringify(b).includes('12969'), false);      // nothing on the customer's booking reveals TripJack's price
  assert.equal('priceAtPayment' in b, false);
});
test('a quote that does not match the booking is never recorded', async () => {
  const cases = [
    [{ lockedFare: { source: 'tripjack', fareKey: 'OTHER@2026-12-06T01:00', quoteId: 'q1' } }, 'quote is for a different flight'],
    [{ paxCount: 2 }, 'quote is for a different number of travellers'],
    [{ lockedFare: { source: 'tripjack', fareKey: KEY, quoteId: 'q1', farePerTraveler: 12000 } }, 'quote price differs from the price on the booking'],
    [{ lockedFare: { source: 'tripjack', fareKey: KEY, quoteId: 'missing' } }, 'quote not found'],
    [{ lockedFare: { source: 'manual' } }, 'no TripJack fare check quote on this booking']];
  for (const [extra, why] of cases) {
    const f = await setup(extra);
    const r = await f.ops.confirmPayment({ bookingId: 'B1', amountPaise: 1346950, reference: 'pay_123', by: ADMIN });
    assert.equal(r.priceAtPaymentKnown, false, why);
    assert.equal(f.raw('flight_bookings/B1/team/money').priceAtPaymentProblem, why);
    assert.equal('priceAtPayment' in f.raw('flight_bookings/B1/team/money'), false, why);
  }
});
test('only a Super Admin can change a confirmed payment, and the Price at payment is kept', async () => {
  const f = await setup();
  await f.ops.confirmPayment({ bookingId: 'B1', amountPaise: 1346950, reference: 'pay_123', by: ADMIN });
  await assert.rejects(f.ops.confirmPayment({ bookingId: 'B1', amountPaise: 100, reference: 'pay_x', by: ADMIN }), /already_confirmed/);
  await f.db.collection('fare_quotes').doc('q1').set({ ...QUOTE, costTotal: 1 });   // a changed quote can't rewrite the record
  await f.ops.confirmPayment({ bookingId: 'B1', amountPaise: 1346950, reference: 'pay_124', by: { ...ADMIN, isSuper: true } });
  assert.equal(f.raw('flight_bookings/B1/team/money').priceAtPayment.costPaise, 1296950);
});

/* ---------- the team books by hand ---------- */
test('markBooked works out Flyvo covered and the Customer saving on the server', async () => {
  const f = await setup();
  await f.ops.confirmPayment({ bookingId: 'B1', amountPaise: 1346950, reference: 'pay_123', by: ADMIN });
  await f.db.collection('flight_bookings').doc('B1').collection('team').doc('engine').set({ state: 'awaiting_pnr', attention: 'x' });
  const r = await f.ops.markBooked({ bookingId: 'B1', pnr: ' qx7p2l ', ticketNumber: '2282401234567', airline: 'Air India Express', flightNumber: 'IX 435', bookedFarePaise: 1350000, by: ADMIN });
  assert.equal(r.pnr, 'QX7P2L');
  const b = f.raw('flight_bookings/B1'), money = f.raw('flight_bookings/B1/team/money'), engine = f.raw('flight_bookings/B1/team/engine');
  assert.equal(b.status, 'Booked'); assert.equal(b.pnr, 'QX7P2L'); assert.equal(b.ticketingStatus, 'Issued');
  assert.equal(b.customerSavingPaise, 53050);                       // TripJack rose ₹530.50 since payment
  assert.equal(b.history.at(-1).text, 'Booked: PNR QX7P2L');        // no prices in the customer's history
  for (const k of ['bookedFare', 'bookedFarePaise', 'flyvisCovered', 'flyvisCoveredPaise', 'flyvoResultPaise', 'priceAtPayment']) assert.equal(k in b, false, k);
  assert.equal(money.bookedFarePaise, 1350000); assert.equal(money.flyvisCoveredPaise, 53050); assert.equal(money.flyvoResultPaise, -3050);
  assert.equal(engine.state, 'booked'); assert.equal(engine.attention, null);   // never stuck on "Waiting for the airline PNR"
});
test('markBooked refuses a bad PNR or fare, and a cancelled booking', async () => {
  const f = await setup();
  await assert.rejects(f.ops.markBooked({ bookingId: 'B1', pnr: 'AB', bookedFarePaise: 1350000, by: ADMIN }), /bad_pnr/);
  await assert.rejects(f.ops.markBooked({ bookingId: 'B1', pnr: 'QX7P2L', bookedFarePaise: 12.5, by: ADMIN }), /bad_fare/);
  await f.db.collection('flight_bookings').doc('B1').update({ status: 'Refunded' });
  await assert.rejects(f.ops.markBooked({ bookingId: 'B1', pnr: 'QX7P2L', bookedFarePaise: 1350000, by: ADMIN }), /cancelled/);
  assert.equal(f.raw('flight_bookings/B1').pnr, '');
});
test('markBooked without a Price at payment saves the ticket but no money figures', async () => {
  const f = await setup({ lockedFare: { source: 'manual' } });
  const r = await f.ops.markBooked({ bookingId: 'B1', pnr: 'QX7P2L', bookedFarePaise: 1350000, by: ADMIN });
  assert.equal(r.priceAtPaymentKnown, false);
  assert.equal(f.raw('flight_bookings/B1').customerSavingPaise, null);
  assert.equal('flyvisCoveredPaise' in f.raw('flight_bookings/B1/team/money'), false);
});

/* ---------- end to end with credits: what the customer can read carries no prices ---------- */
test('a price drop becomes credits, and nothing the customer reads shows the saving', async () => {
  const f = await setup();
  await f.db.collection('wallet_settings').doc('config').set({ enabled: true, maxCreditPaise: 1000000, minSavingPaise: 10000, holdDaysAfterTravel: 1, maxAdjustPaise: 500000 });
  await f.ops.confirmPayment({ bookingId: 'B1', amountPaise: 1346950, reference: 'pay_123', by: ADMIN });
  await f.ops.markBooked({ bookingId: 'B1', pnr: 'QX7P2L', bookedFarePaise: 1200000, by: ADMIN });   // TripJack dropped ₹969.50
  const merged = { ...f.raw('flight_bookings/B1'), ...f.raw('flight_bookings/B1/team/money') };      // what the trigger passes
  const w = makeWallet({ admin: f.admin, db: f.db });
  const r = await w.syncBookingCredit('B1', merged);
  assert.equal(r.action, 'credited'); assert.equal(r.amountPaise, 77500);   // 80% of ₹969.50, in whole rupees
  const credit = f.raw('wallet_credits/B1');
  const lines = [...f.docs.keys()].filter(k => k.startsWith('wallets/cust1/ledger/')).map(k => f.raw(k));
  for (const doc of [credit, ...lines]) {
    const text = JSON.stringify(doc);
    for (const leak of ['96950', '969.5', '1200000', '12000', 'savingPaise', 'bookedPaise', 'paidPaise']) assert.equal(text.includes(leak), false, `${leak} in ${text}`);
  }
});
