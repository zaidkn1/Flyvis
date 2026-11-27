#!/usr/bin/env python3
"""
=============================================================================
Flyvis Unified Server: Static Web Server + Live Real-Time Flight Scraper API
=============================================================================
"""
import http.server
import socketserver
import os
import sys
import json
import urllib.parse
import re
import datetime
import time
import sqlite3
import requests
from bs4 import BeautifulSoup

try:
    from flight_ml_collector.challengers.predict_engine import predict_flight_decision, customer_view
except Exception as e:
    print(f"Warning: Could not import predict_flight_decision: {e}")
    predict_flight_decision = None
    customer_view = None

try:
    from flight_ml_collector.challengers.live_features import record_search
except Exception as e:
    print(f"Warning: customer searches will not be saved to fare history: {e}")
    record_search = None

PORT = int(os.getenv("PORT", "8080"))
DIRECTORY = os.path.dirname(os.path.abspath(__file__))   # the folder this file is in (no machine-specific path)

# In-Memory Cache: { "DXB-NRT_2026-09-17_economy": { "data": [...], "timestamp": 1234567890 } }
CACHE = {}
CACHE_TTL_SECONDS = 900  # 15 Minutes Cache

AIRLINE_FLEET = {
    "Emirates": {"code": "EK", "color": "#D71A21"},
    "IndiGo": {"code": "6E", "color": "#001B94"},
    "Air India": {"code": "AI", "color": "#E31837"},
    "Air India Express": {"code": "IX", "color": "#F26522"},
    "Akasa Air": {"code": "QP", "color": "#FF6600"},
    "SpiceJet": {"code": "SG", "color": "#ED1C24"},
    "Flydubai": {"code": "FZ", "color": "#0066B3"},
    "Flynas": {"code": "XY", "color": "#65B32E"},
    "Qatar Airways": {"code": "QR", "color": "#5C0632"},
    "Etihad Airways": {"code": "EY", "color": "#BD9B60"},
    "Saudia": {"code": "SV", "color": "#006838"},
    "Singapore Airlines": {"code": "SQ", "color": "#00205B"},
    "British Airways": {"code": "BA", "color": "#075AAA"},
    "Virgin Atlantic": {"code": "VS", "color": "#C8102E"},
    "Lufthansa": {"code": "LH", "color": "#05164D"},
    "Air France": {"code": "AF", "color": "#002157"},
    "KLM Royal Dutch": {"code": "KL", "color": "#00A1DE"},
    "EgyptAir": {"code": "MS", "color": "#002B49"},
    "Cathay Pacific": {"code": "CX", "color": "#006564"},
    "Japan Airlines": {"code": "JL", "color": "#CC0000"},
    "JAL": {"code": "JL", "color": "#CC0000"},
    "All Nippon Airways": {"code": "NH", "color": "#122A88"},
    "ANA": {"code": "NH", "color": "#122A88"},
    "THAI": {"code": "TG", "color": "#501A75"},
    "Thai Airways": {"code": "TG", "color": "#501A75"},
    "Vietjet": {"code": "VJ", "color": "#E30613"},
    "VietJet Air": {"code": "VJ", "color": "#E30613"},
    "Malaysia Airlines": {"code": "MH", "color": "#003399"},
    "Turkish Airlines": {"code": "TK", "color": "#E81932"},
    "Qantas": {"code": "QF", "color": "#E00000"},
    "United Airlines": {"code": "UA", "color": "#002244"},
    "Delta Air Lines": {"code": "DL", "color": "#862633"},
    "American Airlines": {"code": "AA", "color": "#0078D2"}
}

# Standard UTC offsets (minutes) for airports Flyvis commonly shows. Only used to tell whether a
# flight lands the next day when the listing does not give arrival dates.
AIRPORT_UTC_OFFSET_MIN = {
    **{code: 330 for code in ("DEL", "BOM", "BLR", "HYD", "MAA", "CCU", "COK", "CCJ", "CNN", "TRV", "AMD", "PNQ", "GOI", "GOX", "IXE", "CJB", "TRZ", "IXM", "JAI", "LKO", "GAU", "BBI", "IXR", "ATQ", "IXC", "SXR", "VNS", "PAT", "NAG", "IDR", "VTZ", "TCR", "SXV")},
    **{code: 240 for code in ("DXB", "AUH", "SHJ", "MCT")},
    **{code: 180 for code in ("DOH", "BAH", "KWI", "RUH", "JED", "DMM")},
    **{code: 480 for code in ("SIN", "KUL", "DPS", "HKG", "PEK", "PVG", "MNL")},
    **{code: 420 for code in ("BKK", "DMK", "HKT", "SGN", "HAN", "CGK")},
    **{code: 540 for code in ("NRT", "HND", "KIX", "ICN")},
    **{code: 345 for code in ("KTM",)},
    **{code: 300 for code in ("MLE", "KHI", "LHE", "ISB")},
    **{code: 360 for code in ("DAC",)},
    **{code: 330 for code in ("CMB",)},
    **{code: 180 for code in ("IST",)},
}


def _hhmm_to_min(value):
    try:
        h, m = str(value).split(":")[:2]
        return int(h) * 60 + int(m)
    except Exception:
        return None


def journey_details(segments, origin=None, dest=None):
    """Door-to-door journey for an itinerary built from its legs.

    Returns total minutes (flying + layovers), each layover's airport and length, and how many
    days after departure the flight lands (local dates). Any value that cannot be worked out is
    None rather than a guess.
    """
    legs = [s for s in (segments or []) if isinstance(s, dict)]
    if not legs:
        return {"total_min": None, "layovers": [], "arrival_day_offset": None}
    total, layovers, known = 0, [], True
    for i, leg in enumerate(legs):
        dur = leg.get("duration_min") or 0
        if dur <= 0:
            known = False
        total += max(0, dur)
        if i == 0:
            continue
        prev = legs[i - 1]
        arr_min, dep_min = _hhmm_to_min(prev.get("arrival")), _hhmm_to_min(leg.get("departure"))
        if arr_min is None or dep_min is None:
            known = False
            continue
        wait = dep_min - arr_min
        try:
            if prev.get("arrival_date") and leg.get("departure_date"):
                days = (datetime.date.fromisoformat(leg["departure_date"]) - datetime.date.fromisoformat(prev["arrival_date"])).days
                wait += days * 1440
            elif wait < 0:
                wait += 1440
        except Exception:
            if wait < 0:
                wait += 1440
        if wait < 0:
            known = False
            continue
        total += wait
        layovers.append({"airport": leg.get("from") or prev.get("to") or "", "minutes": wait})

    offset = None
    first, last = legs[0], legs[-1]
    try:
        if first.get("departure_date") and last.get("arrival_date"):
            offset = (datetime.date.fromisoformat(last["arrival_date"]) - datetime.date.fromisoformat(first["departure_date"])).days
    except Exception:
        offset = None
    if offset is None and known:
        o = AIRPORT_UTC_OFFSET_MIN.get(origin or first.get("from"))
        d = AIRPORT_UTC_OFFSET_MIN.get(dest or last.get("to"))
        dep_min = _hhmm_to_min(first.get("departure"))
        if o is not None and d is not None and dep_min is not None:
            offset = (dep_min + total + (d - o)) // 1440
    return {"total_min": total if known and total > 0 else None, "layovers": layovers, "arrival_day_offset": offset}


def calculate_duration(dep_time_str, arr_time_str):
    try:
        clean_dep = re.sub(r'[\s\u202f\u00a0]+', ' ', dep_time_str.strip()).upper()
        clean_arr = re.sub(r'[\s\u202f\u00a0]+', ' ', arr_time_str.strip()).upper()
        t1 = datetime.datetime.strptime(clean_dep, "%I:%M %p")
        t2 = datetime.datetime.strptime(clean_arr, "%I:%M %p")
        diff_mins = int((t2 - t1).total_seconds() / 60)
        if diff_mins < 0:
            diff_mins += 24 * 60
        hrs = diff_mins // 60
        mins = diff_mins % 60
        return f"{hrs} hr {mins:02d} min"
    except Exception:
        return None

# Import high-capacity live Google Flights engine
sys.path.insert(0, os.path.join(DIRECTORY, "flight_ml_collector"))
try:
    from live_google_collector import fetch_and_parse_route
    HAS_LIVE_COLLECTOR = True
except Exception as e:
    print(f"⚠️ Could not import live_google_collector: {e}")
    HAS_LIVE_COLLECTOR = False

def format_time_12h(time_str):
    try:
        if not time_str or time_str == "Flexible":
            return "Flexible"
        parts = time_str.split(":")
        h = int(parts[0])
        m = int(parts[1])
        suffix = "AM" if h < 12 else "PM"
        display_h = h % 12
        if display_h == 0:
            display_h = 12
        return f"{display_h}:{m:02d} {suffix}"
    except Exception:
        return time_str

def format_duration_mins(total_mins):
    if not total_mins or total_mins <= 0:
        return None
    hrs = total_mins // 60
    mins = total_mins % 60
    if hrs > 0 and mins > 0:
        return f"{hrs} hr {mins:02d} min"
    elif hrs > 0:
        return f"{hrs} hr"
    else:
        return f"{mins} min"

# ---------------------------------------------------------------------------
# /api/fares: TripJack fares (same code as the live Cloud Function in functions_py/)
# On this Mac the saved fares live in memory while server.py runs; on the live site they live in Firestore.
# ---------------------------------------------------------------------------
_FARES_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'functions_py')
_LOCAL_FARE_STORE = None


def _tripjack_key_from_env_file():
    path = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'flight_ml_collector', '.env')
    try:
        with open(path) as fh:
            for line in fh:
                if line.strip().startswith('TRIPJACK_API_KEY='):
                    return line.split('=', 1)[1].strip().strip('"').strip("'")
    except OSError:
        pass
    return ''


def _local_markup_rules():
    """Optional markup on this Mac: functions_py/markup_rules.json {"rules": [...]} (the live site uses the admin Markup page)."""
    import markup
    try:
        with open(os.path.join(_FARES_DIR, 'markup_rules.json')) as fh:
            return markup.clean_rules((json.load(fh) or {}).get('rules') or [])
    except (OSError, ValueError):
        return []


def _local_fare_rules():
    """Optional Flyvo fare rules on this Mac: functions_py/fare_rules.json {"rules": [...]} (the live site uses the admin Fare rules page)."""
    import policy
    try:
        with open(os.path.join(_FARES_DIR, 'fare_rules.json')) as fh:
            return policy.clean_rules((json.load(fh) or {}).get('rules') or [])
    except (OSError, ValueError):
        return []


def local_fare_search(query_params):
    global _LOCAL_FARE_STORE
    if _FARES_DIR not in sys.path:
        sys.path.insert(0, _FARES_DIR)
    import fare_api
    import fare_cache
    q, err = fare_api.validate({k: v[0] for k, v in query_params.items() if v})
    if not q:
        return 400, {"status": "error", "message": err}
    # .env first: an old key left in the Terminal's environment must not win over the one saved in .env
    key = _tripjack_key_from_env_file() or os.environ.get('TRIPJACK_API_KEY')
    if not key:
        return 503, {"status": "error", "message": "TripJack key missing: add TRIPJACK_API_KEY to flight_ml_collector/.env"}
    if _LOCAL_FARE_STORE is None:
        _LOCAL_FARE_STORE = fare_cache.MemoryStore()
    base = os.environ.get('TRIPJACK_BASE_URL', 'https://apitest.tripjack.com')
    try:
        status, body = fare_api.run(_LOCAL_FARE_STORE, q, key, base, None, rules=_local_markup_rules(), policies=_local_fare_rules())
        if status != 200:   # show TripJack's real reason in the Terminal window
            errs = [d.get('error') for d in _LOCAL_FARE_STORE.docs.values() if d.get('error')]
            print(f"⚠️ TripJack fares notice ({q['origin']}-{q['destination']} {q['date']}): {errs[-1] if errs else body.get('message')}")
        return status, body
    except Exception as err:  # never crash the local server
        print(f"⚠️ TripJack fares notice: {err}")
        return 503, {"status": "error", "message": "Live fares aren't available right now."}


def scrape_google_flights_live(orig, dest, travel_date, cabin_class="economy", force_refresh=False):
    cache_key = f"{orig}-{dest}_{travel_date}_{cabin_class}"
    now = time.time()
    
    if not force_refresh and cache_key in CACHE:
        cached_entry = CACHE[cache_key]
        if now - cached_entry["timestamp"] < CACHE_TTL_SECONDS:
            print(f"⚡ [Cache Hit] Returning cached live flights for {cache_key}")
            return cached_entry["data"]

    formatted_date = travel_date or (datetime.date.today() + datetime.timedelta(days=15)).strftime("%Y-%m-%d")
    print(f"🔍 [Live Google Engine] Querying real-time Google Flights for {orig} -> {dest} on {formatted_date}...")

    parsed_flights = []
    seen = set()

    # Calculate lead days
    try:
        dep_dt = datetime.datetime.strptime(formatted_date, "%Y-%m-%d").date()
        lead_days = max(1, (dep_dt - datetime.date.today()).days)
    except Exception:
        lead_days = 15

    # =========================================================================
    # Method 1: Primary High-Precision Engine (fast_flights / primp protobuf)
    # =========================================================================
    if HAS_LIVE_COLLECTOR:
        try:
            res = fetch_and_parse_route(orig, dest, formatted_date, lead_days, currency="INR")
            offers = res.get("offers", [])
            # Save Google's typical range and ~60-day price history for this route and date
            if res.get("price_insights") and cabin_class == "economy":
                try:
                    from flight_ml_collector.challengers.live_features import record_insights
                    record_insights(orig, dest, formatted_date, res["price_insights"])
                except Exception as gi_err:
                    print(f"⚠️ Price insights save notice: {gi_err}")
            for off in offers:
                raw_price = off.get("price")
                if raw_price is None or float(raw_price) <= 0:
                    continue
                exact_price = int(round(float(raw_price)))

                airline_name = off.get("carrier_name") or "Airline"
                carrier_code = off.get("carrier_code") or "XX"
                flight_num = off.get("flight_number") or f"{carrier_code} 100"

                dep_24 = off.get("departure_time", "00:00")
                arr_24 = off.get("arrival_time", "00:00")
                dep_12 = format_time_12h(dep_24)
                arr_12 = format_time_12h(arr_24)

                segments = off.get("segments", [])
                # Door-to-door time: every leg's flying time plus the layovers between them.
                journey = journey_details(segments, orig, dest)
                duration_str = format_duration_mins(journey["total_min"])

                stops_count = off.get("stops", 0)
                stops_str = "Nonstop" if stops_count == 0 else (f"{stops_count} stop" if stops_count == 1 else f"{stops_count} stops")

                sig = f"{flight_num}_{dep_24}_{exact_price}"
                if sig not in seen:
                    seen.add(sig)
                    fleet = AIRLINE_FLEET.get(airline_name, {"code": carrier_code, "color": "#0D1B2A"})
                    is_nonstop = (stops_count == 0)

                    parsed_flights.append({
                        "name": airline_name,
                        "code": fleet.get("code", carrier_code),
                        "flightNum": flight_num,
                        "departureTime": f"{dep_12} – {arr_12}",
                        "departure": dep_24,
                        "arrival": arr_24,
                        "duration": duration_str,
                        "journeyMinutes": journey["total_min"],
                        "layovers": journey["layovers"],
                        "arrivalDayOffset": journey["arrival_day_offset"],
                        "stops": stops_str,
                        "stopsCount": stops_count,
                        "color": fleet.get("color", "#0D1B2A"),
                        "logoBg": fleet.get("color", "#0D1B2A"),
                        "textColor": "#fff",
                        "basePrice": exact_price,              # EXACT UNMODIFIED GOOGLE FLIGHTS PRICE
                        "bareAggregatorPrice": exact_price,    # EXACT UNMODIFIED GOOGLE FLIGHTS PRICE
                        "price": exact_price,
                        "currency": "INR",
                        "retailBenchmark": "Google Flights Real-Time Live",
                        "orig": orig,
                        "dest": dest,
                        "departureDate": formatted_date,
                        "baggage": off.get("baggage", {}),
                        "canonicalFlightId": off.get("canonical_flight_id", ""),
                        "segments": segments
                    })
        except Exception as err:
            print(f"⚠️ Primary live engine notice: {err}, falling back to direct web scraper...")

    # =========================================================================
    # Method 2: Resilient Direct Web Scraper Fallback (Zero Markup)
    # =========================================================================
    if not parsed_flights:
        headers = {
            'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
            'Accept-Language': 'en-IN,en;q=0.9',
            'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8'
        }
        url = f"https://www.google.com/travel/flights?q=Flights%20to%20{dest}%20from%20{orig}%20on%20{formatted_date}%20one%20way"

        try:
            r = requests.get(url, headers=headers, timeout=12)
            if r.status_code == 200:
                soup = BeautifulSoup(r.text, 'html.parser')
                for el in soup.find_all(attrs={'aria-label': True}):
                    clean_label = re.sub(r'[\s\u202f\u00a0]+', ' ', el['aria-label'])
                    m_price = re.search(r'From\s+([\d,]+)\s+Indian\s+rupees', clean_label, re.I) or re.search(r'₹([\d,]+)', clean_label)
                    m_flight = re.search(r'(?:Nonstop|[\d]+\s*stop)\s+flight\s+with\s+([^.]+)\.', clean_label, re.I)
                    m_dep = re.search(r'Leaves\s+.*?at\s+([\d:]+\s*(?:AM|PM))', clean_label, re.I)
                    m_arr = re.search(r'arrives\s+.*?at\s+([\d:]+\s*(?:AM|PM))', clean_label, re.I)
                    is_nonstop = 'Nonstop' in clean_label or 'non-stop' in clean_label.lower()

                    if m_price and m_flight:
                        exact_price = int(m_price.group(1).replace(',', ''))
                        airline = m_flight.group(1).strip()
                        dep_time = m_dep.group(1).strip() if m_dep else "Flexible"
                        arr_time = m_arr.group(1).strip() if m_arr else "Flexible"
                        
                        sig = f"{airline}_{dep_time}_{arr_time}_{exact_price}"
                        if sig not in seen:
                            seen.add(sig)
                            fleet = AIRLINE_FLEET.get(airline, {"code": airline[:2].upper(), "color": "#0D1B2A"})
                            # Clock difference only works for nonstop flights between the same time zone;
                            # otherwise leave the duration unknown rather than show a wrong figure.
                            same_zone = AIRPORT_UTC_OFFSET_MIN.get(orig) is not None and AIRPORT_UTC_OFFSET_MIN.get(orig) == AIRPORT_UTC_OFFSET_MIN.get(dest)
                            duration = calculate_duration(dep_time, arr_time) if (dep_time != "Flexible" and is_nonstop and same_zone) else None

                            parsed_flights.append({
                                "name": airline,
                                "code": fleet["code"],
                                "flightNum": f"{fleet['code']} {1000 + len(parsed_flights) * 15}",
                                "departureTime": f"{dep_time} – {arr_time}" if dep_time != "Flexible" else "Multiple Departures",
                                "duration": duration,
                                "stops": "Nonstop" if is_nonstop else "1 stop",
                                "stopsCount": 0 if is_nonstop else 1,
                                "color": fleet["color"],
                                "logoBg": fleet["color"],
                                "textColor": "#fff",
                                "basePrice": exact_price,           # EXACT UNMODIFIED GOOGLE FLIGHTS PRICE
                                "bareAggregatorPrice": exact_price, # EXACT UNMODIFIED GOOGLE FLIGHTS PRICE
                                "price": exact_price,
                                "currency": "INR",
                                "retailBenchmark": "Google Flights Real-Time Live",
                                "orig": orig,
                                "dest": dest,
                                "departureDate": formatted_date
                            })
        except Exception as err:
            print(f"⚠️ Secondary scrape notice: {err}")

    # Sort flights strictly by price ascending
    parsed_flights.sort(key=lambda f: f["basePrice"])

    # Mark the cheapest flight
    if parsed_flights:
        for idx, f in enumerate(parsed_flights):
            f["isCheapest"] = (idx == 0)

    response_data = {
        "status": "success" if parsed_flights else "fallback",
        "live": bool(parsed_flights),
        "source": "Google Flights Real-Time Live Feed" if parsed_flights else "Yield Matrix",
        "originCode": orig,
        "destCode": dest,
        "departureDate": formatted_date,
        "cheapestPrice": min((f["basePrice"] for f in parsed_flights), default=None),
        "flights": parsed_flights
    }

    if parsed_flights:
        print(f"✅ [Google Flights] Scraped {len(parsed_flights)} live flights! Lowest: ₹{response_data['cheapestPrice']:,}")
        CACHE[cache_key] = {"data": response_data, "timestamp": now}
        # Save the customer's search to fare history (economy only, like the collector), so the
        # book-or-wait signal gets history on the routes and dates people actually search.
        if record_search and cabin_class == "economy":
            try:
                record_search(orig, dest, formatted_date, parsed_flights)
            except Exception as rec_err:
                print(f"⚠️ Fare history save notice: {rec_err}")

    return response_data

# Price alerts (WhatsApp/email notifications and the 30-minute checker) were retired on 2026-11-03:
# Flyvis books the lower fare itself after payment, so customers no longer set alerts.

def get_cached_date_fares(orig, dest, start_date, days=7, cabin="economy"):
    """Read recent cached quotes without triggering seven expensive flight searches."""
    if not re.fullmatch(r"[A-Z]{3}", orig) or not re.fullmatch(r"[A-Z]{3}", dest):
        raise ValueError("Valid origin and destination airport codes are required")
    first_day = datetime.date.fromisoformat(start_date)
    if cabin not in ("economy", "premium_economy", "business"):
        raise ValueError("Unsupported cabin class")
    count = max(1, min(14, int(days)))
    now = time.time()
    quotes = []
    for offset in range(count):
        date_value = (first_day + datetime.timedelta(days=offset)).isoformat()
        entry = CACHE.get(f"{orig}-{dest}_{date_value}_{cabin}")
        if not entry or now - entry.get("timestamp", 0) > CACHE_TTL_SECONDS:
            continue
        data = entry.get("data", {})
        if data.get("live") is not True:
            continue
        prices = []
        for flight in data.get("flights", []):
            try:
                value = float(flight.get("basePrice", 0))
                if 0 < value < float("inf"):
                    prices.append(value)
            except (TypeError, ValueError):
                continue
        if prices:
            quotes.append({"date": date_value, "price": min(prices),
                           "observedAt": datetime.datetime.fromtimestamp(entry["timestamp"], datetime.timezone.utc).isoformat()})
    return {"currency": "INR", "cabin": cabin, "source": "recent_search_cache", "quotes": quotes}


_VERDICT_ROWS_CACHE = {}
_VERDICT_TTL_SECONDS = 600


def fare_verdict(orig, dest, departure, current_fare, db_path=None):
    """Book-now-or-wait reading for one route and travel date, from recorded fares only.

    Compares the current fare with the cheapest fare we recorded each day for flights departing
    within a few days of the chosen date (widening once if there is too little data). The verdict
    is a plain rule, the same one the homepage fare-o-meter uses; it is not a prediction.
    """
    db_path = db_path or os.path.join(DIRECTORY, 'flight_ml_collector', 'live_quotes.sqlite')
    try:
        dep = datetime.date.fromisoformat(departure)
        current = float(current_fare)
    except Exception:
        return {"status": "unavailable", "reason": "invalid_input"}
    if not os.path.isfile(db_path) or current <= 0:
        return {"status": "unavailable", "reason": "no_data"}
    cache_key = (orig, dest, departure)
    cached = _VERDICT_ROWS_CACHE.get(cache_key)
    if cached and time.time() - cached[0] < _VERDICT_TTL_SECONDS:
        rows, window = cached[1], cached[2]
    else:
        rows, window = _verdict_rows(db_path, orig, dest, dep)
        _VERDICT_ROWS_CACHE[cache_key] = (time.time(), rows, window)
    return _verdict_from_rows(rows, window, current, departure, orig, dest)


def _verdict_rows(db_path, orig, dest, dep):
    rows, window = [], None
    with sqlite3.connect(f'file:{db_path}?mode=ro', uri=True, timeout=5) as db:
        for days_either_side in (3, 7):
            lo = (dep - datetime.timedelta(days=days_either_side)).isoformat()
            hi = (dep + datetime.timedelta(days=days_either_side)).isoformat()
            rows = db.execute(
                """SELECT substr(s.started_at,1,10) AS day, MIN(o.total_amount), COUNT(*)
                   FROM searches s JOIN observations o ON o.search_id = s.id
                   WHERE s.query_key LIKE ? AND substr(s.query_key,9,10) BETWEEN ? AND ?
                     AND o.currency = 'INR' AND o.total_amount > 0
                   GROUP BY day ORDER BY day""",
                (f"{orig}-{dest}|%", lo, hi)).fetchall()
            window = days_either_side
            if len(rows) >= 7:
                break
    return rows, window


def _verdict_from_rows(rows, window, current, departure, orig, dest):
    values = [float(v) for _, v, _ in rows if v]
    if len(values) < 7:
        return {"status": "unavailable", "reason": "not_enough_history", "days": len(values)}
    cheaper_share = sum(1 for v in values if v > current) / len(values)
    position = 1 - cheaper_share
    recent = sum(values[-3:]) / 3
    earlier = values[-10:-3] if len(values) >= 10 else (values[:-3] or values)
    change = (recent - sum(earlier) / len(earlier)) / (sum(earlier) / len(earlier))
    trend = "climbing" if change > 0.03 else "easing" if change < -0.03 else "steady"
    if position < 0.33:
        zone, verdict = "good", "grab_it"
    elif position > 0.67:
        zone = "pricey"
        verdict = {"easing": "maybe_wait", "climbing": "dont_wait", "steady": "only_if_needed"}[trend]
    else:
        zone = "fair"
        verdict = {"climbing": "book_now", "easing": "worth_watching", "steady": "book_when_ready"}[trend]
    return {
        "status": "ok", "route": f"{orig}-{dest}", "departure": departure, "windowDays": window,
        "current": round(current), "low": round(min(values)), "high": round(max(values)),
        "average": round(sum(values) / len(values)), "days": len(values),
        "quotes": sum(n for *_, n in rows), "since": rows[0][0], "asOf": rows[-1][0],
        "cheaperThanShare": round(cheaper_share, 2), "position": round(position, 3),
        "trend": trend, "zone": zone, "verdict": verdict,
        "series": [{"date": d, "price": round(v)} for d, v, _ in rows if v],
    }


# Fare history chart (/api/route-price-history): the same Google fare history the hosted site uses
# (functions_py/google_history.py), read straight from flight_ml_collector/fare_summary.sqlite, which the
# nightly collector keeps up to date. Rebuilt at most every 10 minutes. The old live_quotes.sqlite stopped on 6 Nov 2026,
# so it is only used when this finds nothing. (26 Nov 2026)
_GH_CACHE = {'at': 0.0, 'store': None}


def _google_route_history(orig, dest, departure, carrier, current):
    try:
        for p in (os.path.join(DIRECTORY, 'functions_py'), os.path.join(DIRECTORY, 'flight_ml_collector')):
            if p not in sys.path:
                sys.path.append(p)
        import google_history as gh
        import upload_google_history as ugh
        if _GH_CACHE['store'] is None or time.time() - _GH_CACHE['at'] > 600:
            docs = ugh.build()
            part = lambda prefix: {k.split('/', 1)[1]: v for k, v in docs.items() if k.startswith(prefix + '/')}
            _GH_CACHE['store'] = gh.MemoryHistory(part('google_history'), part('google_routes'), part('google_history_airline'))
            _GH_CACHE['at'] = time.time()
        return gh.route_history(_GH_CACHE['store'], orig, dest, departure, carrier, current, datetime.date.today())
    except Exception as exc:
        print(f"Fare history from Google not available locally: {exc}")
        return None


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=DIRECTORY, **kwargs)

    # Clean addresses, the same as firebase.json (/flights, /visa, /documents, /visas, /explore ...).
    CLEAN_ALIASES = {'/flights': '/flight-fares.html', '/visa': '/visa-detail.html',
                     '/documents': '/my-wallet.html', '/home': '/index.html'}

    def translate_path(self, path):
        p = urllib.parse.urlsplit(path).path
        if p in self.CLEAN_ALIASES:
            return super().translate_path(self.CLEAN_ALIASES[p])
        if p not in ('', '/') and not os.path.splitext(p)[1]:
            candidate = super().translate_path(p.rstrip('/') + '.html')
            if os.path.isfile(candidate):
                return candidate
        return super().translate_path(path)

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, PATCH, PUT, DELETE, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type, Authorization')
        self.end_headers()

    # Files that must never be served to a browser (passwords, source, databases, logs, backups).
    PRIVATE_PATTERNS = re.compile(
        r'(^|/)(admin_users\.json|active_price_alerts\.json|server\.py|\.env[^/]*|.*\.(py|pyc|sqlite\d?|sqlite-\w+|db|log|ipynb|csv|xlsx|pptx|tar\.gz|zip|command))$'
        # backup and editor copies of any file (server.py.bak would hand out the server's source), like firebase.json's *.backup.*
        r'|(\.(bak|orig|old|swp|swo|tmp)|~)$|\.backup(\.|$)'
        r'|^/(functions|flight_ml_collector|scraper|offer_contract|scratch|previews|frontend|__pycache__|backup[^/]*|_to_delete)(/|$)'
        r'|^/data/(?!(?:home-fare-snapshot|regions)\.json$)[^/]+$'
        r'|(^|/)\.', re.I)

    def _is_private(self, path):
        clean = urllib.parse.unquote(path or '/')
        return bool(self.PRIVATE_PATTERNS.search(clean))

    def do_HEAD(self):
        if self._is_private(urllib.parse.urlparse(self.path).path):
            self.send_response(404)
            self.end_headers()
            return
        super().do_HEAD()

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        if self._is_private(parsed.path):
            self.send_response(404)
            self.send_header('Content-Length', '0')
            self.end_headers()
            return
        if parsed.path == '/api/date-fares':
            params = urllib.parse.parse_qs(parsed.query)
            try:
                result = get_cached_date_fares(
                    params.get('from', [''])[0].upper().strip(),
                    params.get('to', [''])[0].upper().strip(),
                    params.get('start', [''])[0].strip(),
                    params.get('days', ['7'])[0],
                    params.get('cabin', ['economy'])[0].strip())
                status = 200
            except (ValueError, TypeError, OverflowError):
                result = {"error": "Choose a valid route, date range and cabin"}
                status = 400
            body = json.dumps(result).encode('utf-8')
            self.send_response(status)
            self.send_header('Content-Type', 'application/json; charset=utf-8')
            self.send_header('Cache-Control', 'no-store')
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        elif parsed.path == '/api/route-price-history':
            params = urllib.parse.parse_qs(parsed.query)
            orig = params.get('from', ['DEL'])[0].strip().upper()
            dest = params.get('to', ['DXB'])[0].strip().upper()
            departure = params.get('date', [''])[0].strip()
            carrier = params.get('carrier', [''])[0].strip().upper()
            current_fare_str = params.get('current', [''])[0].strip()

            if not re.fullmatch(r'[A-Z]{3}', orig) or not re.fullmatch(r'[A-Z]{3}', dest):
                orig, dest = 'DEL', 'DXB'

            gh_body = _google_route_history(orig, dest, departure, carrier, current_fare_str)
            use_google = bool(gh_body and gh_body.get('days'))
            refresh_requested = False
            if gh_body and gh_body.get('refresh'):
                # Gap or no history for this date: leave a note for refresh_requested_history.py (26 Nov 2026).
                try:
                    if os.path.join(DIRECTORY, 'flight_ml_collector') not in sys.path:
                        sys.path.append(os.path.join(DIRECTORY, 'flight_ml_collector'))
                    import history_requests
                    refresh_requested = history_requests.add(orig, dest, departure)
                except Exception as req_err:
                    print(f"Fare history request not saved: {req_err}")
            db_path = os.path.join(DIRECTORY, 'flight_ml_collector', 'live_quotes.sqlite')
            days = []
            if os.path.isfile(db_path) and not use_google:
                try:
                    with sqlite3.connect(f'file:{db_path}?mode=ro', uri=True, timeout=5) as db:
                        rows = []
                        # 1. Try exact departure date if given
                        if departure and re.fullmatch(r'\d{4}-\d{2}-\d{2}', departure):
                            rows = db.execute('''
                                SELECT substr(s.started_at, 1, 10) AS observed_day,
                                       ROUND(MIN(o.total_amount), 0) AS lowest_price,
                                       COUNT(*) AS observation_count
                                FROM searches s JOIN observations o ON o.search_id = s.id
                                WHERE s.query_key = ? AND o.stage = 'search'
                                  AND o.currency = 'INR' AND o.total_amount > 0
                                GROUP BY observed_day ORDER BY observed_day ASC
                            ''', (f'{orig}-{dest}|{departure}',)).fetchall()

                        # 2. Try carrier-specific historical observations if available
                        if (not rows or len(rows) < 4) and carrier:
                            carrier_rows = db.execute('''
                                SELECT substr(observed_at, 1, 10) AS observed_day,
                                       ROUND(MIN(price), 0) AS lowest_price,
                                       COUNT(*) AS observation_count
                                FROM v_flight_observations
                                WHERE origin = ? AND destination = ? AND carrier_code = ?
                                  AND currency = 'INR' AND price > 0
                                GROUP BY observed_day ORDER BY observed_day ASC
                            ''', (orig, dest, carrier)).fetchall()
                            if len(carrier_rows) >= 3:
                                rows = carrier_rows

                        # 3. Fallback to route-level past observations across searches
                        if not rows or len(rows) < 4:
                            route_rows = db.execute('''
                                SELECT substr(s.started_at, 1, 10) AS observed_day,
                                       ROUND(MIN(o.total_amount), 0) AS lowest_price,
                                       COUNT(*) AS observation_count
                                FROM searches s JOIN observations o ON o.search_id = s.id
                                WHERE s.query_key LIKE ? AND o.stage = 'search'
                                  AND o.currency = 'INR' AND o.total_amount > 0
                                GROUP BY observed_day ORDER BY observed_day ASC
                            ''', (f'{orig}-{dest}%',)).fetchall()
                            if route_rows:
                                rows = route_rows

                        # 4. Fallback to v_flight_observations for origin/dest
                        if not rows:
                            rows = db.execute('''
                                SELECT substr(observed_at, 1, 10) AS observed_day,
                                       ROUND(MIN(price), 0) AS lowest_price,
                                       COUNT(*) AS observation_count
                                FROM v_flight_observations
                                WHERE origin = ? AND destination = ?
                                  AND currency = 'INR' AND price > 0
                                GROUP BY observed_day ORDER BY observed_day ASC
                            ''', (orig, dest)).fetchall()

                        days = [{'date': day, 'price': int(price), 'observation_count': count}
                                for day, price, count in rows]
                except Exception as db_err:
                    print(f"⚠️ SQLite history query notice: {db_err}")
                    days = []

            # Ensure today's live quoted fare is included
            today_str = datetime.date.today().isoformat()
            if current_fare_str:
                try:
                    c_price = int(float(current_fare_str))
                    # If today exists, update it to the exact chosen flight fare; otherwise append
                    found = False
                    for d in days:
                        if d['date'] == today_str:
                            d['price'] = c_price
                            found = True
                            break
                    if not found and c_price > 0:
                        days.append({'date': today_str, 'price': c_price, 'observation_count': 1})
                except ValueError:
                    pass

            reply = gh_body if use_google else {
                'status': 'success',
                'route': f'{orig}-{dest}',
                'carrier': carrier,
                'departure_date': departure,
                'currency': 'INR',
                'source': 'live_quotes_sqlite',
                'days': days,
                'history_status': ('stale' if days else 'none') if gh_body and gh_body.get('refresh') else 'fresh',
                'refresh': bool(gh_body and gh_body.get('refresh')),
            }
            reply['refresh_requested'] = refresh_requested
            body = json.dumps(reply).encode('utf-8')
            self.send_response(200)
            self.send_header('Content-Type', 'application/json; charset=utf-8')
            self.send_header('Cache-Control', 'no-store')
            self.send_header('Access-Control-Allow-Origin', '*')
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        elif parsed.path == '/api/fare-verdict':
            params = urllib.parse.parse_qs(parsed.query)
            orig = params.get('from', [''])[0].strip().upper()
            dest = params.get('to', [''])[0].strip().upper()
            if not re.fullmatch(r'[A-Z]{3}', orig) or not re.fullmatch(r'[A-Z]{3}', dest):
                result = {"status": "unavailable", "reason": "invalid_input"}
            else:
                try:
                    result = fare_verdict(orig, dest, params.get('date', [''])[0].strip(), params.get('current', ['0'])[0].strip())
                except Exception as verdict_err:
                    print(f"⚠️ Fare verdict notice: {verdict_err}")
                    result = {"status": "unavailable", "reason": "error"}
            body = json.dumps(result).encode('utf-8')
            self.send_response(200)
            self.send_header('Content-Type', 'application/json; charset=utf-8')
            self.send_header('Cache-Control', 'no-store')
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        elif parsed.path == '/api/fares':
            status, result = local_fare_search(urllib.parse.parse_qs(parsed.query))
            body = json.dumps(result, default=str).encode('utf-8')
            self.send_response(status)
            self.send_header('Content-Type', 'application/json; charset=utf-8')
            self.send_header('Cache-Control', 'no-store')
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        elif parsed.path == '/api/scrape-flights':
            params = urllib.parse.parse_qs(parsed.query)
            orig = params.get('from', ['DEL'])[0].upper().strip()
            dest = params.get('to', ['NRT'])[0].upper().strip()
            date_val = params.get('date', [''])[0].strip()
            cabin = params.get('cabin', ['economy'])[0].strip()

            result = scrape_google_flights_live(orig, dest, date_val, cabin)
            if predict_flight_decision and result.get("live") and result.get("flights"):
                try:
                    pred = predict_flight_decision(
                        origin=orig,
                        destination=dest,
                        departure_date=result.get("departureDate") or date_val,
                        flight_offers=result.get("flights", []),
                    )
                    # Customer-safe fields only: no rupee estimate, no confidence figure.
                    result = dict(result, ml_prediction=customer_view(pred))
                except Exception as ml_err:
                    print(f"ML inference attach warning: {ml_err}")

            body = json.dumps(result, indent=2).encode('utf-8')
            self.send_response(200)
            self.send_header('Content-Type', 'application/json; charset=utf-8')
            self.send_header('Access-Control-Allow-Origin', '*')
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        elif parsed.path == '/api/ml/predict':
            params = urllib.parse.parse_qs(parsed.query)
            orig = params.get('from', ['DEL'])[0].upper().strip()
            dest = params.get('to', ['BOM'])[0].upper().strip()
            date_val = params.get('date', [''])[0].strip()
            price_str = params.get('price', [None])[0]
            hurdle_str = params.get('hurdle', ['250'])[0]

            try:
                hurdle = float(hurdle_str)
            except (ValueError, TypeError):
                hurdle = 250.0

            try:
                price = float(price_str) if price_str is not None else None
            except (ValueError, TypeError):
                price = None

            if predict_flight_decision and price and re.fullmatch(r'\d{4}-\d{2}-\d{2}', date_val) \
                    and re.fullmatch(r'[A-Z]{3}', orig) and re.fullmatch(r'[A-Z]{3}', dest):
                try:
                    pred = predict_flight_decision(
                        origin=orig,
                        destination=dest,
                        departure_date=date_val,
                        current_price=price,
                        hurdle_threshold=hurdle
                    )
                    body = json.dumps(customer_view(pred), indent=2).encode('utf-8')
                    status = 200
                except Exception as ex:
                    body = json.dumps({"status": "error", "message": str(ex)}, indent=2).encode('utf-8')
                    status = 500
            elif not predict_flight_decision:
                body = json.dumps({"status": "error", "message": "ML engine unavailable"}, indent=2).encode('utf-8')
                status = 503
            else:
                body = json.dumps({"status": "error", "message": "Give from, to, date (YYYY-MM-DD) and price"}, indent=2).encode('utf-8')
                status = 400

            self.send_response(status)
            self.send_header('Content-Type', 'application/json; charset=utf-8')
            self.send_header('Access-Control-Allow-Origin', '*')
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        elif parsed.path in ('/api/run-cron-checks', '/api/test-notification'):
            # Retired with price alerts (2026-11-03). /api/test-notification could message any phone or email.
            body = json.dumps({"success": False, "error": "Price alerts have been retired."}).encode('utf-8')
            self.send_response(410)
            self.send_header('Content-Type', 'application/json; charset=utf-8')
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        elif parsed.path == '/api/flight-bookings' or parsed.path.startswith('/api/flight-bookings/'):
            self._retired_bookings_api()
        elif parsed.path == '/api/admin/users':
            body = json.dumps({"success": False, "error": "Admin sign-in now uses Firebase. This endpoint has been retired."}).encode('utf-8')
            self.send_response(410)
            self.send_header('Content-Type', 'application/json; charset=utf-8')
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        elif parsed.path == '/api/upload' or parsed.path.startswith('/api/upload/'):
            # Existing upload handler
            self.send_response(200)
            self.end_headers()
        else:
            super().do_GET()

    def do_POST(self):
        parsed = urllib.parse.urlparse(self.path)
        content_length = int(self.headers.get('Content-Length', 0))
        post_body = self.rfile.read(content_length)
        data = {}
        if post_body:
            try:
                data = json.loads(post_body.decode('utf-8'))
            except Exception:
                data = {}

        if parsed.path == '/api/ml/predict':
            orig = str(data.get('from', 'DEL')).upper().strip()
            dest = str(data.get('to', 'BOM')).upper().strip()
            date_val = str(data.get('date', '')).strip()
            try:
                price = float(data['price']) if data.get('price') is not None else None
            except (ValueError, TypeError):
                price = None
            try:
                hurdle = float(data.get('hurdle', 250.0))
            except (ValueError, TypeError):
                hurdle = 250.0
            offers = data.get('offers', [])

            if predict_flight_decision and re.fullmatch(r'\d{4}-\d{2}-\d{2}', date_val) \
                    and re.fullmatch(r'[A-Z]{3}', orig) and re.fullmatch(r'[A-Z]{3}', dest) and (price or offers):
                try:
                    pred = predict_flight_decision(
                        origin=orig,
                        destination=dest,
                        departure_date=date_val,
                        current_price=price,
                        flight_offers=offers if isinstance(offers, list) else None,
                        hurdle_threshold=hurdle
                    )
                    body = json.dumps(customer_view(pred), indent=2).encode('utf-8')
                    status = 200
                except Exception as ex:
                    body = json.dumps({"status": "error", "message": str(ex)}, indent=2).encode('utf-8')
                    status = 500
            elif not predict_flight_decision:
                body = json.dumps({"status": "error", "message": "ML engine unavailable"}, indent=2).encode('utf-8')
                status = 503
            else:
                body = json.dumps({"status": "error", "message": "Give from, to, date (YYYY-MM-DD) and price or offers"}, indent=2).encode('utf-8')
                status = 400

            self.send_response(status)
            self.send_header('Content-Type', 'application/json; charset=utf-8')
            self.send_header('Access-Control-Allow-Origin', '*')
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return

        if parsed.path == '/api/flight-bookings' or parsed.path.startswith('/api/flight-bookings/'):
            self._retired_bookings_api()

        elif parsed.path in ('/api/admin/login', '/api/admin/signup'):
            body = json.dumps({"success": False, "error": "Admin sign-in now uses Firebase. This endpoint has been retired."}).encode('utf-8')
            self.send_response(410)
            self.send_header('Content-Type', 'application/json; charset=utf-8')
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        else:
            self.send_response(404)
            self.end_headers()

    def do_PATCH(self):
        if urllib.parse.urlparse(self.path).path.startswith('/api/flight-bookings'):
            self._retired_bookings_api()
            return
        self.send_response(404)
        self.end_headers()

    def _retired_bookings_api(self):
        # Retired 2026-11-03: these endpoints read and wrote data/flight_bookings.json with no sign-in
        # check. Bookings live in Firestore only (admin.html and checkout use it directly).
        body = json.dumps({"success": False, "error": "Bookings are stored in Firestore. This endpoint has been retired."}).encode('utf-8')
        self.send_response(410)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def end_headers(self):
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, PATCH, PUT, DELETE, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type, Authorization')
        self.send_header('Cache-Control', 'no-cache, no-store, must-revalidate')
        super().end_headers()

class ThreadedHTTPServer(socketserver.ThreadingMixIn, socketserver.TCPServer):
    allow_reuse_address = True
    daemon_threads = True

if __name__ == '__main__':
    os.chdir(DIRECTORY)
    with ThreadedHTTPServer((os.getenv('HOST', '127.0.0.1'), PORT), Handler) as httpd:   # this Mac only; set HOST=0.0.0.0 to share on Wi-Fi
        print(f" Unified Flyvis Server running at http://localhost:{PORT} (this Mac only)")
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            pass
