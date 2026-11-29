// A fare check quote must match the booking's whole party (adults, children, infants), not only its size (29 Nov 2026).
const test = require('node:test');
const assert = require('node:assert');
const { recordFromQuote, paxOf } = require('../price-at-payment');

const booking = (list, extra = {}) => ({ paxCount: list.length, passengerList: list.map(type => ({ type })),
  lockedFare: { source: 'tripjack', quoteId: 'q', fareKey: 'K', farePerTraveler: 100 }, ...extra });
const quote = (extra = {}) => ({ key: 'K', adults: 2, children: 1, infants: 1, party: 4, costTotal: 1000, markupTotal: 50, priceTotal: 1050, pricePerAdult: 100, ...extra });

test('paxOf counts each traveller by type; no type means adult', () => {
  assert.deepStrictEqual(paxOf(booking(['ADULT', 'adult', 'CHILD', 'INFANT'])), { adults: 2, children: 1, infants: 1 });
  assert.deepStrictEqual(paxOf({ paxCount: 3 }), { adults: 3, children: 0, infants: 0 });
  assert.deepStrictEqual(paxOf({ paxCount: 3, passengerList: [{ type: 'CHILD' }] }), { adults: 2, children: 1, infants: 0 });
});

test('a quote for the same party is accepted', () => {
  assert.ok(recordFromQuote(booking(['ADULT', 'ADULT', 'CHILD', 'INFANT']), quote(), 'now').record);
});

test('the same number of travellers but a different mix is refused', () => {
  const r = recordFromQuote(booking(['ADULT', 'ADULT', 'CHILD', 'INFANT']), quote({ adults: 3, children: 0 }), 'now');
  assert.match(r.reason, /different mix/);
});

test('a different number of travellers is refused', () => {
  assert.match(recordFromQuote(booking(['ADULT', 'ADULT']), quote(), 'now').reason, /different number/);
});

test('older quotes that only know adults still work for an adults-only booking', () => {
  const q = { key: 'K', adults: 2, costTotal: 1000, markupTotal: 50, priceTotal: 1050, pricePerAdult: 100 };
  assert.ok(recordFromQuote(booking(['ADULT', 'ADULT']), q, 'now').record);
  assert.match(recordFromQuote(booking(['ADULT', 'ADULT', 'CHILD']), q, 'now').reason, /different number/);
});

test("a child's or infant's price must match the booking's too", () => {
  const fam = ['ADULT', 'ADULT', 'CHILD', 'INFANT'];
  const locked = { source: 'tripjack', quoteId: 'q', fareKey: 'K', farePerTraveler: 100, farePerChild: 90, farePerInfant: 20 };
  const ok = quote({ pricePerChild: 90, pricePerInfant: 20 });
  assert.ok(recordFromQuote(booking(fam, { lockedFare: locked }), ok, 'now').record);
  assert.match(recordFromQuote(booking(fam, { lockedFare: locked }), { ...ok, pricePerChild: 95 }, 'now').reason, /child price differs/);
  assert.match(recordFromQuote(booking(fam, { lockedFare: locked }), { ...ok, pricePerInfant: 40 }, 'now').reason, /infant price differs/);
  assert.match(recordFromQuote(booking(fam, { lockedFare: locked }), { ...ok, pricePerChild: null }, 'now').reason, /no child price/);
  // bookings made before child / infant prices were saved are judged on the adult price, as before
  assert.ok(recordFromQuote(booking(fam), quote(), 'now').record);
});
