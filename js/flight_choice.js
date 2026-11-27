/* Flight-first search, comparison and exact-itinerary selection. */
(() => {
  'use strict';
  const state = () => FlyvisOtaState;
  const el = id => document.getElementById(id);
  const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const flightNumber = flight => String(flight.flightNum || flight.flightNumber || flight.flight_number || '').trim();
  const price = flight => Number(flight.basePrice);
  const routeKey = route => [route.origCode, route.destCode, route.departureDate, route.returnDate || '', route.tripType || 'oneway', route.cabinClass || 'economy'].join('|');
  function stopCount(flight) {
    const value = String(flight.stops ?? '').toLowerCase().replace(/[-\s]/g,'');
    if (/nonstop|direct/.test(value) || value === '0') return 0;
    const count = value.match(/^(\d+)/);
    return count ? Number(count[1]) : null;
  }
  function parseTimeMinutes(value) {
    const match=String(value || '').trim().match(/(?:^|T|\s)(\d{1,2}):(\d{2})\s*(AM|PM)?/i);
    if(!match)return null;
    let hour=Number(match[1]);const minute=Number(match[2]);
    if(minute>59)return null;
    if(match[3]) {
      if(hour<1||hour>12)return null;
      hour=hour%12+(/PM/i.test(match[3])?12:0);
    } else if(hour>23)return null;
    return hour*60+minute;
  }
  function flightMinutes(flight,kind='departure') {
    const times=String(flight.departureTime || '').split(/[–—]/).map(value=>value.trim());
    const candidates=kind==='arrival'
      ? [flight.arrival,flight.arrTime,flight.arrivalTime,times[1]]
      : [flight.departure,flight.depTime,times[0]];
    for(const value of candidates){const minutes=parseTimeMinutes(value);if(minutes!==null)return minutes;}
    return null;
  }
  function departureHour(flight) {
    const minutes=flightMinutes(flight);return minutes===null?null:Math.floor(minutes/60);
  }
  function timeInRange(minutes,range=[0,1440]) {
    if(range[0]===0&&range[1]===1440)return true;
    return minutes!==null&&minutes>=range[0]&&minutes<=range[1];
  }
  function displayTime(minutes) {
    if(minutes===1440)return '11:59 PM';
    const hour=Math.floor(minutes/60),minute=minutes%60;
    return `${hour%12 || 12}:${String(minute).padStart(2,'0')} ${hour<12?'AM':'PM'}`;
  }
  const slotHours = {midnight:[0,4],early_morning:[4,8],morning:[8,12],afternoon:[12,16],evening:[16,20],night:[20,24]};
  function matchesPreferences(flight, pref) {
    const count = stopCount(flight);
    if (pref.stops === 'nonstop' && count !== 0) return false;
    if (pref.stops === '1stop' && count !== 1) return false;
    if (pref.stops === '2plus' && !(count >= 2)) return false;
    const airlines = pref.airlines?.length ? pref.airlines : (pref.airline && pref.airline !== 'all' ? [pref.airline] : []);
    if (airlines.length && !airlines.some(name => String(flight.name || '').toLowerCase() === String(name).toLowerCase())) return false;
    const slots = pref.departureSlots?.length ? pref.departureSlots : String(pref.departureSlot || 'any').split(',');
    if (!slots.includes('any')) {
      const hour = departureHour(flight);
      if (hour === null || !slots.some(slot => slotHours[slot] && hour >= slotHours[slot][0] && hour < slotHours[slot][1])) return false;
    }
    if (pref.requireProtectedConnections !== false && (flight.selfTransfer === true || flight.isSelfTransfer === true || flight.transferProtected === false)) return false;
    return true;
  }
  function candidateFlights() {
    const route = state().route;
    return (state().rawFlights || []).filter(flight =>
      (!flight.orig || flight.orig === route.origCode) &&
      (!flight.dest || flight.dest === route.destCode) &&
      (!flight.departureDate || flight.departureDate === route.departureDate) &&
      Number.isFinite(shownPrice(flight)) && shownPrice(flight) > 0
    ).slice().sort((a,b) => shownPrice(a) - shownPrice(b));
  }
  function matchingFlights() { return candidateFlights().filter(flight => matchesPreferences(flight,state().nomadiqPreferences || {})); }
  function knownSelfTransfer(flight) {
    return flight.selfTransfer === true || flight.isSelfTransfer === true || flight.transferProtected === false;
  }
  function canSelectExact(flight) {
    return !!flightNumber(flight) && ((state().nomadiqPreferences || {}).requireProtectedConnections === false || !knownSelfTransfer(flight));
  }
  // The fare shown for a flight is a real TripJack fare: the cheapest one that includes the checked
  // baggage the customer asked for. No estimates: a flight with no such fare is not shown for that choice.
  function fareFor(flight, kg) {
    if (!Array.isArray(flight.fares) || !flight.fares.length) return null;
    const fits = flight.fares.filter(f => kg === 0 || (Number.isFinite(f.checkinKg) && f.checkinKg >= kg));
    return fits.length ? fits.reduce((a, b) => (b.price < a.price ? b : a)) : null;
  }
  function prepareFlight(flight) {
    const pref = state().nomadiqPreferences || {};
    const kg = pref.baggageKg ?? 15;
    const fare = Array.isArray(flight.fares) && flight.fares.length ? fareFor(flight, kg) : null;
    const adjustedPrice = Array.isArray(flight.fares) && flight.fares.length ? (fare ? fare.price : null) : price(flight);
    return {...flight, adjustedPrice, selectedFare:fare, baggage:fare ? fare.baggage : flight.baggage, seatsLeft:fare ? fare.seatsLeft : flight.seatsLeft, notes:fare ? fare.notes : flight.notes, selectedBaggageKg:kg, transferProtected:!knownSelfTransfer(flight) && pref.requireProtectedConnections !== false};
  }
  const shownPrice = flight => prepareFlight(flight).adjustedPrice;
  function selectionState() {
    const currentRouteKey = routeKey(state().route);
    if (!state().flightChoice || state().flightChoice.routeKey !== currentRouteKey) {
      state().flightChoice = {mode:'exact',routeKey:currentRouteKey};
      state().alertFlightTarget = null;
    }
    return state().flightChoice;
  }
  function flightIdentity(flight) {
    return {
      airline: flight.name || '', flightNumber:flightNumber(flight),
      origin:state().route.origCode,destination:state().route.destCode,date:state().route.departureDate,
      departure:flight.departure || flight.depTime || flight.departureTime || '',
      arrival:flight.arrival || '',stops:flight.stops ?? '',
      ...(Array.isArray(flight.segments) ? {segments:flight.segments} : {})
    };
  }
  function getTrackingSelection() {
    const choice = selectionState();
    const pref = state().nomadiqPreferences || {};
    const exact = choice.mode === 'exact';
    const flight = state().selectedFlightForBooking;
    return {
      mode:exact ? 'exact' : 'preferences',
      flightMatchRule:exact ? 'exact' : 'preferences',
      route:{...state().route},
      exactFlight:exact && flight ? flightIdentity(flight) : null,
      preferences:JSON.parse(JSON.stringify(pref)),
      // This describes intent; choosing a mode alone never starts a tracker.
      monitoringStatus:'not_activated',
      previewOnly:flight?.previewOnly === true
    };
  }
  const defaultFilters = () => ({query:'',stops:'no_preference',airlines:[],slot:'any',departureRange:[0,1440],arrivalRange:[0,1440],maxFare:null,sort:'price'});
  let filters=defaultFilters(),resultCandidates=[],resultsRouteKey='';
  function setStatus(message) { const node=el('flight-choice-status');if(node)node.textContent=message; }
  function renderChoices() {
    const choice=selectionState(),flight=state().selectedFlightForBooking;
    const button=el('flight-choice-continue');
    const farePane=el('smart-pane-3');if(farePane)farePane.dataset.searchMethod=choice.mode;
    if(!flight || !button)return;
    const exact=choice.mode==='exact',number=flightNumber(flight);
    button.textContent=exact ? `Continue with ${number || 'this flight'} →` : 'Continue with this matching fare →';
    button.disabled=exact ? !canSelectExact(flight) : !matchingFlights().length;
    const title=document.querySelector('#smart-pane-3 .smart-card-title');
    if(title)title.innerHTML='Review your <em>flight.</em>';
    const badge=el('flight-choice-match-label');if(badge)badge.textContent=exact?'nice pick':'lowest matching fare';
    const note=el('flight-choice-note');if(note)note.textContent=exact
      ? `${flight.name || 'Airline'} ${number} · ${state().route.departureDate}. Your selection stays fixed to this flight.`
      : 'This fare matches your departure window, stops and airlines. Your preferences carry forward.';
    const review=el('flight-tracking-review');if(review)review.textContent=exact
      ? `Selected flight: ${number} on ${state().route.departureDate}.`
      : 'Search method: match my preferences.';
    const summary=el('smart-step3-route-summary');
    if(summary){
      const depDateFormatted = typeof formatDisplayDate==='function'?formatDisplayDate(state().route.departureDate):state().route.departureDate;
      summary.textContent=`${state().route.origName || state().route.origCode} (${state().route.origCode}) → ${state().route.destName || state().route.destCode} (${state().route.destCode}) • ${depDateFormatted}`;
    }
    setStatus(flight.previewOnly?'Preview fare: this is sample data, not a live quote.':'Review this fare, then continue to traveller details.');
    const back=el('flight-choice-back');if(back)back.textContent=exact?'← Back to flight results':'← Modify preferences';
  }
  function showFare(flight,mode) {
    selectionState().mode=mode;
    state().selectedFlightForBooking=prepareFlight(flight);
    state().alertFlightTarget=mode==='exact'?state().selectedFlightForBooking:null;
    goToFunnelStep(3);renderChoices();
  }
  function chooseTrackingMode(mode) {
    if(!['exact','preferences'].includes(mode))return;
    const flight=state().selectedFlightForBooking;
    if(mode==='exact' && (!flight || !canSelectExact(flight))){setStatus('Choose an available flight that meets your connection-protection setting.');return;}
    if(mode==='preferences') {
      const matches=matchingFlights();if(!matches.length){setStatus('No flights match your preferences. Modify them before continuing.');return;}
      state().selectedFlightForBooking=prepareFlight(matches[0]);state().alertFlightTarget=null;
      renderSmartLowestFareCard(state().selectedFlightForBooking);
    } else state().alertFlightTarget=flight;
    selectionState().mode=mode;state().trackingSelection=getTrackingSelection();renderChoices();handleStep3Proceed();
  }
  function continueSelection(){chooseTrackingMode(selectionState().mode);}
  function routeLabel(){const r=state().route;return `${r.origName || r.origCode} to ${r.destName || r.destCode}`;}
  function routeDetails(){const r=state().route;const date=/^\d{4}-\d{2}-\d{2}$/.test(r.departureDate || '')?new Date(r.departureDate+'T12:00:00').toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short',year:'numeric'}):'Choose a date';const cabin={economy:'Economy',premium_economy:'Premium economy',business:'Business'}[r.cabinClass] || 'Economy';return `${date} · ${r.travelers || 1} traveler${r.travelers>1?'s':''} · ${cabin}`;}
  // Compatibility entry points now lead directly to flights; the preference branch is retired.
  function showSearchChoice(){showFlightResults();}
  function showPreferences(){showFlightResults();}
  function showFlightResults(){
    selectionState().mode='exact';
    state().searchView='flights';goToFunnelStep(2);el('exact-results-title')?.focus();
  }
  function syncSearchView(step) {
    const choicePane=el('flight-search-method'),resultsPane=el('flight-exact-results');
    if(choicePane)choicePane.style.display='none';
    if(resultsPane)resultsPane.style.display='none';
    const retired=el('smart-pane-2');if(retired)retired.style.display='none';
    if(step===2) {
      state().searchView='flights';selectionState().mode='exact';
      if(resultsPane){resultsPane.style.display='block';ensureFilters();renderResultsSidebar();renderResults();window.FlyvisResultsSearch?.sync();}
    }
    for(const [selector,text] of [
      ['#smart-step-ind-2 .smart-step-title','Flight options'],
      ['#smart-step-ind-2 .smart-step-sub','Compare & select'],
      ['#smart-step-ind-3 .smart-step-title','Review flight'],
      ['#smart-step-ind-3 .smart-step-sub','Your selected itinerary']
    ]){const node=document.querySelector(selector);if(node)node.textContent=text;}
    if(step===3)renderChoices();
    window.FlyvisResultsMotion?.sync(step);
  }
  function handleBack() {
    const step=state().currentFunnelStep;
    if(step===3){showFlightResults();return true;}
    if(step===2){goToFunnelStep(1);return true;}
    return false;
  }
  function backToSelection(){showFlightResults();}
  function ensureFilters(){const key=routeKey(state().route);if(resultsRouteKey!==key){filters=defaultFilters();resultsRouteKey=key;const search=el('exact-results-search');if(search)search.value='';}}
  function departureMinutes(flight) {return flightMinutes(flight)??1440;}
  function timeRangeControl(kind,label) {
    const range=filters[`${kind}Range`];
    return `<fieldset class="results-time-slider"><legend>${label}</legend><output id="${kind}-time-label">${displayTime(range[0])} – ${displayTime(range[1])}</output><div class="time-range-control"><div class="time-range-track"><span id="${kind}-time-fill" style="left:${range[0]/1440*100}%;right:${100-range[1]/1440*100}%"></span></div>${['start','end'].map((edge,i)=>`<input type="range" id="${kind}-time-${edge}" data-time-kind="${kind}" data-time-edge="${i}" min="0" max="1440" step="15" value="${range[i]}" aria-label="${label}, ${i?'latest':'earliest'}" aria-valuetext="${displayTime(range[i])}">`).join('')}</div><div class="time-range-scale" aria-hidden="true"><span>12 AM</span><span>12 PM</span><span>12 AM</span></div></fieldset>`;
  }
  function onTimeRangeInput(event) {
    const input=event.target,kind=input.dataset?.timeKind;
    if(!['departure','arrival'].includes(kind))return;
    const edge=Number(input.dataset.timeEdge),range=filters[`${kind}Range`];
    if(edge!==0&&edge!==1)return;
    const value=Number(input.value);if(!Number.isFinite(value))return;
    range[edge]=edge===0?Math.max(0,Math.min(value,range[1]-15)):Math.min(1440,Math.max(value,range[0]+15));
    input.value=String(range[edge]);input.setAttribute('aria-valuetext',displayTime(range[edge]));
    const label=el(`${kind}-time-label`);if(label)label.textContent=`${displayTime(range[0])} – ${displayTime(range[1])}`;
    const fill=el(`${kind}-time-fill`);if(fill){fill.style.left=`${range[0]/1440*100}%`;fill.style.right=`${100-range[1]/1440*100}%`;}
    renderResults();
  }
  function filterResults(flights,values=filters) {
    const query=values.query.toLowerCase().replace(/[\s-]/g,'');
    const pref={stops:values.stops,airlines:values.airlines,departureSlots:[values.slot],requireProtectedConnections:false};
    const result=flights.filter(flight=>(!query || `${flight.name || ''}${flightNumber(flight)}`.toLowerCase().replace(/[\s-]/g,'').includes(query)) && matchesPreferences(flight,pref) && timeInRange(flightMinutes(flight,'departure'),values.departureRange) && timeInRange(flightMinutes(flight,'arrival'),values.arrivalRange) && (values.maxFare===null || prepareFlight(flight).adjustedPrice<=values.maxFare));
    result.sort((a,b)=>values.sort==='departure' ? departureMinutes(a)-departureMinutes(b) || shownPrice(a)-shownPrice(b)
      :values.sort==='stops' ? (stopCount(a)??99)-(stopCount(b)??99) || shownPrice(a)-shownPrice(b) : shownPrice(a)-shownPrice(b));
    return result;
  }
  function renderResultsSidebar() {
    const airlines=[...new Set(candidateFlights().map(f=>f.name).filter(Boolean))];
    const prices=candidateFlights().map(f=>prepareFlight(f).adjustedPrice).filter(n=>n>0);
    const max=prices.length?Math.max(...prices):0,min=prices.length?Math.min(...prices):0;
    const sidebar=el('exact-results-filters');if(!sidebar)return;
    sidebar.innerHTML=`<div class="results-filter-title"><strong>Filters</strong><button type="button" data-reset-filters>Reset</button></div>
      <fieldset><legend>Stops</legend><div class="results-stops-filter">${[['no_preference','Any'],['nonstop','Non-stop'],['1stop','1 stop'],['2plus','2+ stops']].map(([value,label])=>`<label><input type="radio" name="exact-stops" value="${value}" ${filters.stops===value?'checked':''}><span>${label}</span></label>`).join('')}</div></fieldset>
      ${prices.length?`<label class="results-field">Maximum fare per traveller<input id="exact-max-fare" type="number" min="0" step="100" placeholder="${min===max?`Up to ₹${Math.ceil(max).toLocaleString('en-IN')}`:`₹${Math.floor(min).toLocaleString('en-IN')} – ₹${Math.ceil(max).toLocaleString('en-IN')}`}" value="${filters.maxFare??''}"></label>`:''}
      ${airlines.length?`<fieldset><legend>Airlines</legend><div class="results-airline-filter">${airlines.map(name=>`<label><input type="checkbox" name="exact-airline" value="${escape(name)}" ${filters.airlines.includes(name)?'checked':''}><i class="fr-air-dot" style="--air:${airlineColour(candidateFlights().find(f=>f.name===name)||{name})}"></i>${escape(name)}</label>`).join('')}</div></fieldset>`:''}
      ${timeRangeControl('departure','Departure time')}
      ${timeRangeControl('arrival','Arrival time')}
      <fieldset><legend>Requested checked baggage</legend><div class="results-baggage-filter">${[[0,'Cabin only'],[15,'15 kg+'],[20,'20 kg+'],[30,'30 kg+']].map(([value,label])=>`<label><input type="radio" name="exact-baggage" value="${value}" ${(state().nomadiqPreferences?.baggageKg??15)===value?'checked':''}>${label}</label>`).join('')}</div></fieldset>
      <label class="results-protection-filter"><input id="exact-protected-only" type="checkbox" ${state().nomadiqPreferences?.requireProtectedConnections!==false?'checked':''}>Exclude self-transfer flights</label>`;
  }
  function airlineMark(flight) {
    const logos={'IndiGo':'indigo','Air India':'airindia','Emirates':'emirates','Qatar Airways':'qatar','Singapore Airlines':'singapore','Etihad Airways':'etihad','Turkish Airlines':'turkish'};
    const initials=escape(String(flight.code || flightNumber(flight).match(/^[A-Z0-9]{2}/)?.[0] || (flight.name||'FL').slice(0,2)).slice(0,2));
    if(logos[flight.name])return `<img src="assets/brand/airlines/${logos[flight.name]}.png" alt="${escape(flight.name)}">`;
    const code=String(flight.code || flightNumber(flight).match(/^[A-Z0-9]{2}/)?.[0] || '').toUpperCase();
    // Any other airline: its logo by code if the file exists, else the initials.
    return /^[A-Z0-9]{2}$/.test(code)?`<img src="assets/brand/airlines/${code}.png" alt="${escape(flight.name)}" onerror="this.outerHTML='<span class=&quot;result-airline-initials&quot; aria-hidden=&quot;true&quot;>${initials}</span>'">`:`<span class="result-airline-initials" aria-hidden="true">${initials}</span>`;
  }
  const minutesText=m=>{if(!Number.isFinite(m)||m<=0)return '';const h=Math.floor(m/60),r=m%60;return h?`${h}h${r?` ${String(r).padStart(2,'0')}m`:''}`:`${r}m`;};
  function journeyText(flight) {
    const m=Number(flight.journeyMinutes);
    if(Number.isFinite(m)&&m>0)return minutesText(m);
    return String(flight.duration||'').replace(/\s*hr\s*/,'h ').replace(/\s*min\b/,'m').trim();
  }
  function layoverText(flight) {
    const list=Array.isArray(flight.layovers)?flight.layovers.filter(l=>l&&l.airport):[];
    if(list.length)return list.map(l=>`${minutesText(Number(l.minutes))||''} in ${l.airport}`.trim()).join(' · ');
    const segs=Array.isArray(flight.segments)?flight.segments:[];
    return segs.length>1?`via ${segs.slice(0,-1).map(s=>s.to||s.destination||'').filter(Boolean).join(', ')}`:'';
  }
  // Baggage exactly as the airline fare states it (TripJack). Unknown stays "not specified", never guessed.
  function bagText(part) {
    if(!part||part.text==null)return null;
    if(part.kg===0)return 'none';
    if(Number.isFinite(part.pieces)&&part.pieces>1&&Number.isFinite(part.kg))return `${part.pieces} × ${Math.round(part.kg/part.pieces)} kg`;
    if(Number.isFinite(part.kg))return `${Math.round(part.kg*10)/10} kg`;
    if(Number.isFinite(part.pieces))return `${part.pieces} piece${part.pieces>1?'s':''}`;
    return String(part.text);
  }
  function baggageSummary(flight) {
    const b=prepareFlight(flight).baggage||{};
    if(!b.checkin&&!b.cabin)return null;
    const checkin=bagText(b.checkin),cabin=bagText(b.cabin);
    return {checkin,cabin,checkinIncluded:!!(b.checkin&&(b.checkin.kg>0||b.checkin.pieces>0))};
  }
  function baggageChip(flight) {
    const s=baggageSummary(flight);
    if(!s){
      const b=flight.baggage||{};
      // Older listings: only say something when the listing itself said it.
      if(b.checked_source!=='listing')return '';
      return b.checked_included?'<span class="fr-chip is-good">Checked bag included</span>':'<span class="fr-chip">Cabin bag only</span>';
    }
    const icon='<svg class="fr-bag-icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="7" width="14" height="13" rx="2.5"/><path d="M9 7V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V7M9 11v5M15 11v5"/></svg>';
    const checkin=s.checkin==null?'Check-in: not specified':s.checkin==='none'?'No check-in bag':`Check-in ${s.checkin}`;
    const cabin=s.cabin==null?'':s.cabin==='none'?' · No cabin bag':` · Cabin ${s.cabin}`;
    return `<span class="fr-chip fr-bag-chip ${s.checkinIncluded?'is-good':''}">${icon}${escape(checkin+cabin)}</span>`;
  }
  function itineraryMarkup(flight) {
    const segs=Array.isArray(flight.segments)?flight.segments:[];
    if(!segs.length)return '<p class="fr-detail-empty">Leg-by-leg details aren’t available for this result. You’ll see them at review.</p>';
    const lays=Array.isArray(flight.layovers)?flight.layovers:[];
    return `<ol class="fr-legs">${segs.map((seg,i)=>{
      const lay=i>0&&lays[i-1]?`<li class="fr-layover">Layover in ${escape(lays[i-1].airport||seg.from||'')}${minutesText(Number(lays[i-1].minutes))?` · ${minutesText(Number(lays[i-1].minutes))}`:''}</li>`:'';
      const plusFor=date=>{const start=segs[0]?.departure_date;if(!start||!date)return '';const n=Math.round((Date.parse(date)-Date.parse(start))/864e5);return n>0?` <sup>+${n}</sup>`:'';};
      return `${lay}<li><strong>${escape(seg.departure||'')}${plusFor(seg.departure_date)} ${escape(seg.from||seg.origin||'')}</strong><span>→</span><strong>${escape(seg.arrival||'')}${plusFor(seg.arrival_date)} ${escape(seg.to||seg.destination||'')}</strong><small>${escape(seg.flight_number||seg.flightNumber||'')}${minutesText(Number(seg.duration_min))?` · ${minutesText(Number(seg.duration_min))} flying`:''}</small></li>`;}).join('')}</ol>`;
  }
  // Airline accent colours: the server's brand colour when it has one, otherwise a known brand
  // colour, otherwise a stable pick from the Flyvo palette so every airline still gets its own.
  const AIRLINE_COLOURS={'oman air':'#9a7b3f','flydubai':'#0066b3','akasa air':'#ff6600','vistara':'#5f259f','air india express':'#f26522','gulf air':'#a0864f','saudia':'#006838','kuwait airways':'#1d4f91','air arabia':'#e21a22','sri lankan airlines':'#1f3d7a','srilankan airlines':'#1f3d7a'};
  const PALETTE=['#0f6b66','#e8704f','#3b5bdb','#c98a00','#7a4cc2','#1f8a70'];
  function airlineColour(flight) {
    const own=String(flight.color||'').trim(),name=String(flight.name||'').toLowerCase();
    if(/^#[0-9a-f]{6}$/i.test(own)&&own.toLowerCase()!=='#0d1b2a')return own;
    if(AIRLINE_COLOURS[name])return AIRLINE_COLOURS[name];
    let h=0;for(const c of name)h=(h*31+c.charCodeAt(0))>>>0;return PALETTE[h%PALETTE.length];
  }
  let priceBands={low:0,high:0};
  function priceBand(flight) {
    const p=prepareFlight(flight).adjustedPrice,{low,high}=priceBands,span=high-low;
    if(!span)return 'is-cheap';
    const t=(p-low)/span;return t<=.25?'is-cheap':t>=.7?'is-high':'is-mid';
  }
  function resultCard(flight,index,featured) {
    const r=state().route,number=flightNumber(flight),selectable=canSelectExact(flight);
    const times=String(flight.departureTime||'').split(/[–—]/).map(v=>v.trim());
    const dep=flight.departure || flight.depTime || times[0] || '—';
    const arr=flight.arrival || times[1] || '—';
    const label=featured?({price:'Lowest fare',departure:'Earliest departure',stops:'Fewest stops'}[filters.sort]):'';
    const stops=stopCount(flight),dayOffset=Number(flight.arrivalDayOffset);
    const plus=Number.isFinite(dayOffset)&&dayOffset>0?`<sup class="fr-plus" title="Arrives ${dayOffset} day${dayOffset>1?'s':''} later">+${dayOffset}</sup>`:'';
    const dots=stops>0?Array.from({length:stops},()=>'<b class="fr-stop-dot"></b>').join(''):'';
    const lay=stops>0?layoverText(flight):'';
    const self=knownSelfTransfer(flight)?'<span class="fr-chip is-warn">Self-transfer</span>':'';
    const detailsId=`fr-details-${index}`;
    return `<article class="exact-flight-card fr-row ${featured?'is-featured':''} ${priceBand(flight)} ${stops===0?'is-nonstop-row':''}" data-result-row="${index}" style="--air:${airlineColour(flight)}">
      ${featured?`<span class="fr-featured-tag">${label}</span>`:''}
      <div class="fr-airline">${airlineMark(flight)}<div><strong>${escape(flight.name || 'Airline')}</strong><small>${escape(number || 'Flight number unavailable')}${flight.previewOnly?' · Preview fare':''}</small></div></div>
      <div class="fr-time"><strong>${escape(dep)}</strong><span>${escape(r.origCode)}</span></div>
      <div class="fr-journey"><span class="fr-duration">${escape(journeyText(flight)||'Duration at review')}</span><span class="fr-line" aria-hidden="true"><i></i>${dots}<i></i></span><span class="fr-stops ${stops===0?'is-nonstop':stops===1?'is-one':'is-multi'}">${escape(stops===0?'Nonstop':flight.stops||'Stops unavailable')}${lay?`<small>${escape(lay)}</small>`:''}</span></div>
      <div class="fr-time"><strong>${escape(arr)}${plus}</strong><span>${escape(r.destCode)}</span></div>
      <div class="fr-extras">${baggageChip(flight)}${self}${!selectable&&number?'<span class="fr-chip is-warn">Excluded by your connection setting</span>':''}<button type="button" class="fr-details-toggle" data-toggle-details="${detailsId}" aria-expanded="false" aria-controls="${detailsId}">Details</button></div>
      <div class="fr-price"><strong>₹${prepareFlight(flight).adjustedPrice.toLocaleString('en-IN')}</strong><button type="button" data-result-index="${index}" ${selectable?'':'disabled'} aria-label="Lock fare for ${escape(flight.name||'flight')} ${escape(number)}, ₹${prepareFlight(flight).adjustedPrice.toLocaleString('en-IN')}">${number?'Lock fare':'Unavailable'}</button></div>
      <div class="fr-details" id="${detailsId}" hidden>${itineraryMarkup(flight)}</div>
    </article>`;
  }
  function renderResults() {
    const all=candidateFlights();
    resultCandidates=filterResults(all).filter(f=>state().nomadiqPreferences?.requireProtectedConnections===false || !knownSelfTransfer(f));
    const shown=resultCandidates.map(f=>prepareFlight(f).adjustedPrice);priceBands={low:shown.length?Math.min(...shown):0,high:shown.length?Math.max(...shown):0};
    const title=el('exact-results-title');if(title)title.textContent=routeLabel();
    const details=el('exact-results-meta');if(details)details.textContent=routeDetails();
    const count=el('exact-results-count');if(count)count.textContent=(state().liveFaresUnavailable&&!all.length)?'Live fares unavailable':`${resultCandidates.length} flight${resultCandidates.length===1?'':'s'} found`;
    const main=el('exact-results-list');if(main)main.innerHTML=resultCandidates.length
      ?`<p class="fr-list-note"><b>Pay today’s fare to lock it.</b> We book at the best moment, and cover any rise. Prices are per traveller and include the checked baggage you chose.</p>${resultCandidates.map((f,index)=>resultCard(f,index,index===0)).join('')}`
      :(state().liveFaresUnavailable&&!all.length
        ?'<div class="exact-results-empty" role="status"><h3>Live fares aren’t available right now</h3><p>We only show fares we can see live, so there’s nothing to lock yet. Please try again in a few minutes.</p><button type="button" onclick="location.reload()">Try again</button></div>'
        :'<div class="exact-results-empty"><h3>No flights match these filters</h3><p>Clear a filter or edit your route to try again.</p><button type="button" data-reset-filters>Reset filters</button></div>');
    // The verdict compares the cheapest live fare for this route and date with recorded fares.
    const cheapest=all.length?Math.min(...all.map(f=>prepareFlight(f).adjustedPrice)):0;
    window.FlyvisVerdict?.render(state().route,cheapest);
    document.querySelectorAll('[data-results-sort]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.resultsSort===filters.sort)));
  }
  function selectResult(index) {
    const flight=resultCandidates[index];
    if(flight&&canSelectExact(flight))showFare(flight,'exact');
  }
  function resetResultsFilters(){filters=defaultFilters();const search=el('exact-results-search');if(search)search.value='';renderResultsSidebar();renderResults();window.FlyvisResultsMotion?.refresh();}
  function onFilterChange(event) {
    const input=event.target;
    if(input.dataset?.timeKind){window.FlyvisResultsMotion?.refresh();return;}
    if(input.name==='exact-stops')filters.stops=input.value;
    else if(input.name==='exact-airline')filters.airlines=input.checked?[...new Set([...filters.airlines,input.value])]:filters.airlines.filter(name=>name!==input.value);
    else if(input.name==='exact-departure-slot')filters.slot=input.value;
    else if(input.id==='exact-max-fare')filters.maxFare=input.value===''?null:Math.max(0,Number(input.value)||0);
    else if(input.name==='exact-baggage'){setNomadiqBaggage(Number(input.value));}
    else if(input.id==='exact-protected-only'){const hidden=el('nomadiq-chk-protected-conn');if(hidden && hidden.checked!==input.checked && typeof toggleSafeguardTile==='function')toggleSafeguardTile();state().nomadiqPreferences.requireProtectedConnections=input.checked;}
    renderResults();window.FlyvisResultsMotion?.refresh();
  }
  function init() {
    el('exact-results-filters')?.addEventListener('change',onFilterChange);
    el('exact-results-filters')?.addEventListener('input',onTimeRangeInput);
    el('exact-results-search')?.addEventListener('input',event=>{filters.query=event.target.value;renderResults();});
    el('flight-exact-results')?.addEventListener('click',event=>{
      const select=event.target.closest('[data-result-index]');
      if(select){selectResult(Number(select.dataset.resultIndex));return;}
      const toggle=event.target.closest('[data-toggle-details]');
      if(toggle){const panel=el(toggle.dataset.toggleDetails);if(panel){const open=panel.hidden;panel.hidden=!open;toggle.setAttribute('aria-expanded',String(open));toggle.closest('.fr-row')?.classList.toggle('is-open',open);}return;}
      if(event.target.closest('.fr-details'))return;
      if(event.target.closest('[data-flight-interactive]'))return;
      const card=event.target.closest('.exact-flight-card');
      if(card && !event.target.closest('summary') && !event.target.closest('details') && !event.target.closest('a')){
        const btn=card.querySelector('[data-result-index]');
        if(btn && !btn.disabled){selectResult(Number(btn.dataset.resultIndex));return;}
      }
      const sort=event.target.closest('[data-results-sort]');if(sort){filters.sort=sort.dataset.resultsSort;renderResults();window.FlyvisResultsMotion?.refresh();return;}
      if(event.target.closest('[data-reset-filters]'))resetResultsFilters();
    });
  }
  window.FlyvisFlightChoice={baggageSummary,fareFor,parseTimeMinutes,flightMinutes,timeInRange,flightNumber,stopCount,departureHour,matchesPreferences,canSelectExact,candidateFlights,matchingFlights,prepareFlight,getTrackingSelection,renderChoices,showFare,chooseTrackingMode,continueSelection,showSearchChoice,showPreferences,showFlightResults,syncSearchView,handleBack,backToSelection,filterResults,renderResults,selectResult,resetResultsFilters};
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
