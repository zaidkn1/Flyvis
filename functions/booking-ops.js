/**
 * Server-side changes to a flight booking that involve money (27 Nov 2026). Wired up as callable functions in
 * wallet-functions.js; browsers can't make these changes themselves (firestore.rules).
 *
 * A booking is three documents:
 *   flight_bookings/{id}             customer-safe (customers read their own): status, pnr, customerSavingPaise, history ...
 *   flight_bookings/{id}/team/money  team only: priceAtPayment, bookedFarePaise, priceRisePaise, flyvisCoveredPaise,
 *                                    flyvoResultPaise (functions_py/booking_runner.py writes the same fields)
 *   flight_bookings/{id}/team/engine team only: the booking engine's working record
 * Nothing on the customer-safe document may reveal the Markup or TripJack's price (GLOSSARY.md).
 */
'use strict';
const pap = require('./price-at-payment');

const PNR = /^[A-Z0-9]{5,8}$/;
const clean = (v, max) => String(v == null ? '' : v).trim().slice(0, max);

function makeBookingOps({ admin, db }) {
  const FV = admin.firestore.FieldValue;
  const refs = id => {
    const booking = db.collection('flight_bookings').doc(id);
    return { booking, money: booking.collection('team').doc('money'), engine: booking.collection('team').doc('engine') };
  };

  /** An admin confirms what arrived at the payment gateway. The Price at payment is recorded in the same step,
   *  once, from the fare check's quote (so there is no window where the booking is paid but its price unknown). */
  async function confirmPayment({ bookingId, amountPaise, reference, by }) {
    const r = refs(bookingId);
    return db.runTransaction(async tx => {
      const b = await tx.get(r.booking);
      if (!b.exists) throw new Error('not_found');
      const booking = b.data();
      const prev = booking.paymentVerified;
      if (prev && prev.amountPaise && !by.isSuper) throw new Error('already_confirmed');
      const m = await tx.get(r.money);
      const money = m.exists ? m.data() : {};
      let recorded = pap.read(money.priceAtPayment), problem = null;
      if (!recorded) {
        const quoteId = booking.lockedFare && booking.lockedFare.quoteId;
        const q = quoteId ? await tx.get(db.collection('fare_quotes').doc(String(quoteId))) : null;
        const res = pap.recordFromQuote(booking, q && q.exists ? q.data() : null, new Date().toISOString());
        if (res.record) tx.set(r.money, { ...money, priceAtPayment: res.record, priceAtPaymentProblem: null });
        else { problem = res.reason; tx.set(r.money, { ...money, priceAtPaymentProblem: problem }); }
        recorded = res.record ? pap.read(res.record) : null;
      }
      tx.update(r.booking, {
        paymentVerified: { amountPaise, reference, by: by.email, at: FV.serverTimestamp() },
        history: FV.arrayUnion({ at: new Date().toISOString(), by: by.email, text: `Payment confirmed: ₹${amountPaise / 100} (ref ${reference})${prev && prev.amountPaise ? `, was ₹${prev.amountPaise / 100}` : ''}` })
      });
      return { ok: true, amountPaise, priceAtPaymentKnown: !!recorded, priceAtPaymentProblem: problem };
    });
  }

  /** The team booked the ticket by hand: same fields the booking engine writes when TripJack issues the PNR. */
  async function markBooked({ bookingId, pnr, ticketNumber, airline, flightNumber, bookedFarePaise, by }) {
    const p = clean(pnr, 10).toUpperCase();
    if (!PNR.test(p)) throw new Error('bad_pnr');
    if (!Number.isSafeInteger(bookedFarePaise) || bookedFarePaise < 100 || bookedFarePaise > 100000000) throw new Error('bad_fare');
    const r = refs(bookingId);
    return db.runTransaction(async tx => {
      const b = await tx.get(r.booking);
      if (!b.exists) throw new Error('not_found');
      const booking = b.data();
      if (/cancel|void|refund/i.test(`${booking.status || ''} ${booking.ticketingStatus || ''}`)) throw new Error('cancelled');
      const m = await tx.get(r.money);
      const money = m.exists ? m.data() : {};
      const e = await tx.get(r.engine);
      const engine = e.exists ? e.data() : {};
      const price = pap.read(money.priceAtPayment);
      const f = price ? pap.figures(price, bookedFarePaise) : null;
      const wasBooked = /^booked$/i.test(String(booking.status || '')) && !!booking.pnr;
      const nowIso = new Date().toISOString();
      const pub = {
        status: 'Booked', ticketingStatus: 'Issued', pnr: p, ticketNumber: clean(ticketNumber, 60),
        airline: clean(airline, 60), flightNumber: clean(flightNumber, 30),
        bookedAt: booking.bookedAt || nowIso, bookedBy: booking.bookedBy || by.email, statusDetail: 'Ticket booked by Flyvo.',
        customerSavingPaise: f ? f.customerSavingPaise : null,
        // customer-safe history line: no prices
        history: FV.arrayUnion({ at: nowIso, by: by.email, text: `${wasBooked ? 'Ticket details updated' : 'Booked'}: PNR ${p}` })
      };
      const teamMoney = { ...money, bookedFarePaise };
      if (f) { teamMoney.priceRisePaise = f.priceRisePaise; teamMoney.flyvisCoveredPaise = f.flyvisCoveredPaise; teamMoney.flyvoResultPaise = f.flyvoResultPaise; }
      tx.update(r.booking, pub);
      tx.set(r.money, teamMoney);
      // The engine stops for good: a booking the team booked never shows "Waiting for the airline PNR" again.
      tx.set(r.engine, { ...engine, state: 'booked', attention: null, nextCheckAt: null, bookedBy: by.email, updatedAt: Date.now() / 1000 });
      return { ok: true, wasBooked, pnr: p, priceAtPaymentKnown: !!price, ...(f || {}) };
    });
  }

  return { confirmPayment, markBooked };
}

module.exports = { makeBookingOps };
