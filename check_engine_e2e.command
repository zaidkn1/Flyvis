#!/bin/bash
# END-TO-END TEST of the booking engine against TripJack's TEST server (nothing real is booked, no Firebase involved).
# Uses functions_py/booking_runner.py itself: a made-up paid booking sits in an in-memory store, the engine does its
# search -> review -> book, then (after a short wait and a clock jump) polls booking-details and writes Booked + PNR.
# Replies and the final booking document are saved to flight_ml_collector/tripjack_samples/E2E_*.json
# Usage: double-click (COK -> DXB, 30 days out) or ./check_engine_e2e.command BOM DXB 2026-12-20
cd "$(dirname "$0")"
echo
echo "This runs the booking engine against TripJack's TEST server with a made-up passenger."
read -r -p "Type YES to continue: " ANSWER
if [ "$ANSWER" != "YES" ]; then echo "Stopped."; read -n 1 -s -r -p "Press any key to close"; exit 0; fi
PY=/Library/Frameworks/Python.framework/Versions/3.13/bin/python3
[ -x "$PY" ] || PY=python3
"$PY" - "$@" <<'PYEND'
import sys, re, json, os, time
sys.path.insert(0, 'functions_py')
import tripjack, booking_engine as be, booking_runner as br, fare_cache
env = open('flight_ml_collector/.env').read()
key = re.search(r'TRIPJACK_API_KEY\s*=\s*"?([^"\n]+)"?', env).group(1).strip()
base = tripjack.TEST_BASE_URL
if 'apitest' not in base:
    sys.exit("Refusing: this script only runs against TripJack's TEST server.")
o, d = (sys.argv[1:3] if len(sys.argv) > 2 else ('COK', 'DXB'))
day = sys.argv[3] if len(sys.argv) > 3 else time.strftime('%Y-%m-%d', time.localtime(time.time() + 30 * 86400))
print(f"\nTripJack TEST server only. Key …{key[-6:]}. Route {o} -> {d} on {day}.")
os.makedirs('flight_ml_collector/tripjack_samples', exist_ok=True)
stem = f"flight_ml_collector/tripjack_samples/E2E_{o}-{d}_{day}_{time.strftime('%Y%m%d-%H%M%S')}"
ok = []
def check(label, cond, detail=""):
    ok.append(bool(cond)); print(f"   [{'PASS' if cond else 'FAIL'}] {label} {detail}")

# 1. pick a real flight and fare from a real test-server search, and build the paid booking the website would have saved
flights = tripjack.parse_offers(tripjack.search(key, o, d, day, base_url=base))
flight = next((f for f in flights if any(be._checkin_kg(x) for x in f['fares'])), flights[0])
fare = be.choose_fare(flight, {"fareName": None, "checkinKg": 0})
print(f"1. Search: {len(flights)} flights. Paid booking built for {' + '.join(flight['flightNumbers'])} {fare['fareName']} Rs {fare['total']}")
cost = float(fare['total'])
booking = {"status": "Awaiting booking", "paymentVerified": True, "origin": o, "destination": d, "travelDate": day,
           "airType": "International", "paxCount": 1, "email": "test@flyvo.in", "phone": "+91 9847000000", "fareSecured": round(cost * 1.04),
           "nationality": "India (IND)",
           "passengerList": [{"type": "ADULT", "title": "Mr", "firstName": "Flyvo", "lastName": "Testpassenger", "passportNumber": "Z9999999",
                              "passportExpiry": "2032-01-01", "nationality": "India (IND)", "dob": "1990-01-01"}],
           "lockedFare": {"source": "tripjack", "fareKey": flight['key'], "fareName": fare['fareName'], "checkinKg": be._checkin_kg(fare),
                          "farePerTraveler": round(cost * 1.04, 2), "flightNumbers": flight['flightNumbers']},
           "bookingPlan": {"mode": "watch"},
           "engine": {"quote": {"ok": True, "costTotal": cost, "markupTotal": round(cost * 0.04, 2), "priceTotal": round(cost * 1.04, 2)}}}
docs = {"E2E-TEST-1": booking}
clock = {"t": time.time()}
runner = br.Runner(br.MemoryBookings(docs, {"enabled": True, "approvalsRequired": 0, "decisionMode": "book_now", "engineBookedCount": 0}),
                   fare_cache.MemoryStore(), key, base, clock=lambda: clock["t"])

# 2. first engine pass: search -> decide -> review -> book
res = runner.run()
eng = docs["E2E-TEST-1"].get("engine", {})
print(f"2. Engine pass 1: state {eng.get('state')}; log {res.get('log')}")
check("engine reached awaiting_pnr", eng.get("state") == "awaiting_pnr", f"(state {eng.get('state')}; attention: {eng.get('attention')})")
check("TripJack booking id stored", bool(eng.get("tripjackBookingId")), eng.get("tripjackBookingId") or "")
if eng.get("state") != "awaiting_pnr":
    print("   Decision:", json.dumps(eng.get("decision"), default=str)[:400])
else:
    # 3. wait a little for the test server, jump the engine's clock past the 10-minute poll, run again
    time.sleep(15); clock["t"] += 11 * 60
    res = runner.run()
    d1 = docs["E2E-TEST-1"]; eng = d1.get("engine", {})
    print(f"3. Engine pass 2 (after 15 s + 11 min clock jump): state {eng.get('state')}; log {res.get('log')}")
    check("booking marked Booked", d1.get("status") == "Booked", f"(status {d1.get('status')}, engine state {eng.get('state')})")
    check("PNR written", bool(d1.get("pnr")), f"PNR {d1.get('pnr')}")
    check("ticketingStatus Issued", d1.get("ticketingStatus") == "Issued")
    check("bookedFare written", bool(d1.get("bookedFare")), f"Rs {d1.get('bookedFare')}")
    check("booked by the engine", d1.get("bookedBy") == "Flyvo booking engine")
    print("   history:", (d1.get("history") or [{}])[-1].get("text"))
json.dump(docs, open(f"{stem}_booking.json", "w"), indent=1, default=str); print(f"\n   final booking saved: {stem}_booking.json")
print("\nRESULT:", "ALL PASSED" if ok and all(ok) else "SOMETHING FAILED (see above; the saved file has the full booking)")
PYEND
echo; read -n 1 -s -r -p "Press any key to close"
