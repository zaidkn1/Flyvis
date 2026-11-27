"""Spec tests: written from the agreed rules, not from the code.

Sources for each rule (quoted in the test names):
  - Zaid's decisions, 27 Nov 2026 (price-rise cap, unknown Price at payment, what customers may see)
  - GLOSSARY.md (Price at payment, Price rise, Flyvo covered, Customer saving)
  - booking engine safety notes (engine off by default, 20 approvals, book-by days, placeholder names, passports,
    no repeated book call, PNR only when TripJack says the order succeeded, paused bookings)
Expected numbers are worked out by hand in the comments.
"""
import copy, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.dirname(HERE))
import booking_engine as be
import booking_runner as br
import price_at_payment as pp
from test_booking_engine import FakeTJ, booking, flights_with, pap, runner, ts

ON = {"enabled": True}                 # engine on; everything else at its defaults
TRIPJACK_NOW = 12969.50                # the fake TripJack price for the customer's flight (sample reply)


# ---------------------------------------------------------------- the price-rise cap
def test_cap_is_3000_rupees_or_15_percent_whichever_is_smaller():
    # ₹10,000 at payment: 15% = ₹1,500 < ₹3,000, so the limit is ₹1,500
    p = pp.read(pap(10000, 0))
    assert pp.cap_reason(p, 11500) is None           # rise ₹1,500: allowed
    assert pp.cap_reason(p, 11501) is not None       # rise ₹1,501: team
    # ₹50,000 at payment: 15% = ₹7,500 > ₹3,000, so the limit is ₹3,000
    p = pp.read(pap(50000, 0))
    assert pp.cap_reason(p, 53000) is None
    assert pp.cap_reason(p, 53001) is not None
    # exactly ₹20,000: both limits are ₹3,000
    p = pp.read(pap(20000, 0))
    assert pp.cap_reason(p, 23000) is None and pp.cap_reason(p, 23001) is not None


def test_a_price_drop_is_never_blocked_by_the_cap():
    assert pp.cap_reason(pp.read(pap(10000, 500)), 5000) is None


def test_engine_hands_a_rise_over_the_cap_to_the_team_and_does_not_book():
    # paid when TripJack was ₹11,000 → limit min(3000, 1650) = ₹1,650; TripJack now ₹12,969.50 → rise ₹1,969.50 > limit
    tj = FakeTJ()
    docs = {"b1": booking(priceAtPayment=pap(11000))}
    r, _ = runner(docs, {**ON, "engineBookedCount": 20}, ts("2026-10-10"), tj)
    r.run()
    assert tj.books == 0
    assert docs["b1"]["engine"]["state"] == "needs_attention"


def test_engine_books_a_rise_inside_the_cap():
    # paid when TripJack was ₹12,000 → limit min(3000, 1800) = ₹1,800; rise ₹969.50 → allowed
    tj = FakeTJ()
    docs = {"b1": booking(priceAtPayment=pap(12000))}
    r, _ = runner(docs, {**ON, "engineBookedCount": 20}, ts("2026-10-10"), tj)
    r.run()
    assert tj.books == 1


# ---------------------------------------------------------------- unknown Price at payment
def test_unknown_price_at_payment_is_never_booked_automatically():
    tj = FakeTJ()
    docs = {"b1": booking(priceAtPayment=None)}
    r, _ = runner(docs, {**ON, "engineBookedCount": 20}, ts("2026-10-10"), tj)
    r.run()
    assert tj.books == 0 and docs["b1"]["engine"]["state"] == "needs_attention"


# ---------------------------------------------------------------- what booking means in money (GLOSSARY.md)
def test_booked_figures_follow_the_glossary():
    # paid: TripJack ₹12,669.50 + ₹500 markup = Customer price ₹13,169.50; booked at ₹12,969.50
    f = pp.figures(pp.read(pap(12669.5, 500)), 1296950)
    assert f["priceRisePaise"] == 30000          # Price rise ₹300
    assert f["flyvisCoveredPaise"] == 30000      # Flyvo covered ₹300
    assert f["customerSavingPaise"] == 30000     # Customer price today ₹13,469.50 − paid ₹13,169.50 = ₹300
    assert f["flyvoResultPaise"] == 20000        # ₹13,169.50 received − ₹12,969.50 paid to the airline = ₹200


def test_a_price_drop_is_not_a_customer_saving_or_flyvo_cover():
    f = pp.figures(pp.read(pap(13000, 500)), 1200000)      # dropped ₹1,000
    assert f["priceRisePaise"] == -100000
    assert f["flyvisCoveredPaise"] == 0 and f["customerSavingPaise"] == 0
    assert f["flyvoResultPaise"] == 150000                  # ₹13,500 − ₹12,000


def test_customers_never_see_the_markup_or_tripjack_price_on_their_booking():
    # booked by the engine at ₹12,969.50 after paying at ₹12,669.50 + ₹500 markup
    b = booking(priceAtPayment=pap(12669.5, 500), engine={"state": "awaiting_pnr", "tripjackBookingId": "TJ1",
                                                          "bookedTotal": TRIPJACK_NOW, "bookedAtTs": ts("2026-10-10"), "nextCheckAt": 0})
    docs = {"b1": b}
    r, _ = runner(docs, ON, ts("2026-10-10"), FakeTJ())
    r.run()
    public, _, _ = br.split_fields(docs["b1"])
    text = repr(public)
    for secret in ("12669", "1266950", "12969", "1296950", "markup", "50000", "costPaise"):
        assert secret not in text, secret
    assert public["status"] == "Booked" and public["customerSavingPaise"] == 30000


# ---------------------------------------------------------------- engine safety rules
def test_engine_is_off_until_switched_on():
    tj = FakeTJ()
    r, _ = runner({"b1": booking()}, {}, ts("2026-10-10"), tj)
    r.run()
    assert tj.searches == 0 and tj.books == 0


def test_a_booking_whose_payment_is_not_confirmed_is_never_touched():
    tj = FakeTJ()
    for pv in (None, False, True, {"amountPaise": 0}, {"reference": "pay_1"}):
        docs = {"b1": booking(paymentVerified=pv, engine={})}
        r, _ = runner(docs, {**ON, "engineBookedCount": 20}, ts("2026-10-10"), tj)
        r.run()
    assert tj.searches == 0 and tj.books == 0


def test_the_first_20_engine_bookings_wait_for_an_admin():
    tj = FakeTJ()
    docs = {"b1": booking()}
    r, _ = runner(docs, {**ON, "engineBookedCount": 19}, ts("2026-10-10"), tj)
    r.run()
    assert tj.books == 0 and docs["b1"]["engine"]["state"] == "awaiting_approval"
    tj2 = FakeTJ()
    docs2 = {"b1": booking()}
    r2, _ = runner(docs2, {**ON, "engineBookedCount": 20}, ts("2026-10-10"), tj2)
    r2.run()
    assert tj2.books == 1


def test_latest_booking_day_is_14_days_before_departure_international_and_7_domestic():
    flights = flights_with(lambda p: 9)                 # plenty of seats: no warning signs
    # flight 6 Dec 2026. International: on 22 Nov (14 days out) the engine must book, even in the waiting mode.
    assert be.decide(booking(), flights, ts("2026-11-22"), mode="rule").action == "book"
    # Domestic: 29 Nov (7 days out) must book.
    dom = booking(airType="Domestic")
    assert be.decide(dom, flights, ts("2026-11-29"), mode="rule").action == "book"


def test_placeholder_traveller_names_are_never_booked():
    for name in ("Traveler 1", "On File"):
        tj = FakeTJ()
        b = booking()
        b["passengerList"] = [{**b["passengerList"][0], "firstName": name, "lastName": name}]
        docs = {"b1": b}
        r, _ = runner(docs, {**ON, "engineBookedCount": 20}, ts("2026-10-10"), tj)
        r.run()
        assert tj.books == 0, name


def test_an_international_trip_without_passport_details_is_never_booked():
    tj = FakeTJ()
    b = booking()
    b["passengerList"] = [{k: v for k, v in b["passengerList"][0].items() if k not in ("passportNumber", "passportExpiry")}]
    docs = {"b1": b}
    r, _ = runner(docs, {**ON, "engineBookedCount": 20}, ts("2026-10-10"), tj)
    r.run()
    assert tj.books == 0


def test_a_failed_book_call_is_never_repeated():
    tj = FakeTJ(book_error="timeout")
    docs = {"b1": booking()}
    r, clock = runner(docs, {**ON, "engineBookedCount": 20}, ts("2026-10-10"), tj)
    r.run()
    clock["t"] += 86400
    r.run()
    r.run()
    assert tj.books == 1


def test_a_pnr_only_counts_once_tripjack_says_the_order_succeeded():
    class NotYet(FakeTJ):
        def booking_details(self, key, booking_id, base_url=None):
            reply = copy.deepcopy(super().booking_details(key, booking_id, base_url))
            reply["order"]["status"] = "PENDING"
            return reply
    b = booking(engine={"state": "awaiting_pnr", "tripjackBookingId": "TJ1", "bookedTotal": TRIPJACK_NOW,
                        "bookedAtTs": ts("2026-10-10"), "nextCheckAt": 0})
    docs = {"b1": b}
    r, _ = runner(docs, ON, ts("2026-10-10"), NotYet())
    r.run()
    assert docs["b1"]["status"] != "Booked" and not docs["b1"].get("pnr")


def test_a_paused_booking_is_not_searched_or_booked():
    tj = FakeTJ()
    docs = {"b1": booking(engine={"paused": True})}
    r, _ = runner(docs, {**ON, "engineBookedCount": 20}, ts("2026-10-10"), tj)
    r.run()
    assert tj.searches == 0 and tj.books == 0


def test_stop_loss_far_out_books_once_the_rise_uses_up_the_markup():
    flights = flights_with(lambda p: 9)
    far = ts("2026-10-01")                                # 66 days before 6 Dec: weekly watching
    # TripJack now ₹12,969.50. Paid at ₹12,469.50 + ₹500 markup → rise ₹500 = markup → book
    assert be.decide(booking(priceAtPayment=pap(12469.5, 500)), flights, far).action == "book"
    # paid at ₹12,969.50 + ₹500 → no rise → keep watching
    assert be.decide(booking(priceAtPayment=pap(12969.5, 500)), flights, far).action == "wait"
