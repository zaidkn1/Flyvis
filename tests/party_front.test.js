// Front-end party rules (29 Nov 2026): the picker rules, the party the page prices, and the per-type checkout total.
// Run: node tests/party_front.test.js   (pulls the real functions out of js/flight_wizard.js and runs them with stubs)
const fs = require('fs');
const vm = require('vm');
const assert = require('assert');
const src = fs.readFileSync(require('path').join(__dirname, '..', 'js', 'flight_wizard.js'), 'utf8');

function grab(startMarker, endMarker) {
  const a = src.indexOf(startMarker);
  assert(a >= 0, 'missing ' + startMarker);
  const b = src.indexOf(endMarker, a);
  assert(b > a, 'missing ' + endMarker);
  return src.slice(a, b);
}

const ctx = { Math, Number, console };
vm.createContext(ctx);
vm.runInContext(grab('function fvFitParty', 'function stepPassenger'), ctx);
const fit = (p, changed) => ctx.fvFitParty({ ...p }, changed);

// picker rules
assert.deepStrictEqual(fit({ adults: 1, children: 0, infants: 2 }, 'infants'), { adults: 1, children: 0, infants: 1 });   // an infant needs an adult
assert.deepStrictEqual(fit({ adults: 5, children: 5, infants: 0 }, 'children'), { adults: 5, children: 4, infants: 0 });  // 9 seats at most
assert.deepStrictEqual(fit({ adults: 9, children: 3, infants: 0 }, 'adults'), { adults: 9, children: 0, infants: 0 });    // more adults squeezes children out
assert.deepStrictEqual(fit({ adults: 2, children: 1, infants: 3 }, 'adults'), { adults: 2, children: 1, infants: 2 });
assert.deepStrictEqual(fit({ adults: 0, children: 0, infants: 0 }, 'adults'), { adults: 1, children: 0, infants: 0 });
assert.deepStrictEqual(fit({ adults: 12, children: 0, infants: 0 }, 'adults'), { adults: 9, children: 0, infants: 0 });

// the party the page uses: the cards once they exist, else the picker
const pax = grab('window.FlyvisPax = {', 'function flyvoCheckoutTotals').replace(/\n\/\*[\s\S]*$/, '');
const state = { FlyvisOtaState: { modalTravelers: [] }, FlyvisCustomUIState: { passengers: { adults: 2, children: 1, infants: 0 } }, window: {} };
vm.createContext(state);
vm.runInContext(pax, state);
assert.deepStrictEqual({ ...state.window.FlyvisPax.current() }, { adults: 2, children: 1, infants: 0 });                   // no cards yet: the picker
state.FlyvisOtaState.modalTravelers = [{ ptype: 'ADULT' }, { ptype: 'CHILD' }, { ptype: 'INFANT' }, {}];
assert.deepStrictEqual({ ...state.window.FlyvisPax.current() }, { adults: 2, children: 1, infants: 1 });                    // cards win; no type = adult

// checkout total: adults x adult unit + children x child unit + infants x infant unit
const totals = grab('function flyvoCheckoutTotals', 'window.flyvoSmartBookingFee');
const t = {
  window: { FlyvisPax: { current: () => ({ adults: 5, children: 3, infants: 2 }) } },
  FlyvisOtaState: { selectedFlightForBooking: { adjustedPrice: 45585.5, selectedFare: { priceChild: 45585.5, priceInfant: 4233.5 } },
                    modalTravelers: new Array(10).fill({}), route: { travelers: 10 }, rawFlights: [], selectedAncillaries: [] },
  computeFlightFintechPrice: base => ({ grossPrice: base }),
  evaluatePriceLockEligibility: () => ({}), flyvoSmartBookingFee: () => ({ amount: 0 }),
  flyvoRound2: v => Math.round(Number(v) * 100) / 100, Math, Number,
};
vm.createContext(t);
vm.runInContext(totals.replace('function flyvoCheckoutTotals', 'var run = function'), t);
const out = t.run();
assert.strictEqual(out.fareTotal, 373151);                                   // the same total TripJack's review gave for this party
assert.strictEqual(out.unit, 45585.5); assert.strictEqual(out.unitInfant, 4233.5);
// a child price that wasn't sent falls back to the adult fare
t.FlyvisOtaState.selectedFlightForBooking.selectedFare = {};
t.window.FlyvisPax.current = () => ({ adults: 1, children: 1, infants: 0 });
t.FlyvisOtaState.modalTravelers = [{}, {}];
assert.strictEqual(t.run().fareTotal, 91171);
console.log('party_front: all checks pass');
