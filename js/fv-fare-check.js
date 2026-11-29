/* Flyvis fare check (Nov 2026). Opening a flight's review ("Lock fare") makes no TripJack call. When the customer
   clicks "Continue with <flight>", TripJack re-checks that exact fare: unchanged -> straight on to traveler details;
   price changed or flight gone -> shown on the review screen. The airline's rules from that check are shown on the
   payment page, before paying, and the fare is checked again there if the confirmation is over 25 minutes old.
   Nothing here is invented: every line comes from TripJack's replies. */
(function(){
  'use strict';
  if(window.FlyvisFareCheck)return;

  /* ZAID: Flyvis's own policy for the time between payment and ticketing goes here, e.g.
     'Cancel any time before we issue your ticket for a full refund.' Leave empty to hide that block. */
  var PRE_TICKET_POLICY='';

  var SECTION_ID='fv-fare-check';
  var check={sig:null,state:'idle',result:null,controller:null};

  function el(id){return document.getElementById(id);}
  function esc(v){return String(v==null?'':v).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
  function money(v){return Number.isFinite(Number(v))?'₹'+Math.round(Number(v)).toLocaleString('en-IN'):'—';}
  function current(){return window.FlyvisOtaState&&FlyvisOtaState.selectedFlightForBooking;}
  function checkable(f){return !!(f&&f.source==='tripjack'&&f.fareKey&&f.selectedFare);}
  function signature(f){var s=f.selectedFare;return [f.fareKey,s.index,s.fareName,s.price,f.selectedBaggageKg].join('|');}

  function bag(part,label){
    if(!part||part.text==null)return label+' not specified';
    if(part.kg===0)return 'No '+label.toLowerCase()+' bag';
    if(Number.isFinite(part.pieces)&&part.pieces>1&&Number.isFinite(part.kg))return label+' '+part.pieces+' × '+Math.round(part.kg/part.pieces)+' kg';
    if(Number.isFinite(part.kg))return label+' '+(Math.round(part.kg*10)/10)+' kg';
    if(Number.isFinite(part.pieces))return label+' '+part.pieces+' piece'+(part.pieces>1?'s':'');
    return label+': '+part.text;
  }

  function section(){
    var host=el('smart-step3-fare-card');if(!host)return null;
    var node=el(SECTION_ID);
    if(!node){node=document.createElement('section');node.id=SECTION_ID;node.className='fv-check';node.setAttribute('aria-live','polite');host.insertAdjacentElement('afterend',node);}
    return node;
  }

  function gate(){
    var f=current(),btn=el('flight-choice-continue');if(!btn||!checkable(f))return;
    var busy=check.state==='loading',blocked=busy||check.state==='gone';
    if(busy){if(!btn.dataset.fvLabel)btn.dataset.fvLabel=btn.textContent;btn.textContent='Confirming fare with the airline…';btn.setAttribute('aria-busy','true');}
    else if(btn.dataset.fvLabel){btn.textContent=btn.dataset.fvLabel;delete btn.dataset.fvLabel;btn.removeAttribute('aria-busy');}
    if(blocked){btn.disabled=true;btn.setAttribute('data-fv-check',check.state);}
    else{btn.removeAttribute('data-fv-check');btn.disabled=!(window.FlyvisFlightChoice&&FlyvisFlightChoice.canSelectExact(f));}
    var status=el('flight-choice-status');
    if(status)status.textContent=busy?'Confirming this fare with the airline…':check.state==='ok'?(check.result&&check.result.priceChanged?'Check the updated fare, then continue.':'Fare confirmed.'):check.state==='gone'?'Choose another flight to continue.':check.state==='error'?'The fare could not be confirmed. Try again.':'Review this fare, then continue.';
  }
  function gateSoon(){gate();(window.requestAnimationFrame||setTimeout)(gate);}

  function idleMarkup(f){
    var b=f.baggage||{},seats=f.selectedFare&&f.selectedFare.seatsLeft;
    return '<h3 class="fv-check-title is-first">Good to know</h3>'+
      (b.checkin||b.cabin?'<div class="fv-check-block fv-check-bagblock"><h4>Baggage</h4><p class="fv-check-bags"><span>'+esc(bag(b.checkin,'Check-in'))+'</span><span>'+esc(bag(b.cabin,'Cabin'))+'</span></p></div>':'')+
      (Number.isFinite(seats)&&seats>0&&seats<=4?'<p class="fv-check-seats">Only '+seats+' seat'+(seats>1?'s':'')+' left at this fare.</p>':'')+
      '<p class="fv-check-next">When you continue, we confirm this fare with the airline. Its cancellation and change rules are shown before you pay.</p>';
  }

  function loadingMarkup(){
    return '<div class="fv-check-head"><span class="fv-check-spin" aria-hidden="true"></span><div><strong>Confirming this fare with the airline…</strong><p>Checking the latest price before you add traveler details.</p></div></div>';
  }

  function rulesMarkup(r){
    var out='';
    if(PRE_TICKET_POLICY)out+='<div class="fv-check-block"><h4>Before your ticket is issued</h4><p>'+esc(PRE_TICKET_POLICY)+'</p></div>';
    if(r.rules&&r.rules.length){
      // rulesBy (server): 'airline' = TripJack's rules only; 'flyvo' / 'mixed' = Flyvo's own rules set on the admin Fare rules page
      var label=r.rulesBy==='flyvo'?'Flyvo fare rules':r.rulesBy==='mixed'?'Fare rules':'Airline rules';
      out+='<div class="fv-check-block"><h4>'+(PRE_TICKET_POLICY?'After your ticket is issued · '+label.toLowerCase():label)+'</h4><dl class="fv-check-rules">';
      r.rules.forEach(function(rule){
        out+='<div><dt>'+esc(rule.title)+'</dt><dd>'+rule.items.map(function(i){return '<span>'+(i.when?'<em>'+esc(i.when)+':</em> ':'')+esc(i.text)+'</span>';}).join('')+'</dd></div>';
      });
      out+='</dl></div>';
    }
    if(r.notes&&r.notes.length)out+='<ul class="fv-check-notes">'+r.notes.map(function(n){return '<li>'+esc(n)+'</li>';}).join('')+'</ul>';
    if(r.smallPrint&&r.smallPrint.length)out+='<p class="fv-check-small">'+r.smallPrint.map(esc).join(' ')+'</p>';
    return out;
  }

  function okMarkup(res,flight){
    var r=res.review||{},b=r.baggage||{};
    var seats=flight.selectedFare&&flight.selectedFare.seatsLeft;
    var head=res.priceChanged
      ? '<div class="fv-check-alert is-change" role="status"><strong>The fare '+(res.price>res.previousPrice?'went up':'went down')+' since your search.</strong><p>It is now '+money(res.price)+' instead of '+money(res.previousPrice)+'. Your ticket shows the updated price; continue when you’re ready.</p></div>'
      : '<div class="fv-check-head is-ok"><span class="fv-check-tick" aria-hidden="true"></span><div><strong>Fare confirmed with the airline</strong><p>'+(Number.isFinite(seats)&&seats>0&&seats<=4?'Only '+seats+' seat'+(seats>1?'s':'')+' left at this fare.':'The price matches your search.')+'</p></div></div>';
    // The rules themselves are shown on the payment page, before paying.
    return head+
      '<h3 class="fv-check-title">Good to know</h3>'+
      '<div class="fv-check-block fv-check-bagblock"><h4>Baggage</h4><p class="fv-check-bags"><span>'+esc(bag(b.checkin,'Check-in'))+'</span><span>'+esc(bag(b.cabin,'Cabin'))+'</span></p></div>'+
      '<p class="fv-check-next">The cancellation and change rules are shown before you pay.</p>';
  }

  function altMarkup(f,i){
    var prepared=window.FlyvisFlightChoice?FlyvisFlightChoice.prepareFlight(f):f;
    var s=window.FlyvisFlightChoice&&FlyvisFlightChoice.baggageSummary(f);
    var bagLine=s?(s.checkin==null?'Check-in not specified':s.checkin==='none'?'No check-in bag':'Check-in '+s.checkin):'';
    return '<li><div><strong>'+esc(f.name)+' · '+esc(f.flightNum)+'</strong><span>'+esc(f.departureTime)+' · '+esc(f.stops)+(bagLine?' · '+esc(bagLine):'')+'</span></div>'+
      '<div class="fv-check-alt-side"><b>'+money(prepared.adjustedPrice)+'<small>per traveller</small></b><button type="button" class="fv-check-btn" data-fv-alt="'+i+'">Choose</button></div></li>';
  }

  function goneMarkup(res){
    var alts=res.alternatives||[];
    return '<div class="fv-check-alert is-gone" role="alert"><strong>This flight is no longer available.</strong><p>The airline no longer sells it with the baggage you chose'+(alts.length?'. Here are the closest flights that day.':'.')+'</p></div>'+
      (alts.length?'<h3 class="fv-check-title">Closest flights that day</h3><ul class="fv-check-alts">'+alts.map(altMarkup).join('')+'</ul>':'<p class="fv-check-small">No other flight that day has the baggage you chose. Go back to see all flights.</p>');
  }

  function errorMarkup(res){
    return '<div class="fv-check-alert is-error" role="alert"><strong>We couldn’t confirm this fare right now.</strong><p>'+esc(res&&res.message||'Please try again in a moment.')+'</p><button type="button" class="fv-check-btn" data-fv-retry>Try again</button></div>';
  }

  function paint(){
    var f=current(),node=section();if(!node)return;
    var pane=el('smart-pane-3');
    if(!checkable(f)){node.hidden=true;node.innerHTML='';if(pane)pane.classList.remove('fv-review-fit');return;}
    if(pane)pane.classList.add('fv-review-fit');
    node.hidden=false;node.dataset.state=check.state;
    node.innerHTML=check.state==='idle'?idleMarkup(f):check.state==='loading'?loadingMarkup():check.state==='ok'?okMarkup(check.result,f):check.state==='gone'?goneMarkup(check.result):errorMarkup(check.result);
    var retry=node.querySelector('[data-fv-retry]');if(retry)retry.onclick=function(){if(window.FlyvisFlightChoice)FlyvisFlightChoice.continueSelection();};
    node.querySelectorAll('[data-fv-alt]').forEach(function(btn){btn.onclick=function(){
      var alt=check.result.alternatives[+btn.getAttribute('data-fv-alt')];
      if(alt&&window.FlyvisFlightChoice){
        var raw=FlyvisOtaState.rawFlights||[];if(!raw.some(function(x){return x.fareKey===alt.fareKey;}))raw.push(alt);
        FlyvisFlightChoice.showFare(alt,'exact');
      }
    };});
    gateSoon();
  }

  function applyPrice(res,flight){
    // Children's and infants' prices follow the same check (their own fares, kept in step with the adult price).
    var rf=res&&res.review&&res.review.fare;
    if(rf&&flight.selectedFare){
      if(Number.isFinite(rf.perChild))flight.selectedFare.priceChild=Math.round(rf.perChild);
      if(Number.isFinite(rf.perInfant))flight.selectedFare.priceInfant=Math.round(rf.perInfant);
    }
    // The airline's latest price replaces the searched one everywhere this booking uses it.
    if(!res.priceChanged||!Number.isFinite(res.price))return;
    flight.adjustedPrice=res.price;flight.basePrice=res.price;flight.price=res.price;
    if(flight.selectedFare){flight.selectedFare.price=res.price;}
    check.sig=signature(flight);
    if(originalRender)originalRender(flight);
    var hist=window.FlyvisStep3ChartState;if(hist&&hist.flight===flight){hist.basePrice=res.price;}
  }

  function start(flight,force){
    if(!checkable(flight)){check.state='idle';paint();return Promise.resolve('idle');}
    var sig=signature(flight);
    if(!force&&sig===check.sig&&check.state!=='error'){paint();return check.promise||Promise.resolve(check.state);}
    if(check.controller)check.controller.abort();
    var controller=window.AbortController?new AbortController():null;
    check={sig:sig,state:'loading',result:null,controller:controller,checkedAt:0};
    paint();
    check.promise=window.FlyvisFares.review(flight,{signal:controller&&controller.signal}).then(function(res){
      if(check.controller!==controller||current()!==flight)return 'stale';
      check.result=res;
      check.state=res.ok?'ok':res.gone?'gone':'error';
      if(res.ok){check.checkedAt=Date.now();applyPrice(res,flight);lock(res,flight);}
      else unlock(flight);
      paint();
      return check.state;
    }).catch(function(err){
      if(err&&err.name==='AbortError')return 'stale';
      if(check.controller!==controller)return 'stale';
      check.result={message:'Please check your connection and try again.'};check.state='error';paint();
      return 'error';
    });
    return check.promise;
  }

  /* ---- Step 4: the confirmed fare travels with the booking, and is re-checked before payment ---- */
  var FRESH_MS=25*60*1000;      // TripJack holds a reviewed fare for 30 minutes
  function fresh(){
    var f=current();
    return !checkable(f)||(check.state==='ok'&&check.sig===signature(f)&&check.checkedAt&&Date.now()-check.checkedAt<FRESH_MS);
  }
  function lock(res,flight){
    // What the booking engine needs to book exactly this flight and fare later. No TripJack IDs here.
    var r=res.review||{},b=r.baggage||{},s=window.FlyvisOtaState;
    var locked={source:'tripjack',fareKey:flight.fareKey,flightNumbers:flight.flightNumbers||[],fareName:(r.fare&&r.fare.fareName)||flight.selectedFare.fareName||null,
      farePerTraveler:res.price,   // what the customer pays per traveler (TripJack fare + Flyvo markup)
      // children's and infants' own fares, when they travel (checked against the quote, functions/price-at-payment.js)
      farePerChild:(r.fare&&Number.isFinite(r.fare.perChild))?Math.round(r.fare.perChild):null,
      farePerInfant:(r.fare&&Number.isFinite(r.fare.perInfant))?Math.round(r.fare.perInfant):null,
      quoteId:res.quoteId||null,   // server record of TripJack's cost + markup at this check (price drops/rises are measured from it)
      checkinKg:b.checkin?b.checkin.kg:null,cabinKg:b.cabin?b.cabin.kg:null,
      refundable:r.fare?r.fare.refundable:null,confirmedAt:new Date(check.checkedAt).toISOString(),
      // exactly the rules the customer was shown before paying (airline's and/or Flyvo's)
      rulesShown:{by:r.rulesBy||'airline',rules:(r.rules||[]).map(function(x){return {kind:x.kind,title:x.title,items:(x.items||[]).map(function(i){return {when:i.when||null,text:i.text,by:i.by||'airline'};})};}),notes:r.notes||[]}};
    flight.lockedFare=locked;
    if(s){s.lockedFare=locked;if(s.trackingSelection&&s.trackingSelection.exactFlight)s.trackingSelection.exactFlight.fare=locked;}
  }

  function unlock(flight){
    var s=window.FlyvisOtaState;
    if(flight)delete flight.lockedFare;
    if(s){delete s.lockedFare;if(s.trackingSelection&&s.trackingSelection.exactFlight)delete s.trackingSelection.exactFlight.fare;}
  }

  var payBusy=false,payRendering=false,origPayRender=null;
  function payNote(html,kind){
    var host=el('smart-step5-review-card');if(!host)return;
    var n=el('fv-pay-check');
    if(!n){n=document.createElement('div');n.id='fv-pay-check';n.setAttribute('role','status');host.insertAdjacentElement('afterbegin',n);}
    n.className='fv-pay-check'+(kind?' is-'+kind:'');n.innerHTML=html;
    // Also say it next to the Pay button, which is what a phone shows first.
    var near=el('payment-error-summary');
    if(near){near.textContent=kind==='change'?'The fare changed. Please check your new total before paying.':kind==='gone'?'This flight is no longer available. Nothing has been charged. Go back to choose another flight.':kind==='error'?'We couldn’t re-check your fare. Nothing has been charged. Please try again.':kind==='loading'?'Re-checking your fare with the airline…':'';}
  }
  function soonNote(){
    try{var e=window.evaluatePriceLockEligibility&&evaluatePriceLockEligibility(FlyvisOtaState.route,FlyvisOtaState.rawFlights);
      return e&&e.status==='SURGE_WINDOW'?' Your flight is soon, so we’ll book your ticket right away after you pay.':'';}catch(err){return '';}
  }
  function payRules(show){
    var host=el('smart-step5-review-card'),n=el('fv-pay-rules');
    var r=show&&check.result&&check.result.review;
    if(!host||!r||!((r.rules&&r.rules.length)||(r.notes&&r.notes.length)||PRE_TICKET_POLICY)){if(n)n.remove();return;}
    if(!n){n=document.createElement('section');n.id='fv-pay-rules';n.className='fv-pay-rules';n.setAttribute('aria-label','Fare rules');}
    host.appendChild(n);
    n.innerHTML='<h3 class="fv-check-title is-first">Good to know before you pay</h3>'+rulesMarkup(r);
  }
  function payButton(disabled){var b=el('btn-pay-and-confirm');if(b){if(disabled){b.dataset.fvWas=b.disabled?'1':'0';b.disabled=true;}else if(b.dataset.fvWas!=null){b.disabled=b.dataset.fvWas==='1';delete b.dataset.fvWas;}}}
  function paymentCheck(){
    // Returns a promise of true when payment may go ahead with the amount on screen.
    var f=current();
    if(!checkable(f))return Promise.resolve(true);
    if(fresh()){payNote('<span class="fv-check-tick" aria-hidden="true"></span>Fare confirmed with the airline.'+soonNote(),'ok');payRules(true);return Promise.resolve(true);}
    if(payBusy)return Promise.resolve(false);
    payBusy=true;payButton(true);
    payNote('<span class="fv-check-spin" aria-hidden="true"></span>Re-checking your fare with the airline…','loading');payRules(false);
    var before=f.adjustedPrice;
    return start(f,true).then(function(state){
      payBusy=false;payButton(false);
      if(state==='ok'){
        var changed=f.adjustedPrice!==before;
        if(changed&&origPayRender){payRendering=true;try{origPayRender();}finally{payRendering=false;}}
        if(changed){payNote('<strong>The fare changed to '+money(f.adjustedPrice)+' per traveller.</strong> Your total is updated. Please check it before paying.','change');payRules(true);return false;}
        payNote('<span class="fv-check-tick" aria-hidden="true"></span>Fare re-checked with the airline just now.'+soonNote(),'ok');payRules(true);return true;
      }
      if(state==='gone'){
        payNote('<strong>This flight is no longer available.</strong> Nothing has been charged. <button type="button" class="fv-check-btn" id="fv-pay-choose">Choose another flight</button>','gone');
        var b=el('btn-pay-and-confirm');if(b)b.disabled=true;
        var c=el('fv-pay-choose');if(c)c.onclick=function(){if(typeof window.goToFunnelStep==='function')window.goToFunnelStep(3);};
        return false;
      }
      if(state==='stale')return false;
      payNote('<strong>We couldn’t re-check your fare right now.</strong> Nothing has been charged. <button type="button" class="fv-check-btn" id="fv-pay-retry">Try again</button>','error');
      var r=el('fv-pay-retry');if(r)r.onclick=function(){paymentCheck();};
      return false;
    });
  }
  function installPayment(){
    var pay=window.FlyvisPayment;
    if(!pay||pay.__fvCheck)return !!pay;
    origPayRender=pay.render;
    pay.render=function(){var out=origPayRender.apply(this,arguments);if(!payRendering)paymentCheck();return out;};
    var origSubmit=pay.submitPreview;
    pay.submitPreview=function(){var self=this,args=arguments;
      if(fresh())return origSubmit.apply(self,args);
      paymentCheck().then(function(ok){if(ok)origSubmit.apply(self,args);});return false;};
    // The payment form's own submit handler is private: hold the submit until the fare is fresh.
    document.addEventListener('submit',function(e){
      if(!e.target||e.target.id!=='payment-preview-form'||fresh())return;
      e.preventDefault();e.stopImmediatePropagation();
      var form=e.target;
      paymentCheck().then(function(ok){if(ok&&fresh()){if(form.requestSubmit)form.requestSubmit();else pay.submitPreview();}});
    },true);
    pay.__fvCheck=true;
    return true;
  }

  function show(flight){
    // "Lock fare" opened the review: show what the search already told us. TripJack is asked only on Continue.
    if(checkable(flight)&&signature(flight)!==check.sig){
      if(check.controller)check.controller.abort();
      check={sig:signature(flight),state:'idle',result:null,controller:null,checkedAt:0};
    }
    paint();
  }

  var originalRender=null;
  function install(){
    var review=window.FlyvisFareReview,choice=window.FlyvisFlightChoice;
    if(!review||!choice||!window.FlyvisFares){return false;}
    if(review.__fvCheck)return true;
    originalRender=review.renderTicket;
    review.renderTicket=function(flight){var out=originalRender.apply(this,arguments);show(flight);return out;};
    var cont=choice.continueSelection;
    choice.continueSelection=function(){
      var f=current(),self=this,args=arguments;
      if(checkable(f)&&!fresh()){
        if(check.state==='loading'||check.state==='gone')return;
        var before=f.adjustedPrice;
        start(f,true).then(function(state){
          // Same fare -> straight on. A changed price or a gone flight stays on screen for the customer to see.
          if(state==='ok'&&current()===f&&f.adjustedPrice===before)proceed(self,args);
        });
        return;
      }
      return proceed(self,args);
    };
    function proceed(self,args){
      var f=current();
      var out=cont.apply(self,args);
      if(f&&f.lockedFare&&FlyvisOtaState.trackingSelection&&FlyvisOtaState.trackingSelection.exactFlight)FlyvisOtaState.trackingSelection.exactFlight.fare=f.lockedFare;
      return out;
    }
    var renderChoices=choice.renderChoices;
    choice.renderChoices=function(){var out=renderChoices.apply(this,arguments);gate();return out;};
    review.__fvCheck=true;
    installPayment();
    return true;
  }
  if(!install()){
    var tries=0,timer=setInterval(function(){if(install()||++tries>100)clearInterval(timer);},50);
    document.addEventListener('DOMContentLoaded',install);
  }
  window.addEventListener('load',installPayment);

  window.FlyvisFareCheck={start:start,fresh:fresh,paymentCheck:paymentCheck,state:function(){return check.state;},result:function(){return check.result;},
    _age:function(ms){check.checkedAt=Date.now()-ms;}};
})();
