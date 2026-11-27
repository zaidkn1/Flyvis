/* Phones only (18 Nov 2026): tapping the From / To box on the flight page used to select the
   whole city name, which on iPhone shows blue selection handles over it. On phones the box now
   empties instead, so you can type straight away; if you leave without picking an airport,
   the city that was there comes back. Desktop keeps the old behaviour. */
(() => {
  'use strict';
  if (!window.matchMedia('(hover: none) and (pointer: coarse)').matches) return;
  ['ota-orig-input', 'ota-dest-input'].forEach(id => {
    const box = document.getElementById(id);
    if (!box) return;
    const hint = box.getAttribute('placeholder') || '';
    let before = '';
    box.addEventListener('focus', () => {
      before = box.value;
      box.value = '';
      box.setAttribute('placeholder', 'Type a city or airport');
    });
    box.addEventListener('blur', () => {
      // a tap on an airport in the list fills the box after this, so wait a moment
      setTimeout(() => {
        if (!box.value.trim()) box.value = before;
        box.setAttribute('placeholder', hint);
      }, 300);
    });
  });
})();
