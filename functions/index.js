/**
 * Flyvis Cloud Functions.
 *
 * Only the Flyvis Credits functions are exported (see wallet.js for the money-safety rules).
 * The simulated Amadeus seat-map function was removed on 2026-11-03: it invented seat availability
 * and prices, it was never deployed, and no page opens the seat map. A copy is in
 * backup_r83_cleanup_20261103/index.js.
 */
'use strict';

Object.assign(exports, require('./wallet-functions'));
Object.assign(exports, require('./alerts-functions'));   // team alerts + passport-copy clean-up (14 Nov 2026)
