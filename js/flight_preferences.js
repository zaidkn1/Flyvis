/* Read-only summary of the existing wizard state. Search keeps its original handler. */
(() => {
  const pane = document.getElementById('smart-pane-2');
  if (!pane) return;
  const text = (id, value) => {
    const el = document.getElementById(`pref-ticket-${id}`);
    if (el) el.textContent = value;
  };
  const options = { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class', 'style', 'checked'] };
  function refresh() {
    observer.disconnect();
    try {
      if (typeof FlyvisOtaState === 'undefined') return;
      const route = FlyvisOtaState.route || {};
      const pref = FlyvisOtaState.nomadiqPreferences || {};
      text('origin', route.origCode || '—');
      text('destination', route.destCode || '—');
      text('route', `${route.origName || route.origCode || 'Origin'} to ${route.destName || route.destCode || 'Destination'}`);
      const details = document.getElementById('smart-pref-details-summary');
      text('details', details?.textContent?.trim() || '');
      const labels = typeof NomadiqPrefStepper === 'undefined' ? {} : NomadiqPrefStepper.slotLabels;
      const slots = pref.departureSlots?.length ? pref.departureSlots : [pref.departureSlot || 'any'];
      text('time', slots.map(slot => labels[slot]?.title || slot).join(', '));
      text('time-detail', slots.map(slot => labels[slot]?.sub || '').filter(Boolean).join(' · '));
      text('stops', ({no_preference: 'Any stops', nonstop: 'Non-stop', '1stop': '1 stop', '2plus': '2+ stops'})[pref.stops] || 'Any stops');
      text('stops-detail', pref.stops === 'nonstop' ? 'Direct flights only' : 'Matching your routing choice');
      const airlines = pref.airlines || [];
      text('airlines', airlines.length ? airlines.join(', ') : 'All airlines');
      text('airlines-detail', airlines.length ? `${airlines.length} selected` : 'Search all available carriers');
      const kg = pref.baggageKg ?? 15;
      text('bags', kg === 0 ? 'Cabin only' : `${kg === 25 ? '25+' : kg} kg checked`);
      text('bags-detail', kg === 0 ? 'No checked baggage' : 'Your requested allowance');
      const protectedOnly = pref.requireProtectedConnections !== false;
      text('connections', protectedOnly ? 'Protected' : 'Any connection');
      text('connections-detail', protectedOnly ? 'Exclude self-transfer itineraries' : 'Self-transfer itineraries allowed');
    } finally {
      observer.observe(pane, options);
    }
  }
  const observer = new MutationObserver(refresh);
  // Delegated events also cover controls that change state without a DOM mutation.
  pane.addEventListener('click', () => queueMicrotask(refresh));
  pane.addEventListener('change', () => queueMicrotask(refresh));
  refresh();
})();


/* A calm, coordinated reveal when entering preferences from flight search. */
(() => {
  let entranceAnimations = [];
  window.addEventListener('flyvis:funnel-step-change', ({ detail }) => {
    entranceAnimations.forEach(animation => animation.cancel());
    entranceAnimations = [];
    if ((detail?.from !== 1 && detail?.from !== 'search-choice') || detail?.to !== 2 ||
        window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const sections = [
      ['#smart-pane-2 .pref-hub-header-row', 0],
      ['#pref-step-card-1', 100],
      ['#pref-step-card-2', 100],
      ['#pref-step-card-3', 180],
      ['#pref-step-card-4', 180],
      ['#smart-pane-2 .pref-ticket', 220]
    ];
    sections.forEach(([selector, delay]) => {
      const element = document.querySelector(selector);
      if (!element?.animate) return;
      entranceAnimations.push(element.animate([
        { opacity: 0, transform: 'translateY(6px)' },
        { opacity: 1, transform: 'translateY(0)' }
      ], {
        duration: 1100, delay,
        easing: 'cubic-bezier(.25, .1, .25, 1)',
        fill: 'backwards'
      }));
    });
  });
})();
