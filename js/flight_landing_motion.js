/* A single, staged entrance for flight search; it never delays form interaction. */
(() => {
  'use strict';
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
  const active=new Set();
  function cancel(){for(const animation of active)animation.cancel();active.clear();}
  function run(element,frames,options){
    if(!element?.animate)return;
    const animation=element.animate(frames,{easing:'cubic-bezier(.2,.7,.2,1)',fill:'backwards',...options});
    active.add(animation);animation.finished.then(()=>active.delete(animation),()=>active.delete(animation));
  }
  function play(){
    cancel();
    const pane=document.getElementById('smart-pane-1');
    if(reduced.matches||!pane||getComputedStyle(pane).display==='none')return;
    const plan=[['.opt4-eyebrow',0,700,7],['.opt4-hero-title',90,950,14],['.opt4-hero-sub',180,900,10],['.opt4-search-card',240,1000,16],['.opt4-callout-card',390,1000,12],['.opt4-trust-strip',420,850,8],['.opt4-airlines-bar',490,850,7]];
    for(const [selector,delay,duration,y] of plan)run(pane.querySelector(selector),[{opacity:0,transform:`translateY(${y}px)`},{opacity:1,transform:'translateY(0)'}],{delay,duration});
    const position=getComputedStyle(document.body).backgroundPositionY;
    run(document.body,[{backgroundPositionY:`calc(${position} + 20px)`},{backgroundPositionY:position}],{duration:1450});
  }
  function init(){
    requestAnimationFrame(play);
    const pane=document.getElementById('smart-pane-1');
    pane?.addEventListener('pointerdown',cancel,{passive:true});
    pane?.addEventListener('focusin',cancel);
  }
  window.addEventListener('flyvis:funnel-step-change',event=>{cancel();if(event.detail?.to===1&&event.detail.from!==1)requestAnimationFrame(play);});
  reduced.addEventListener?.('change',event=>{if(event.matches)cancel();});
  window.FlyvisLandingMotion={play,cancel};
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();
