/* Visa cards (20 Nov 2026): each country gets its own colour and a small line drawing.
   - colour: picked by hand for the countries with a landmark, from the card photo for the other local photos,
     otherwise from the country's region (always the same colour for the same country)
   - drawing: 41 countries have their own landmark; every other country gets its region's drawing
   Only decorates the cards js/visas.js already draws; it never changes a fee, a time, a link or any visa data. */
(() => {
  'use strict';
  const G = '<path class="gr" d="M4 62h112"/>';
  const L = {
  /* ---------- countries ---------- */
  AE: G+'<path class="fl" d="M56 62V30l2-6 2 6v32zM50 62V40l4-4v26zM64 62V36l4 4v22z"/><path class="s" d="M58 4v20M56 62V30l2-6 2 6v32M54 62V36l-4 4v22M62 62V34l4 2v26M58 14l-1 6M58 14l1 6M38 62V48h6v14M74 62V46h7v16M84 62V52h5v10"/>',
  TH: G+'<path class="fl" d="M44 62V50h32v12zM50 50l4-8h12l4 8z"/><path class="s" d="M44 62V50h32v12M50 50l4-8h12l4 8M54 42l3-10h6l3 10M57 32l3-14 3 14M60 18v-8M56 62v-8h8v8M30 62V52l4-4 4 4v10M86 62V52l4-4 4 4v10"/>',
  SG: G+'<path class="fl" d="M34 26h52v5H34zM40 31h8v31h-8zM56 31h8v31h-8zM72 31h8v31h-8z"/><path class="s" d="M32 26h56v5H32zM40 31l2 31M48 31l-2 31M56 31l2 31M64 31l-2 31M72 31l2 31M80 31l-2 31M22 62c2-6 6-10 10-10M98 62c-2-6-6-10-10-10"/>',
  MY: G+'<path class="fl" d="M42 62V24l6-8 6 8v38zM66 62V24l6-8 6 8v38z"/><path class="s" d="M42 62V24l6-8 6 8v38M66 62V24l6-8 6 8v38M48 16V6M72 16V6M54 40h12M42 34h12M66 34h12M42 46h12M66 46h12"/>',
  ID: G+'<path class="fl" d="M64 62V48h24v14zM68 48l4-10h8l4 10zM72 38l3-8h2l3 8z"/><path class="s" d="M64 62V48h24v14M68 48l4-10h8l4 10M72 38l3-8h2l3 8M76 30v-4M73 62v-8h6v8M36 62c1-14 3-24 8-32M44 30c-6-4-14-2-18 3M44 30c-2-6-8-9-14-8M44 30c5-5 12-6 17-2M44 30c4-1 10 2 12 7"/>',
  VN: '<path class="gr" d="M4 62c8-3 16-3 24 0s16 3 24 0 16-3 24 0 16 3 24 0 12-2 16 0"/><path class="fl" d="M8 60c2-18 6-32 12-32s6 14 8 32zM30 60c2-14 5-24 10-24s6 10 7 24zM90 60c2-16 6-28 11-28s6 12 7 28z"/><path class="s" d="M8 60c2-18 6-32 12-32s6 14 8 32M30 60c2-14 5-24 10-24s6 10 7 24M90 60c2-16 6-28 11-28s6 12 7 28M56 54h26l-4 5H60zM62 54V36M74 54V40M62 38c6 2 8 8 8 14h-8M74 42c5 2 6 6 6 10h-6"/>',
  LK: G+'<path class="fl" d="M42 62V54h36v8zM46 54c0-12 6-20 14-22 8 2 14 10 14 22z"/><path class="s" d="M42 62V54h36v8M46 54c0-12 6-20 14-22 8 2 14 10 14 22M56 32h8v-4h-8zM58 28l2-14 2 14M38 62h44M22 62c1-12 3-18 8-22M30 40c-5-3-10-1-12 2M30 40c3-4 8-4 11-1"/>',
  NP: G+'<path class="fl" d="M2 62 26 26l14 18 18-28 26 36 12-12 20 22z"/><path class="s" d="M2 62 26 26l14 18 18-28 26 36 12-12 20 22M52 26l6-10 6 10M20 34l6-8 5 7"/>',
  BT: G+'<path class="fl" d="M30 62V40h60v22zM40 40l4-10h32l4 10z"/><path class="s" d="M30 62V40h60v22M26 40h68M40 40l4-10h32l4 10M48 30l3-6h18l3 6M60 24v-6M38 48h6M54 48h12M76 48h6M56 62v-8h8v8"/>',
  MV: '<path class="gr" d="M4 62c8-3 16-3 24 0s16 3 24 0 16-3 24 0 16 3 24 0 12-2 16 0"/><path class="fl" d="M54 46h40l-4-10H58z"/><path class="s" d="M54 46h40l-4-10H58zM58 46v14M90 46v14M66 46v14M82 46v14M50 52h48M26 54c0-12 2-20 8-26M34 28c-6-3-12-1-15 3M34 28c4-5 10-5 14-1M34 28c0-5-4-9-9-9"/>',
  MU: '<path class="gr" d="M4 62c8-3 16-3 24 0s16 3 24 0 16-3 24 0 16 3 24 0 12-2 16 0"/><path class="fl" d="M56 58c6-14 12-30 20-32 6 0 10 6 14 12l14 20z"/><path class="s" d="M56 58c6-14 12-30 20-32 6 0 10 6 14 12l14 20M22 58c1-14 3-22 9-28M31 30c-7-3-13-1-16 3M31 30c4-5 10-6 15-2M31 30c0-5-4-9-9-9"/>',
  JP: G+'<path class="fl" d="M34 18c16 3 36 3 52 0l-2 6c-16 2-32 2-48 0z"/><path class="s" d="M34 18c16 3 36 3 52 0l-2 6c-16 2-32 2-48 0zM40 32h40M46 24v38M74 24v38M60 24v8"/><g class="fl"><circle cx="20" cy="54" r="4"/><circle cx="100" cy="50" r="3.4"/></g>',
  KR: G+'<path class="fl" d="M24 36c12 4 60 4 72 0l-6 8H30zM34 44h52v18H34z"/><path class="s" d="M24 36c12 4 60 4 72 0l-6 8H30zM30 30c10 2 50 2 60 0l2 4H28zM60 22v8M34 44v18M86 44v18M46 44v18M74 44v18M54 62v-10h12v10"/>',
  CN: '<path class="gr" d="M4 62h112"/><path class="fl" d="M4 52c14-4 22-14 34-14s16 8 28 8 20-12 30-12 16 6 20 8v20H4z"/><path class="s" d="M4 52c14-4 22-14 34-14s16 8 28 8 20-12 30-12 16 6 20 8M4 46c14-4 22-14 34-14s16 8 28 8 20-12 30-12 16 6 20 8M34 32v-6h8v8M90 34v-8h8v8"/>',
  HK: G+'<path class="fl" d="M30 62V30h8v32zM44 62V18h8v44zM58 62V36h8v26zM72 62V24l4-6 4 6v38z"/><path class="s" d="M30 62V30h8v32M44 62V18h8v44M48 18v-6M58 62V36h8v26M72 62V24l4-6 4 6v38M86 62V44h8v18M33 38h2M33 46h2M47 28h2M47 38h2M61 44h2M75 32h2M75 44h2"/>',
  TR: '<g class="fl"><circle cx="40" cy="26" r="14"/><circle cx="80" cy="36" r="10"/></g><path class="s" d="M26 26a14 14 0 0 1 28 0c0 8-6 12-10 16H36c-4-4-10-8-10-16M36 42l2 8h4l2-8M38 50h4v4h-4zM70 36a10 10 0 0 1 20 0c0 6-4 9-7 11h-6c-3-2-7-5-7-11M77 47l1 5h4l1-5M78 52h4v3h-4zM100 18a6 6 0 0 1 12 0c0 4-3 6-4 7h-4c-1-1-4-3-4-7"/><path class="gr" d="M4 62h112"/>',
  EG: G+'<path class="fl" d="M14 62 40 24l26 38zM58 62l20-28 20 28z"/><path class="s" d="M14 62 40 24l26 38M40 24l8 38M58 62l20-28 20 28M78 34l5 28M100 62l8-10 8 10"/>',
  GB: G+'<path class="fl" d="M52 62V20h16v42z"/><path class="s" d="M52 62V20h16v42M50 20h20M54 20l6-12 6 12M60 8V4"/><circle class="s" cx="60" cy="30" r="5"/><path class="s" d="M60 27v3l2 1M56 40h8M56 48h8M84 62V48h22v14M84 52h22M88 62v-4M102 62v-4"/>',
  US: G+'<path class="fl" d="M48 62V46h24v16zM54 46l2-18h8l2 18z"/><path class="s" d="M48 62V46h24v16M44 46h32M54 46l2-18h8l2 18M56 28c0-5 2-8 4-8s4 3 4 8M57 20l-2-4M60 19v-5M63 20l2-4M63 30l7-16M68 12h4l-2-4zM58 36h4"/>',
  CA: G+'<path class="fl" d="M56 62V34h8v28zM53 34l7-8 7 8z"/><path class="s" d="M56 62V34h8v28M53 34l7-8 7 8zM60 26V6M54 38h12M30 62V46h10v16M80 62V42h10v20M94 62V50h8v12M33 50h4M83 48h4M83 56h4"/>',
  AU: G+'<path class="fl" d="M24 62c4-16 12-26 24-32-2 12-1 22 2 32zM44 62c4-14 12-22 24-26-2 10-2 18 0 26zM62 62c4-12 11-18 21-21-2 8-2 15 0 21z"/><path class="s" d="M24 62c4-16 12-26 24-32-2 12-1 22 2 32M44 62c4-14 12-22 24-26-2 10-2 18 0 26M62 62c4-12 11-18 21-21-2 8-2 15 0 21M16 62h80"/>',
  NZ: '<path class="gr" d="M4 62c8-3 16-3 24 0s16 3 24 0 16-3 24 0 16 3 24 0 12-2 16 0"/><path class="fl" d="M20 58 50 12l12 22 8-6 30 30z"/><path class="s" d="M20 58 50 12l12 22 8-6 30 30M44 22l6-10 6 8-5 4zM34 62h50"/>',
  FR: G+'<path class="fl" d="M48 62c4-10 7-20 9-34h6c2 14 5 24 9 34h-6c-2-6-4-9-6-9s-4 3-6 9z"/><path class="s" d="M60 4v8M57 12h6l2 16h-10zM55 28h10M48 62c4-10 7-20 9-34M72 62c-4-10-7-20-9-34M52 44h16M54 62c2-6 4-9 6-9s4 3 6 9"/>',
  DE: G+'<path class="fl" d="M30 30h60v6H30z"/><path class="s" d="M30 30h60v6H30zM34 30l26-8 26 8M56 22v-4h8v4M60 18v-3M38 36v26M48 36v26M56 36v26M64 36v26M72 36v26M82 36v26M30 62h60"/>',
  IT: G+'<path class="fl" d="M52 62 56 14h12l4 48z" transform="rotate(5 62 62)"/><g transform="rotate(5 62 62)"><path class="s" d="M52 62 56 14h12l4 48M55 24h14M54 34h16M53 44h18M53 54h18M58 14v-4h8v4"/></g>',
  CH: G+'<path class="fl" d="M14 62 50 10l14 22 10-8 32 38z"/><path class="s" d="M14 62 50 10l14 22 10-8 32 38M44 20l6-10 6 8-4 4zM78 62V50l8-6 8 6v12M82 54h8"/>',
  ES: G+'<path class="fl" d="M40 62V26l4-10 4 10v36zM52 62V18l4-12 4 12v44zM64 62V18l4-12 4 12v44zM76 62V26l4-10 4 10v36z"/><path class="s" d="M40 62V26l4-10 4 10v36M52 62V18l4-12 4 12v44M64 62V18l4-12 4 12v44M76 62V26l4-10 4 10v36M48 44h4M60 40h4M72 44h4M36 62h52"/>',
  NL: G+'<path class="fl" d="M52 62l3-30h10l3 30z"/><path class="s" d="M52 62l3-30h10l3 30M55 32l5-6 5 6M60 26 44 12M60 26l16-14M60 26 46 42M60 26l14 16M57 62v-8h6v8M20 62v-8M26 62v-6M32 62v-8M94 62v-8M100 62v-6"/><g class="fl"><circle cx="20" cy="52" r="3"/><circle cx="26" cy="54" r="3"/><circle cx="32" cy="52" r="3"/><circle cx="94" cy="52" r="3"/><circle cx="100" cy="54" r="3"/></g>',
  GR: G+'<path class="fl" d="M44 62V40h32v22zM50 40a10 10 0 0 1 20 0z"/><path class="s" d="M44 62V40h32v22M50 40a10 10 0 0 1 20 0M60 30v-6M57 26h6M56 62v-8a4 4 0 0 1 8 0v8M20 62V48h18v14M84 62V50h16v12M26 54h6M90 56h4"/>',
  SA: G+'<path class="fl" d="M48 62 52 14h16l4 48zM55 24h10l-2 10h-6z"/><path class="s" d="M48 62 52 14h16l4 48M55 22c0 8 2 12 5 14 3-2 5-6 5-14M30 62V44h8v18M82 62V40h8v22"/>',
  QA: G+'<path class="fl" d="M36 62V30c0-6 4-12 7-14 3 2 7 8 7 14v32zM56 62V22h10v40zM72 62V36h8v26z"/><path class="s" d="M36 62V30c0-6 4-12 7-14 3 2 7 8 7 14v32M43 16v-6M56 62V22h10v40M56 30h10M56 40h10M72 62V36h8v26M86 62V44h10v18"/>',
  OM: G+'<path class="fl" d="M40 62V44h40v18zM46 44c0-10 6-16 14-18 8 2 14 8 14 18z"/><path class="s" d="M40 62V44h40v18M46 44c0-10 6-16 14-18 8 2 14 8 14 18M60 26v-6M54 62v-8a6 6 0 0 1 12 0v8M88 62V22h6v40M86 22h10M91 22v-8M88 34h6"/>',
  AZ: G+'<path class="fl" d="M34 62c0-16 4-30 10-38 4 10 6 24 6 38zM52 62c0-20 4-36 10-46 5 12 7 28 7 46zM72 62c0-14 3-26 8-32 4 8 6 20 6 32z"/><path class="s" d="M34 62c0-16 4-30 10-38 4 10 6 24 6 38M52 62c0-20 4-36 10-46 5 12 7 28 7 46M72 62c0-14 3-26 8-32 4 8 6 20 6 32"/>',
  GE: G+'<path class="fl" d="M4 62 30 26l14 16 14-10 22 30zM78 44h22v18H78z"/><path class="s" d="M4 62 30 26l14 16 14-10 22 30M78 62V44h22v18M76 44l13-7 13 7M89 37v-8M86 32h6M86 62v-8h6v8M64 62l14-12"/>',
  KE: G+'<path class="fl" d="M28 30c8-6 32-6 40 0-8 5-32 5-40 0z"/><path class="s" d="M28 30c8-6 32-6 40 0-8 5-32 5-40 0M48 32v30M48 40l-9-6M48 44l9-8M18 62c0-3 2-5 4-5M90 62c0-3 2-5 4-5M100 62c0-2 1-4 3-4"/><circle class="s" cx="94" cy="20" r="7"/>',
  ZA: G+'<path class="fl" d="M6 62l14-20h4l4-14h64l4 14h4l14 20z"/><path class="s" d="M6 62l14-20h4l4-14h64l4 14h4l14 20M28 28h64M40 40l4 4M70 36l4 6"/>',
  RU: G+'<path class="fl" d="M42 62V38h36v24zM52 38c-6-6-4-12 8-18 12 6 14 12 8 18z"/><path class="s" d="M42 62V38h36v24M52 38c-6-6-4-12 8-18 12 6 14 12 8 18M60 20v-8M57 14h6M30 62V46h10M32 46c-3-3-2-7 3-10 5 3 6 7 3 10M80 46h10v16M82 46c-3-3-2-7 3-10 5 3 6 7 3 10M56 62v-8a4 4 0 0 1 8 0v8"/>',
  PH: '<path class="gr" d="M4 62c8-3 16-3 24 0s16 3 24 0 16-3 24 0 16 3 24 0 12-2 16 0"/><path class="fl" d="M30 54h52l-6 6H38zM56 54V24l18 26z"/><path class="s" d="M30 54h52l-6 6H38zM56 54V24l18 26M56 54V30l-14 20M22 56h14M76 56h16M18 52l6 4M100 52l-6 4"/>',
  KH: G+'<path class="fl" d="M30 62V46h60v16zM52 46V24l8-12 8 12v22z"/><path class="s" d="M30 62V46h60v16M52 46V24l8-12 8 12v22M36 46V34l4-6 4 6v12M76 46V34l4-6 4 6v12M54 34h12M56 62v-8h8v8"/>',
  JO: '<path class="gr" d="M4 62h112"/><path class="fl" d="M24 62V8h72v54z"/><path class="s" d="M38 62V36h44v26M38 36l22-8 22 8M44 62V40M52 62V40M68 62V40M76 62V40M46 24V10h28v14M54 24v-6a6 6 0 0 1 12 0v6M24 62V8M96 62V8"/>',
  MA: G+'<path class="fl" d="M34 62V22h52v40z"/><path class="s" d="M34 62V22h52v40M44 62V40c0-10 8-16 16-16s16 6 16 16v22M40 22v-6h40v6M44 16v-4M60 16v-4M76 16v-4"/>',
  /* ---------- regions (everyone else) ---------- */
  'r:europe': G+'<path class="fl" d="M22 62V36l9-10 9 10v26zM40 62V30l10-12 10 12v32zM60 62V40l8-8 8 8v22zM76 62V34l9-10 9 10v28z"/><path class="s" d="M22 62V36l9-10 9 10v26M40 62V30l10-12 10 12v32M60 62V40l8-8 8 8v22M76 62V34l9-10 9 10v28M28 44h6M46 38h8M46 48h8M66 48h4M82 42h6M82 52h6"/>',
  'r:middleeast': G+'<path class="fl" d="M40 62V42h36v20zM46 42c0-10 6-15 12-17 6 2 12 7 12 17z"/><path class="s" d="M40 62V42h36v20M46 42c0-10 6-15 12-17 6 2 12 7 12 17M58 25v-6M52 62v-8a6 6 0 0 1 12 0v8M84 62V24h6v38M82 24h10M87 24v-8M28 62V50h8v12"/>',
  'r:africa': G+'<path class="fl" d="M40 62c2-10 2-20 0-28h16c-2 8-2 18 0 28z"/><path class="s" d="M40 62c2-10 2-20 0-28h16c-2 8-2 18 0 28M42 34l-8-10M46 34l-2-12M50 34l4-12M54 34l8-10M34 24l-4-2M62 24l4-2M6 62c18-6 34-8 52-6s38 2 56-4"/><circle class="s" cx="94" cy="22" r="7"/>',
  'r:southasia': G+'<path class="fl" d="M44 62V44h32v18zM52 44c0-16 4-26 8-30 4 4 8 14 8 30z"/><path class="s" d="M44 62V44h32v18M52 44c0-16 4-26 8-30 4 4 8 14 8 30M60 14V8M54 30h12M56 62v-8a4 4 0 0 1 8 0v8M30 62V52c0-4 2-6 4-8 2 2 4 4 4 8v10M82 62V52c0-4 2-6 4-8 2 2 4 4 4 8v10"/>',
  'r:seasia': G+'<path class="fl" d="M58 62V48h24v14zM62 48l4-8h8l4 8zM66 40l3-10h2l3 10z"/><path class="s" d="M58 62V48h24v14M62 48l4-8h8l4 8M66 40l3-10h2l3 10M70 30v-6M66 62v-6h8v6M30 62c1-14 3-22 9-28M39 34c-7-3-13-1-16 3M39 34c4-5 10-6 15-2M39 34c0-5-4-9-9-9"/>',
  'r:eastasia': G+'<path class="fl" d="M30 34c10 4 50 4 60 0l-6 8H36zM40 42h40v20H40z"/><path class="s" d="M30 34c10 4 50 4 60 0l-6 8H36zM36 26c8 3 40 3 48 0l-4 6H40zM60 18v8M40 42v20M80 42v20M54 62V52h12v10"/>',
  'r:centralasia': G+'<path class="fl" d="M6 62 30 30l14 16 16-20 24 36zM70 62V50c0-6 6-10 14-10s14 4 14 10v12z"/><path class="s" d="M6 62 30 30l14 16 16-20 24 36M70 62V50c0-6 6-10 14-10s14 4 14 10v12M78 42l6-6 6 6M80 62v-8h8v8"/>',
  'r:americas': G+'<path class="fl" d="M4 62 28 28l14 16 14-20 24 38zM78 62V34h10v28zM92 62V24h10v38z"/><path class="s" d="M4 62 28 28l14 16 14-20 24 38M78 62V34h10v28M92 62V24h10v38M106 62V42h8v20M81 42h4M81 50h4M95 32h4M95 42h4M95 52h4"/>',
  'r:islands': '<path class="gr" d="M4 62c8-3 16-3 24 0s16 3 24 0 16-3 24 0 16 3 24 0 12-2 16 0"/><circle class="fl" cx="88" cy="24" r="10"/><path class="s" d="M50 58c1-16 4-26 12-32M62 26c-8-4-16-2-20 3M62 26c5-6 13-7 19-2M62 26c0-6-5-11-11-11M62 26c6-1 12 2 14 8M30 58h48"/>',
  'r:polar': '<path class="gr" d="M4 62c8-3 16-3 24 0s16 3 24 0 16-3 24 0 16 3 24 0 12-2 16 0"/><path class="fl" d="M26 58 44 22l10 12 8-8 22 32z"/><path class="s" d="M26 58 44 22l10 12 8-8 22 32M44 22l-4 14 8 6M90 58c0-6 2-10 5-10s5 4 5 10M93 46a2 2 0 1 0 4 0 2 2 0 1 0-4 0"/>'
  };
  const REGION = {};
  const set = (r, codes) => codes.split(' ').forEach(c => REGION[c] = r);
  set('europe', 'AT BE BY BA BG HR CY CZ DK EE FI FR GE DE GR HU IS IE IT LV LI LT LU MT MD ME NL NO PL PT RO RU SK SI ES SE CH GB AM AZ');
  set('middleeast', 'AE BH IL JO KW OM QA SA TR');
  set('africa', 'DZ BJ BF BI CM TD CD CI DJ EG GQ ER ET GA GM GH GN GW KE LS LR MG MW ML MR MA MZ NA NG RW SN SL SO ZA SS SZ TZ TG TN UG ZM ZW');
  set('islands', 'MU SC RE KM ST MV AI AG BS BB DM DO JM KN LC VC TT TC VG MS CU HT FJ CK MH FM NU PW PG WS SB AU NZ');
  set('southasia', 'AF BD BT NP LK');
  set('seasia', 'BN KH ID LA MY PH SG TH VN');
  set('eastasia', 'CN HK MO JP KR KP TW');
  set('centralasia', 'KZ KG TJ UZ MN');
  set('americas', 'AR BO BR CA CL CO EC SV GT HN MX PY US UY VE');
  set('polar', 'AQ');

  const HAND = { AE:'#c9711f', TH:'#c8900f', SG:'#cf4f68', MY:'#4a6fd0', ID:'#b98309', VN:'#2c8a6e', LK:'#20885f', NP:'#1f8585', BT:'#c2463b',
    MV:'#1590a6', MU:'#16989e', JP:'#cf4f68', KR:'#5b5fc7', CN:'#c2463b', HK:'#9a4bad', TR:'#d0604a', EG:'#b07a22', GB:'#3a58b0',
    US:'#2a6fb0', CA:'#c2463b', AU:'#2e9a72', NZ:'#3b8b4c', FR:'#d9822b', DE:'#1b8a8f', IT:'#c47f2a', CH:'#2f8f57', ES:'#cf6a3a',
    NL:'#e07a1f', GR:'#2a6fb0', SA:'#2f8f57', QA:'#9a4a8a', OM:'#c47f2a', AZ:'#3a6fd0', GE:'#2f8f57', KE:'#b65d2c', ZA:'#16989e',
    RU:'#3a58b0', PH:'#1590a6', KH:'#c8900f', JO:'#c2563b', MA:'#c2463b' };
  // main colour of each local card photo (hue in degrees, worked out from the lower part of the photo)
  const HUE = {"AF":35,"AG":65,"AI":185,"AM":55,"AQ":205,"AR":5,"AT":65,"AZ":65,"BA":25,"BB":185,"BD":15,"BE":35,"BH":25,"BI":75,"BN":25,"BO":205,"BR":35,"BS":195,"BY":35,"CD":35,"CI":205,"CK":205,"CL":15,"CM":95,"CO":175,"CY":185,"CZ":25,"DJ":35,"DK":25,"DM":205,"DO":195,"DZ":25,"EC":195,"EE":215,"ER":45,"ET":25,"FI":195,"FJ":195,"GA":85,"GH":25,"GM":25,"GN":65,"GQ":35,"GT":35,"GW":75,"HN":65,"HR":195,"HT":215,"HU":205,"IE":205,"IL":35,"IS":185,"KG":35,"KM":205,"KW":345,"KZ":165,"LI":65,"LR":175,"LT":65,"LU":215,"MD":35,"MG":205,"MH":175,"ML":35,"MN":45,"MO":35,"MR":15,"MS":195,"MT":195,"MX":185,"MZ":205,"PL":15,"SV":205,"SZ":215,"TD":15,"TW":65,"UZ":35};
  const fromHue = h => h <= 12 || h >= 340 ? '#c2503f' : h <= 22 ? '#cf6a3a' : h <= 32 ? '#d9822b' : h <= 50 ? '#c8900f' : h <= 80 ? '#5f9a2f'
    : h <= 150 ? '#2f9a5c' : h <= 180 ? '#11897c' : h <= 198 ? '#1590a6' : h <= 225 ? '#3a6fd0' : h <= 280 ? '#5b5fc7' : '#9a4a8a';
  const RPAL = { europe:['#3a58b0','#5b5fc7','#9a4a8a','#1b8a8f','#2a6fb0'], middleeast:['#c9711f','#c8900f','#b07a22'], africa:['#b65d2c','#c8900f','#2f8f57','#cf6a3a'],
    islands:['#1590a6','#16989e','#11897c','#2a78bd'], southasia:['#d9822b','#c2463b','#2f8f57'], seasia:['#2f8f57','#c8900f','#11897c'],
    eastasia:['#cf4f68','#c2463b','#5b5fc7'], centralasia:['#1b8a8f','#3a6fd0','#c8900f'], americas:['#cf6a3a','#2f9a5c','#2a78bd','#9a4a8a'], polar:['#2a78bd'] };
  const colour = cc => {
    if (HAND[cc]) return HAND[cc];
    if (HUE[cc] != null) return fromHue(HUE[cc]);
    const pal = RPAL[REGION[cc] || 'islands'], n = (cc.charCodeAt(0) || 0) * 31 + (cc.charCodeAt(1) || 0);
    return pal[n % pal.length];
  };
  const typeColour = t => /free|arrival/i.test(t) ? '#2f9a5c' : /sticker/i.test(t) ? '#d4732a' : /eta/i.test(t) ? '#3a6fd0' : '#11897c';
  const svgFor = cc => L[cc] || L['r:' + (REGION[cc] || 'islands')];
  const ICON = ['<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
    '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M8 3v4M16 3v4"/></svg>'];
  const WAVE = '<svg class="vca-wave" viewBox="0 0 300 46" preserveAspectRatio="none" aria-hidden="true"><path d="M0 26c50-16 100-16 150-4s100 10 150-6v30H0z"/><path d="M0 36c60-10 120-8 180 0s90 2 120-6v22H0z"/></svg>';

  function decorate(card) {
    if (card.classList.contains('vca')) return;
    const cc = (card.querySelector('.visa-card-flag small')?.textContent || card.dataset.cc || '').trim().toUpperCase();
    if (!/^[A-Z]{2}$/.test(cc)) return;
    card.dataset.cc = cc;
    card.classList.add('vca');
    card.style.setProperty('--c', colour(cc));
    const type = card.querySelector('.visa-card-type');
    if (type) { card.style.setProperty('--t', typeColour(type.textContent)); type.insertAdjacentHTML('afterbegin', '<i class="vca-dot" aria-hidden="true"></i>'); }
    card.querySelectorAll('.visa-card-facts > div').forEach((d, i) => {
      const box = document.createElement('div'); box.className = 'vca-fact';
      while (d.firstChild) box.appendChild(d.firstChild);
      d.innerHTML = `<span class="vca-ic" aria-hidden="true">${ICON[i] || ICON[0]}</span>`; d.appendChild(box);
    });
    card.querySelector('.visa-card-details')?.insertAdjacentHTML('afterbegin', WAVE);
    card.querySelector('.visa-card-open')?.insertAdjacentHTML('beforebegin', `<svg class="vca-lm" viewBox="0 0 120 66" aria-hidden="true">${svgFor(cc)}</svg>`);
  }
  function run() { document.querySelectorAll('.visa-destination-card:not(.vca)').forEach(decorate); }
  function start() {
    run();
    const grid = document.getElementById('browse-grid');
    if (grid) new MutationObserver(run).observe(grid, { childList: true });
  }
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', start) : start();
})();
