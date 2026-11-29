/* Flyvis fares (Nov 2026): flights come from TripJack through /api/fares (saved fares are shared by every
   customer on the same route and date for a few hours). Converts the reply into the flight objects the
   results page already understands. Never invents a value: anything TripJack doesn't send stays empty. */
(function(){
  'use strict';
  if(window.FlyvisFares)return;
  var ENDPOINT='/api/fares';

  function hhmm(iso){var m=/T(\d{2}):(\d{2})/.exec(iso||'');return m?m[1]+':'+m[2]:'';}
  function day(iso){return String(iso||'').slice(0,10);}
  function to12(t){var m=/^(\d{2}):(\d{2})$/.exec(t||'');if(!m)return '';var h=+m[1];return (h%12||12)+':'+m[2]+' '+(h<12?'AM':'PM');}
  function minutesText(n){if(!(n>0))return '';var h=Math.floor(n/60),r=n%60;return h?(h+' hr'+(r?' '+r+' min':'')):(r+' min');}
  function dayDiff(a,b){var x=Date.parse(day(a)+'T00:00:00Z'),y=Date.parse(day(b)+'T00:00:00Z');return isFinite(x)&&isFinite(y)?Math.round((y-x)/864e5):0;}
  function rupees(n){return Math.round(Number(n));}

  function fareOption(f){
    var bag=f.baggage||{},ck=bag.checkin||{},cb=bag.cabin||{};
    return {index:f.index,price:rupees(f.perAdult),priceChild:f.perChild==null?null:rupees(f.perChild),
      priceInfant:f.perInfant==null?null:rupees(f.perInfant),total:f.total,fareName:f.fareName||null,refundable:f.refundable,
      checkinKg:ck.kg,checkinPieces:ck.pieces,checkinText:ck.text,cabinKg:cb.kg,cabinText:cb.text,
      baggage:bag,seatsLeft:f.seatsLeft,notes:Array.isArray(f.notes)?f.notes:[]};
  }

  function toFlight(f,orig,dest,date){
    var segs=Array.isArray(f.segments)?f.segments:[];
    var stops=Number(f.stops)||0;
    var dep=hhmm(f.departure),arr=hhmm(f.arrival);
    var fares=(Array.isArray(f.fares)&&f.fares.length?f.fares:[Object.assign({index:0},f.fare||{},{baggage:f.baggage,seatsLeft:f.seatsLeft,notes:f.notes})]).map(fareOption);
    var cheapest=fares[0];
    return {
      source:'tripjack',fareKey:f.key,
      name:f.airline||f.airlineCode||'Airline',code:f.airlineCode||'',
      flightNum:(f.flightNumbers||[]).filter(Boolean).join(' + '),
      flightNumbers:f.flightNumbers||[],
      departure:dep,arrival:arr,departureTime:dep&&arr?to12(dep)+' – '+to12(arr):'',
      departureAt:f.departure,arrivalAt:f.arrival,arrivalDayOffset:dayDiff(f.departure,f.arrival),
      journeyMinutes:f.durationMin||null,duration:minutesText(f.durationMin),
      stops:stops===0?'Nonstop':(stops+' stop'+(stops>1?'s':'')),stopsCount:stops,
      layovers:(f.layovers||[]).map(function(l){return {airport:l.airport,minutes:l.minutes};}),
      segments:segs.map(function(s){return {from:s.from,to:s.to,departure:hhmm(s.departure),departure_date:day(s.departure),
        arrival:hhmm(s.arrival),arrival_date:day(s.arrival),flight_number:s.flightNumber,duration_min:s.durationMin,
        airline:s.airline,operating_airline:s.operatingAirlineCode,from_terminal:s.fromTerminal,to_terminal:s.toTerminal};}),
      basePrice:cheapest.price,price:cheapest.price,currency:'INR',
      fares:fares,baggage:cheapest.baggage,seatsLeft:cheapest.seatsLeft,notes:cheapest.notes,
      orig:orig,dest:dest,departureDate:date
    };
  }

  /* Who is travelling: opts.pax, else the page's current party (js/flight_wizard.js: window.FlyvisPax), else 1 adult.
     Children and infants are priced by TripJack as their own passenger types. */
  function partyOf(opts){
    var p=(opts&&opts.pax)||(window.FlyvisPax&&window.FlyvisPax.current())||{};
    var a=Number(p.adults)||Number(opts&&opts.adults)||1,c=Number(p.children)||0,i=Number(p.infants)||0;
    return {adults:Math.max(1,a),children:Math.max(0,c),infants:Math.max(0,i)};
  }
  function setParty(qs,party){
    if(party.adults>1)qs.set('adults',String(party.adults));
    if(party.children>0)qs.set('children',String(party.children));
    if(party.infants>0)qs.set('infants',String(party.infants));
  }

  /* Returns {ok:true, flights:[...]} or {ok:false, message}. */
  function search(orig,dest,date,opts){
    opts=opts||{};
    var qs=new URLSearchParams({from:orig,to:dest,date:date});
    setParty(qs,partyOf(opts));
    return fetch(ENDPOINT+'?'+qs.toString(),{signal:opts.signal,headers:{'Accept':'application/json'}})
      .then(function(res){return res.json().catch(function(){return {};}).then(function(data){return {res:res,data:data};});})
      .then(function(r){
        if(!r.res.ok||r.data.status!=='ok'||!Array.isArray(r.data.flights))
          return {ok:false,message:r.data.message||'Live fares aren’t available right now.'};
        return {ok:true,flights:r.data.flights.map(function(f){return toFlight(f,orig,dest,date);})};
      });
  }

  /* The customer opened one flight: TripJack re-checks that exact fare. Returns
     {ok:true, review, price, priceChanged, previousPrice} | {ok:false, gone:true, alternatives:[flights]} | {ok:false, message}. */
  function review(flight,opts){
    opts=opts||{};
    var fare=flight&&flight.selectedFare;
    if(!flight||!flight.fareKey||!fare)return Promise.resolve({ok:false,message:'This fare can’t be checked.'});
    var qs=new URLSearchParams({mode:'review',from:flight.orig,to:flight.dest,date:flight.departureDate,key:flight.fareKey,
      fare:String(fare.index||0),fareName:fare.fareName||'',kg:String(flight.selectedBaggageKg||0),price:String(fare.price)});
    setParty(qs,partyOf(opts));
    return fetch(ENDPOINT+'?'+qs.toString(),{signal:opts.signal,headers:{'Accept':'application/json'}})
      .then(function(res){return res.json().catch(function(){return {};}).then(function(data){return {res:res,data:data};});})
      .then(function(r){
        var d=r.data||{};
        if(r.res.ok&&d.status==='ok'&&d.review)return {ok:true,review:d.review,price:d.price,priceChanged:!!d.priceChanged,previousPrice:d.previousPrice};
        if(r.res.ok&&d.status==='gone')return {ok:false,gone:true,message:d.message,
          alternatives:(d.alternatives||[]).map(function(f){return toFlight(f,flight.orig,flight.dest,flight.departureDate);})};
        return {ok:false,message:d.message||'We couldn’t confirm this fare right now.'};
      });
  }

  window.FlyvisFares={search:search,toFlight:toFlight,review:review,partyOf:partyOf};
})();
