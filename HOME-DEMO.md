# Photo-led homepage restored — 30 October 2026

The approved aircraft/Dubai opening and the destination photography sections are restored in `index.html`. The shared navigation now has consistent icons. The newer, clearer fare explanation is retained beside the working route/window/scenario chart, with a small scoped polish stylesheet (`css/home-photo-polish.css`). Original component colours are used; the later pale-teal compatibility stylesheet is not loaded.

The alternative image-light homepage is archived outside the public site at `/Users/zaidkhaleel/Documents/Codex/2026-10-26/ti/work/image-light-home-preview/`. Flight opening animation remains in `js/flight_landing_motion.js`. No hosting deployment was run.

---

# Homepage update — 30 October 2026

`index.html` now uses an image-light, product-led layout. The sky photograph and repeated destination galleries were removed from the main homepage. Typography, working flight/visa search, the existing interactive sample fare lab, a CSS visa-guide illustration and the FAQ carry the page. Home-only styling uses the original navy and deep brand accents, a soft neutral hero background and contrasting navy product sections. Shared navigation structure, real authentication/contact controls and search handoffs remain in place.

New presentation files: `css/home-product.css`, `js/home-product.js`. Earlier homepage backup: `/Users/zaidkhaleel/Documents/Codex/2026-10-26/ti/work/home-before-product-refresh/index.html`. `home-demo.html` remains the earlier preview. No deployment was run.

---

# Homepage promotion — 29 October 2026

The approved sky-opening homepage is now the main `index.html`, served at `/` by the existing static server and hosting configuration. The accepted layout, text, imagery, cards, styles and animation timings were preserved. Only the homepage entry, home-link targets, nonvisual indexing metadata and shared-controller cache version changed. `home-demo.html` remains a preview copy.

The previous homepage and promotion inputs are backed up outside the public website at `/Users/zaidkhaleel/Documents/Codex/2026-10-26/ti/work/homepage-promotion-2026-10-29/`. No hosting deployment was run.

The following notes document the earlier demo implementation, before promotion.

---

# Flyvis homepage demo

Open http://127.0.0.1:8080/home-demo.html?revision=3 through the existing local server.

This is a separate demo. The existing homepage (`index.html`), booking flows, visa detail implementation, and shared account code were not edited for this revision. No deployment was performed.

## Opening and design

The opening follows the supplied aircraft-and-Dubai reference: transparent navigation above a pale sky scene, the “Flight, Visa, Sorted.” headline, and an integrated flight/visa search panel. Dummy Ticket opens the existing dummy-ticket page. Refreshing the homepage resets it to the top and clears a retained section fragment; normal in-page anchor clicks still work. The hero has a single, restrained image reveal with staggered content and search-panel entrances. Scrolled navigation becomes opaque for readability. Reduced-motion preferences disable the entrances.

The sky scene is illustrative AI-generated artwork, not an actual airline flight photograph. It is optimized locally at `assets/home-demo/sky-dubai-wing-v3.webp` (1672 × 941). Its exact production prompt is recorded in `assets/home-demo/sky-dubai-wing-v3.prompt.txt`. Generation used the built-in image generation tool. Original generated source remains in the Codex generated-images folder.

Below the opening: a compact service strip, four direct visa-destination cards, the interactive fare-outlook lab, the existing Japan feature, destination collection and guides, a three-part explanation, destination feature, and FAQs. White surfaces, teal/navy accents, restrained shadows and smooth image transitions unify the sections.

## Functional behavior

- Flight searches pass the selected airport codes and future departure date to `flight-fares.html`. Keyboard airport suggestions, swapping and the branded date picker are preserved. The picker opens above the field when that provides enough room on compact screens.
- Visa search uses the existing country dataset, accepts exact countries or known aliases, and opens `visa-detail.html?country=...`. Invalid destinations stay in the search with a validation message. Japan CTAs go directly to Japan’s detail page.
- The center navigation links to actual Flights and Visas pages, plus separate `demo-explore.html` and `demo-why-flyvis.html` demo destinations.
- The menu button reuses the original full service sidebar. The login button invokes the existing Google sign-in dialog; authentication is not simulated. Contact opens the existing brand WhatsApp and telephone options. No contact messages or sign-ins were submitted during verification.
- The prediction lab responds to route selection, a 7–90 day departure-window slider, rising/easing/mixed scenarios, chart hover, and keyboard chart exploration. “Search this route” uses the selected route and window.
- The prediction lab is explicitly sample data. It does not call a prediction API or claim live fares.
- Destination guides link to existing flight/visa pages and official tourism references. The collection is editorial, not a live popularity ranking.

## Demo files

- `home-demo.html`, `demo-destination.html`, `demo-explore.html`, `demo-why-flyvis.html`
- `css/home-demo.css`, `css/home-demo-v2.css`, `css/home-demo-sky.css`
- `js/home-demo.js`, `js/home-demo-opening.js`, `js/home-demo-data.js`, `js/home-demo-visa.js`, `js/home-demo-outlook.js`, `js/home-demo-integrations.js`
- `assets/home-demo/`

The original shared sidebar, authentication, data and visa pages are dependencies, not duplicated replacements. Destination photography is credited in the Photography & sources dialog and `assets/home-demo/photo-sources.json`. DM Sans is local with its Open Font License.

## Verification

The opening was visually checked at laptop and mobile sizes, including 1280 × 720, 1095 × 977 and 390 × 844. The demo scripts and styles were syntax checked; local asset/link references and unique IDs were checked. Direct Japan visa handoff, login/contact dialogs, full sidebar, destination filtering, route selection, departure slider and graph keyboard interaction were exercised in the browser. No payments, bookings or account changes were made.
