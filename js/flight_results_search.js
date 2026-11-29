/* Inline route editing and truthful adjacent-date fares for the exact-flight page. */
(() => {
  'use strict';
  const el=id=>document.getElementById(id);
  const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const state=()=>FlyvisOtaState;
  const cabinName=cabin=>({economy:'Economy',premium_economy:'Premium economy',business:'Business'})[cabin]||'Economy';
  const today=()=>new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Kolkata'});
  const addDays=(date,days)=>{const d=new Date(date+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+days);return d.toISOString().slice(0,10);};
  const validDate=value=>/^\d{4}-\d{2}-\d{2}$/.test(value||'') && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10)===value;
  const routeKey=route=>[route.origCode,route.destCode,route.cabinClass||'economy'].join('|');
  let stripStart='',stripRoute='',activeSearch=null,searchSequence=0,quoteSequence=0,busy=false;
  const quotes=new Map();
  function airportFor(value) {
    const catalog=typeof OTA_AIRPORTS==='undefined'?[]:OTA_AIRPORTS;
    const text=value.trim(),code=text.match(/\(([A-Z]{3})\)$/i)?.[1] || (/^[A-Z]{3}$/i.test(text)?text:null);
    return catalog.find(airport=>code?airport.code===code.toUpperCase():airport.city.toLowerCase()===text.toLowerCase() || airport.name.toLowerCase()===text.toLowerCase()) || null;
  }
  function airportForInput(input) {
    const saved=input.dataset?.airportCode;
    if(saved&&input.value===input.dataset.airportValue){const airport=airportFor(saved);if(airport)return airport;}
    return airportFor(input.value);
  }
  function setStatus(message,error=false){const node=el('quick-search-status');if(node){node.textContent=message;node.dataset.error=String(error);}}
  function fillForm() {
    const route=state().route;
    for(const [kind,city,code] of [['origin',route.origName,route.origCode],['destination',route.destName,route.destCode]]) {
      const input=el(`quick-${kind}`);input.value=city||code;input.dataset.airportCode=code;input.dataset.airportValue=input.value;
      const badge=el(`quick-${kind}-code`);if(badge){badge.textContent=code||'';badge.hidden=!code;}
    }
    el('quick-departure').value=route.departureDate;el('quick-departure').min=today();
    el('quick-return').textContent=route.returnDate||'Add return';
    window.FlyvisSearchControls?.syncDate();
    window.FlyvisSearchControls?.syncAirports();
  }
  function rememberCurrentFare() {
    const route=state().route;
    const flights=(state().rawFlights||[]).filter(f=>!f.previewOnly && (!f.orig||f.orig===route.origCode)&&(!f.dest||f.dest===route.destCode)&&(!f.departureDate||f.departureDate===route.departureDate)&&Number(f.basePrice)>0);
    // The date shows the lowest fare the customer saw for it (same baggage choice as the list).
    const shown=flights.map(f=>Number(window.FlyvisFlightChoice?.prepareFlight(f)?.adjustedPrice??f.basePrice)).filter(p=>p>0);
    if(shown.length)quotes.set(`${routeKey(route)}|${route.departureDate}`,{price:Math.min(...shown),observedAt:null});
  }
  function renderDates() {
    const route=state().route;if(!validDate(stripStart))return;
    const current=route.departureDate;
    const dates=Array.from({length:7},(_,i)=>addDays(stripStart,i));
    el('results-date-strip').innerHTML=dates.map(date=>{
      const quote=quotes.get(`${routeKey(route)}|${date}`),selected=date===current;
      const label=new Date(date+'T12:00:00').toLocaleDateString('en-GB',{weekday:'short',month:'short',day:'numeric'});
      return `<button type="button" class="result-date-cell ${selected?'is-selected':''}" data-search-date="${date}" aria-pressed="${selected}" ${busy?'disabled':''} ${quote?`title="Lowest fare when you opened this date"`:''}><span>${escape(label)}</span><strong>${quote?`₹${Number(quote.price).toLocaleString('en-IN')}`:'Check fares'}</strong><small>${selected?'Selected date':quote?'Lowest fare':'View flights'}</small></button>`;
    }).join('');
    el('date-strip-previous').disabled=busy||stripStart<=today();el('date-strip-next').disabled=busy;
  }
  async function loadCachedFares() {
    const sequence=++quoteSequence,key=routeKey(state().route),start=stripStart;
    const route=state().route;
    try {
      const params=new URLSearchParams({from:route.origCode,to:route.destCode,start,days:'7',cabin:route.cabinClass||'economy'});
      const response=await fetch(`/api/date-fares?${params}`);if(!response.ok)return;
      const data=await response.json();
      if(sequence!==quoteSequence||key!==routeKey(state().route)||start!==stripStart)return;
      for(const quote of data.quotes||[])if(validDate(quote.date)&&Number(quote.price)>0)quotes.set(`${key}|${quote.date}`,quote);
      renderDates();
    } catch(error){/* not used: dates show a price only once the customer opens them */}
  }
  function sync() {
    if(!el('results-quick-search'))return;
    fillForm();const route=state().route;
    if(!validDate(route.departureDate))return;
    const key=routeKey(route);
    if(stripRoute!==key||!stripStart||route.departureDate<stripStart||route.departureDate>addDays(stripStart,6)){
      stripRoute=key;stripStart=addDays(route.departureDate,-3);if(stripStart<today())stripStart=today();
    }
    rememberCurrentFare();renderDates();
  }
  function setBusy(value) {
    busy=value;const form=el('results-quick-search'),button=el('quick-search-submit');
    if(form)form.setAttribute('aria-busy',String(value));
    if(button){button.disabled=value;button.setAttribute('aria-busy',String(value));button.setAttribute('aria-label',value?'Searching flights':'Search flights');}
    renderDates();
  }
  function syncOriginalFields(route) {
    const values={'ota-orig-input':`${route.origName} (${route.origCode})`,'ota-dest-input':`${route.destName} (${route.destCode})`,'ota-orig-code':route.origCode,'ota-dest-code':route.destCode,'ota-departure-date':route.departureDate};
    for(const [id,value] of Object.entries(values))if(el(id))el(id).value=value;
    for(const [id,value]of Object.entries({'ota-orig-code-badge':route.origCode,'ota-dest-code-badge':route.destCode,'ota-orig-subname':airportFor(route.origCode)?.name||route.origName,'ota-dest-subname':airportFor(route.destCode)?.name||route.destName,'ota-dep-display':new Date(route.departureDate+'T12:00:00').toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short',year:'numeric'}),'smart-pref-route-summary':`${route.origName} (${route.origCode}) → ${route.destName} (${route.destCode})`,'smart-pref-details-summary':`${route.departureDate} · ${route.travelers||1} traveller${route.travelers>1?'s':''} · ${cabinName(route.cabinClass)}`}))if(el(id))el(id).textContent=value;
  }
  async function runSearch(nextRoute) {
    if(!validDate(nextRoute.departureDate)||nextRoute.departureDate<today()){setStatus('Choose a departure date from today onwards.',true);return;}
    if(nextRoute.returnDate && nextRoute.returnDate<nextRoute.departureDate){setStatus('Choose a departure before your return date, or edit the return date.',true);return;}
    activeSearch?.abort();const controller=new AbortController();activeSearch=controller;const sequence=++searchSequence;
    setBusy(true);setStatus('');
    try {
      // TripJack fares, saved per route + date and shared by every customer (js/fv-fares.js)
      const result=await window.FlyvisFares.search(nextRoute.origCode,nextRoute.destCode,nextRoute.departureDate,{signal:controller.signal});
      if(sequence!==searchSequence||controller.signal.aborted||state().currentFunnelStep!==2||state().searchView!=='flights')return;
      if(!result.ok)throw Error(result.message||'Search unavailable');
      state().route={...nextRoute};state().rawFlights=result.flights;state().liveFaresUnavailable=result.flights.length?null:{orig:nextRoute.origCode,dest:nextRoute.destCode,date:nextRoute.departureDate,at:Date.now()};
      state().selectedFlightForBooking=null;state().flightChoice=null;state().trackingSelection=null;state().alertFlightTarget=null;
      syncOriginalFields(nextRoute);
      FlyvisFlightChoice.showFlightResults();
      setStatus('');
      window.FlyvisResultsMotion?.refresh();
    } catch(error) {
      if(error.name!=='AbortError'&&sequence===searchSequence)setStatus('We couldn’t refresh flights. Your previous results are unchanged. Please try again.',true);
    } finally {
      if(sequence===searchSequence){activeSearch=null;setBusy(false);}
    }
  }
  function submitSearch(event) {
    event.preventDefault();const origin=airportForInput(el('quick-origin')),destination=airportForInput(el('quick-destination'));
    if(!origin||!destination){setStatus('Choose a valid origin and destination from the airport list.',true);return;}
    if(origin.code===destination.code){setStatus('Origin and destination must be different airports.',true);return;}
    return runSearch({...state().route,origCode:origin.code,destCode:destination.code,origName:origin.city,destName:destination.city,departureDate:el('quick-departure').value});
  }
  function shiftDates(days) {stripStart=addDays(stripStart,days);if(stripStart<today())stripStart=today();renderDates();}
  function init() {
    el('results-quick-search')?.addEventListener('submit',submitSearch);
    el('quick-swap')?.addEventListener('click',()=>{
      const origin=el('quick-origin'),destination=el('quick-destination');
      for(const property of ['value']){const value=origin[property];origin[property]=destination[property];destination[property]=value;}
      for(const property of ['airportCode','airportValue']){const value=origin.dataset[property];origin.dataset[property]=destination.dataset[property]||'';destination.dataset[property]=value||'';}
      window.FlyvisSearchControls?.syncAirports();
    });
    el('results-date-strip')?.addEventListener('click',event=>{const button=event.target.closest('[data-search-date]');if(button&&!busy)runSearch({...state().route,departureDate:button.dataset.searchDate});});
    el('date-strip-previous')?.addEventListener('click',()=>shiftDates(-7));el('date-strip-next')?.addEventListener('click',()=>shiftDates(7));
    window.addEventListener('flyvis:funnel-step-change',event=>{if(event.detail?.to!==2||state().searchView!=='flights'){activeSearch?.abort();if(activeSearch)setStatus('');quoteSequence++;}});
  }
  window.FlyvisResultsSearch={sync,addDays,airportFor,airportForInput,runSearch,submitSearch,shiftDates};
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
