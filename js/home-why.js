/* Familiar travel questions, with keyboard-accessible answers. */
(function(){
  'use strict';
  const section=document.getElementById('why-flyvis');
  if(!section)return;
  const tabs=[...section.querySelectorAll('[role="tab"]')];
  const motion=window.matchMedia('(prefers-reduced-motion: reduce)');
  function select(tab,focus){
    tabs.forEach(item=>{
      const active=item===tab;
      item.setAttribute('aria-selected',String(active));
      item.tabIndex=active?0:-1;
      const panel=document.getElementById(item.getAttribute('aria-controls'));
      // all answers stay laid out on top of each other (so the card keeps one height); CSS cross-fades them
      panel.classList.toggle('is-on',active);panel.setAttribute('aria-hidden',String(!active));panel.inert=!active;panel.hidden=false;
    });
    if(focus)tab.focus();
  }
  section.classList.add('why-fade');tabs.forEach(t=>{if(t.getAttribute('aria-selected')==='true')select(t,false)});
  tabs.forEach((tab,index)=>{
    tab.addEventListener('click',()=>select(tab,false));
    tab.addEventListener('keydown',event=>{
      let next;
      if(event.key==='ArrowRight')next=(index+1)%tabs.length;
      if(event.key==='ArrowLeft')next=(index+tabs.length-1)%tabs.length;
      if(event.key==='Home')next=0;
      if(event.key==='End')next=tabs.length-1;
      if(next!==undefined){event.preventDefault();select(tabs[next],true);}
    });
  });
})();
