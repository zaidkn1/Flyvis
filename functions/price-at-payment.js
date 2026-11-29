/**
 * Price at payment (words as in GLOSSARY.md), server side only. Node twin of functions_py/price_at_payment.py:
 * both are held to the same answers by tests/price_at_payment_cases.json.
 *
 * The record lives in the team-only document flight_bookings/{id}/team/money (admins and the server read it; customers
 * never can, because their booking would otherwise show the Markup and TripJack's price):
 *   priceAtPayment = { costPaise, markupPaise, customerPricePaise, quoteId, recordedAt }
 * It is written once, by walletVerifyPayment, from the fare check's quote (fare_quotes/{quoteId}, functions_py/fare_api.py)
 * after checking the quote is for this booking's flight, travellers and price (Zaid, 27 Nov 2026).
 */
'use strict';

const isWhole = n => Number.isSafeInteger(n);
const paise = rupees => (typeof rupees === 'number' && Number.isFinite(rupees) ? Math.round(rupees * 100) : null);

/** The booking's Price at payment, or null when it is unknown (missing, or not whole positive paise). */
function read(record) {
  const r = record && typeof record === 'object' ? record : null;
  if (!r) return null;
  const { costPaise, markupPaise, customerPricePaise } = r;
  if (!isWhole(costPaise) || !isWhole(markupPaise) || !isWhole(customerPricePaise)) return null;
  if (costPaise <= 0 || markupPaise < 0 || customerPricePaise <= 0) return null;
  return { costPaise, markupPaise, customerPricePaise };
}

/** What booking at bookedPaise means, in whole paise (same keys as the Python twin). */
function figures(pap, bookedPaise) {
  const rise = bookedPaise - pap.costPaise;
  return { priceRisePaise: rise, flyvisCoveredPaise: Math.max(0, rise), customerSavingPaise: Math.max(0, rise),
    flyvoResultPaise: pap.customerPricePaise - bookedPaise };
}

/** Travellers on a booking, the same way as functions_py/booking_engine.party_size. */
function partySize(b) {
  const n = parseInt((b && b.paxCount) || 0, 10) || 0;
  return Math.max(1, n || ((b && Array.isArray(b.passengerList) && b.passengerList.length) || 1));
}

/** Adults, children and infants on a booking, the same way as functions_py/booking_engine.pax_of. */
function paxOf(b) {
  const counts = { ADULT: 0, CHILD: 0, INFANT: 0 };
  for (const p of (b && Array.isArray(b.passengerList) ? b.passengerList : [])) {
    const t = String((p && p.type) || 'ADULT').trim().toUpperCase();
    counts[Object.prototype.hasOwnProperty.call(counts, t) ? t : 'ADULT'] += 1;
  }
  counts.ADULT += Math.max(0, partySize(b) - (counts.ADULT + counts.CHILD + counts.INFANT));
  return { adults: counts.ADULT, children: counts.CHILD, infants: counts.INFANT };
}

/**
 * The Price at payment record for a booking from its fare check quote, or the reason it can't be trusted.
 * Returns { record } or { reason }.
 */
function recordFromQuote(booking, quote, nowIso) {
  const locked = (booking && booking.lockedFare) || {};
  const quoteId = locked.quoteId;
  if (locked.source !== 'tripjack' || !quoteId) return { reason: 'no TripJack fare check quote on this booking' };
  if (!quote) return { reason: 'quote not found' };
  if (quote.key !== locked.fareKey) return { reason: 'quote is for a different flight' };
  // quote.party = every traveller; older quotes (adults only) have just quote.adults
  if ((parseInt(quote.party, 10) || parseInt(quote.adults, 10) || 0) !== partySize(booking)) return { reason: 'quote is for a different number of travellers' };
  if (quote.party != null) {
    const p = paxOf(booking);
    if ((parseInt(quote.adults, 10) || 0) !== p.adults || (parseInt(quote.children, 10) || 0) !== p.children
        || (parseInt(quote.infants, 10) || 0) !== p.infants) {
      return { reason: 'quote is for a different mix of adults, children and infants' };
    }
  }
  if (typeof locked.farePerTraveler === 'number' && Math.abs((Number(quote.pricePerAdult) || 0) - locked.farePerTraveler) > 1) {
    return { reason: 'quote price differs from the price on the booking' };
  }
  // children and infants have their own fares: the booking's must match the quote's too
  const p = paxOf(booking);
  for (const [n, onBooking, inQuote, who] of [[p.children, locked.farePerChild, quote.pricePerChild, 'child'],
                                              [p.infants, locked.farePerInfant, quote.pricePerInfant, 'infant']]) {
    if (!n || typeof onBooking !== 'number') continue;
    if (inQuote == null || !Number.isFinite(Number(inQuote))) return { reason: `quote has no ${who} price` };
    if (Math.abs(Number(inQuote) - onBooking) > 1) return { reason: `quote ${who} price differs from the price on the booking` };
  }
  const record = { costPaise: paise(quote.costTotal), markupPaise: paise(quote.markupTotal || 0), customerPricePaise: paise(quote.priceTotal) };
  if (!read(record)) return { reason: 'quote amounts are not usable' };
  return { record: { ...record, quoteId, recordedAt: nowIso } };
}

module.exports = { read, figures, partySize, paxOf, recordFromQuote, paise };
