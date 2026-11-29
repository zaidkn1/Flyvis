/* Fare-review presentation. Historical statistics come only from returned observations. */
(() => {
  'use strict';
  const el=id=>document.getElementById(id);
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const money=value=>value!=null&&value!==''&&Number.isFinite(Number(value))?`₹${Math.round(Number(value)).toLocaleString('en-IN')}`:'—';
  const shortDate=date=>new Date(date+'T12:00:00').toLocaleDateString('en-GB',{day:'numeric',month:'short'});
  const historyCache=new Map();
  let activeHistoryHost=null;
  function normalizeHistory(days) {
    const map=new Map();
    for(const item of days||[]) {
      const date=String(item.date||'');const fare=Number(item.price);
      if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date||!Number.isFinite(fare)||fare<=0)continue;
      if(!map.has(date)||fare<map.get(date).fare)map.set(date,{date,dateIso:date,label:shortDate(date),dateFull:new Date(date+'T12:00:00').toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'long',year:'numeric'}),fare});
    }
    return [...map.values()].sort((a,b)=>a.date.localeCompare(b.date)).slice(-30);
  }
  function historyStats(data) {
    const prices=data.map(point=>point.fare).sort((a,b)=>a-b);
    if(!prices.length)return {low:null,median:null,high:null,average:null};
    const middle=Math.floor(prices.length/2);
    return {low:prices[0],median:prices.length%2?prices[middle]:(prices[middle-1]+prices[middle])/2,high:prices[prices.length-1],average:prices.reduce((sum,value)=>sum+value,0)/prices.length};
  }
  // Monotone cubic curve through the points: smooth, but never overshoots a recorded price.
  function smoothPath(pts) {
    if(!pts.length)return '';
    if(pts.length<3)return pts.map((p,i)=>`${i?'L':'M'}${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' ');
    const n=pts.length,dx=[],m=[],t=[];
    for(let i=0;i<n-1;i++){dx[i]=pts[i+1].x-pts[i].x||1e-6;m[i]=(pts[i+1].y-pts[i].y)/dx[i];}
    t[0]=m[0];t[n-1]=m[n-2];
    for(let i=1;i<n-1;i++)t[i]=m[i-1]*m[i]<=0?0:(dx[i-1]+dx[i])*3/((2*dx[i]+dx[i-1])/m[i-1]+(dx[i]+2*dx[i-1])/m[i]);
    let d=`M${pts[0].x.toFixed(2)},${pts[0].y.toFixed(2)}`;
    for(let i=0;i<n-1;i++){const h=dx[i]/3;d+=` C${(pts[i].x+h).toFixed(2)},${(pts[i].y+t[i]*h).toFixed(2)} ${(pts[i+1].x-h).toFixed(2)},${(pts[i+1].y-t[i+1]*h).toFixed(2)} ${pts[i+1].x.toFixed(2)},${pts[i+1].y.toFixed(2)}`;}
    return d;
  }
  function chartGeometry(data,reference,options={}) {
    const {width=680,height=255,left=60,right=24,top=24,bottom=40}=options;
    const values=data.map(point=>point.fare);if(Number.isFinite(reference)&&reference>0)values.push(reference);
    const low=Math.min(...values),high=Math.max(...values),padding=Math.max((high-low)*.15,low*.03,100);
    const min=Math.max(0,low-padding),max=high+padding,span=Math.max(1,max-min);
    const start=Date.parse(data[0].date),end=Date.parse(data[data.length-1].date),timeSpan=end-start;
    const y=fare=>top+(height-top-bottom)*(1-(fare-min)/span);
    const points=data.map(point=>({...point,x:timeSpan?left+(Date.parse(point.date)-start)/timeSpan*(width-left-right):left+(width-left-right)/2,y:y(point.fare)}));
    const line=smoothPath(points);
    return {width,height,left,right,top,bottom,min,max,points,line,y};
  }
  function fareContextMarkup(state) {
    const data=state.data||[],stats=historyStats(data),current=Number(state.basePrice);
    let comparison='';
    if(data.length>=2&&stats.average>0&&current>0) {
      const difference=current-stats.average,percent=Math.round(Math.abs(difference)/stats.average*100);
      const text=percent===0?'Near recorded average':`${difference<0?'↓':'↑'} ${percent}% ${difference<0?'below':'above'} average`;
      comparison=`<span class="results-fare-comparison ${percent===0?'is-neutral':difference<0?'is-below':'is-above'}">${text}</span>`;
    }
    const source=state.loading?'Loading recorded fares…':data.length?`Based on ${data.length} recorded day${data.length===1?'':'s'}.`:'No recorded history available yet.';
    return `<div class="results-context-current"><div><span>This flight’s base fare</span><strong>${current>0?money(current):'—'}</strong></div>${comparison}</div><dl class="results-context-stats"><div><dt>Recorded average</dt><dd>${stats.average===null?'—':money(stats.average)}</dd></div><div><dt>Highest observed</dt><dd>${stats.high===null?'—':money(stats.high)}</dd></div><div><dt>Lowest observed</dt><dd>${stats.low===null?'—':money(stats.low)}</dd></div></dl><p class="results-context-source">${source}</p><p class="results-context-scope">${state.flight?.previewOnly?'Preview fare. ':''}Route-level observations; airlines and baggage may differ.</p>`;
  }
  function updateHistoryPanel() {
    const state=window.FlyvisStep3ChartState;if(!state)return;
    const data=state.data||[],stats=historyStats(data);
    for(const [id,value]of [['review-history-median',stats.median],['review-history-low',stats.low],['review-history-selected',state.basePrice]])if(el(id))el(id).textContent=money(value);
    if(el('review-history-source'))el('review-history-source').textContent=state.loading?'Loading recorded route fares…':data.length?`${data.length} recorded day${data.length===1?'':'s'} · ${shortDate(data[0].date)} – ${shortDate(data[data.length-1].date)} · route-level observations`:'No recorded price history is available for this route yet.';
    // Gap or no history for this date (26 Nov 2026): the server has asked the Mac for a fresh copy; say so honestly.
    const source=el('review-history-source');
    if(source){
      let gap=el('review-history-gap');
      const meta=state.loading?null:state.meta;
      const text=meta&&meta.refresh&&data.length?(meta.last?`Updating prices after ${shortDate(meta.last)}`:'Updating recent prices'):'';
      if(text&&!gap){gap=document.createElement('span');gap.id='review-history-gap';gap.className='fare-history-gap';gap.setAttribute('role','status');gap.innerHTML='<i aria-hidden="true"></i><span></span>';source.append(gap);}
      if(gap){gap.querySelector('span').textContent=text;gap.title=text?'Recent prices for this date are being added and will appear on the chart shortly.':'';gap.hidden=!text;}
    }
    const table=el('review-history-table');if(table)table.innerHTML=data.length?`<details><summary>View recorded prices</summary><table><thead><tr><th>Date observed</th><th>Lowest route fare</th></tr></thead><tbody>${data.map(point=>`<tr><td>${esc(point.dateFull)}</td><td>${money(point.fare)}</td></tr>`).join('')}</tbody></table></details>`:'';
    const insight=el('results-history-context');
    if(insight)insight.innerHTML=fareContextMarkup(state);
    renderChart();
  }
  async function fetchHistory(orig,dest,carrier,attempt=0) {
    const state=window.FlyvisStep3ChartState;
    if(!state)return;
    // Do not inject the current net fare into route-level history as a recorded observation.
    const params=new URLSearchParams({from:orig,to:dest,carrier:carrier||'',date:FlyvisOtaState.route.departureDate||''});
    const key=params.toString();
    try {
      let cached=historyCache.get(key);
      if(!cached || cached.expires<Date.now()) {
        cached={expires:Date.now()+60000,promise:fetch(`/api/route-price-history?${params}`).then(async response=>{
          if(!response.ok)throw Error('History unavailable');
          const result=await response.json();
          return {data:normalizeHistory(result.days),meta:{status:result.history_status||'fresh',last:/^\d{4}-\d{2}-\d{2}$/.test(result.last_recorded||'')?result.last_recorded:'',refresh:result.refresh===true}};
        })};
        historyCache.set(key,cached);
      }
      const reply=await cached.promise;
      if(window.FlyvisStep3ChartState!==state)return;
      state.data=reply.data;state.meta=reply.meta;state.loading=false;updateHistoryPanel();
      // Still being collected: look again every 3 minutes (up to 5 times) while this flight is on screen.
      if(reply.meta.refresh&&attempt<5)setTimeout(()=>{if(window.FlyvisStep3ChartState===state){historyCache.delete(key);fetchHistory(orig,dest,carrier,attempt+1);}},180000);
    } catch(error) {
      historyCache.delete(key);
      if(window.FlyvisStep3ChartState!==state)return;
      state.data=[];state.meta=null;state.loading=false;updateHistoryPanel();
    }
  }

  function renderChart() {
    const container=el('step3-chart-content'),state=window.FlyvisStep3ChartState;
    if(!container||!state)return;
    const data=state.data||[];
    const collecting=!state.loading&&state.meta&&state.meta.refresh;
    if(!data.length){container.innerHTML=`<div class="fare-chart-empty${state.loading?' is-loading':''}"><span aria-hidden="true">↗</span><strong>${state.loading?'Loading fare history':collecting?'Price history on its way':'No history to chart yet'}</strong><p>${state.loading?'Retrieving recorded prices for your route.':collecting?'We’re gathering recorded fares for this route and date. The chart will appear here shortly.':'The flight’s current fare is shown above. Historical prices will appear here when observations are available.'}</p></div>`;return;}
    const compact=state.compact && container.getBoundingClientRect().width<400;
    const g=chartGeometry(data,state.basePrice,compact?{width:360,height:220,left:60,right:12,top:20,bottom:34}:{}),baseline=g.height-g.bottom;
    const tickMoney=value=>value>=1000?`₹${(value/1000).toFixed(1)}k`:money(value);
    const grid=Array.from({length:4},(_,i)=>{const value=g.min+(g.max-g.min)*i/3,y=g.y(value);return `<line x1="${g.left}" y1="${y}" x2="${g.width-g.right}" y2="${y}" stroke="#D8EEEB" stroke-dasharray="3 5"/><text x="${g.left-12}" y="${y+4}" text-anchor="end" fill="#425F69" font-size="${compact?16:12}">${tickMoney(value)}</text>`;}).join('');
    const labels=[];let lastX=-Infinity;
    g.points.forEach((point,i)=>{if((i===0||i===g.points.length-1||point.x-lastX>=(compact?85:110))&&!(i!==g.points.length-1&&g.width-g.right-point.x<65)){lastX=point.x;labels.push(`<text x="${point.x}" y="${g.height-12}" text-anchor="${i===0?'start':i===g.points.length-1?'end':'middle'}" fill="#425F69" font-size="${compact?15:12}">${esc(point.label)}</text>`);}});
    // Recorded days end before today (history being collected): draw them solid and the missing stretch dashed.
    const lastRec=state.meta&&state.meta.refresh&&state.meta.last?state.meta.last:'';
    let cut=g.points.length-1;
    if(lastRec){const i=g.points.reduce((k,p,j)=>p.date<=lastRec?j:k,-1);if(i>=1&&i<g.points.length-1)cut=i;}
    const solid=cut<g.points.length-1?smoothPath(g.points.slice(0,cut+1)):g.line;
    const gapLine=cut<g.points.length-1?`M${g.points[cut].x.toFixed(2)},${g.points[cut].y.toFixed(2)} L${g.points[g.points.length-1].x.toFixed(2)},${g.points[g.points.length-1].y.toFixed(2)}`:'';
    const area=g.points.length>1?`${solid} L${g.points[cut].x},${baseline} L${g.points[0].x},${baseline} Z`:'';
    const referenceY=g.y(state.basePrice);
    container.innerHTML=`<svg id="review-fare-chart" viewBox="0 0 ${g.width} ${g.height}" role="img" aria-label="Recorded route fare history. Use left and right arrow keys to explore prices." tabindex="0"><title>Recorded route fare history</title><defs><linearGradient id="review-chart-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5EB7AF" stop-opacity=".32"/><stop offset=".7" stop-color="#ffe38f" stop-opacity=".06"/><stop offset="1" stop-color="#ffe38f" stop-opacity="0"/></linearGradient></defs>${grid}<line class="review-fare-reference" x1="${g.left}" y1="${referenceY}" x2="${g.width-g.right}" y2="${referenceY}" stroke="#E8704F" stroke-dasharray="5 5" opacity=".75"/>${area?`<path d="${area}" fill="url(#review-chart-fill)"/>`:''}${g.points.length>1?`<path class="review-history-line" d="${solid}" fill="none" stroke="#0F6B66" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"/>`:''}${gapLine?`<path class="review-history-gap-line" d="${gapLine}" fill="none" stroke="#8FA9A6" stroke-width="2" stroke-dasharray="2 6" stroke-linecap="round"/>`:''}${g.points.length?`<circle class="review-history-end" cx="${g.points[g.points.length-1].x}" cy="${g.points[g.points.length-1].y}" r="5" fill="#E8704F" stroke="#fff" stroke-width="2"/>`:''}${labels.join('')}<line id="review-chart-cursor" x1="0" y1="${g.top}" x2="0" y2="${baseline}" stroke="#5EB7AF" stroke-dasharray="3 4" visibility="hidden"/><circle id="review-chart-active-dot" cx="0" cy="0" r="5" fill="#0F6B66" stroke="white" stroke-width="2" visibility="hidden"/></svg><div id="review-chart-tooltip" class="review-chart-tooltip" hidden></div>`;
    const svg=el('review-fare-chart'),tooltip=el('review-chart-tooltip'),cursor=el('review-chart-cursor'),dot=el('review-chart-active-dot');let active=0;
    const show=index=>{
      active=Math.max(0,Math.min(g.points.length-1,index));const point=g.points[active];
      cursor.setAttribute('x1',point.x);cursor.setAttribute('x2',point.x);cursor.setAttribute('visibility','visible');dot.setAttribute('cx',point.x);dot.setAttribute('cy',point.y);dot.setAttribute('visibility','visible');
      tooltip.textContent=`${point.label} · ${money(point.fare)}`;tooltip.hidden=false;tooltip.style.left=`${Math.max(18,Math.min(82,point.x/g.width*100))}%`;
      const readout=el('fare-chart-readout');if(readout)readout.textContent=`${point.dateFull}: ${money(point.fare)}`;
    };
    const hide=()=>{tooltip.hidden=true;cursor.setAttribute('visibility','hidden');dot.setAttribute('visibility','hidden');};
    svg.onpointermove=event=>{const rect=svg.getBoundingClientRect();const x=(event.clientX-rect.left)/rect.width*g.width;let nearest=0;g.points.forEach((point,i)=>{if(Math.abs(point.x-x)<Math.abs(g.points[nearest].x-x))nearest=i;});show(nearest);};
    svg.onpointerleave=hide;svg.onfocus=()=>show(active);svg.onblur=hide;
    svg.onkeydown=event=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(event.key)){event.preventDefault();show(event.key==='Home'?0:event.key==='End'?g.points.length-1:active+(event.key==='ArrowRight'?1:-1));}};
  }
  function renderHistory(flight,hostId='smart-step3-historical-intel') {
    const container=el(hostId);
    if(activeHistoryHost && activeHistoryHost!==container)activeHistoryHost.innerHTML='';
    activeHistoryHost=container;
    if(!container||!flight){if(container){container.innerHTML='';container.hidden=true;}window.FlyvisStep3ChartState=null;return;}
    container.hidden=false;
    const r=FlyvisOtaState.route,compact=hostId==='results-fare-history';
    window.FlyvisStep3ChartState={data:[],basePrice:Number(flight.adjustedPrice??flight.basePrice)||0,flight,loading:true,compact};
    container.innerHTML=`<section class="fare-history-panel ${compact?'fare-history-inline':''}" aria-labelledby="review-history-title"><div class="fare-history-heading"><div><span class="review-eyebrow rf-hand">how this fare compares</span><h3 id="review-history-title">${compact?'Your fare, in perspective':`${esc(r.origCode)} → ${esc(r.destCode)} fare history`}</h3></div><span class="review-chart-unit">${compact?`${esc(flight.name || 'Airline')} · ${esc(flight.flightNum || flight.flightNumber || '')} · base fare`:'INR / traveller · base fares'}</span></div><p id="review-history-source" class="fare-history-source"></p>${compact?'':`<div class="fare-history-metrics"><div><span>Recorded median</span><strong id="review-history-median">—</strong></div><div><span>Lowest observed</span><strong id="review-history-low">—</strong></div><div><span>This flight’s base fare</span><strong id="review-history-selected">${money(flight.adjustedPrice??flight.basePrice)}</strong></div></div>`}<div class="${compact?'results-fare-insight-grid':'review-fare-chart-wrap'}"><div><div id="step3-chart-content" class="review-chart-content"></div><div class="review-chart-legend"><span><i></i>Lowest recorded route fare</span><span><i class="is-reference"></i>This flight’s base fare</span></div><p id="fare-chart-readout" class="fare-chart-readout" aria-live="polite">Hover over the chart or use the arrow keys to explore prices.</p></div>${compact?'<aside id="results-history-context" class="results-history-context" aria-label="Fare comparison context"></aside>':''}</div><div id="review-history-table"></div></section>`;
    updateHistoryPanel();
    const carrier=flight.code||String(flight.flightNum||flight.flightNumber||'').match(/^[A-Z0-9]{2}/)?.[0]||'';
    fetchHistory(r.origCode,r.destCode,carrier);
  }
  function renderTicket(flight) {
    const container=el('smart-step3-fare-card');if(!container||!flight)return;
    const r=FlyvisOtaState.route,fin=computeFlightFintechPrice(flight.adjustedPrice??flight.basePrice??0);
    const net=fin.netPrice??fin.grossPrice,times=String(flight.departureTime||'').split(/[–—]/).map(value=>value.trim());
    const dep=flight.departure||flight.depTime||times[0]||'—',arr=flight.arrival||times[1]||'—';
    const number=flight.flightNum||flight.flightNumber||flight.flight_number||'Number unavailable';
    const cabin={economy:'Economy',premium_economy:'Premium economy',business:'Business'}[r.cabinClass]||'Economy';
    const baggage=flight.selectedBaggageKg??15;
    // The fare's own baggage (TripJack) when known; otherwise what the customer asked for.
    const bag=window.FlyvisFlightChoice?.baggageSummary?.(flight),bagLabel=bag?'Baggage':'Requested baggage';
    const bagValue=bag?[bag.checkin==null?'Check-in not specified':bag.checkin==='none'?'No check-in bag':`Check-in ${bag.checkin}`,bag.cabin==null?'':bag.cabin==='none'?'No cabin bag':`Cabin ${bag.cabin}`].filter(Boolean).join(' · '):(baggage===0?'Cabin only':`${baggage} kg checked`);
    const date=/^\d{4}-\d{2}-\d{2}$/.test(r.departureDate||'')?new Date(r.departureDate+'T12:00:00').toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'}):'Date unavailable';
    container.innerHTML=`<div class="ticket-card-lock-wrap-outer" id="ticket-card-lock-wrap-outer"><div class="card-wrapping-lock-system" id="card-wrapping-lock-system" aria-hidden="true"><div class="lock-ripple-ring"></div></div><div class="smart-ticket-flip-inner" id="smart-ticket-flip-inner"><div class="smart-card-lock-back" id="smart-card-lock-back"><div class="lock-back-title">Fare selected</div><div class="lock-back-price">${money(net)}</div><div class="lock-back-sublabel">Continue to traveller details</div></div><article class="smart-lowest-fare-card boarding-review-ticket" id="smart-ticket-card-el" aria-label="Selected flight itinerary"><header class="boarding-ticket-header"><div><span class="review-eyebrow rf-hand">your flight</span><h3>${esc(flight.name||'Airline')}</h3><p>${esc(number)}</p></div><span class="boarding-cabin">${cabin}</span></header><div class="boarding-ticket-body"><div class="boarding-route"><div><strong>${esc(r.origCode)}</strong><span>${esc(r.origName||r.origCode)}</span><b>${esc(dep)}</b></div><div class="boarding-route-path"><small>${esc(flight.duration||'Duration unavailable')}</small><span class="rf-path" aria-hidden="true"><i></i><svg viewBox="0 0 24 24"><path d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5Z"/></svg><i></i></span><small>${esc(flight.stops??'Stops unavailable')}</small></div><div><strong>${esc(r.destCode)}</strong><span>${esc(r.destName||r.destCode)}</span><b>${esc(arr)}</b></div></div><dl class="boarding-flight-details"><div><dt>Departure</dt><dd>${esc(date)}</dd></div><div><dt>Travelers</dt><dd>${r.travelers||1}</dd></div><div><dt>${bagLabel}</dt><dd>${esc(bagValue)}</dd></div></dl><p class="boarding-connection-note">${flight.transferProtected?'Protected connections requested':'Self-transfer connections allowed'}${flight.previewOnly?' · Preview itinerary':''}</p><div class="ticket-perforation" aria-hidden="true"></div><div class="boarding-fare-stub"><div class="boarding-net-fare"><div><span>Fare per traveller</span><strong id="step3-locked-price-val" class="smart-step3-price-tumble" data-final="${net}" data-base="${fin.grossPrice}">${money(net)}</strong></div><div class="boarding-ticket-barcode" aria-hidden="true"></div></div><p class="boarding-review-caption">Itinerary review · passenger details follow</p></div></div></article></div></div>`;
    window.FlyvisFlightChoice?.renderChoices();
  }
  let openingAnimations=[],leaving=false;
  const reducedMotion=()=>window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  function playEntrance(step,previous) {
    openingAnimations.forEach(animation=>animation.cancel());openingAnimations=[];
    if(step!==3||previous===3||reducedMotion())return;
    const plan=[
      ['#smart-pane-3 .fare-review-header',0,8,0,760],
      ['#smart-step3-eligibility-banner',0,6,70,760],
      ['#smart-step3-historical-intel',-16,0,120,950],
      ['#smart-step3-fare-card',18,0,190,950],
      ['#smart-pane-3 .flight-tracking-choices',0,8,270,850]
    ];
    plan.forEach(([selector,x,y,delay,duration])=>{
      const element=document.querySelector(selector);
      if(!element?.animate || (element.getClientRects && !element.getClientRects().length))return;
      openingAnimations.push(element.animate([
        {opacity:0,transform:`translate(${x}px,${y}px)`},
        {opacity:1,transform:'translate(0,0)'}
      ],{duration,delay,easing:'cubic-bezier(.25,.1,.25,1)',fill:'backwards'}));
    });
  }
  function transitionToTraveler(callback) {
    if(leaving)return;
    leaving=true;openingAnimations.forEach(animation=>animation.cancel());openingAnimations=[];
    const button=el('flight-choice-continue'),page=el('smart-pane-3'),flight=FlyvisOtaState.selectedFlightForBooking;
    const label=button?.textContent,disabled=button?.disabled;
    if(button){button.textContent='Preparing traveller details…';button.disabled=true;button.setAttribute('aria-busy','true');}
    let finished=false;
    const finish=()=>{
      if(finished)return;finished=true;leaving=false;
      if(button){button.textContent=label;button.disabled=disabled;button.removeAttribute('aria-busy');}
      if(FlyvisOtaState.currentFunnelStep===3 && FlyvisOtaState.selectedFlightForBooking===flight && typeof callback==='function')callback();
    };
    if(reducedMotion()||!page?.animate){finish();return;}
    try {
      const animation=page.animate([{opacity:1,transform:'translateY(0)'},{opacity:0,transform:'translateY(-6px)'}],{duration:240,easing:'ease-in-out'});
      animation.finished.then(finish,finish);
      setTimeout(finish,320);
    } catch(error){finish();}
  }
  window.FlyvisFareReview={normalizeHistory,historyStats,chartGeometry,renderHistory,fetchHistory,renderChart,renderTicket,playEntrance,transitionToTraveler};
})();
