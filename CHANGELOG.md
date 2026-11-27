# Flyvo change log

**One shared log for every chat working on Flyvo.** Before starting, read the newest entries. After each change, add a line at the top of today's section: time (IST), what changed, backup folder. Newest first. Nothing here is deployed unless it says so: Zaid deploys himself.

Where it lives: `~/Documents/visa/CHANGELOG.md` (master copy; not published, hosting ignores `*.md`) and the Flyvo project doc `claude/flyvo-changelog.md` (copy).

Times for 24–27 Nov are from the chat; earlier rows come from the backup folders' times (the backup is made just before the change).

## Fri 27 Nov

| Time (IST) | What | Backup |
|---|---|---|
| 14:58 | Fare history request check was failing every 10 min since it was started (macOS: launchd's bash can't read ~/Documents, "Operation not permitted"). Both Mac schedules now run Python directly: `com.flyvo.history_requests` (10 min) and `com.flyvo.google_history_upload` (3 h, new `flight_ml_collector/upload_cycle.py`, so the 14:20 collector's prices get uploaded automatically). `start_history_requests.command` installs both. Zaid to re-run it. | `backup_r202_launchd_20261127` |
| 14:54 | Zaid re-ran `start_history_requests.command`: request check runs (no errors) and the 3-hourly upload ran by itself (428 records, today's 14:20 collector included). Graph done on localhost; live site waits on Blaze + functions deploy. | — |
| 14:53 | **TripJack UAT certification done.** Zaid sent the 15-case zip; TripJack replied not to worry about cases 6 and 10 (they are waived). Next: production credentials, IPv4 whitelisting, then `--cancel-all` on test bookings. | — |
| 13:30 | Started this change log (Mac `CHANGELOG.md` + project doc). | — |
| 12:54 | Uploader health check now watches the daily airline collector (14:20) and its whole-route searches, instead of the retired 12-hourly and nightly collectors. Admin Fare watch shows the new names (`upload_google_history.py`, `js/admin-app.js`, `admin.html` ?v=20261127ah1). | `backup_r201_airlinehealth_20261127` |
| 12:45 | Checked collectors: the airline collector replaced both old ones and runs daily; 15–24 Nov it saved almost no whole-route searches (the chart's gap), normal since 25 Nov. Decision: **don't** restart `restart_12h_collector` / `run_backfill`. | — |
| 12:38 | First Google history upload from the Mac to Firestore (14,895 records). Booked-flight refresh fetched COK-DXB 23 Dec (a booking marked paid, not booked — Zaid to check it's a test). | — |
| 12:35 | Installed `firebase-admin` on the Mac (Python 3.13). | — |
| 12:24 | Uploader key saved at `~/.flyvo/uploader-key.json` (key `9f280d17…`). First key (`f334f297…`) was shared in chat → to be deleted. | — |
| 09:40 | Created service account `fare-history-uploader` with **Cloud Datastore User** only (first try "IAM policy update failed", retry worked). | — |

## Thu 26 Nov

| Time (IST) | What | Backup |
|---|---|---|
| ~21:40 | **TripJack certification, rebook fix** (`flight_ml_collector/tripjack_certify.py`): a rebook now skips the airline whose earlier booking stayed PENDING (8 tests pass). Run result: **15 of 17** cases SUCCESS on TripJack's test server. Case 6 (DXB-BKK 5A3C2I direct) stays PENDING with Fly Dubai (two stuck bookings, one is TJS118303463839) and every Emirates fare gets review error 1000; case 10 (DEL-BOM-DEL 3A2C return) gets error 1000 on every Air India fare. Email to TripJack drafted (attach the 15-case zip, ask which airline/fare works). **Not yet sent.** | — (older copy: staged r194) |
| ~evening | TripJack certification script and one-double-click launcher built and run on the test server: `tripjack_certify.py`, `run_tripjack_certify.command`, output in `tripjack_cert_logs/` (zip `Tripjack API Logs Submission Final.zip`, 15 cases x 8 JSON files). Fixes along the way: checksum-valid GSTIN, person-style PAN, return must leave from the airport the onward arrives at, PENDING bookings refreshed not re-booked. Test bookings still open on TripJack's test server; later run `--cancel-all`. | — |
| 23:05 | Fare chart: "Updating prices after …" pill, dotted line over gap days, "Price history on its way" when empty; re-checks every 3 min (`js/flight_review.js`, `css/flight_review.css`). | `backup_r200_gapnote_20261126` |
| 22:59 | Fare history request queue: site leaves `history_requests` notes for gaps; Mac script fetches them every 10 min (`google_history.py`, `main.py`, `server.py`, `history_requests.py`, `refresh_requested_history.py`, `start_history_requests.command`, plist, `firestore.rules`). | `backup_r199_historyqueue_20261126` |
| 22:45 | Localhost fare chart reads `fare_summary.sqlite` (old file stopped 6 Nov) (`server.py`). | `backup_r198_history_20261126` |
| 22:41 | Payment step fits one screen, 12px minimum text, compact sticky summary; card icon overlap fixed. | `backup_r197_paylayout_20261126` |

## Wed 25 Nov

| Time (IST) | What | Backup |
|---|---|---|
| 20:19 | Smart Booking build: 21/14-day rules, engine books by 14/7 days, fee ₹299+₹149 / ₹899+₹399 at payment step, credits share 100%/80%, admin + My Flights credit lines, home FAQ. | `backup_r196_smartbook_20261125` |
| 19:51 | Cookie banner + Google Analytics consent (`js/fv-consent.js`, 9 pages, footer "Cookie settings"); hidden until `GA_ID` set. | `backup_r195_consent_20261125` |
| — | Policies: tracked-change Word files sent (Refund & Cancellation, Privacy, Cookie): Flyvo Credits, 14-day deadline, attestation removed, outside services named. | — |
| — | Decisions: Smart Booking windows, fees, credits rules, no bookings until engine decided (see `claude/flyvo-todo.md`). | — |

## Tue 24 Nov (this chat)

| Time (IST) | What | Backup |
|---|---|---|
| 18:59 | Airline job now also does the 75-day far-ahead search (old `run_backfill_far`) once per route per 4-night cycle, saved as source `backfill_far`; `--no-far` skips it (`backfill_airline_history.py`, tests). Runs automatically with the 14:20 job. | `backup_r189_far_20261124` |
| 18:54 | Airline job covers **all routes** on a 4-night rotation: one whole-route search per route plus one per airline, lead 10 days (`google_airline_history.py`, `backfill_airline_history.py`, tests). | `backup_r188_allroutes_20261124` |
| 18:27 | Broken photos hidden instead of "?" icon (`js/site-header.js`). | `backup_r194_brokenimg_20261124` |
| 18:04 | Flights calendar / travellers box scroll into view above the tab bar; no square box in home Visas field. | `backup_r193_popups_20261124` |
| 16:23 | Home airport list and date picker no longer cut off; left-aligned. | `backup_r192_dropdown_20261124` |
| 16:13 | Clean addresses (no `.html`), redirects, 228 links, sitemap/robots. | `backup_r191_cleanurls_20261124` |

## Earlier (from backup folders)

Labels are the backup folder names; see `claude/flyvo-todo.md` "Done …" sections and the folders themselves for details.

**Sun 01 Nov**

| Time (IST) | Backup | Files changed |
|---|---|---|
| 12:27 | `results_2026-11-01` | server.py, js/flight_results_motion.js, js/flight_choice.js, flight_ml_collector/live_google_collector.py … |

**Mon 02 Nov**

| Time (IST) | Backup | Files changed |
|---|---|---|
| 00:26 | `r63` | index.html, home-work.js, home-work.css |
| 00:34 | `r64` | demo-explore.html, index.html, home-work.js, home-work.css |
| 00:46 | `r65` | demo-explore.html, index.html, demo-destination.html, site-header.css … |
| 00:52 | `r66` | site-header.css, site-header.js |
| 01:01 | `r67` | admin-payment-history.html, admin-email-templates.html, demo-explore.html, index.html … |
| 01:08 | `r68` | index.html, home-work.js, calm-type.css |
| 19:18 | `r69` | admin-payment-history.html, admin-email-templates.html, demo-explore.html, index.html … |
| 19:22 | `r70` | site-header.css, site-header.js |
| 19:41 | `r71` | flight_wizard.js, flight_traveler.js, flight_traveler.css, flight-fares.html |
| 19:49 | `r72` | flight_traveler.js, flight_traveler.css, flight-fares.html |
| 22:14 | `r73` | admin_team.js, flight_wizard.js, admin-payment-history.html, admin-email-templates.html … |
| 22:25 | `r74` | firestore.rules, admin_team.js, flight_wizard.js, admin_flight_booking_manual_update.js … |
| 22:29 | `r75` | scrape_atlys.py, seed_data.js |
| 22:45 | `r76` | admin-visa-cleanup.html, flight_wizard.js, admin-payment-history.html, admin-email-templates.html … |
| 23:36 | `r77` | firestore.rules, admin.html, my-wallet.html, index.js … |

**Tue 03 Nov**

| Time (IST) | Backup | Files changed |
|---|---|---|
| 01:02 | `r78_ml_20261103` | collect_fixed_dates.py, live_google_collector.py, server.py, predict_engine.py … |
| 01:13 | `r79_fakefares_20261103` | flight_wizard.js, flight_choice.js |
| 01:21 | `r80_bookings_20261103` | flights_network.js, flight_wizard.js, server.py, flights_live_api.js |
| 01:24 | `r81_pnr_20261103` | flight_wizard.js |
| 01:45 | `r82_alerts_20261103` | firestore.rules, server.py, active_price_alerts.json, auth.js … |
| 02:02 | `r83_cleanup_20261103` | index.js, firebase.json |
| 14:38 | `r84_arrivalcard_20261103` | arrival-card.html, visa-detail.html, detail.js |
| 14:59 | `retired_20261103` | js/admin_team.js, js/admin_flight_booking_manual_update.js, js/admin_visas.js, js/admin_flight_bookings.js … |
| 15:30 | `r85_fields_20261103` | server.py, arrival-card-modal-fun.css, passport_reader.js, arrival-card.html … |
| 18:43 | `r78` | site-header.css, site-header.js |
| 20:58 | `r79` | admin-visa-cleanup.html, admin-payment-history.html, admin-email-templates.html, demo-explore.html … |

**Fri 06 Nov**

| Time (IST) | Backup | Files changed |
|---|---|---|
| 12:50 | `r86_mobile_tabbar_20261103` | check_tripjack_seats.command.bak, demo-explore.html, index.html, demo-destination.html … |
| 13:05 | `r87_fares_20261106` | server.py, js/flight_wizard.js, js/flight_results_search.js, js/flight_choice.js … |
| 19:00 | `r88_farecheck_20261106` | server.after-step3-with-log.py, server.py, css/fv-fares.css, _new.md5 … |
| 19:11 | `r89_reviewlayout_20261106` | css/fv-fares.css, js/fv-fare-check.js, js/flight_review.js, _css/fv-fares.css … |
| 19:17 | `r90_farelock_20261106` | css/fv-fares.css, js/fv-fare-check.js, js/flight_payment.js, _css/fv-fares.css … |
| 19:30 | `r91_continuecheck_20261106` | css/fv-fares.css, js/fv-fare-check.js, _css/fv-fares.css, _js/fv-fare-check.js … |
| 23:37 | `r92_bookingengine_20261106` | _new2/functions_py/booking_engine.py, _new2/functions_py/tests/test_booking_engine.py, _new3/functions_py/tests/test_booking_engine.py, _new3/functions_py/booking_runner.py … |

**Sat 07 Nov**

| Time (IST) | Backup | Files changed |
|---|---|---|
| 15:06 | `r93_modeladvice_20261107` | _new_snap/functions_py/fare_cache.py, _new_snap/functions_py/tests/test_wait_model.py, admin.html, js/admin-app.js |
| 15:57 | `r95_nocards_20261107` | js/flight_wizard.js, js/auth.js, js/cards_data.js, js/flight_payment.js … |
| 16:04 | `r96_markup_20261107` | admin.html, js/fv-fare-check.js, js/admin-app.js, functions_py/tests/test_markup.py … |
| 17:14 | `r97_farerules_20261107` | admin.html, js/fv-fare-check.js, js/admin-app.js, functions_py/tests/test_policy.py … |
| 17:31 | `r88_search_20261107` | fv-search-fix.r88.js, flight-fares.html |

**Sun 08 Nov**

| Time (IST) | Backup | Files changed |
|---|---|---|
| 20:01 | `r98_pricechange_20261108` | js/fv-fare-check.js, js/my_flights.js, js/admin-app.js, functions_py/booking_engine.py … |

**Mon 09 Nov**

| Time (IST) | Backup | Files changed |
|---|---|---|
| 00:07 | `r94_backfill_20261107` | backfill_google_history.py, run_backfill.command |
| 23:00 | `r99_routes_20261109` | backfill_google_history.py, run_backfill.command |

**Tue 10 Nov**

| Time (IST) | Backup | Files changed |
|---|---|---|
| 18:28 | `r100_study_20261110` | wait_policy_study.py |
| 18:50 | `r101_farout_20261110` | js/flight_wizard.js, js/admin-app.js, functions_py/booking_engine.py, functions_py/tests/test_price_change.py … |
| 19:16 | `r102_oneway_20261110` | js/flight_wizard.js, js/admin-app.js, flight-fares.html, admin.html |
| 22:48 | `r103_googlehistory_20261110` | functions_py/tests/test_main.py, functions_py/booking_runner.py, functions_py/main.py, firebase.json |
| 23:02 | `r104_routes_20261110` | collect_fixed_dates.py, backfill_google_history.py, upload_google_history.command |
| 23:39 | `r105_health_20261110` | collect_fixed_dates.py, admin.html, refresh_booked_history.py, upload_google_history.py … |

**Wed 11 Nov**

| Time (IST) | Backup | Files changed |
|---|---|---|
| 18:48 | `r105_cleanprices_20261111` | orig_artifacts/challenger_c_wait_model.joblib, orig_artifacts/challenger_c_wait_model.json, flight_ml_collector/challengers/artifacts/challenger_c_wait_model.joblib, flight_ml_collector/challengers/artifacts/challenger_c_wait_model.json … |

**Thu 12 Nov**

| Time (IST) | Backup | Files changed |
|---|---|---|
| 18:29 | `r106_farsearch_20261112` | route_list.py, backfill_google_history.py, run_backfill.command, routes.json |
| 19:14 | `r106_home_20261112` | index.html |
| 19:24 | `r107_home_20261112` | home-hero-b.css, index.html |
| 19:29 | `r108_home_20261112` | home-hero-b.css, index.html |
| 19:46 | `r109_video_20261112` | home-hero-b.css, index.html |
| 20:08 | `r110_video_20261112` | index.html |
| 21:13 | `r111_video3_20261112` | index.html, css/home-hero-b.css |

**Fri 13 Nov**

| Time (IST) | Backup | Files changed |
|---|---|---|
| 01:11 | `r107_wallet_20261113` | wallet.after-first-fix.js, demo-explore.html, index.html, demo-destination.html … |
| 01:13 | `r112_logo_20261113` | admin-visa-cleanup.html, fv-wallet.js, admin-payment-history.html, admin-email-templates.html … |
| 01:24 | `r113_wallet_20261113` | css/account-fun.css, js/fv-wallet.js, js/auth.js, my-wallet.html … |
| 18:03 | `r114_logo2_20261113` | admin-visa-cleanup.html, admin-payment-history.html, admin-email-templates.html, demo-explore.html … |
| 18:30 | `r115_logo3_20261113` | admin-visa-cleanup.html, admin-payment-history.html, admin-email-templates.html, demo-explore.html … |
| 18:30 | `r116_logo4_20261113` | admin-visa-cleanup.html, admin-payment-history.html, admin-email-templates.html, demo-explore.html … |
| 23:24 | `r013` | firestore.rules, storage.rules, admin.html, css/wallet-vault.css … |
| 23:57 | `r014` | firestore.rules, admin.html, js/admin-app.js, visa-detail.html |

**Sat 14 Nov**

| Time (IST) | Backup | Files changed |
|---|---|---|
| 00:22 | `r015` | firestore.rules, storage.rules, admin.html, css/visa-apply.css … |
| 15:03 | `r016` | firestore.rules, admin.html, js/admin-app.js, functions_py/main.py |
| 15:22 | `r017` | admin.html, js/admin-app.js, functions/test/alerts.test.js, functions/alerts.js … |
| 15:40 | `r018` | js/flight_search_controls.js, functions_py/tests/test_fares.py, functions_py/tests/test_main.py, functions_py/fare_api.py … |
| 17:29 | `r019_airline_20261114` | flight_ml_collector/live_google_collector.py, flight_ml_collector/refresh_booked_history.py, flight_ml_collector/upload_google_history.py, functions_py/google_history.py … |

**Sun 15 Nov**

| Time (IST) | Backup | Files changed |
|---|---|---|
| 13:40 | `r120_mobile_20261115` | demo-explore.html |
| 16:55 | `r121_mobile_20261115` | admin-visa-cleanup.html, admin-payment-history.html, admin-email-templates.html, demo-explore.html … |

**Mon 16 Nov**

| Time (IST) | Backup | Files changed |
|---|---|---|
| 01:12 | `r122_mobile_20261116` | admin-visa-cleanup.html, admin-payment-history.html, admin-email-templates.html, demo-explore.html … |

**Tue 17 Nov**

| Time (IST) | Backup | Files changed |
|---|---|---|
| 18:39 | `r123_wallettest` | — |
| 18:50 | `r123_home_20261117` | home-hero-b.css, index.after-flashfix.html, index.html, flash_fix.py … |
| 19:04 | `r124_visaphotos_20261117` | admin-visa-cleanup.html, admin-payment-history.html, admin-email-templates.html, demo-explore.html … |
| 19:30 | `r125_visahero_20261117` | visa-detail-fun.js, visa-detail.html, hero_v2_patch.py |
| 19:39 | `r126_photoonly_20261117` | visa-hero-v2.css, visa-detail.html |

**Wed 18 Nov**

| Time (IST) | Backup | Files changed |
|---|---|---|
| 00:05 | `r127_nozoom_20261118` | demo-explore.html, index.html, demo-destination.html, demo-why-flyvis.html … |
| 00:13 | `r128_airportbox_20261118` | flight-fares.html |
| 14:57 | `r129_flighttags_20261118` | flight-results-v2.css, flight-fares.html |
| 14:58 | `r020_arrival_signin_20261118` | firestore.rules, js/data.js, js/detail.js |
| 15:07 | `r130_phoneresults_20261118` | frp_patch.py, flight-fares.html |
| 15:17 | `r131_graphgate_20261118` | flight-fares.html |
| 15:20 | `r132_connnote_20261118` | flight-review-fun.css, flight-fares.html |
| 15:29 | `r133_graphleft_20261118` | fv-fares.css, graphleft.css, flight-fares.html |
| 15:53 | `r134_videocaption_20261118` | home-hero-b.css, index.html, ad-source-v7.html |
| 16:11 | `r135_videoposter_20261118` | home-hero-b.css, index.html, ad-source-v8.html, music-v8.py |
| 16:29 | `r136_previewcheck_20261118` | admin-visa-cleanup.html, admin-payment-history.html, admin-email-templates.html, demo-explore.html … |
| 21:39 | `r137_homewhy_20261118` | home-photo-polish.css, index.html |
| 21:42 | `r138_herotext_20261118` | home-hero-b.css, index.html |
| 22:31 | `r021_airline_logos_20261118` | js/flight_wizard.js, js/flight_choice.js, flight-results-v2.css |

**Thu 19 Nov**

| Time (IST) | Backup | Files changed |
|---|---|---|
| 00:21 | `r139_photocheck_20261118` | admin-visa-cleanup.html, admin-payment-history.html |
| 18:13 | `r140_faresection_20261119` | home-hero-b.css, index.html |
| 18:23 | `r141_desthead_20261119` | home-hero-b.css, index.html, home-work.js |
| 18:31 | `r142_whydesign_20261119` | home-photo-polish.css, index.html |
| 18:37 | `r143_roaddesign_20261119` | index.html, home-work.css, home-fun.css |

**Fri 20 Nov**

| Time (IST) | Backup | Files changed |
|---|---|---|
| 14:57 | `r144_vdback_20261119` | visa-hero-v2.css, visa-hero-v2.after-back.css, visa-detail.html |
| 18:14 | `r145_whylife_20261120` | home-photo-polish.css, index.html, art.json |
| 18:23 | `r146_whypolish_20261120` | home-photo-polish.css, index.html, icons.py, home-why.js |
| 18:32 | `r147_whyicons_20261120` | home-photo-polish.css, index.html, icons2.py |
| 18:50 | `r148_onespark_20261120` | index.html, css/home-photo-polish.css |
| 18:58 | `r149_iconfix_20261120` | index.html, index_after_fix1.html |
| 19:04 | `r150_bold_20261120` | index.html, css/home-photo-polish.css |
| 19:27 | `r151_placescolor_20261120` | index.html, js/home-work.js |
| 21:13 | `r152_nofoot_20261120` | index.html, css/home-places-color.css |
| 22:04 | `r153_visacards_20261120` | visas.html |
| 22:11 | `r154_removewhy_20261120` | demo-explore.html, index.html, demo-destination.html, js/site-header.js … |
| 22:19 | `r155_contactyellow_20261120` | css/site-header.css |
| 22:28 | `r156_lightyellow_20261120` | demo-explore.html, index.html, demo-destination.html, css/home-hero-b.css … |
| 23:54 | `r157_oneyellow_20261120` | demo-explore.html, index.html, demo-destination.html, css/home-hero-b.css … |

**Sat 21 Nov**

| Time (IST) | Backup | Files changed |
|---|---|---|
| 00:05 | `r158_marquee_20261121` | index.html |
| 00:08 | `r022_empty_guard_20261121` | backfill_airline_history.py |
| 00:13 | `r159_groupfares_20261121` | firestore.rules, admin.html, admin-app.js, gf_admin_snippet.js … |
| 00:17 | `r160_novisa160_20261121` | index.html |
| 14:41 | `r161_nostrip_20261121` | index.html |
| 14:43 | `r162_bookingfails_20261121` | index.html, css/home-photo-polish.css |
| 14:54 | `r163_failcard_20261121` | index.html, css/home-photo-polish.css |
| 15:05 | `r164_whysteps_20261121` | index.html, css/home-photo-polish.css |
| 15:13 | `r165_stepsrow_20261121` | index.html, css/home-photo-polish.css |
| 15:20 | `r166_brandname_20261121` | demo-explore.html, index.html, demo-destination.html, admin.html … |
| 15:47 | `r167_stamp_20261121` | index.html, css/home-fun.css |
| 15:55 | `r168_review_20261121` | demo-explore.html, index.html, demo-destination.html, js/fv-wallet.js … |
| 15:59 | `r169_whyphone_20261121` | css/home-photo-polish.css |
| 16:09 | `r170_refundpolicy_20261121` | index.html, js/site-header.js |
| 16:24 | `r171_promise_20261121` | index.html |
| 16:29 | `r172_chartgap_20261121` | index.html, css/home-hero-b.css, css/home-fun.css |
| 16:59 | `r173_visahint_20261121` | flight-fares.html |
| 18:34 | `r174_moneyfaq_20261121` | index.html |
| 18:38 | `r175_flightpage_20261121` | js/flight_choice.js, flight-fares.html |
| 19:05 | `r176_copyfix_20261121` | js/flight_wizard.js, js/flight_traveler.js, js/fv-fare-check.js, js/flight_results_search.js … |
| 19:23 | `r177_visatext_20261121` | refund-policy.html, demo-explore.html, index.html, demo-destination.html … |
| 19:35 | `r178_explore_20261121` | refund-policy.html, demo-explore.html, index.html, demo-destination.html … |
| 21:46 | `r179_loop_20261121` | css/explore-spots.css, js/explore-spots.js, explore.html |
| 21:55 | `r180_copy_20261121` | index.html, css/explore-fun.css, css/destination-guide-fun.css, js/home-demo.js … |
| 22:06 | `r181_signin_20261121` | js/flight_wizard.js, js/my_flights.js, my-flights.html, flight-fares.html |
| 22:21 | `r182_docs_20261121` | admin-visa-cleanup.html, refund-policy.html, admin-payment-history.html, admin-email-templates.html … |
| 22:40 | `r183_contrast_20261121` | refund-policy.html, index.html, css/home-places-color.css, css/wallet-vault.css … |
| 22:45 | `r184_onevisa_20261121` | admin-visa-cleanup.html, refund-policy.html, admin-payment-history.html, admin-email-templates.html … |

**Sun 22 Nov**

| Time (IST) | Backup | Files changed |
|---|---|---|
| 15:11 | `r185_visareads_20261122` | admin-visa-cleanup.html, refund-policy.html, index.html, admin.html … |
| 17:46 | `r186_photos_20261122` | refund-policy.html, index.html, js/data.js, my-wallet.html … |

**Mon 23 Nov**

| Time (IST) | Backup | Files changed |
|---|---|---|
| 23:53 | `r187_enginestop_20261123` | admin.html, js/admin-app.js, functions_py/booking_runner.py |

**Tue 24 Nov**

| Time (IST) | Backup | Files changed |
|---|---|---|
| 15:44 | `r187_deploy_20261124` | firebase.json |
| 15:51 | `r188_imgload_20261124` | css/flight_landing.css, css/flight-landing-fun.css, js/detail.js, firebase.json … |
| 15:55 | `r189_destphotos_20261124` | index.html, js/home-demo.js, js/home-work.js, js/explore-spots.js … |
| 15:58 | `r190_authdomain_20261124` | admin-visa-cleanup.html, refund-policy.html, index.html, admin.html … |
| 18:54 | `r188_allroutes_20261124` | google_airline_history.py, backfill_airline_history.py, tests/test_airline_history.py |
| 18:59 | `r189_far_20261124` | backfill_airline_history.py, test_airline_history.py |
