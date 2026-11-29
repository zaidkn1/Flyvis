#!/bin/bash
# Checks whether private files are publicly downloadable from the live Flyvis site.
# Prints only the HTTP status and size for each path (no file contents). Output: scratch/live_site_check.txt
cd "$(dirname "$0")" || exit 1
mkdir -p scratch
SITE="https://fly-s-8baec.web.app"
{
  echo "=== $(date) — $SITE"
  for p in index.html .git/HEAD .git/config .git/index admin_users.json server.py active_price_alerts.json \
           data/flight_bookings.json data/payment_transactions.json functions/index.js functions/package.json \
           scratch/make_full_js.py scrape_atlys.py cloudflared README.md frontend/package.json \
           offer_contract/validator.py previews/payment.html; do
    code=$(curl -s -o /tmp/flyvis_check_body -w "%{http_code}" --max-time 20 "$SITE/$p")
    size=$(wc -c < /tmp/flyvis_check_body | tr -d ' ')
    note=""
    # A Firebase 404 or the site's own 404 page means "not public".
    if [ "$code" = "200" ] && grep -qi "<html" /tmp/flyvis_check_body && [ "$p" != "index.html" ] && [ "$p" != "previews/payment.html" ]; then note="(HTML page, probably the 404 page)"; fi
    if [ "$p" = "admin_users.json" ] && [ "$code" = "200" ]; then
      grep -qi "password" /tmp/flyvis_check_body && note="$note CONTAINS THE WORD 'password'"
    fi
    printf "%-34s %s  %8s bytes %s\n" "$p" "$code" "$size" "$note"
  done
  rm -f /tmp/flyvis_check_body
} 2>&1 | tee scratch/live_site_check.txt
echo; echo "Saved to scratch/live_site_check.txt. You can close this window."
