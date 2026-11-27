// Spec tests: written from the agreed rules, not from the code.  Run:  cd functions && node --test test/
// Sources: Zaid's decisions (27 Nov 2026), GLOSSARY.md, the credits money-safety rules, SECURITY-SETUP.md section 5.
// Expected numbers are worked out by hand in the comments.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { makeWallet, creditFor } = require('../wallet');
const { makeBookingOps } = require('../booking-ops');
const { makeFake } = require('./fake-firestore');

const DAY = 864e5;
const ON = { enabled: true, maxCreditPaise: 1000000, minSavingPaise: 10000, holdDaysAfterTravel: 1, maxAdjustPaise: 500000 };
const ADMIN = { email: 'desk@flyvo.co', name: 'Desk', isSuper: false };
const isoDay = ms => new Date(ms).toISOString().slice(0, 10);
const price = (cost, markup = 0) => ({ costPaise: cost * 100, markupPaise: markup * 100, customerPricePaise: (cost + markup) * 100, quoteId: 'q1' });
// a booked booking merged with its team record, as the credit rules see it
const booked = extra => ({ userId: 'cust1', status: 'Booked', pnr: 'AB12CD', travelDate: isoDay(Date.now() + 10 * DAY), airType: 'International',
  paymentVerified: { amountPaise: 1050000, reference: 'pay_1' }, priceAtPayment: price(10000, 500), bookedFarePaise: 900000, ...extra });

/* ---------------- Flyvo Credits: how much ---------------- */
test('international trips share 80% of the saving, domestic 100%', () => {
  // Price at payment ₹10,000, booked ₹9,000 → saving ₹1,000
  assert.equal(creditFor(booked(), ON).amountPaise, 80000);                         // ₹800
  assert.equal(creditFor(booked({ airType: 'Domestic' }), ON).amountPaise, 100000); // ₹1,000
});
test('credits are whole rupees, rounded down', () => {
  // saving ₹1,001.50 → 80% = ₹801.20 → ₹801
  assert.equal(creditFor(booked({ bookedFarePaise: 899850 }), ON).amountPaise, 80100);
});
test('the markup and the Smart Booking fee are never a saving', () => {
  // customer paid ₹10,500 (₹10,000 + ₹500 markup) + ₹899 fee; booked at exactly ₹10,000 → no saving
  const b = booked({ bookedFarePaise: 1000000, paymentVerified: { amountPaise: 1139900 }, smartBooking: { applies: true, feePaise: 89900 } });
  assert.equal(creditFor(b, ON).amountPaise, 0);
});
test('a saving below the ₹100 minimum earns nothing', () => {
  assert.equal(creditFor(booked({ bookedFarePaise: 990100 }), ON).amountPaise, 0);   // saving ₹99
  assert.equal(creditFor(booked({ bookedFarePaise: 990000 }), ON).amountPaise, 8000); // saving ₹100 → ₹80
});
test('no credits without a known Price at payment, a confirmed payment, a ticket, or with credits off', () => {
  assert.equal(creditFor(booked({ priceAtPayment: null }), ON).amountPaise, 0);
  assert.equal(creditFor(booked({ paymentVerified: null, amount: 10500 }), ON).amountPaise, 0);
  assert.equal(creditFor(booked({ status: 'Awaiting booking', pnr: '' }), ON).amountPaise, 0);
  assert.equal(creditFor(booked(), { ...ON, enabled: false }).amountPaise, 0);
  for (const status of ['Cancelled', 'Refunded', 'Void']) assert.equal(creditFor(booked({ status }), ON).amountPaise, 0, status);
});
test('a price rise earns no credits (Flyvo covered it)', () => {
  assert.equal(creditFor(booked({ bookedFarePaise: 1100000 }), ON).amountPaise, 0);
});

/* ---------------- Flyvo Credits: when ---------------- */
async function wallet() {
  const f = makeFake();
  await f.db.collection('wallet_settings').doc('config').set(ON);
  await f.db.collection('users').doc('cust1').set({ name: 'Asha' });
  return { f, w: makeWallet({ admin: f.admin, db: f.db }) };
}
const bal = f => f.raw('wallets/cust1') || { available: 0, pending: 0 };

test('a credit is pending until the day after the trip, then available', async () => {
  const { f, w } = await wallet();
  const past = isoDay(Date.now() - 3 * DAY);
  await f.db.collection('flight_bookings').doc('B1').set(booked({ travelDate: past }));
  await w.syncBookingCredit('B1', booked({ travelDate: past }));
  assert.deepEqual([bal(f).pending, bal(f).available], [80000, 0]);
  await w.releaseDueCredits();
  assert.deepEqual([bal(f).pending, bal(f).available], [0, 80000]);
});
test('a future trip stays pending', async () => {
  const { f, w } = await wallet();
  await f.db.collection('flight_bookings').doc('B1').set(booked());
  await w.syncBookingCredit('B1', booked());
  await w.releaseDueCredits();
  assert.deepEqual([bal(f).pending, bal(f).available], [80000, 0]);
});
test('cancelling before the credit is available takes it back; after, a person decides', async () => {
  const { f, w } = await wallet();
  await w.syncBookingCredit('B1', booked());
  await w.syncBookingCredit('B1', booked({ status: 'Cancelled' }));
  assert.deepEqual([bal(f).pending, bal(f).available], [0, 0]);

  const g = await wallet();
  const past = isoDay(Date.now() - 3 * DAY);
  await g.f.db.collection('flight_bookings').doc('B2').set(booked({ travelDate: past }));
  await g.w.syncBookingCredit('B2', booked({ travelDate: past }));
  await g.w.releaseDueCredits();
  await g.w.syncBookingCredit('B2', booked({ travelDate: past, status: 'Cancelled' }));
  assert.equal(bal(g.f).available, 80000);                       // never clawed back automatically
  assert.equal(g.f.raw('wallet_credits/B2').needsReview, true);
});
test('the same booking can never be credited twice', async () => {
  const { f, w } = await wallet();
  for (let i = 0; i < 3; i++) await w.syncBookingCredit('B1', booked());
  assert.equal(bal(f).pending, 80000);
});

/* ---------------- payment confirmation and booking by hand ---------------- */
const KEY = 'AI101@2026-12-20T09:00';
async function bookingOps(extra) {
  const f = makeFake();
  await f.db.collection('flight_bookings').doc('B1').set({ userId: 'cust1', status: 'Awaiting booking', pnr: '', paxCount: 2,
    travelDate: '2026-12-20', airType: 'International', history: [],
    lockedFare: { source: 'tripjack', fareKey: KEY, quoteId: 'q9', farePerTraveler: 10500 }, ...extra });
  // fare check quote for 2 travellers: TripJack ₹20,000 total + ₹1,000 markup = ₹21,000 shown (₹10,500 each)
  await f.db.collection('fare_quotes').doc('q9').set({ key: KEY, adults: 2, costTotal: 20000, markupTotal: 1000, priceTotal: 21000, pricePerAdult: 10500 });
  return { f, ops: makeBookingOps({ admin: f.admin, db: f.db }) };
}
test('confirming a payment records the Price at payment for the whole party, in paise', async () => {
  const { f, ops } = await bookingOps();
  await ops.confirmPayment({ bookingId: 'B1', amountPaise: 2100000, reference: 'pay_abc', by: ADMIN });
  const p = f.raw('flight_bookings/B1/team/money').priceAtPayment;
  assert.deepEqual([p.costPaise, p.markupPaise, p.customerPricePaise], [2000000, 100000, 2100000]);
});
test('booking by hand: Flyvo covers a rise, and the customer is told the saving without the markup', async () => {
  const { f, ops } = await bookingOps();
  await ops.confirmPayment({ bookingId: 'B1', amountPaise: 2100000, reference: 'pay_abc', by: ADMIN });
  // TripJack went up to ₹20,600 for the party: rise ₹600
  await ops.markBooked({ bookingId: 'B1', pnr: 'ab12cd', bookedFarePaise: 2060000, by: ADMIN });
  const b = f.raw('flight_bookings/B1'), m = f.raw('flight_bookings/B1/team/money');
  assert.equal(b.status, 'Booked');
  assert.equal(b.pnr, 'AB12CD');
  assert.equal(b.customerSavingPaise, 60000);      // Customer price today ₹21,600 − paid ₹21,000
  assert.equal(m.flyvisCoveredPaise, 60000);
  assert.equal(m.flyvoResultPaise, 40000);         // ₹21,000 received − ₹20,600 paid
  // Every number and key the customer can read. Their own payment (₹21,000 = 2100000 paise) is fine to show;
  // TripJack's price (₹20,000 / ₹20,600), the markup (₹1,000) and what Flyvo paid must not appear.
  const numbers = [], keys = [];
  (function walk(v) { if (typeof v === 'number') numbers.push(v); else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { keys.push(k); walk(x); } })(b);
  for (const secret of [2000000, 20000, 100000, 1000, 2060000, 20600]) assert.ok(!numbers.includes(secret), `customer can read ${secret}`);
  for (const k of keys) assert.ok(!/markup|cost|bookedFare|flyvoResult|flyvisCovered/i.test(k), `customer can read field ${k}`);
  for (const text of (b.history || []).map(h => h.text)) assert.ok(!/(^|[^\d,])(20,?600|20,?000|1,?000)(?![\d,])/.test(text), text);
});
test('a PNR is 5 to 8 letters or numbers', async () => {
  const { ops } = await bookingOps();
  for (const pnr of ['AB12', 'ABCDEFGHI', 'AB-12C', '']) {
    await assert.rejects(ops.markBooked({ bookingId: 'B1', pnr, bookedFarePaise: 2000000, by: ADMIN }), undefined, pnr);
  }
  await ops.markBooked({ bookingId: 'B1', pnr: 'AB12C', bookedFarePaise: 2000000, by: ADMIN });
  await ops.markBooked({ bookingId: 'B1', pnr: 'ABCD1234', bookedFarePaise: 2000000, by: ADMIN });
});
test('a cancelled booking cannot be marked as booked', async () => {
  const { f, ops } = await bookingOps({ status: 'Cancelled' });
  await assert.rejects(ops.markBooked({ bookingId: 'B1', pnr: 'AB12CD', bookedFarePaise: 2000000, by: ADMIN }));
  assert.equal(f.raw('flight_bookings/B1').status, 'Cancelled');
});
test('only a Super Admin can change a confirmed payment', async () => {
  const { ops } = await bookingOps();
  await ops.confirmPayment({ bookingId: 'B1', amountPaise: 2100000, reference: 'pay_abc', by: ADMIN });
  await assert.rejects(ops.confirmPayment({ bookingId: 'B1', amountPaise: 100, reference: 'pay_x', by: ADMIN }));
  await ops.confirmPayment({ bookingId: 'B1', amountPaise: 2100000, reference: 'pay_fix', by: { ...ADMIN, isSuper: true } });
});
