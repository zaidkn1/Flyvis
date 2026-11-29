/* Phones only (Nov 2026): flight-result filters live behind a "Filters" button and open as a bottom sheet.
   The filters still apply as you change them (js/flight_choice.js); "Show flights" closes the sheet and
   takes you back to the list. The new parts are hidden above 767px by css/fv-mobile.css, so desktop is unchanged. */
(function(){
  'use strict';
  if(window.FlyvisFlightFilterSheet)return;
  var phone=window.matchMedia('(max-width:767px)');
  var ICON='<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2.2"/><circle cx="9" cy="17" r="2.2"/></svg>';
  var aside,bar,btn,badge,countEl,backdrop,applyBtn,lastFocus=null;

  function q(s,r){return (r||document).querySelector(s);}
  function flightsText(){var t=(q('#exact-results-count')||{}).textContent||'';var n=parseInt(t,10);return isNaN(n)?'Show flights':(n===0?'No flights match':'Show '+n+' flight'+(n===1?'':'s'));}
  function activeCount(){
    var f=q('#exact-results-filters');if(!f)return 0;var n=0;
    var stop=q('input[name=exact-stops]:checked',f);if(stop&&stop.value!=='no_preference')n++;
    var fare=q('#exact-max-fare',f);if(fare&&String(fare.value).trim()!=='')n++;
    n+=f.querySelectorAll('input[name=exact-airline]:checked').length;
    var r=f.querySelectorAll('input[type=range]');
    for(var i=0;i+1<r.length;i+=2){if(+r[i].value>+r[i].min||+r[i+1].value<+r[i+1].max)n++;}
    return n;
  }
  function refresh(){
    if(!btn)return;var n=activeCount();
    badge.textContent=n;badge.hidden=!n;
    btn.setAttribute('aria-label',n?('Filters, '+n+' on'):'Filters');
    if(countEl)countEl.textContent=(q('#exact-results-count')||{}).textContent||'';
    if(applyBtn)applyBtn.textContent=flightsText();
  }

  function open(){
    if(!phone.matches||!aside)return;
    lastFocus=document.activeElement;
    document.body.classList.add('fv-ff-open');
    aside.setAttribute('role','dialog');aside.setAttribute('aria-modal','true');aside.setAttribute('aria-label','Filter flights');
    btn.setAttribute('aria-expanded','true');
    refresh();
    setTimeout(function(){var c=q('.fv-ff-close',aside);c&&c.focus({preventScroll:true});},60);
  }
  function close(goToList){
    if(!document.body.classList.contains('fv-ff-open'))return;
    document.body.classList.remove('fv-ff-open');
    aside.removeAttribute('role');aside.removeAttribute('aria-modal');aside.removeAttribute('aria-label');
    btn.setAttribute('aria-expanded','false');
    if(goToList){
      var target=q('.exact-results-toolbar')||q('#exact-results-list');
      if(target){var y=target.getBoundingClientRect().top+window.scrollY-(bar?bar.offsetHeight:0)-(q('#flyvis-site-header')?q('#flyvis-site-header').offsetHeight:0)-8;window.scrollTo({top:Math.max(0,y),behavior:'smooth'});}
      btn.focus({preventScroll:true});
    }else if(lastFocus&&lastFocus.focus){lastFocus.focus({preventScroll:true});}
  }

  function build(){
    var layout=q('#flight-exact-results .exact-results-layout');if(!layout||q('.fv-ff-bar'))return !!layout;
    aside=q(':scope > aside',layout);var main=q('.exact-results-main',layout);if(!aside||!main)return false;
    aside.id=aside.id||'fv-ff-sheet';

    bar=document.createElement('div');bar.className='fv-ff-bar';
    bar.innerHTML='<button type="button" class="fv-ff-btn" aria-haspopup="dialog" aria-expanded="false" aria-controls="'+aside.id+'">'+ICON+'<span>Filters</span><b class="fv-ff-badge" hidden>0</b></button><span class="fv-ff-count" aria-hidden="true"></span>';
    main.insertBefore(bar,main.firstChild);
    btn=q('.fv-ff-btn',bar);badge=q('.fv-ff-badge',bar);countEl=q('.fv-ff-count',bar);
    btn.addEventListener('click',open);

    var head=document.createElement('div');head.className='fv-ff-head';
    head.innerHTML='<span class="fv-ff-grab" aria-hidden="true"></span><strong>Filter flights</strong><button type="button" class="fv-ff-close" aria-label="Close filters"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button>';
    aside.insertBefore(head,aside.firstChild);
    q('.fv-ff-close',head).addEventListener('click',function(){close(false);});
    /* drag the top of the sheet down to close it */
    var y0=null,dy=0;
    head.addEventListener('touchstart',function(e){if(e.target.closest('.fv-ff-close'))return;y0=e.touches[0].clientY;dy=0;aside.style.setProperty('transition','none','important');},{passive:true});
    head.addEventListener('touchmove',function(e){if(y0===null)return;dy=Math.max(0,e.touches[0].clientY-y0);aside.style.setProperty('transform','translateY('+dy+'px)','important');},{passive:true});
    var end=function(){if(y0===null)return;y0=null;aside.style.removeProperty('transition');aside.style.removeProperty('transform');if(dy>90)close(false);dy=0;};
    head.addEventListener('touchend',end);head.addEventListener('touchcancel',end);

    var foot=document.createElement('div');foot.className='fv-ff-foot';
    foot.innerHTML='<button type="button" class="fv-ff-reset">Reset</button><button type="button" class="fv-ff-apply">Show flights</button>';
    aside.appendChild(foot);
    applyBtn=q('.fv-ff-apply',foot);
    applyBtn.addEventListener('click',function(){close(true);});
    q('.fv-ff-reset',foot).addEventListener('click',function(){var r=q('[data-reset-filters]',aside);if(r)r.click();setTimeout(refresh,80);});

    backdrop=document.createElement('div');backdrop.className='fv-ff-backdrop';backdrop.setAttribute('aria-hidden','true');
    backdrop.addEventListener('click',function(){close(false);});
    document.body.appendChild(backdrop);

    var f=q('#exact-results-filters');
    if(f){f.addEventListener('change',function(){setTimeout(refresh,60);});f.addEventListener('input',function(){setTimeout(refresh,60);});
      f.addEventListener('click',function(e){if(e.target.closest('[data-reset-filters]'))setTimeout(refresh,80);});}
    var c=q('#exact-results-count');if(c&&window.MutationObserver)new MutationObserver(refresh).observe(c,{childList:true,characterData:true,subtree:true});
    if(f&&window.MutationObserver)new MutationObserver(function(){setTimeout(refresh,30);}).observe(f,{childList:true});
    refresh();return true;
  }

  /* keep the chosen date in view in the sideways date row */
  function centerDate(){
    if(!phone.matches)return;var strip=q('#results-date-strip'),sel=strip&&q('.is-selected',strip);if(!sel)return;
    strip.scrollLeft=Math.max(0,sel.offsetLeft-(strip.clientWidth-sel.offsetWidth)/2);
  }
  function watchDates(){var strip=q('#results-date-strip');if(!strip||strip.dataset.fvCenter)return !!strip;strip.dataset.fvCenter='1';
    if(window.MutationObserver)new MutationObserver(function(){requestAnimationFrame(centerDate);}).observe(strip,{childList:true});
    var page=q('#flight-exact-results');if(page&&window.MutationObserver)new MutationObserver(function(){if(page.offsetParent)requestAnimationFrame(centerDate);}).observe(page,{attributes:true,attributeFilter:['style','class','hidden']});
    centerDate();return true;}
  document.addEventListener('keydown',function(e){if(e.key==='Escape'&&document.body.classList.contains('fv-ff-open'))close(false);});
  var onMq=function(){if(!phone.matches)close(false);};
  if(phone.addEventListener)phone.addEventListener('change',onMq);else if(phone.addListener)phone.addListener(onMq);

  function start(){var a=build(),b=watchDates();if(a&&b)return;var tries=0,t=setInterval(function(){a=a||build();b=b||watchDates();if((a&&b)||++tries>40)clearInterval(t);},250);}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start);else start();
  window.FlyvisFlightFilterSheet={open:open,close:close,refresh:refresh,centerDate:centerDate};
})();
