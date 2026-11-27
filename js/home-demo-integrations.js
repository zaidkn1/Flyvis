/* Reuse the real Flyvo login and full service drawer on demo pages only. */
(function(){
  'use strict';
  function init(){
    const triggers=[...document.querySelectorAll('[data-open-sidebar]')];let drawerOpener=null,loginOpener=null;
    const pageParts=()=>[...document.querySelectorAll('main,.site-header,.site-footer,.demo-strip,.skip-link')];
    const inertPage=on=>pageParts().forEach(el=>el.inert=on);
    const originalOpen=window.openFlyvisSidebar,originalClose=window.closeFlyvisSidebar;
    if(originalOpen&&originalClose){
      window.openFlyvisSidebar=function(){
        if(!document.getElementById('flyvis-app-sidebar'))window.initFlyvisSidebar();
        drawerOpener=document.activeElement;originalOpen();const drawer=document.getElementById('flyvis-app-sidebar');
        drawer.setAttribute('role','dialog');drawer.setAttribute('aria-modal','true');drawer.setAttribute('aria-label','All Flyvo features');
        triggers.forEach(b=>b.setAttribute('aria-expanded','true'));inertPage(true);drawer.querySelector('.sb-close-btn')?.focus();
      };
      window.closeFlyvisSidebar=function(){const wasOpen=document.getElementById('flyvis-app-sidebar')?.classList.contains('open');originalClose();triggers.forEach(b=>b.setAttribute('aria-expanded','false'));if(wasOpen){inertPage(false);drawerOpener?.focus?.();}};
    }
    triggers.forEach(button=>button.addEventListener('click',()=>window.toggleFlyvisSidebar?.()));
    const gateOpen=window.openAuthGateModal,gateClose=window.closeAuthGateModal;
    if(gateOpen&&gateClose){
      window.openAuthGateModal=function(...args){
        loginOpener=document.activeElement;gateOpen(...args);const gate=document.getElementById('flyvis-auth-gate-modal');
        gate.setAttribute('role','dialog');gate.setAttribute('aria-modal','true');gate.setAttribute('aria-labelledby','auth-gate-title');
        gate.querySelector('#auth-gate-title').textContent='Welcome to Flyvo';
        gate.querySelector('#auth-gate-desc').textContent='Sign in to manage your flights, visa applications and Travel Vault.';
        const content=gate.querySelector('.ota-booking-modal>div:last-child');
        if(content?.firstElementChild?.tagName==='DIV')content.firstElementChild.remove();
        gate.querySelector('button')?.setAttribute('aria-label','Close sign-in');
        inertPage(true);gate.querySelector('button')?.focus();
      };
      window.closeAuthGateModal=function(){gateClose();inertPage(false);loginOpener?.focus?.();};
    }
    document.querySelectorAll('[data-demo-login]').forEach(button=>button.addEventListener('click',()=>{
      if(typeof firebase!=='undefined'&&firebase.auth?.().currentUser){window.openUserProfileModal?.();}
      else window.openAuthGateModal?.('save your trips and manage your travel details');
    }));
    try{firebase.auth().onAuthStateChanged(user=>{document.querySelectorAll('[data-account-label]').forEach(el=>el.textContent=user?(user.displayName?.split(' ')[0]||'My account'):'Log in');});}catch(_){}
    const contact=document.getElementById('demo-contact-dialog');
    document.querySelectorAll('[data-open-contact]').forEach(button=>button.addEventListener('click',()=>contact?.showModal()));
    contact?.querySelector('[data-close-contact]')?.addEventListener('click',()=>contact.close());
    contact?.addEventListener('click',e=>{if(e.target===contact){const r=contact.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)contact.close();}});
    document.addEventListener('keydown',e=>{
      const gate=document.getElementById('flyvis-auth-gate-modal'),drawer=document.getElementById('flyvis-app-sidebar');
      const active=gate&&gate.style.display!=='none'?gate:drawer?.classList.contains('open')?drawer:null;
      if(!active)return;
      if(e.key==='Escape'&&active===gate){e.preventDefault();window.closeAuthGateModal();return;}
      if(e.key!=='Tab')return;
      const focusable=[...active.querySelectorAll('button,a[href],input,select,[tabindex="0"]')].filter(el=>!el.disabled&&el.getClientRects().length);
      if(!focusable.length)return;const first=focusable[0],last=focusable.at(-1);
      if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}
    });
    document.querySelectorAll('.main-nav a').forEach(a=>{if(new URL(a.href).pathname===window.location.pathname)a.setAttribute('aria-current','page');});
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
