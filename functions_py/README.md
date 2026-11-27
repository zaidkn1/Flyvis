# Flyvis fare service (`functions_py`)

Python Cloud Functions (region `asia-south1`, codebase `fares`): `fareSearch` (fares for the website) and `bookingEngine` (step 5: books paid bookings).

- Results page: `GET …/fareSearch?from=COK&to=DXB&date=2026-12-10` → every economy flight (cheapest fare per flight) with baggage, seats left and TripJack's notes.
- Date row, when a customer taps a date: add `&mode=price` → cheapest fare only.
- Review screen, when a customer opens a flight: `&mode=review&key=IX435@2026-12-06T05:55&fare=0&fareName=…&kg=15&price=12970` → TripJack re-checks that exact fare (`/fms/v1/review`) and returns the latest price, baggage and the airline's rules in plain words (`status: ok`, with `priceChanged`), or `status: gone` with up to 3 closest flights. A review is reused for 10 minutes (`fare_reviews`); if the saved price ID no longer works, one fresh search is made first. Reviews are counted in `tripjack_usage/{day}.reviews`.
- Saved fares (`fare_cache` in Firestore) are reused for 6 h on the results page and 24 h for a date-row tap, so one TripJack search serves every customer on that route and date. If two customers search at once, only one search is made.
- Every TripJack search is counted in `tripjack_usage/{day}`; new searches are limited to 20 per visitor per hour.
- `_priceId`, `_bookingId`, TripJack's own fees and internal notes (e.g. "ticket voiding is not permitted") never leave the server.

## Booking engine (`bookingEngine`, every 15 minutes)
- Off until a super admin switches it on: admin → Fare watch → Booking engine (stored in `system_settings/booking_engine`).
- Handles `flight_bookings` with status "Awaiting booking", `paymentVerified` with a positive `amountPaise` (written only by the `walletVerifyPayment` Cloud Function when an admin confirms the payment), and a TripJack `lockedFare` (the exact flight + fare the customer confirmed). Anything else stays with the team ("manual").
- Rules (`booking_engine.py`): book by 14 days before departure at the latest; paid within 14 days → book at once; book at once on a warning sign (a fare class with ≤ 4 seats or fewer than the party + 2, seats falling, only 1–2 fare classes left, the flight missing from a search). Checks: every 3 days when more than 30 days out, daily from 30 days, twice a day when seats are low. One TripJack search per route + date + party is shared by all its bookings (also with the website's saved fares).
- "When to book": `book_now` (default, because the buy-or-wait model was trained on US routes and isn't validated for Flyvo's routes) or `rule` (simple untested waiting rule). The rule's advice is recorded on every booking either way, to judge it later.
- The first 20 bookings (setting) wait for "Book now" in the admin booking page. The engine then re-checks the fare, books the exact flight with TripJack (paid from the TripJack wallet: keep it topped up), polls for the PNR and marks the booking Booked with the same fields as the admin's "Mark as booked" (so credits work as before).
- Never books with placeholder names ("Traveler 1", "On File") or without passport details abroad; never repeats a booking call after an error (the booking goes to "needs attention" with what to check in the TripJack portal).
- Challenger C advice (`wait_model.py`, model in `models/`): on every check the engine records the model's advice (wait / book now / no signal) in `engine.modelAdvice` and in the check history. It is never used to decide; it builds evidence on real bookings. Its price history comes from our own TripJack searches: every search stores the day's cheapest fare per adult in `fare_history/{route}_{date}`. Until a route + date has 7 days of prices in the last two weeks, the advice is "no signal". To update the model: re-run `run_wait_study.command` on the Mac, then copy `flight_ml_collector/challengers/artifacts/challenger_c_wait_model.joblib` and `.json` into `functions_py/models/` (scikit-learn version must match `requirements.txt`).
- Fare-class snapshots (training data for a future exact-flight model): every fresh TripJack search also saves each flight's fare ladder (fare type, price per adult, seats left, check-in kg, refundable) to `fare_snapshots/{route}_{date}_{party}A_{YYYYMMDDTHH}` (~30 KB per search, kept 400 days; no TripJack IDs).
- Test the booking format first: `check_tripjack_book.command` in the visa folder makes a TEST booking on TripJack's test server with made-up passenger details.

## Google fare history from the Mac (10 Nov 2026)
The Google collector stays on Zaid's Mac (scraping from Google Cloud gets blocked and would risk the project). `upload_google_history.command`
(setup: `flight_ml_collector/UPLOADER-SETUP.md`) uploads a summary to Firestore `google_history/{route}_{date}` (Google's daily price
graph `lows` + our collector's daily cheapest `searched`) and `google_routes/{route}`; only that service account writes them, browsers
can't read them (catch-all rule). `google_history.py` reads them for:
- `routePriceHistory` → `/api/route-price-history` (review-screen chart) and `fareVerdict` → `/api/fare-verdict` (admin), same replies
  as server.py on the Mac (`source: google_history`; the carrier-only fallback is gone). Cached 15 min on Hosting's CDN.
- The wait model's fallback: when TripJack's `fare_history` has too little for a route + date, the engine asks the model with Google's
  `lows` (what it was trained on); `engine.modelAdvice.priceSource` says which was used. Still advice only.
Google prices are never shown or charged as a fare.

## Markup (Flyvo's margin)
Set on the admin **Markup** page (Trips → Markup) and saved in Firestore `system_settings/markup` (admins only; no rule change needed).
`markup.py` adds it per traveller to every price the fare service returns: results, the date row and the fare check. Rules can
target a route (optionally both directions), a route type (within India, India ↔ Gulf, …), airlines, stops, departure dates,
booking dates, days before departure, departure weekdays and a fare range; the markup is a fixed ₹ amount or a percent (with an
optional lowest/highest ₹). Highest priority wins, then the rule with more conditions, then the newest. The function re-reads the
rules every minute. Saved fares (`fare_cache`) stay at TripJack's cost, so the booking engine books at TripJack's price and the
customer's payment minus that price is the margin. Base fare and taxes are not sent to the browser once markup is added.
On the Mac, `server.py` reads optional rules from `functions_py/markup_rules.json` (`{"rules": [...]}`, same format).

## Fare rules (Flyvo's own policies)
Set on the admin **Fare rules** page (Trips → Fare rules), saved in Firestore `system_settings/fare_policies` (admins only).
`policy.py` changes the rules shown in "Good to know before you pay" for a route (optionally both directions), departure
dates, flight numbers and/or airlines. For each section (Cancellation, Date change, If you miss the flight, Seats, other
notes): keep TripJack's, add Flyvo's to TripJack's, replace with Flyvo's, or hide. One rule per fare (highest priority,
then the most conditions — a flight number counts double — then the newest); re-read every minute. TripJack's own rules
stay server-side (`_airlineRules`), because they decide what TripJack refunds or charges Flyvo. The booking saves what the
customer was shown (`lockedFare.rulesShown`). On the Mac, `server.py` reads optional `functions_py/fare_rules.json`.

## Price at payment, rises and drops (8 Nov 2026; reworked 27 Nov 2026)
Words as in `GLOSSARY.md`. Rules in `price_at_payment.py` (Node twin `functions/price-at-payment.js`; both checked against
`tests/price_at_payment_cases.json`).
- Each fare check saves a quote in `fare_quotes/{random id}` (TripJack cost, markup, price shown; TTL 400 days). The browser
  keeps only the id (`lockedFare.quoteId`). When an admin confirms the payment, `walletVerifyPayment` checks the quote is for
  the same flight, travellers and price and records the **Price at payment** in the same step, in whole paise:
  `flight_bookings/{id}/team/money.priceAtPayment = {costPaise, markupPaise, customerPricePaise, quoteId, recordedAt}`.
- **Customers can read their own booking, so it never carries the Markup or TripJack's price.** Those live in the team-only
  documents `team/money` (server writes only) and `team/engine` (the engine's record; admins may pause, approve, retry).
- **Unknown Price at payment:** the team decides. The engine sends the booking to "needs attention" and there are no
  automatic credits; there is no fallback to the amount paid.
- **Rise:** Flyvo pays it, up to the cap (₹3,000 or 15% of the Price at payment, whichever is smaller; admin settings
  `maxRiseRupees` / `maxRisePercent`). On booking, the server writes `team/money` `priceRisePaise`, `flyvisCoveredPaise`,
  `flyvoResultPaise` and, on the booking, `customerSavingPaise` (shown on My flights as "You saved ₹X"). The team's
  "Mark as booked" goes through the `markBooked` function, which writes the same fields.
- **Drop:** Flyvo Credits (functions/wallet.js) share the Price at payment minus the booked fare, never the markup.
- **Stop-loss** (rule mode and far-out watching): waiting stops and the engine books once TripJack's price is up by the
  booking's markup or more.

## Before the first deploy (Zaid)
1. `firebase functions:secrets:set TRIPJACK_API_KEY` (test key first; switch `TRIPJACK_BASE_URL` to the live server when TripJack gives the live key).
2. Turn on automatic clean-up of old saved fares (one time):
   ```
   gcloud firestore fields ttls update expireAt --collection-group=fare_cache --enable-ttl --project=fly-s-8baec
   gcloud firestore fields ttls update expireAt --collection-group=fare_rate_limits --enable-ttl --project=fly-s-8baec
   gcloud firestore fields ttls update expireAt --collection-group=fare_reviews --enable-ttl --project=fly-s-8baec
   gcloud firestore fields ttls update expireAt --collection-group=fare_history --enable-ttl --project=fly-s-8baec
   gcloud firestore fields ttls update expireAt --collection-group=fare_snapshots --enable-ttl --project=fly-s-8baec
   gcloud firestore fields ttls update expireAt --collection-group=fare_quotes --enable-ttl --project=fly-s-8baec
   ```
3. Firebase needs a local Python 3.12 environment in this folder to read the function before uploading it (one time):
   ```
   cd functions_py && python3.12 -m venv venv && ./venv/bin/pip install -r requirements.txt
   ```
4. `firebase deploy --only functions:fares` (deploys `fareSearch` and `bookingEngine`; Firebase turns on Cloud Scheduler for the 15-minute run)
5. Then deploy the website as usual. `firebase.json` sends `/api/fares` on the live site to this function, so the function must exist first.

On your Mac, `server.py` answers `/api/fares` with the same code (saved fares kept in memory), using the key in `flight_ml_collector/.env`.

No Firestore rule change is needed: the new collections fall under the existing "everything else is closed" rule, and the function reads them with admin access.

## Tests
```
cd functions_py && python3 -m venv venv && ./venv/bin/pip install -r requirements.txt pytest && ./venv/bin/python -m pytest -q tests
```

## Checked against real TripJack replies (6 Nov 2026, test server)
- Seats left is `fd.ADULT.sR` (missing on some fares). Notes are not in the search reply; the airline's rules come in the review reply (`fareRuleInformation.tfr`), extra messages in `messages`.
- Test scripts in the visa folder save raw replies to `flight_ml_collector/tripjack_samples/`: `check_tripjack_access.command` (is the key accepted?), `check_tripjack_seats.command` (search), `check_tripjack_review.command` (search + review of one fare; nothing is booked).
