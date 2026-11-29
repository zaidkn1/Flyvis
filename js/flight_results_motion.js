/* Coordinated results-page motion; filtering and editing never replay the entrance. */
(() => {
  'use strict';
  const animations=new Set();
  let visible=false;
  const reduced=()=>window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  function cancel() {animations.forEach(animation=>animation.cancel());animations.clear();}
  function reveal(element,{x=0,y=0,delay=0,duration=780}={}) {
    if(!element?.animate)return;
    const frames=x||y?[{opacity:0,transform:`translate(${x}px,${y}px)`},{opacity:1,transform:'translate(0,0)'}]:[{opacity:0},{opacity:1}];
    const animation=element.animate(frames,{duration,delay,easing:'cubic-bezier(.25,.1,.25,1)',fill:'backwards'});
    animations.add(animation);
  }
  function entrance() {
    cancel();if(reduced())return;
    const page=document.getElementById('flight-exact-results');if(!page)return;
    // Keep the search surface stationary: its calendar uses viewport positioning.
    reveal(page.querySelector('.results-search-shell'),{duration:700});
    reveal(page.querySelector('.results-date-navigation'),{y:6,delay:60,duration:780});
    reveal(page.querySelector('.exact-results-layout > aside'),{x:-12,delay:100,duration:850});
    reveal(page.querySelector('.exact-results-toolbar'),{y:6,delay:130,duration:760});
    reveal(page.querySelector('#results-verdict'),{y:8,delay:150,duration:800});
    reveal(page.querySelector('.other-results-heading'),{y:6,delay:280,duration:760});
    const cards=[...page.querySelectorAll('.exact-flight-card,.exact-results-empty')].slice(0,7);
    cards.forEach((card,index)=>reveal(card,{y:index?8:12,delay:190+index*45,duration:820}));
  }
  function refresh() {
    cancel();if(!visible||reduced())return;
    const page=document.getElementById('flight-exact-results');if(!page)return;
    reveal(page.querySelector('#exact-results-list'),{y:4,duration:240});
    reveal(page.querySelector('#exact-results-count'),{duration:200});
  }
  function sync(step) {
    if(step!==2){visible=false;cancel();return;}
    if(!visible){visible=true;entrance();}
  }
  window.matchMedia?.('(prefers-reduced-motion: reduce)').addEventListener?.('change',event=>{if(event.matches)cancel();});
  window.FlyvisResultsMotion={sync,refresh,cancel};
  if(typeof FlyvisOtaState!=='undefined')sync(FlyvisOtaState.currentFunnelStep);
})();
