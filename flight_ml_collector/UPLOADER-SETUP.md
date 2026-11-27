# Google fare history → Firestore: setup

The Google collector keeps running on this Mac. `upload_google_history.command` copies what it saved into Firestore, so the hosted site and the booking engine can use it. Nothing scrapes Google from Firebase.

## What it feeds
- **Price-history chart** on the review screen (`/api/route-price-history`).
- **Fare verdict** in the admin (`/api/fare-verdict`).
- **The booking engine's wait model** (Challenger C, advice only). When there aren't enough TripJack prices yet, it uses Google's daily prices for that flight date, which is what it was trained on. The advice records `priceSource: google` or `tripjack`.

Google's prices are never shown or charged as a fare.

## One-time setup (about 10 minutes)
1. **Create a key that can only use the database.** Google Cloud console → project **fly-s-8baec** → IAM & Admin → **Service accounts** → **Create service account**:
   - Name: `fare-history-uploader`.
   - Role: **Cloud Datastore User** (nothing else).
   - Open it → **Keys** → **Add key** → **JSON**. A file downloads.

   Don't use the Firebase "Admin SDK" key: it can do anything in the project.
2. **Put the key outside the website folder.** In Terminal:
   ```
   mkdir -p ~/.flyvo && mv ~/Downloads/fly-s-8baec-*.json ~/.flyvo/uploader-key.json && chmod 600 ~/.flyvo/uploader-key.json
   ```
   The uploader refuses a key inside the website folder, because it could be published with the site. If the key ever leaks, delete it in the console and make a new one.
3. **Install the Firebase library** (once):
   ```
   /Library/Frameworks/Python.framework/Versions/3.13/bin/python3 -m pip install firebase-admin
   ```
4. **First upload:** double-click `upload_google_history.command` in the visa folder.
   - The first run sends about 20,500 documents: every departure from 3 days ago to a year ahead, plus about 730 routes. That's around Firestore's free 20,000 writes a day, so it costs nothing (or a few paise).
   - Later runs send only what changed.
   - To check first without writing anything: `python3 flight_ml_collector/upload_google_history.py --dry-run`
5. **Make it automatic (every 3 hours):**
   ```
   cp flight_ml_collector/com.flyvo.google_history_upload.plist ~/Library/LaunchAgents/
   launchctl load ~/Library/LaunchAgents/com.flyvo.google_history_upload.plist
   ```
   The log is in `flight_ml_collector/google_upload.log`. To stop it: `launchctl unload ~/Library/LaunchAgents/com.flyvo.google_history_upload.plist`.
6. **Let old departures clean themselves up** (once):
   ```
   gcloud firestore fields ttls update expireAt --collection-group=google_history --enable-ttl --project=fly-s-8baec
   ```
7. **Publish** when you're ready: `firebase deploy --only functions:fares,hosting`. This adds the `routePriceHistory` and `fareVerdict` functions and their `/api/...` routes. No security-rule change is needed, because browsers can't read these collections; only the functions can.

## Booked flights get fresh prices
Before each upload, `refresh_booked_history.py` reads the paid-but-not-yet-booked flights:
- It only reads route, date and status from `flight_bookings`, and only flights 15–60 days out.
- It makes one Google search per flight date, at most once every 20 hours and at most 30 searches per run.
- One search returns about 60 days of history, enough for the model.

Run `python3 flight_ml_collector/refresh_booked_history.py --plan` to see what it would search.

## Which routes are searched: `flight_ml_collector/routes.json`
One file you can edit. Routes are written `"COK-DXB"`, one per line, one direction each.
- **`every_12_hours`** (56 routes): departures every 5 days up to 60 days ahead, searched every 12 hours by `collect_fixed_dates.py`. This builds an unbroken price history for each date. Edits apply at the next sweep, no restart needed.
- **`nightly`** (592 routes): one departure 10 days ahead per route, every night, by `run_backfill.command`. Each search returns ~60 days of history; this is the model's training data.
- **`from_customer_searches`** (automatic, don't edit): once a day, `sync_searched_routes.py` reads the routes customers searched on the site in the last 30 days (Firestore `fare_history`). It adds the busiest ones that aren't already on the nightly list, up to `max_from_customer_searches` (100). The nightly backfill searches them too.
- Booked flights are searched separately (see above), whatever list they're on.

If `routes.json` is missing or has a typo, the collectors use their built-in lists and print a warning, so collection never stops. Run `python3 flight_ml_collector/sync_searched_routes.py --plan` to see what it would add.

**12-hourly collector stopped?** Double-click `restart_12h_collector.command`. It shows when each collector last saved prices and whether the 12-hourly one is scheduled, then restarts it after you type YES.

## Health warnings
- **Every upload run (every 3 hours) sends a short report** to Firestore (`system_settings/google_history_status`): when each collector last saved prices, how many Google searches failed in the last 24 hours, and any pause.
- **Admin → Fare watch** shows it under "Price history from the Mac". **Admin → Today** shows a warning line only when something's wrong.
- **The admin works out how long ago the Mac last reported.** So if the Mac is asleep, off or offline (and can't send anything), it still shows "Needs attention" after 12 hours.
- **The Mac also shows a notification** (at most once every 6 hours per problem) when:
  - the 12-hourly collector hasn't saved prices for over 26 hours
  - the nightly backfill hasn't saved prices for over 36 hours
  - 30% or more of the last 24 hours' Google searches failed
  - searches are paused

## When Google refuses: the shared pause
- **What triggers it:** any collector seeing several refused or failed answers in a row. That's 5 for the 12-hourly collector, 3 for the nightly backfill and the booked-flight refresh.
- **What happens:** **all** of them stop searching Google. The first pause lasts 6 hours; another within 48 hours doubles it (12, then at most 24 hours). Carrying on would make a block worse and can flag your home connection.
- **If answers can't be read** (Google changed its page), the pause message says so. Then run `pip install -U fast-flights` (and check the collector still parses) before resuming.
- **The pause is stored in** `flight_ml_collector/.google_pause.json`. Delete that file to resume early. The 12-hourly collector retries 10 minutes after a pause ends.

## Keep in mind
- **The Mac must be on and awake.** If it isn't, uploads pause and the site keeps showing the last history. The chart and verdict simply hide when there's no data.
- **The collectors need to be running for fresh prices.** The 12-hourly collector last saved prices on 6 Nov; only the nightly backfill has run since then. Use `restart_12h_collector.command`.
- **Scraping Google is against Google's terms.** It runs from your home connection and stays separate from the Firebase project.
