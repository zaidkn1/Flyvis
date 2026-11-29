/* Branded airport suggestions and a departure calendar for the compact results search. */
(() => {
  'use strict';
  const el=id=>document.getElementById(id);
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const iso=date=>date.toISOString().slice(0,10);
  const dateFor=value=>new Date(`${value}T12:00:00Z`);
  const valid=value=>/^\d{4}-\d{2}-\d{2}$/.test(value||'')&&Number.isFinite(Date.parse(value))&&iso(dateFor(value))===value;
  const today=()=>new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Kolkata'});
  const label=(value,options={day:'numeric',month:'short',year:'numeric'})=>valid(value)?dateFor(value).toLocaleDateString('en-GB',{...options,timeZone:'UTC'}):'Choose date';
  const addDays=(value,days)=>{const date=dateFor(value);date.setUTCDate(date.getUTCDate()+days);return iso(date);};
  const monthStart=value=>`${value.slice(0,7)}-01`;
  function shiftMonth(value,delta) {
    const date=dateFor(value),day=date.getUTCDate();date.setUTCDate(1);date.setUTCMonth(date.getUTCMonth()+delta);
    const last=new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+1,0)).getUTCDate();date.setUTCDate(Math.min(day,last));return iso(date);
  }
  function monthCells(value) {
    const first=dateFor(monthStart(value)),offset=(first.getUTCDay()+6)%7;
    const count=new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth()+1,0)).getUTCDate();
    return Array.from({length:Math.ceil((offset+count)/7)*7},(_,index)=>index<offset||index>=offset+count?null:addDays(iso(first),index-offset));
  }
  const catalog=()=>typeof OTA_AIRPORTS==='undefined'?[]:OTA_AIRPORTS;
  function airportMatches(value) {
    const text=String(value||'').trim().toLowerCase();
    const selected=catalog().find(a=>`${a.city} (${a.code})`.toLowerCase()===text);
    const matches=selected?[selected,...catalog().filter(a=>a!==selected)]:catalog().filter(a=>!text||`${a.city} ${a.code} ${a.name}`.toLowerCase().includes(text));
    return matches.slice(0,8);
  }
  function syncAirports() {
    for(const kind of ['origin','destination']) {
      const input=el(`quick-${kind}`),badge=el(`quick-${kind}-code`);if(!input||!badge)continue;
      const text=input.value.trim().toLowerCase();
      const airport=catalog().find(a=>input.dataset.airportCode===a.code&&input.value===input.dataset.airportValue)
        || catalog().find(a=>text===a.code.toLowerCase()||text===a.city.toLowerCase()||text===`${a.city} (${a.code})`.toLowerCase());
      badge.textContent=airport?.code||'';badge.hidden=!airport;
      if(airport)badge.title=airport.name;
    }
  }
  const airportState={origin:{items:[],active:-1},destination:{items:[],active:-1}};
  function closeAirports(except) {
    for(const kind of ['origin','destination']) {
      if(kind===except)continue;
      const input=el(`quick-${kind}`),list=el(`quick-${kind}-options`);
      if(list)list.hidden=true;
      if(input){input.setAttribute('aria-expanded','false');input.removeAttribute('aria-activedescendant');}
      airportState[kind].active=-1;
    }
  }
  function renderAirports(kind) {
    closeCalendar(false);closeAirports(kind);
    const input=el(`quick-${kind}`),list=el(`quick-${kind}-options`);if(!input||!list)return;
    const state=airportState[kind];state.items=airportMatches(input.value);state.active=-1;
    list.innerHTML=state.items.length?state.items.map((airport,i)=>`<div id="quick-${kind}-option-${i}" class="quick-airport-option" role="option" aria-selected="false" data-airport-kind="${kind}" data-airport-index="${i}"><span class="quick-airport-code">${esc(airport.code)}</span><span><strong>${esc(airport.city)}</strong><small>${esc(airport.name)}</small></span></div>`).join(''):'<p class="quick-airport-empty">No airports found. Try a city or airport code.</p>';
    list.hidden=false;input.removeAttribute('aria-activedescendant');input.setAttribute('aria-expanded','true');
  }
  function activateAirport(kind,index) {
    const state=airportState[kind];if(!state.items.length)return;
    state.active=(index+state.items.length)%state.items.length;
    const list=el(`quick-${kind}-options`),input=el(`quick-${kind}`);
    list.querySelectorAll('[role=option]').forEach((option,i)=>option.setAttribute('aria-selected',String(i===state.active)));
    const option=el(`quick-${kind}-option-${state.active}`);input.setAttribute('aria-activedescendant',option.id);option.scrollIntoView?.({block:'nearest'});
  }
  function chooseAirport(kind,index) {
    const airport=airportState[kind].items[index];if(!airport)return;
    const input=el(`quick-${kind}`);input.value=airport.city;input.dataset.airportCode=airport.code;input.dataset.airportValue=airport.city;syncAirports();
    input.dispatchEvent(new Event('change',{bubbles:true}));closeAirports();
  }
  function airportKey(event,kind) {
    const list=el(`quick-${kind}-options`),state=airportState[kind];
    if(['ArrowDown','ArrowUp'].includes(event.key)) {
      event.preventDefault();if(list.hidden)renderAirports(kind);
      activateAirport(kind,state.active<0?(event.key==='ArrowDown'?0:state.items.length-1):state.active+(event.key==='ArrowDown'?1:-1));
    } else if(event.key==='Enter'&&!list.hidden&&state.active>=0){event.preventDefault();chooseAirport(kind,state.active);}
    else if(event.key==='Escape'||event.key==='Tab')closeAirports();
  }

  let calendarOpen=false,viewMonth='',activeDate='';
  /* How far ahead a flight can be bought (Zaid, 14 Nov 2026): 135 days, the range the price-history data covers.
     Keep equal to MAX_DAYS_AHEAD in functions_py/fare_api.py. */
  const MAX_DAYS_AHEAD=135;
  const horizon=()=>addDays(today(),MAX_DAYS_AHEAD);
  const maxDate=()=>{const date=typeof FlyvisOtaState==='undefined'?'':FlyvisOtaState.route?.returnDate;const end=horizon();return valid(date)&&date>=today()&&date<end?date:end;};
  const selectable=value=>valid(value)&&value>=today()&&(!maxDate()||value<=maxDate());
  function clampDate(value) {return value<today()?today():maxDate()&&value>maxDate()?maxDate():value;}
  function syncDate() {
    const value=el('quick-departure')?.value;
    const text=el('quick-departure-label');if(text)text.textContent=label(value,{weekday:'short',day:'numeric',month:'short',year:'numeric'});
    const trigger=el('quick-departure-trigger');if(trigger)trigger.setAttribute('aria-label',`Departure date: ${label(value)}. Choose a date.`);
    closeCalendar(false);closeAirports();
  }
  function positionCalendar() {
    if(!calendarOpen)return;
    const popup=el('quick-date-calendar'),trigger=el('quick-departure-trigger'),rect=trigger.getBoundingClientRect();
    const width=popup.offsetWidth||320,height=Math.min(popup.offsetHeight||380,window.innerHeight-24);
    popup.style.left=`${Math.max(12,Math.min(rect.left,window.innerWidth-width-12))}px`;
    popup.style.top=`${Math.max(12,Math.min(rect.bottom+12,window.innerHeight-height-12))}px`;
  }
  function renderCalendar() {
    const popup=el('quick-date-calendar');if(!popup)return;
    const selected=el('quick-departure')?.value,minMonth=monthStart(today()),maximum=maxDate();
    const dates=monthCells(viewMonth),enabled=dates.filter(value=>value&&selectable(value));
    if(!enabled.includes(activeDate))activeDate=enabled.includes(selected)?selected:enabled[0];
    const rows=[];
    for(let i=0;i<dates.length;i+=7)rows.push(`<div class="quick-calendar-week" role="row">${dates.slice(i,i+7).map(value=>value?`<button type="button" role="gridcell" data-calendar-date="${value}" aria-label="${esc(label(value,{weekday:'long',day:'numeric',month:'long',year:'numeric'}))}" aria-selected="${value===selected}" ${value===today()?'aria-current="date"':''} ${!selectable(value)?'disabled':''} tabindex="${value===activeDate?'0':'-1'}">${Number(value.slice(8))}</button>`:'<span role="gridcell" aria-hidden="true"></span>').join('')}</div>`);
    popup.innerHTML=`<div class="quick-calendar-header"><div><span>DEPARTURE DATE</span><h3 id="quick-calendar-title">${label(viewMonth,{month:'long',year:'numeric'})}</h3></div><div class="quick-calendar-navigation"><button type="button" data-calendar-month="-1" aria-label="Previous month" ${viewMonth<=minMonth?'disabled':''}>‹</button><button type="button" data-calendar-month="1" aria-label="Next month" ${maximum&&viewMonth>=monthStart(maximum)?'disabled':''}>›</button></div></div><div class="quick-calendar-grid" role="grid" aria-labelledby="quick-calendar-title"><div class="quick-calendar-week quick-calendar-weekdays" role="row">${['Mo','Tu','We','Th','Fr','Sa','Su'].map(day=>`<span role="columnheader">${day}</span>`).join('')}</div>${rows.join('')}</div><div class="quick-calendar-footer"><button type="button" data-calendar-today>Today</button><span>Choose a date, then search</span><button type="button" data-calendar-close aria-label="Close calendar">Close</button></div>`;
    popup.insertAdjacentHTML('beforeend',`<p class="quick-calendar-note" style="margin:8px 14px 12px;font-size:12px;color:#56727d">You can book flights up to ${MAX_DAYS_AHEAD} days ahead.</p>`);
    positionCalendar();
  }
  function openCalendar() {
    const popup=el('quick-date-calendar'),trigger=el('quick-departure-trigger');if(!popup||!trigger)return;
    closeAirports();calendarOpen=true;
    const selected=el('quick-departure')?.value;activeDate=clampDate(valid(selected)?selected:today());viewMonth=monthStart(activeDate);
    popup.hidden=false;trigger.setAttribute('aria-expanded','true');renderCalendar();popup.querySelector('[data-calendar-date][tabindex="0"]')?.focus();
  }
  function closeCalendar(restore=true) {
    if(!calendarOpen)return;calendarOpen=false;
    const popup=el('quick-date-calendar'),trigger=el('quick-departure-trigger');if(popup)popup.hidden=true;
    if(trigger){trigger.setAttribute('aria-expanded','false');if(restore)trigger.focus();}
  }
  function selectDate(value) {
    if(!selectable(value))return false;
    const input=el('quick-departure');input.value=value;input.dispatchEvent(new Event('change',{bubbles:true}));
    syncDate();el('quick-departure-trigger')?.focus();return true;
  }
  function changeMonth(delta) {
    const next=monthStart(shiftMonth(viewMonth,delta));
    if(next<monthStart(today())||(maxDate()&&next>monthStart(maxDate())))return;
    viewMonth=next;activeDate=clampDate(shiftMonth(activeDate,delta));renderCalendar();
    const nav=el('quick-date-calendar').querySelector(`[data-calendar-month="${delta}"]`);
    if(nav&&!nav.disabled)nav.focus();else el('quick-date-calendar').querySelector('[data-calendar-date][tabindex="0"]')?.focus();
  }
  function calendarKey(event) {
    if(event.key==='Escape'){event.preventDefault();closeCalendar();return;}
    const cell=event.target.closest('[data-calendar-date]');if(!cell)return;
    const value=cell.dataset.calendarDate,weekday=(dateFor(value).getUTCDay()+6)%7;
    const deltas={ArrowLeft:-1,ArrowRight:1,ArrowUp:-7,ArrowDown:7,Home:-weekday,End:6-weekday};
    let next;
    if(Object.hasOwn(deltas,event.key))next=addDays(value,deltas[event.key]);
    else if(event.key==='PageUp'||event.key==='PageDown')next=shiftMonth(value,event.key==='PageUp'?-1:1);
    else return;
    event.preventDefault();activeDate=clampDate(next);viewMonth=monthStart(activeDate);renderCalendar();el('quick-date-calendar').querySelector(`[data-calendar-date="${activeDate}"]`)?.focus();
  }
  function init() {
    for(const kind of ['origin','destination']) {
      const input=el(`quick-${kind}`),list=el(`quick-${kind}-options`);if(!input||!list)continue;
      input.addEventListener('focus',()=>renderAirports(kind));input.addEventListener('input',()=>{delete input.dataset.airportCode;delete input.dataset.airportValue;syncAirports();renderAirports(kind);});input.addEventListener('keydown',event=>airportKey(event,kind));
      list.addEventListener('pointerdown',event=>{const option=event.target.closest('[data-airport-index]');if(option){event.preventDefault();chooseAirport(kind,Number(option.dataset.airportIndex));}});
    }
    el('quick-departure-trigger')?.addEventListener('click',()=>calendarOpen?closeCalendar():openCalendar());
    el('quick-date-calendar')?.addEventListener('keydown',calendarKey);
    el('quick-date-calendar')?.addEventListener('click',event=>{
      const date=event.target.closest('[data-calendar-date]');if(date){selectDate(date.dataset.calendarDate);return;}
      const month=event.target.closest('[data-calendar-month]');if(month){changeMonth(Number(month.dataset.calendarMonth));return;}
      if(event.target.closest('[data-calendar-today]'))selectDate(today());
      if(event.target.closest('[data-calendar-close]'))closeCalendar();
    });
    document.addEventListener('pointerdown',event=>{
      if(!event.target.closest('.quick-field-origin,.quick-field-dest'))closeAirports();
      if(!event.target.closest('#quick-date-calendar,#quick-departure-trigger'))closeCalendar(false);
    });
    document.addEventListener('focusin',event=>{
      if(!event.target.closest('.quick-field-origin,.quick-field-dest'))closeAirports();
      if(!event.target.closest('#quick-date-calendar,#quick-departure-trigger'))closeCalendar(false);
    });
    window.addEventListener('resize',positionCalendar);window.addEventListener('scroll',positionCalendar,true);
    window.addEventListener('flyvis:funnel-step-change',()=>{closeAirports();closeCalendar(false);});
    syncDate();syncAirports();
  }
  window.FlyvisSearchControls={syncDate,syncAirports,airportMatches,monthCells,shiftMonth,openCalendar,closeCalendar,selectDate};
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
