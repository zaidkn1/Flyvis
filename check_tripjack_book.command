#!/bin/bash
# TEST booking on TripJack's TEST server, with made-up passenger details, using the same code as the booking engine
# (functions_py/tripjack.py + booking_engine.py). Shows whether TripJack accepts our booking format and where the PNR comes back.
# Nothing is booked with a real airline. Replies are saved to flight_ml_collector/tripjack_samples/.
# Usage: double-click (COK -> DXB, 30 days out) or ./check_tripjack_book.command BOM DXB 2026-12-10
cd "$(dirname "$0")"
echo
echo "This makes a TEST booking on TripJack's TEST server with made-up passenger details."
read -r -p "Type YES to continue: " ANSWER
if [ "$ANSWER" != "YES" ]; then echo "Stopped."; read -n 1 -s -r -p "Press any key to close"; exit 0; fi
python3 - "$@" <<'PY'
import sys, re, json, os, time
sys.path.insert(0, 'functions_py')
import tripjack, booking_engine as be
env = open('flight_ml_collector/.env').read()
key = re.search(r'TRIPJACK_API_KEY\s*=\s*"?([^"\n]+)"?', env).group(1).strip()
base = tripjack.TEST_BASE_URL
if 'apitest' not in base:
    sys.exit("Refusing: this script only runs against TripJack's TEST server.")
o, d = (sys.argv[1:3] if len(sys.argv) > 2 else ('COK', 'DXB'))
day = sys.argv[3] if len(sys.argv) > 3 else time.strftime('%Y-%m-%d', time.localtime(time.time() + 30 * 86400))
print(f"\nTripJack TEST server only. Key …{key[-6:]}. Route {o} -> {d} on {day}.")
os.makedirs('flight_ml_collector/tripjack_samples', exist_ok=True)
stem = f"flight_ml_collector/tripjack_samples/BOOKTEST_{o}-{d}_{day}_{time.strftime('%Y%m%d-%H%M%S')}"
def save(name, data):
    json.dump(data, open(f"{stem}_{name}.json", 'w'), indent=1); print(f"   saved {stem}_{name}.json")
flights = tripjack.parse_offers(tripjack.search(key, o, d, day, base_url=base))
flight = next((f for f in flights if any(be._checkin_kg(x) for x in f['fares'])), flights[0])
fare = be.choose_fare(flight, {"fareName": None, "checkinKg": 0}) 
print(f"1. Search: {len(flights)} flights. Using {' + '.join(flight['flightNumbers'])} {fare['fareName']} Rs {fare['total']}")
rv_raw = tripjack.review(key, fare['_priceId'], base_url=base); save('review', rv_raw)
rv = tripjack.parse_review(rv_raw)
print(f"2. Review: Rs {rv['fare']['total']}, bookingId {rv['_bookingId']}")
booking = {"airType": "International", "email": "test@flyvo.in", "phone": "+91 9847000000", "paxCount": 1,
           "passengerList": [{"type": "ADULT", "title": "Mr", "firstName": "Flyvo", "lastName": "Testpassenger", "passportNumber": "Z9999999",
                              "passportExpiry": "2032-01-01", "nationality": "India (IND)", "dob": "1990-01-01"}]}
travellers, problems = be.travellers_for_tripjack(booking, True)
delivery, p2 = be.delivery_info(booking)
if problems + p2: sys.exit("Passenger problems: " + "; ".join(problems + p2))
try:
    reply = tripjack.book(key, rv['_bookingId'], travellers, delivery, rv['fare']['total'], base_url=base); save('book', reply)
    print("3. Book: accepted by TripJack")
except Exception as e:
    print(f"3. Book: FAILED: {e}")
    sys.exit(0)
for i in range(6):
    time.sleep(10)
    det = tripjack.booking_details(key, rv['_bookingId'], base_url=base)
    st = tripjack.parse_booking_status(det)
    print(f"4. Booking details ({(i+1)*10}s): status {st['orderStatus']}, PNR {st['pnrs'] or '-'}, tickets {st['tickets'] or '-'}")
    if st['pnrs'] or str(st['orderStatus']).upper() in ('FAILED', 'CANCELLED', 'ABORTED'):
        save('details', det); break
else:
    save('details', det)
PY
echo; read -n 1 -s -r -p "Press any key to close"
