/* Local payment UI preview. No gateway requests, storage, or booking writes. */
(function () {
  'use strict';
  const el=id=>document.getElementById(id),page=el('smart-pane-5');
  if(!page)return;
  const form=el('payment-preview-form');
  const ids=['pay-input-upi','pay-input-card-num','pay-input-card-name','pay-input-card-exp','pay-input-card-cvv'];
  const errors={'pay-input-upi':'pay-upi-error','pay-input-card-num':'pay-card-num-error','pay-input-card-name':'pay-card-name-error','pay-input-card-exp':'pay-card-exp-error','pay-input-card-cvv':'pay-card-cvv-error'};
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  // One line per passenger type when children or infants travel (their fares differ); one line as before for adults only.
  const fareLines=s=>{
    const p=s.pax;
    if(!p||(!p.children&&!p.infants))return `<div class="payment-summary-line"><span>Fare × ${s.count}</span><strong>${money(s.unit)} <small>/ traveller</small></strong></div>`;
    const line=(label,n,each)=>n>0?`<div class="payment-summary-line"><span>${label} × ${n}</span><strong>${money(each)} <small>/ ${label.toLowerCase().replace(/s$/,'')}</small></strong></div>`:'';
    return line('Adults',p.adults,s.unit)+line('Children',p.children,s.unitChild)+line('Infants',p.infants,s.unitInfant);
  };
  const money=value=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:0}).format(value);
  const state=()=>window.FlyvisOtaState||{};
  const reduced=()=>window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  let method='upi',summary=null,complete=false,animations=[];
  function buildSummary(s,compute) {
    const flight=s.selectedFlightForBooking,route=s.route||{};
    if(!flight)return null;
    const base=Number(flight.adjustedPrice??flight.basePrice);
    if(!Number.isFinite(base)||base<=0)return null;
    const fin=typeof compute==='function'?compute(base):{netPrice:base};
    const unit=Number(fin.netPrice??fin.grossPrice);
    if(!Number.isFinite(unit)||unit<0)return null;
    const count=Math.max(1,Math.min(30,Number(s.modalTravelers?.length||route.travelers)||1));
    const times=String(flight.departureTime||'').split(/[–—]/).map(x=>x.trim());
    let date='Date unavailable';
    if(/^\d{4}-\d{2}-\d{2}$/.test(route.departureDate||''))date=new Date(route.departureDate+'T12:00:00').toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'});
    // Smart Booking fee and the one shared total (flight_wizard.js flyvoCheckoutTotals): the booking saves the same numbers.
    const t=typeof window.flyvoCheckoutTotals==='function'?window.flyvoCheckoutTotals():null;
    return {pax:t?t.pax:null,unitChild:t?t.unitChild:null,unitInfant:t?t.unitInfant:null,unit:t?t.unit:unit,total:t?t.total:unit*count,count:t?t.travellers:count,fareTotal:t?t.fareTotal:unit*count,ancTotal:t?t.ancTotal:0,fee:t?t.fee:null,plan:t?t.eligibility:null,date,origin:route.origCode||'—',destination:route.destCode||'—',originName:route.origName||'',destinationName:route.destName||'',airline:flight.name||'Selected airline',number:flight.flightNum||flight.flightNumber||'',departure:flight.departure||flight.depTime||times[0]||'—',arrival:flight.arrival||flight.arrivalTime||times[1]||'—',duration:flight.duration||'',stops:String(flight.stops??''),baggage:flight.selectedBaggageKg,bag:window.FlyvisFlightChoice?.baggageSummary?.(flight)||null,names:(s.modalTravelers||[]).map(p=>[p.firstName,p.lastName].filter(Boolean).join(' ')).filter(Boolean),cabin:{economy:'Economy',premium_economy:'Premium economy',business:'Business'}[route.cabinClass]||'Economy'};
  }
  function planNote(s) {
    const p=s.plan,f=s.fee;
    if(!p||!f)return '<p class="payment-summary-note">Amount carried over from your flight review.</p>';
    if(f.applies)return `<div class="payment-plan-note is-smart"><strong>Smart Booking</strong><p>We watch the fare and book your ticket by ${esc(p.stopLossDateFormatted)} at the latest. If the fare rises, Flyvo pays the difference. If we book it for less, ${f.sharePercent}% of the saving goes to your Flyvo Credits.</p></div>`;
    const why=p.status==='MONOPOLY_ROUTE'?'Only one airline flies this route':'Your flight is soon';
    return `<div class="payment-plan-note"><strong>Book now</strong><p>${why}, so we book your ticket as soon as you pay. No Smart Booking fee.</p></div>`;
  }
  function validateUpi(value) {
    return /^[A-Za-z0-9][A-Za-z0-9._-]{1,63}@[A-Za-z][A-Za-z0-9.-]{1,31}$/.test(String(value||'').trim());
  }
  function luhn(value) {
    let sum=0,double=false;
    for(let i=value.length-1;i>=0;i--){let n=Number(value[i]);if(double){n*=2;if(n>9)n-=9;}sum+=n;double=!double;}
    return sum%10===0;
  }
  function validateCard(values,today=new Date()) {
    const result={},digits=String(values.number||'').replace(/\s/g,''),expiry=String(values.expiry||'').match(/^(\d{2})\/(\d{2})$/);
    if(!/^\d{12,19}$/.test(digits)||/^([0-9])\1+$/.test(digits)||!luhn(digits))result['pay-input-card-num']='Enter a valid test card number.';
    if(!/[\p{L}]/u.test(String(values.name||''))||String(values.name||'').trim().length<2)result['pay-input-card-name']='Enter the name shown on the card.';
    const month=expiry?Number(expiry[1]):0,year=expiry?2000+Number(expiry[2]):0;
    if(month<1||month>12||year<today.getFullYear()||(year===today.getFullYear()&&month<today.getMonth()+1))result['pay-input-card-exp']='Enter a current expiry date (MM/YY).';
    const cvvLength=/^3[47]/.test(digits)?4:3;
    if(!new RegExp('^\\d{'+cvvLength+'}$').test(String(values.cvv||'')))result['pay-input-card-cvv']=`Enter a ${cvvLength}-digit security code.`;
    return result;
  }
  function clearErrors() {
    Object.entries(errors).forEach(([id,errorId])=>{el(id)?.removeAttribute('aria-invalid');if(el(errorId))el(errorId).textContent='';});
    el('payment-error-summary').textContent='';
  }
  function clearFields() {ids.forEach(id=>{if(el(id))el(id).value='';});el('payment-card-brand').textContent='';clearErrors();}
  function showForm() {
    complete=false;el('payment-form-content').hidden=false;el('payment-preview-result').hidden=true;
    el('payment-result-detail').textContent='';
    el('btn-pay-and-confirm').disabled=!summary;
  }
  function select(next,{focus=false}={}) {
    if(!['upi','card'].includes(next))return;
    const changed=next!==method;
    method=next;state().selectedPaymentMethod=method;
    if(changed)clearFields();
    showForm();
    ['upi','card'].forEach(key=>{const active=key===method,tab=el('pay-tab-'+key);tab.setAttribute('aria-selected',String(active));tab.tabIndex=active?0:-1;el('pay-pane-'+key).hidden=!active;});
    el('payment-method-heading').textContent=method==='upi'?'Pay with UPI':'Pay by card';
    el('smart-btn-pay-text').textContent=summary?`Preview ${method==='upi'?'UPI':'card'} payment · ${money(summary.total)}`:'Preview payment';
    if(focus)el('pay-tab-'+method).focus();
  }
  function render() {
    summary=buildSummary(state(),window.computeFlightFintechPrice);
    const host=el('smart-step5-review-card');
    if(!summary){host.innerHTML='<div class="payment-summary-empty"><h3>No flight selected</h3><p>Choose a flight before previewing payment.</p><a href="/flights">Return to flight search →</a></div>';el('btn-pay-and-confirm').disabled=true;return;}
    const s=summary;
    host.innerHTML=(()=>{
      // Compact summary (26 Nov 2026): everything fits next to the payment form without scrolling.
      const pax=`${s.count} traveller${s.count===1?'':'s'}`;
      const sub=[s.originName&&s.destinationName?`${s.originName} to ${s.destinationName}`:'',s.date,pax].filter(Boolean).join(' · ');
      const dur=[s.duration,s.stops].filter(Boolean).join(' · ');
      const bag=s.bag?[s.bag.checkin==null?'Check-in not specified':s.bag.checkin==='none'?'No check-in bag':`Check-in ${s.bag.checkin}`,s.bag.cabin==null?'':s.bag.cabin==='none'?'No cabin bag':`Cabin ${s.bag.cabin}`].filter(Boolean).join(' · '):s.baggage!=null?(s.baggage===0?'Cabin only':`${s.baggage} kg checked (requested)`):'';
      return `<div class="payment-summary-top"><p class="payment-eyebrow">YOUR FLIGHT</p><span>${esc(s.cabin)}</span></div>`+
        `<div class="ps-route"><strong>${esc(s.origin)}</strong><span class="ps-plane" aria-hidden="true">✈</span><strong>${esc(s.destination)}</strong></div>`+
        `<p class="ps-sub">${esc(sub)}</p>`+
        `<dl class="ps-facts"><div><dt>Flight</dt><dd>${esc([s.airline,s.number].filter(Boolean).join(' · '))}</dd></div>`+
        `<div><dt>Times</dt><dd>${esc(`${s.departure} → ${s.arrival}`)}${dur?` <span>${esc(dur)}</span>`:''}</dd></div>`+
        `<div><dt>Travellers</dt><dd>${esc(s.names.join(', ')||pax)} <button type="button" class="payment-summary-edit" id="payment-edit-travelers">Edit</button></dd></div>`+
        (bag?`<div><dt>Baggage</dt><dd>${esc(bag)}</dd></div>`:'')+`</dl>`+
        `<div class="ps-prices">${fareLines(s)}`+
        (s.ancTotal>0?`<div class="payment-summary-line"><span>Extras</span><strong>${money(s.ancTotal)}</strong></div>`:'')+
        (s.fee&&s.fee.applies?`<div class="payment-summary-line"><span>Smart Booking fee <small>(${s.fee.extraTravellers?`2 travellers + ${s.fee.extraTravellers} extra`:'up to 2 travellers'}, GST incl.)</small></span><strong>${money(s.fee.amount)}</strong></div>`:'')+
        `<div class="payment-total"><span>Total to pay</span><strong>${money(s.total)}</strong></div></div>${planNote(s)}`;
    })();
    el('payment-edit-travelers').addEventListener('click',back);
    select(method);return summary;
  }
  function submitPreview() {
    clearErrors();
    if(complete)return false;
    if(!summary){el('payment-error-summary').textContent='Choose a flight before continuing.';return false;}
    let invalid={};
    if(method==='upi'){if(!validateUpi(el('pay-input-upi').value))invalid['pay-input-upi']='Enter a UPI ID in the format name@bank.';}
    else invalid=validateCard({number:el('pay-input-card-num').value,name:el('pay-input-card-name').value,expiry:el('pay-input-card-exp').value,cvv:el('pay-input-card-cvv').value});
    if(Object.keys(invalid).length){Object.entries(invalid).forEach(([id,message])=>{el(id).setAttribute('aria-invalid','true');el(errors[id]).textContent=message;});el('payment-error-summary').textContent='Check the highlighted details and try again.';el(Object.keys(invalid)[0]).focus();return false;}
    // Do not retain payment identifiers or call the old booking simulation.
    clearFields();complete=true;
    el('payment-form-content').hidden=true;el('payment-preview-result').hidden=false;
    el('payment-result-detail').textContent=method==='upi'?'A live UPI checkout would now request approval in your UPI app.':'A live card checkout would now continue with the payment provider and any bank verification.';
    el('payment-result-title').focus();return true;
  }
  function back() {clearFields();showForm();if(typeof window.goToFunnelStep==='function')window.goToFunnelStep(4);else window.location.href='/flights';}
  function playEntrance() {
    animations.forEach(a=>a.cancel());animations=[];
    if(reduced())return;
    [['.payment-page-header',0,8,0],['.payment-main',-10,0,70],['.payment-summary',10,0,130]].forEach(([selector,x,y,delay])=>{const node=page.querySelector(selector);if(node?.animate)animations.push(node.animate([{opacity:0,transform:`translate(${x}px,${y}px)`},{opacity:1,transform:'translate(0,0)'}],{duration:650,delay,easing:'cubic-bezier(.2,.7,.2,1)',fill:'both'}));});
  }
  ['upi','card'].forEach(key=>{
    const tab=el('pay-tab-'+key);tab.addEventListener('click',()=>select(key));
    tab.addEventListener('keydown',event=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(event.key)){event.preventDefault();select(event.key==='Home'?'upi':event.key==='End'?'card':key==='upi'?'card':'upi',{focus:true});}});
  });
  ids.forEach(id=>el(id).addEventListener('input',()=>{el(id).removeAttribute('aria-invalid');el(errors[id]).textContent='';el('payment-error-summary').textContent='';}));
  el('pay-input-card-num').addEventListener('input',event=>{const digits=event.target.value.replace(/\D/g,'').slice(0,19);event.target.value=digits.replace(/(.{4})/g,'$1 ').trim();el('payment-card-brand').textContent=/^4/.test(digits)?'VISA':/^(5[1-5]|2[2-7])/.test(digits)?'MASTERCARD':/^3[47]/.test(digits)?'AMEX':'';});
  el('pay-input-card-exp').addEventListener('input',event=>{const digits=event.target.value.replace(/\D/g,'').slice(0,4);event.target.value=digits.length>2?digits.slice(0,2)+'/'+digits.slice(2):digits;});
  el('pay-input-card-cvv').addEventListener('input',event=>event.target.value=event.target.value.replace(/\D/g,'').slice(0,4));
  el('payment-use-sample').addEventListener('click',()=>{clearErrors();if(method==='upi')el('pay-input-upi').value='traveller@example';else{el('pay-input-card-num').value='4242 4242 4242 4242';el('pay-input-card-name').value='Test Traveller';el('pay-input-card-exp').value='12/'+String((new Date().getFullYear()+2)%100).padStart(2,'0');el('pay-input-card-cvv').value='123';el('payment-card-brand').textContent='VISA';}});
  el('payment-try-again').addEventListener('click',()=>{showForm();el('pay-tab-'+method).focus();});
  el('payment-back').addEventListener('click',back);
  form.addEventListener('submit',event=>{event.preventDefault();submitPreview();});
  window.addEventListener('flyvis:funnel-step-change',event=>{if(event.detail?.to===5)playEntrance();if(event.detail?.from===5&&event.detail?.to!==5){clearFields();showForm();}});
  window.addEventListener('pagehide',clearFields);
  window.FlyvisPayment={render,select,submitPreview,buildSummary,validateUpi,validateCard};
  if(state().currentFunnelStep===5){render();playEntrance();}
})();
