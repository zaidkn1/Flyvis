# Visa catalog and shared navigation — 29 October 2026

The main visa page is `visas.html`. It now uses the homepage’s navy/teal palette, local DM Sans typography, light photographic opening, restrained entrance animations and smooth photo interactions. The approved homepage remains the homepage.

## Catalog

The catalog still reads the existing `loadVisasFromDB` / `getActiveVisas` data and existing currency formatter. Search supports country names, country codes, visa types and common destination aliases. It preserves incoming `q` and `type` parameters. Quick destinations, visa-type filters, featured/A–Z/lowest-fee sorting, clear filters, empty-search recovery and incremental 24-card loading are included. Prices, validity and processing labels come from existing records. Card links retain `visa-detail.html?id=...`; visa detail and application logic were not redesigned.

Logged-out local testing encountered the existing Firestore permission denial, and the existing seed-data fallback rendered 166 destinations. Database rules were not changed.

## Navigation and supported services

`js/site-header.js` and `css/site-header.css` provide one shared navigation component on 11 customer pages: homepage, retained homepage preview, visa catalog, visa detail, flight flow, My Flights, My Wallet, arrival cards and the three destination/exploration pages. The same component provides the full sidebar trigger, actual account sign-in, contact dialog and active page indicator. Flight booking progress remains below the shared navigation. Admin navigation is preserved.

Dummy Ticket links, search options, account creation actions, menu entry and account tab were removed. The former `dummy-ticket.html` form was replaced with a redirect to Visas so old links do not expose a booking flow. No stored customer records or database collections were deleted.

## Background asset

- Asset: `assets/visa/japan-dawn.webp` (1672 × 941, optimized WebP).
- Exact generation prompt: `assets/visa/japan-dawn.prompt.txt`.
- Created with the built-in image generation tool, inspired by the homepage’s sky palette. It is an illustrative Japan-at-dawn scene, not a literal photograph of a documented location.
- Source retained at `/Users/zaidkhaleel/.codex/generated_images/01a1787b-b682-7980-b2ce-20144d5bde3c/exec-48cd756a-9771-4cbc-b1bd-98790b77cdac.png`.

## Verification

Desktop browser checks exercised destination and type filters, clear/empty-search recovery, loading 48 records, lowest-fee sorting (including formatted currency strings and Free records), visa detail navigation, sidebar, sign-in dialog, contact dialog, the retired route redirect, account-page navigation and flight search progress under the common header. Shared local asset references, unique IDs, public inline scripts, edited controllers and styles were checked. Mobile refinement remains deferred as requested. No login was completed; no contact messages, bookings or payments were submitted. No live deployment was run.

## Recovery

Inputs were backed up outside the public website in `/Users/zaidkhaleel/Documents/Codex/2026-10-26/ti/work/visa-and-navigation-before-2026-10-29/`. The implementation helper is stored in the workspace `work/install-visa-hub.py`; it is a one-time migration and should not be rerun over the modified pages.

## Detail-opening repair

Card and arrow clicks now explicitly open the selected visa’s existing full detail page with ID and country parameters. A short-lived session snapshot of the public listing lets the detail page render immediately; direct links also use the existing in-memory visa cache. The database still refreshes the details, but a slow or failed request no longer leaves a blank page. Missing IDs show a not-found state instead of opening a different country. The full requirements, fees, calculator, FAQs and application controls remain in the original detail layout. Regression checks cover rendering while the database promise remains pending, snapshot handoff, fresh-data updates and unknown-ID handling.

## Individual visa pages — 29 October 2026

The common detail template now uses a compact destination-photo opening, the shared public header, local DM Sans, teal/navy colours and a sticky section index. The original illustrated visa sticker remains the main summary, with specifications available through a separate button. A lighter document checklist shows preparation progress and supports keyboard selection. A compact sticky application calculator retains purpose, validity/entry tiers, traveller totals and the WhatsApp handoff. Arrival-card forms remain available as a separate action for destinations that provide them. The large looping plane, mechanical clipboard, decorative background stamps and mouse-following tilt have been replaced by restrained entrance and scroll reveals, with reduced-motion support.

Maximum stay now comes from the existing stay fields or the listing's Max Stay note; changing the validity tier no longer substitutes visa validity for permitted stay. The inspection overlay uses the selected validity, entry and per-person fee. Existing destination content, application submissions and the cached-first detail-loading repair are retained. Changes are scoped to `visa-detail.html`, `js/detail.js` and `css/visa-detail-refresh.css`.

Desktop browser verification covered Japan and Australia opened from the catalog, Japan's two validity tiers, two-traveller total, specification overlay, document progress via click and Enter, FAQ expansion and arrival-card opening. No application, contact message or payment was submitted. Bootstrap regression checks and HTML nesting/unique-ID checks passed. The existing logged-out Firestore permissions error remains; the cached catalog continues to render the selected details. No database rules or deployment were changed.

Recovery copy before this redesign: `/Users/zaidkhaleel/Documents/Codex/2026-10-26/ti/work/visa-detail-before-refresh/`. Migration helpers in that workspace are one-time scripts and should not be rerun over subsequent changes.


## Light teal customer palette — 30 October 2026

`css/brand-palette.css` is the shared, colour-only palette across the 11 public pages. Main actions and selected controls use #5EB7AF with navy #0E2D37 labels (6.12:1 contrast); small links use #287C78 on white (4.95:1). White surfaces, page structure, photo colours, document patterns and the unboxed search icon are preserved. Administration pages do not load this layer. The palette is hand-authored; the exploratory migration script in the workspace should not be rerun. Original HTML is backed up in workspace `work/light-teal-before/`.
