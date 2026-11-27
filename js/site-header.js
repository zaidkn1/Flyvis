/* Shared customer navigation. All pages use the same markup and account services. */
(function(){
  'use strict';
  if(window.FlyvisNavigation)return;
  const icons={plane:'<path d="m21 3-6 18-4-8-8-4 18-6Zm0 0L11 13"/>',passport:'<rect x="5" y="3" width="14" height="18" rx="2"/><circle cx="12" cy="10" r="4"/><path d="M8 17h8M8 10h8m-4-4c-2 2-2 6 0 8 2-2 2-6 0-8Z"/>',compass:'<circle cx="12" cy="12" r="9"/><path d="m16 8-2.5 5.5L8 16l2.5-5.5L16 8Z"/>',shield:'<path d="M12 3 4 6v6c0 5 8 9 8 9s8-4 8-9V6l-8-3Z"/><path d="m8.5 12 2.5 2.5 4.5-5"/>',menu:'<path d="M4 7h16M4 12h16M4 17h16"/>',user:'<circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/>',chat:'<path d="M21 11.5a9 9 0 0 1-9 9c-1.5 0-3-.4-4.2-1L3 21l1.5-4.8A9 9 0 1 1 21 11.5Z"/><path d="M8 11h8"/>',arrow:'<path d="M4 12h15m-6-6 6 6-6 6"/>',phone:'<path d="m7 3 3 5-2.5 2c1.3 3 3.5 5.2 6.5 6.5l2-2.5 5 3-1 4C10 23 1 14 3 4l4-1Z"/>'};
  const icon=n=>`<svg class="fv-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${icons[n]||icons.arrow}</svg>`;
  /* Navigation uses the 3D icon set (Nov 2026); the plain line icons above remain for dialogs and links. */
  const icons3d={"plane": "<svg class=\"fv-icon-3d-svg fv-icon-pro\" aria-hidden=\"true\" focusable=\"false\" viewBox=\"0 0 24 24\"><g class=\"g-plane\"><g transform=\"rotate(45 12 12)\"><path class=\"w\" d=\"M12 2.6c.9 0 1.5 1 1.5 2.4v4.3l7 4.1v1.9l-7-2v4.5l2.2 1.7v1.6L12 20.2l-3.7.9v-1.6l2.2-1.7v-4.5l-7 2v-1.9l7-4.1V5c0-1.4.6-2.4 1.5-2.4z\"/><path class=\"d\" opacity=\".35\" d=\"M11.2 5.6h1.6v1.2h-1.6z\"/></g></g></svg>", "passport": "<svg class=\"fv-icon-3d-svg fv-icon-pro\" aria-hidden=\"true\" focusable=\"false\" viewBox=\"0 0 24 24\"><g class=\"g-pop\"><rect class=\"w\" x=\"5\" y=\"2.8\" width=\"14\" height=\"18.4\" rx=\"2.4\"/><g class=\"ln\"><circle cx=\"12\" cy=\"10.4\" r=\"3.7\"/><path d=\"M8.3 10.4h7.4M12 6.7c-1.5 2-1.5 5.4 0 7.4M12 6.7c1.5 2 1.5 5.4 0 7.4M9.4 17.4h5.2\"/></g></g></svg>", "compass": "<svg class=\"fv-icon-3d-svg fv-icon-pro\" aria-hidden=\"true\" focusable=\"false\" viewBox=\"0 0 24 24\"><circle class=\"w\" cx=\"12\" cy=\"12\" r=\"9.2\"/><g class=\"g-needle\"><path class=\"acc\" d=\"M12 12 16.4 7.6 13.4 13.4z\"/><path class=\"d\" d=\"M12 12 7.6 16.4 10.6 10.6z\"/></g><circle class=\"d\" cx=\"12\" cy=\"12\" r=\"1.3\"/></svg>", "shield": "<svg class=\"fv-icon-3d-svg fv-icon-pro\" aria-hidden=\"true\" focusable=\"false\" viewBox=\"0 0 24 24\"><g class=\"g-pop\"><path class=\"w\" d=\"M12 2.8 4.6 5.6v5.8c0 4.8 3.1 8.2 7.4 9.8 4.3-1.6 7.4-5 7.4-9.8V5.6z\"/><path class=\"ln\" d=\"m8.5 12 2.4 2.4 4.6-4.9\" stroke-width=\"2.2\"/></g></svg>", "menu": "<svg class=\"fv-icon-3d-svg fv-icon-pro\" aria-hidden=\"true\" focusable=\"false\" viewBox=\"0 0 24 24\"><path class=\"ln\" d=\"M4 7h16M4 12h11M4 17h16\"/></svg>", "user": "<svg class=\"fv-icon-3d-svg fv-icon-pro\" aria-hidden=\"true\" focusable=\"false\" viewBox=\"0 0 24 24\"><g class=\"g-pop\"><circle class=\"w\" cx=\"12\" cy=\"8.2\" r=\"4\"/><path class=\"w\" d=\"M4.4 20.4c.4-4.2 3.4-6.6 7.6-6.6s7.2 2.4 7.6 6.6c0 .5-.4.8-.9.8H5.3c-.5 0-.9-.3-.9-.8z\"/></g></svg>", "chat": "<svg class=\"fv-icon-3d-svg fv-icon-pro\" aria-hidden=\"true\" focusable=\"false\" viewBox=\"0 0 24 24\"><g class=\"g-pop\"><rect class=\"w\" x=\"2.8\" y=\"5\" width=\"18.4\" height=\"14\" rx=\"2.6\"/><path class=\"ln\" d=\"m4 6.6 8 6 8-6\"/></g></svg>"};
  /* Desktop navbar uses the phone tab bar's "sticker" icons (Nov 2026). Phones keep the tile icons above. */
  const K='stroke="#0e2d37" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"';
  const floor=(cx,rx)=>`<ellipse class="fv-ti-floor" cx="${cx}" cy="29.6" rx="${rx}" ry="1.7" fill="#0e2d37" opacity=".16"/>`;
  const stickers={
    plane:floor(14.5,8.5)+`<g transform="rotate(45 16 15)"><path d="M16 2.6c1.3 0 2.1 1.4 2.1 3.2v5.9l9.4 5.5v2.6l-9.4-2.7v6l3 2.3v2.2L16 26.4l-5.1 1.2v-2.2l3-2.3v-6l-9.4 2.7v-2.6l9.4-5.5V5.8c0-1.8.8-3.2 2.1-3.2z" fill="#ffe38f" ${K}/><path d="M16 5v18" stroke="#fff" stroke-width="1.3" stroke-linecap="round" opacity=".75"/><path d="M18.1 14.6v2.4l9.4 2.7v-1.3z" fill="#e0a92a"/><path d="M13.9 14.6v2.4l-9.4 2.7v-1.3z" fill="#e0a92a"/><rect x="15" y="6.4" width="2" height="2.2" rx=".8" fill="#0e2d37"/></g>`,
    passport:floor(17,9.5)+`<rect x="8.6" y="5.4" width="17" height="22.6" rx="3" fill="#0b4f4b" ${K}/><rect x="6.6" y="3.6" width="17" height="22.6" rx="3" fill="#14857c" ${K}/><path d="M9.2 6.4v17.2" stroke="#fff" stroke-width="1.2" stroke-linecap="round" opacity=".35"/><circle cx="15.1" cy="12.6" r="4.4" fill="#0f6b66" stroke="#ffe38f" stroke-width="1.7"/><path d="M10.8 12.6h8.6M15.1 8.3c-1.6 2.4-1.6 6.2 0 8.6M15.1 8.3c1.6 2.4 1.6 6.2 0 8.6" stroke="#ffe38f" stroke-width="1.3" fill="none"/><rect x="11" y="20.2" width="8.2" height="2.2" rx="1.1" fill="#ffe38f"/>`,
    compass:floor(16.5,10)+`<circle cx="17.2" cy="16.8" r="11" fill="#0e2d37"/><circle cx="15.8" cy="15.4" r="11" fill="#fff" ${K}/><circle cx="15.8" cy="15.4" r="7.9" fill="#e3f3ef"/><path d="M15.8 5.6v1.8M15.8 23.4v1.8M6 15.4h1.8M23.8 15.4h1.8" stroke="#0e2d37" stroke-width="1.5" stroke-linecap="round"/><g transform="rotate(38 15.8 15.4)"><path d="M15.8 7.6 18.3 15.4h-5z" fill="#e8704f" ${K} stroke-width="1.3"/><path d="M15.8 23.2 13.3 15.4h5z" fill="#0e2d37" ${K} stroke-width="1.3"/></g><circle cx="15.8" cy="15.4" r="1.5" fill="#ffe38f" ${K} stroke-width="1.1"/><path d="M9 10.6a8 8 0 0 1 4-3.6" stroke="#fff" stroke-width="1.4" stroke-linecap="round" opacity=".9"/>`,
    shield:floor(16.5,9)+`<path d="M17.6 4.9 8.1 8.4v7.2c0 6.3 4 10.8 9.5 13.2 5.5-2.4 9.5-6.9 9.5-13.2V8.4z" fill="#3f9d93" ${K}/><path d="M16 3.5 6.5 7v7.2c0 6.3 4 10.8 9.5 13.2 5.5-2.4 9.5-6.9 9.5-13.2V7z" fill="#a6d9cf" ${K}/><path d="M9.2 9.4v5.2c0 2 .5 3.8 1.4 5.3" stroke="#fff" stroke-width="1.4" stroke-linecap="round" fill="none" opacity=".85"/><path d="m11.4 15.2 3.2 3.2 6.2-6.6" stroke="#0e2d37" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" fill="none"/><circle cx="22.6" cy="8.6" r="1.5" fill="#ffe38f" ${K} stroke-width="1.1"/>`,
    user:floor(16.5,9.5)+`<path d="M7.9 28.4c.6-5.6 4.4-8.6 9.5-8.6s8.9 3 9.5 8.6z" fill="#0b4f4b" ${K}/><path d="M6.5 27.2c.6-5.6 4.4-8.6 9.5-8.6s8.9 3 9.5 8.6z" fill="#14857c" ${K}/><path d="m13.3 18.9 2.7 3 2.7-3" stroke="#fff7e3" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" fill="none"/><circle cx="17.3" cy="11.4" r="5.4" fill="#d99a1e" ${K}/><circle cx="16" cy="10.2" r="5.4" fill="#ffe38f" ${K}/><path d="M13 8.4a3.6 3.6 0 0 1 2.6-1.7" stroke="#fff" stroke-width="1.4" stroke-linecap="round" opacity=".85"/>`,
    chat:floor(16.5,11)+`<rect x="5.6" y="9.6" width="23" height="16" rx="2.6" fill="#b8492c" ${K}/><rect x="4" y="8" width="23" height="16" rx="2.6" fill="#fff7e3" ${K}/><path d="M5 8.9 15.5 16.8 26 8.9z" fill="#e8704f" ${K}/><path d="M7.4 19.4h6.6M7.4 21.6h4.2" stroke="#5eb7af" stroke-width="1.5" stroke-linecap="round"/><rect x="20.2" y="18" width="4.4" height="4.4" rx=".9" fill="#ffe38f" ${K} stroke-width="1.2"/>`
  };
  const navIcon=n=>icons3d[n]?`<span class="fv-nav-icon-box fv-icon-3d${stickers[n]?' has-sticker':''}" data-ic="${n}">${icons3d[n]}${stickers[n]?`<svg class="fv-sticker" viewBox="0 0 32 32" aria-hidden="true" focusable="false">${stickers[n]}</svg>`:''}</span>`:`<span class="fv-nav-icon-box">${icon(n)}</span>`;
  const mount=document.getElementById('flyvis-header-mount');
  if(mount)mount.outerHTML=`<header class="site-header fv-header" id="flyvis-site-header"><div class="fv-header-inner"><div class="fv-brand-group"><button class="fv-menu-button" type="button" data-fv-menu aria-label="Open all Flyvo features" aria-expanded="false" aria-controls="flyvis-app-sidebar">${navIcon('menu')}<span class="fv-nav-label">Menu</span></button><a class="fv-brand" href="/" aria-label="Flyvo home"><img class="flyvis-wordmark" src="assets/brand/flyvo-wordmark.svg" width="180" height="45" alt="Flyvo"/></a></div><nav class="fv-main-nav" aria-label="Main navigation"><a href="/flights">${navIcon('plane')}<span class="fv-nav-label">Flights</span></a><a href="/visas">${navIcon('passport')}<span class="fv-nav-label">Visas</span></a><a href="/explore">${navIcon('compass')}<span class="fv-nav-label">Explore</span></a></nav><div class="fv-header-actions"><button class="fv-login" type="button" data-fv-login>${navIcon('user')}<span class="fv-nav-label" data-fv-account-label>Log in</span></button><button class="fv-contact" type="button" data-open-contact aria-label="Contact Flyvo">${navIcon('chat')}<svg class="fv-contact-line" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="3" y="5.5" width="18" height="13" rx="2.6" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="m4 7.5 8 6 8-6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg><span class="fv-nav-label">Contact</span></button></div></div></header>`;
  const contact=document.createElement('dialog');contact.id='flyvis-contact-dialog';contact.className='fv-contact-dialog';contact.setAttribute('aria-labelledby','fv-contact-title');
  contact.innerHTML=`<div class="fv-contact-top"><span>A HUMAN ON THE OTHER SIDE</span><button type="button" aria-label="Close contact options" data-fv-contact-close>×</button></div><h2 id="fv-contact-title">Let’s talk travel.</h2><p>Questions about a flight, a fare outlook or your visa? Talk through your plans with Flyvo.</p><div class="fv-contact-options"><a href="https://wa.me/919207021258" target="_blank" rel="noopener noreferrer">${icon('chat')}<span><strong>Chat on WhatsApp</strong><small>Start a conversation with our team</small></span>${icon('arrow')}</a><a href="tel:+919207021258">${icon('phone')}<span><strong>Give us a call</strong><small>+91 92070 21258</small></span>${icon('arrow')}</a></div>`;document.body.append(contact);
  function init(){
    const header=document.getElementById('flyvis-site-header');
    const logo=header?.querySelector('.fv-brand img');
    const scroll=()=>{const on=window.scrollY>12;header?.classList.toggle('scrolled',on);
      // Light wordmark on the navy scrolled header (the homepage manages its own logo).
      if(logo&&!document.body.classList.contains('sky-home')){const want=on?'assets/brand/flyvo-wordmark-light.svg':'assets/brand/flyvo-wordmark.svg';if(logo.getAttribute('src')!==want)logo.setAttribute('src',want);}};scroll();window.addEventListener('scroll',scroll,{passive:true});
    const path=location.pathname.replace(/\.html$/,'').split('/').pop().toLowerCase();const active=/visa|arrival-card/.test(path)?'/visas':/^(flights|flight-fares)$/.test(path)?'/flights':/^(destination|explore)$/.test(path)?'/explore':/^(documents|my-wallet)$/.test(path)?'/documents':/^(index|home|)$/.test(path)?'/':'/'+path;
    header?.querySelectorAll('.fv-main-nav a').forEach(a=>{if(a.getAttribute('href')===active)a.setAttribute('aria-current','page');});
    let opener=null;const inertStates=new Map();
    function inertBackground(overlay){
      if(inertStates.size)return;
      [...document.body.children].forEach(el=>{if(el===overlay||el.contains(overlay)||el.id==='flyvis-sb-backdrop'||el.id==='flyvis-app-sidebar'||el.tagName==='SCRIPT'||el.tagName==='STYLE'||el.tagName==='DIALOG')return;inertStates.set(el,el.inert);el.inert=true;});
    }
    function restore(){inertStates.forEach((state,el)=>el.inert=state);inertStates.clear();opener?.focus?.();}
    if(window.openFlyvisSidebar&&window.closeFlyvisSidebar){
      const open=window.openFlyvisSidebar,close=window.closeFlyvisSidebar;
      window.openFlyvisSidebar=function(){opener=document.activeElement;open();const drawer=document.getElementById('flyvis-app-sidebar');drawer.setAttribute('role','dialog');drawer.setAttribute('aria-modal','true');drawer.setAttribute('aria-label','All Flyvo features');inertBackground(drawer);document.querySelector('[data-fv-menu]')?.setAttribute('aria-expanded','true');document.getElementById('flyvis-sb-backdrop').onclick=()=>window.closeFlyvisSidebar();drawer.querySelector('.sb-close-btn')?.focus();};
      window.closeFlyvisSidebar=function(){const wasOpen=document.getElementById('flyvis-app-sidebar')?.classList.contains('open');close();document.querySelector('[data-fv-menu]')?.setAttribute('aria-expanded','false');if(wasOpen)restore();};
    }
    if(window.openAuthGateModal&&window.closeAuthGateModal){
      const open=window.openAuthGateModal,close=window.closeAuthGateModal;
      window.openAuthGateModal=function(...args){opener=document.activeElement;open(...args);const gate=document.getElementById('flyvis-auth-gate-modal');if(!gate||gate.style.display==='none')return;gate.setAttribute('role','dialog');gate.setAttribute('aria-modal','true');gate.setAttribute('aria-labelledby','auth-gate-title');gate.querySelector('#auth-gate-title').textContent='Welcome to Flyvo';gate.querySelector('#auth-gate-desc').textContent='Sign in to manage your flights, visa applications and Travel Vault.';const content=gate.querySelector('.ota-booking-modal>div:last-child');if(content?.firstElementChild?.tagName==='DIV')content.firstElementChild.remove();gate.querySelector('button')?.setAttribute('aria-label','Close sign-in');inertBackground(gate);gate.querySelector('button')?.focus();};
      window.closeAuthGateModal=function(){close();restore();};
    }
    document.addEventListener('click',e=>{
      if(e.target.closest('[data-fv-menu]'))window.toggleFlyvisSidebar?.();
      if(e.target.closest('[data-fv-login]')){
        const user=typeof FlyvisAuthState!=='undefined'&&FlyvisAuthState.currentUser;
        if(user)window.openUserProfileModal?.();else window.openAuthGateModal?.('manage your travel');
      }
      if(e.target.closest('[data-open-contact]'))contact.showModal();
      if(e.target.closest('[data-fv-contact-close]'))contact.close();
    });
    contact.addEventListener('click',e=>{if(e.target===contact){const r=contact.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)contact.close();}});
    document.addEventListener('keydown',e=>{
      const gate=document.getElementById('flyvis-auth-gate-modal'),drawer=document.getElementById('flyvis-app-sidebar');const active=gate&&gate.style.display!=='none'?gate:drawer?.classList.contains('open')?drawer:null;if(!active)return;
      if(e.key==='Escape'){e.preventDefault();if(active===gate)window.closeAuthGateModal();else window.closeFlyvisSidebar();return;}
      if(e.key!=='Tab')return;const nodes=[...active.querySelectorAll('button,a[href],input,select,[tabindex="0"]')].filter(x=>!x.disabled&&x.getClientRects().length);const first=nodes[0],last=nodes.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus();}
    });
    if(typeof firebase!=='undefined'&&firebase.auth)firebase.auth().onAuthStateChanged(user=>{document.querySelectorAll('[data-fv-account-label]').forEach(el=>el.textContent=user?(user.displayName?.split(' ')[0]||'My account'):'Log in');});
  }
  window.FlyvisNavigation={contact:()=>contact.showModal()};
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
/* Shared footer ("night flight"): replaces each public page's old footer with one design.
   Login and contact reuse the header's handlers; the flight path draws in when it scrolls into view. */
(()=>{
  'use strict';
  const html=()=>`<footer class="site-footer fv-footer" id="flyvis-site-footer"><div class="fv-foot-stars" aria-hidden="true"></div><div class="fv-foot-shell">
    <div class="fv-foot-top">
      <div class="fv-foot-lead"><span class="fv-foot-hand">see you up there</span><p class="fv-foot-title">A little foresight.<br>A lot more <em>world.</em></p>
        <div class="fv-foot-ctas"><a class="fv-foot-btn is-sun" href="/flights">Find a flight <span aria-hidden="true">→</span></a><a class="fv-foot-btn" href="/visas">Check a visa</a></div></div>
      <nav class="fv-foot-col" aria-label="Plan"><p class="fv-foot-hand fv-foot-h">plan</p><a href="/flights">Find a flight</a><a href="/visas">Explore visas</a><a href="/explore">Explore places</a></nav>
      <nav class="fv-foot-col" aria-label="Your trips"><p class="fv-foot-hand fv-foot-h">your trips</p><a href="/my-flights">My Flights</a><button type="button" data-fv-login>Log in</button></nav>
      <nav class="fv-foot-col" aria-label="Say hello"><p class="fv-foot-hand fv-foot-h">say hello</p><a href="https://wa.me/919207021258" target="_blank" rel="noopener noreferrer">Talk to Flyvo on WhatsApp</a><a href="/refund-policy">Refund &amp; cancellation policy</a><button type="button" data-fv-cookie-settings>Cookie settings</button>${document.getElementById('credits-dialog')?'<button type="button" data-fv-foot-credits>Photography &amp; sources</button>':''}</nav>
    </div>
    <div class="fv-foot-trail" aria-hidden="true"><svg viewBox="0 0 1280 120" preserveAspectRatio="none" fill="none"><path class="fv-foot-path" d="M8 100 C 250 100, 380 30, 640 40 S 1040 90, 1240 30" pathLength="1"/><circle cx="8" cy="100" r="6" fill="#e8704f"/><g class="fv-foot-plane" transform="translate(1238 28) rotate(-18)"><path d="M16 0 -11 -8 -4 0 -11 8Z" fill="#ffe38f"/></g></svg></div>
    <div class="fv-foot-bottom"><a href="/" aria-label="Flyvo home"><img src="assets/brand/flyvo-wordmark-light.svg" width="140" height="35" alt="Flyvo"></a><span>© 2026 Flyvo</span><span class="fv-foot-hand fv-foot-sign">Flight. Visa. Sorted.</span></div>
  </div></footer>`;
  function init(){
    if(document.getElementById('flyvis-site-footer'))return;
    // Public pages only: they all load this header script. Admin pages never do.
    const old=document.querySelector('footer.site-footer, footer.footer');
    if(old)old.outerHTML=html();
    else if(document.body.dataset.footer==='add')document.body.insertAdjacentHTML('beforeend',html());
    const foot=document.getElementById('flyvis-site-footer');if(!foot)return;
    foot.querySelector('[data-fv-foot-credits]')?.addEventListener('click',()=>document.getElementById('credits-dialog')?.showModal());
    if(window.matchMedia('(prefers-reduced-motion: reduce)').matches||!('IntersectionObserver' in window)){foot.classList.add('is-drawn');return;}
    const io=new IntersectionObserver(es=>{if(es.some(e=>e.isIntersecting)){foot.classList.add('is-drawn');io.disconnect();}},{threshold:.25});
    io.observe(foot);
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();

/* Animated logo: the wordmark is drawn inline so its letters, contrail and plane can move.
   Letters rise in, the contrail draws and the plane flies in; on hover the plane takes off and
   loops back; at rest it bobs. Colours follow the header (white on the navy scrolled header). */
(()=>{
  'use strict';
  const SVG=`<svg class="flyvis-wordmark fv-logo" viewBox="-6 268 670 228" preserveAspectRatio="xMinYMid meet" role="img" aria-label="Flyvo"><title>Flyvo</title><g class="fv-logo-ink"><path class="fv-logo-l" style="--i:0" d="M65 355.7L64 355.7L47 355.7L47 410L46.9 411.3L46.8 412.6L46.5 413.9L46.1 415.1L45.6 416.3L45 417.5L44.3 418.6L43.5 419.6L42.6 420.6L41.6 421.5L40.6 422.3L39.5 423L38.3 423.6L37.1 424.1L35.9 424.5L34.6 424.8L33.3 424.9L32 425L30.7 424.9L29.4 424.8L28.1 424.5L26.9 424.1L25.7 423.6L24.5 423L23.4 422.3L22.4 421.5L21.4 420.6L20.5 419.6L19.7 418.6L19 417.5L18.4 416.3L17.9 415.1L17.5 413.9L17.2 412.6L17.1 411.3L17 410L17 355.7L12 355.7L11 355.7L10 355.5L9 355.3L8 355L7.1 354.6L6.2 354.1L5.3 353.6L4.5 353L3.7 352.3L3 351.5L2.4 350.7L1.9 349.9L1.4 348.9L1 348L0.7 347L0.5 346L0.3 345L0.3 344L0.3 343L0.5 342L0.7 341L1 340L1.4 339.1L1.9 338.1L2.4 337.3L3 336.5L3.7 335.7L4.5 335L5.3 334.4L6.1 333.9L7.1 333.4L8 333L9 332.7L10 332.5L11 332.3L12 332.3L17 332.3L17 325.3L17.1 322.3L17.3 321L17.7 318L17.9 316.7L18.6 313.7L18.9 312.4L19.9 309.6L20.3 308.3L21.5 305.5L22.1 304.3L23.5 301.6L24.2 300.5L25.8 298L26.6 296.9L28.5 294.5L29.4 293.5L31.4 291.3L32.4 290.4L34.7 288.4L35.7 287.5L38.1 285.7L39.2 285L41.8 283.4L43 282.8L45.7 281.4L46.9 280.9L49.7 279.8L51 279.4L53.9 278.5L55.2 278.2L58.2 277.6L59.5 277.4L62.5 277.1L63.8 277.1L66.9 277L68.2 277.1L71.2 277.3L72.5 277.4L76.8 278.2L78.1 278.6L79.3 279.1L80.4 279.7L81.6 280.4L82.6 281.2L83.6 282L84.5 283L85.3 284L86 285.1L86.6 286.3L87.1 287.5L87.5 288.7L87.8 290L88 291.3L88.1 292.6L88 293.9L87.9 295.2L87.6 296.5L87.2 297.7L86.7 299L86.1 300.1L85.4 301.2L84.7 302.3L83.8 303.2L82.8 304.1L81.8 304.9L80.7 305.7L79.5 306.3L78.3 306.8L77.1 307.2L75.8 307.5L74.5 307.7L73.2 307.7L71.9 307.7L68.3 307.2L66.6 307L64.9 307L63.2 307.2L61.6 307.5L59.9 308L58.4 308.6L56.9 309.4L55.4 310.2L54.1 311.2L52.8 312.4L51.6 313.6L50.6 314.9L49.7 316.3L48.9 317.8L48.2 319.4L47.7 321L47.3 322.6L47.1 324.3L47 326.3L47 332.3L64 332.3L65 332.3L66 332.5L67 332.7L68 333L68.9 333.4L69.8 333.9L70.7 334.4L71.5 335L72.3 335.7L73 336.5L73.6 337.3L74.1 338.1L74.6 339.1L75 340L75.3 341L75.5 342L75.7 343L75.7 344L75.7 345L75.5 346L75.3 347L75 348L74.6 348.9L74.1 349.9L73.6 350.7L73 351.5L72.3 352.3L71.5 353L70.7 353.6L69.8 354.1L68.9 354.6L68 355L67 355.3L66 355.5Z"/><path class="fv-logo-l" style="--i:1" d="M97 410L97 292L97.1 290.7L97.2 289.4L97.5 288.1L97.9 286.9L98.4 285.7L99 284.5L99.7 283.4L100.5 282.4L101.4 281.4L102.4 280.5L103.4 279.7L104.5 279L105.7 278.4L106.9 277.9L108.1 277.5L109.4 277.2L110.7 277.1L112 277L113.3 277.1L114.6 277.2L115.9 277.5L117.1 277.9L118.3 278.4L119.5 279L120.6 279.7L121.6 280.5L122.6 281.4L123.5 282.4L124.3 283.4L125 284.5L125.6 285.7L126.1 286.9L126.5 288.1L126.8 289.4L126.9 290.7L127 292L127 410L126.9 411.3L126.8 412.6L126.5 413.9L126.1 415.1L125.6 416.3L125 417.5L124.3 418.6L123.5 419.6L122.6 420.6L121.6 421.5L120.6 422.3L119.5 423L118.3 423.6L117.1 424.1L115.9 424.5L114.6 424.8L113.3 424.9L112 425L110.7 424.9L109.4 424.8L108.1 424.5L106.9 424.1L105.7 423.6L104.5 423L103.4 422.3L102.4 421.5L101.4 420.6L100.5 419.6L99.7 418.6L99 417.5L98.4 416.3L97.9 415.1L97.5 413.9L97.2 412.6L97.1 411.3Z"/><path class="fv-logo-l" style="--i:2" d="M172.8 330.3L202.3 379.2L228.8 330.8L229.5 329.7L230.3 328.6L231.2 327.6L232.1 326.7L233.1 325.9L234.2 325.2L235.4 324.6L236.6 324L237.8 323.6L239.1 323.3L240.4 323.1L241.7 323L243 323L244.3 323.2L245.6 323.4L246.8 323.8L248 324.3L249.2 324.8L250.3 325.5L251.4 326.3L252.4 327.2L253.3 328.1L254.1 329.1L254.8 330.2L255.4 331.4L256 332.6L256.4 333.8L256.7 335.1L256.9 336.4L257 337.7L257 339L256.8 340.3L256.6 341.6L256.2 342.8L255.7 344L255.2 345.2L209.1 429.3L207.8 431.6L206.1 434.3L204.4 436.9L202.1 440L200.1 442.4L198.5 444.1L196.3 446.2L194.1 448.2L191.7 450.1L189.2 451.8L185.8 453.9L183.1 455.2L180.3 456.4L177.4 457.5L174.5 458.3L171.5 459L168.5 459.5L165.5 459.8L163.2 460L160.1 460.1L156.2 459.9L153.1 459.6L150 459.2L147.4 458.8L146.2 458.5L144.9 458.1L143.7 457.6L142.5 457L141.4 456.3L140.4 455.5L139.4 454.6L138.5 453.7L137.7 452.6L137 451.5L136.4 450.4L135.9 449.2L135.5 447.9L135.2 446.7L135.1 445.4L135 444.1L135.1 442.7L135.2 441.4L135.5 440.2L135.9 438.9L136.4 437.7L137 436.5L137.7 435.4L138.5 434.4L139.4 433.4L140.3 432.5L141.4 431.7L142.5 431L143.6 430.4L144.8 429.9L146.1 429.5L147.3 429.2L148.6 429.1L149.9 429L151.3 429.1L154.8 429.6L156.6 429.8L158.4 430L160.1 430.1L163.1 429.9L164.5 429.8L167.1 429.2L169.4 428.4L171.6 427.4L173.7 426.1L175.7 424.4L177.8 422.3L178.8 421.1L179.8 419.7L180.8 418.3L181.8 416.7L185.7 409.6L147.2 345.7L146.5 344.6L146 343.4L145.6 342.2L145.3 340.9L145.1 339.6L145 338.3L145 337L145.2 335.7L145.4 334.4L145.8 333.1L146.3 331.9L146.9 330.7L147.6 329.6L148.3 328.6L149.2 327.6L150.1 326.7L151.2 325.9L152.3 325.2L153.4 324.5L154.6 324L155.8 323.6L157.1 323.3L158.4 323.1L159.7 323L161 323L162.3 323.2L163.6 323.4L164.9 323.8L166.1 324.3L167.3 324.9L168.4 325.6L169.4 326.3L170.4 327.2L171.3 328.1L172.1 329.2Z"/><path class="fv-logo-l" style="--i:3" d="M318 416.5L277 345.5L276.4 344.3L275.9 343.1L275.5 341.9L275.2 340.6L275.1 339.3L275 338L275.1 336.7L275.2 335.4L275.5 334.1L275.9 332.9L276.4 331.7L277 330.5L277.7 329.4L278.5 328.4L279.4 327.4L280.4 326.5L281.4 325.7L282.5 325L283.7 324.4L284.9 323.9L286.1 323.5L287.4 323.2L288.7 323.1L290 323L291.3 323.1L292.6 323.2L293.9 323.5L295.1 323.9L296.3 324.4L297.5 325L298.6 325.7L299.6 326.5L300.6 327.4L301.5 328.4L302.3 329.4L303 330.5L331 379L359 330.5L359.7 329.4L360.5 328.4L361.4 327.4L362.4 326.5L363.4 325.7L364.5 325L365.7 324.4L366.9 323.9L368.1 323.5L369.4 323.2L370.7 323.1L372 323L373.3 323.1L374.6 323.2L375.9 323.5L377.1 323.9L378.3 324.4L379.5 325L380.6 325.7L381.6 326.5L382.6 327.4L383.5 328.4L384.3 329.4L385 330.5L385.6 331.7L386.1 332.9L386.5 334.1L386.8 335.4L386.9 336.7L387 338L386.9 339.3L386.8 340.6L386.5 341.9L386.1 343.1L385.6 344.3L385 345.5L344 416.5L343.3 417.6L342.5 418.6L341.6 419.6L340.6 420.5L339.6 421.3L338.5 422L337.3 422.6L336.1 423.1L334.9 423.5L333.6 423.8L332.3 423.9L331 424L329.7 423.9L328.4 423.8L327.1 423.5L325.9 423.1L324.7 422.6L323.5 422L322.4 421.3L321.4 420.5L320.4 419.6L319.5 418.6L318.7 417.6Z"/><path class="fv-logo-l" style="--i:4" d="M511.9 370.6L512 374L511.9 377.4L511.6 380.8L511 384.1L510.2 387.5L509.2 390.7L508 393.9L506.6 397L505 400L503.2 402.9L501.3 405.7L499.1 408.3L496.8 410.8L494.3 413.1L491.7 415.3L488.9 417.2L486 419L483 420.6L479.9 422L476.7 423.2L473.5 424.2L470.1 425L466.8 425.6L463.4 425.9L460 426L456.6 425.9L453.2 425.6L449.9 425L446.5 424.2L443.3 423.2L440.1 422L437 420.6L434 419L431.1 417.2L428.3 415.3L425.7 413.1L423.2 410.8L420.9 408.3L418.7 405.7L416.8 402.9L415 400L413.4 397L412 393.9L410.8 390.7L409.8 387.5L409 384.1L408.4 380.8L408.1 377.4L408 374L408.1 370.6L408.4 367.2L409 363.9L409.8 360.5L410.8 357.3L412 354.1L413.4 351L415 348L416.8 345.1L418.7 342.3L420.9 339.7L423.2 337.2L425.7 334.9L428.3 332.7L431.1 330.8L434 329L437 327.4L440.1 326L443.3 324.8L446.5 323.8L449.9 323L453.2 322.4L456.6 322.1L460 322L463.4 322.1L466.8 322.4L470.1 323L473.5 323.8L476.7 324.8L479.9 326L483 327.4L486 329L488.9 330.8L491.7 332.7L494.3 334.9L496.8 337.2L499.1 339.7L501.3 342.3L503.2 345.1L505 348L506.6 351L508 354.1L509.2 357.3L510.2 360.5L511 363.9L511.6 367.2ZM482 375.4L482 374L482 372.6L481.8 371.1L481.6 369.7L481.3 368.3L480.8 366.9L480.3 365.6L479.7 364.3L479.1 363L478.3 361.8L477.5 360.6L476.5 359.5L475.6 358.4L474.5 357.5L473.4 356.5L472.2 355.7L471 354.9L469.7 354.3L468.4 353.7L467.1 353.2L465.7 352.7L464.3 352.4L462.9 352.2L461.4 352L460 352L458.6 352L457.1 352.2L455.7 352.4L454.3 352.7L452.9 353.2L451.6 353.7L450.3 354.3L449 354.9L447.8 355.7L446.6 356.5L445.5 357.5L444.4 358.4L443.5 359.5L442.5 360.6L441.7 361.8L440.9 363L440.3 364.3L439.7 365.6L439.2 366.9L438.7 368.3L438.4 369.7L438.2 371.1L438 372.6L438 374L438 375.4L438.2 376.9L438.4 378.3L438.7 379.7L439.2 381.1L439.7 382.4L440.3 383.7L440.9 385L441.7 386.2L442.5 387.4L443.5 388.5L444.4 389.6L445.5 390.5L446.6 391.5L447.8 392.3L449 393.1L450.3 393.7L451.6 394.3L452.9 394.8L454.3 395.3L455.7 395.6L457.1 395.8L458.6 396L460 396L461.4 396L462.9 395.8L464.3 395.6L465.7 395.3L467.1 394.8L468.4 394.3L469.7 393.7L471 393.1L472.2 392.3L473.4 391.5L474.5 390.5L475.6 389.6L476.5 388.5L477.5 387.4L478.3 386.2L479.1 385L479.7 383.7L480.3 382.4L480.8 381.1L481.3 379.7L481.6 378.3L481.8 376.9Z"/></g><g class="fv-logo-trail"><path d="M244.7 458.7L250.6 461.6L256.8 464.4L263.4 467.1L270.3 469.7L277.4 472.1L284.9 474.3L292.6 476.4L300.6 478.4L308.7 480.1L317.1 481.7L325.6 483.1L334.3 484.2L343.2 485.2L352.2 485.9L361.3 486.4L370.5 486.7L379.7 486.7L389 486.5L398.3 486L407.7 485.2L417 484.1L426.3 482.8L435.5 481.1L444.7 479.1L453.8 476.8L462.8 474.2L471.6 471.3L480.3 468.1L488.9 464.5L497.2 460.5L505.4 456.2L513.3 451.6L520.9 446.5L528.3 441.1L535.4 435.3L542.2 429.2L548.6 422.6L554.7 415.6L560.4 408.3L565.7 400.5A4.5 4.5 0 0 0 558.3 395.5L553 402.6L547.4 409.3L541.4 415.7L535.2 421.6L528.6 427.2L521.8 432.4L514.7 437.2L507.4 441.8L499.8 445.9L492 449.8L484.1 453.3L475.9 456.6L467.6 459.5L459.1 462.1L450.5 464.5L441.9 466.6L433.1 468.4L424.2 469.9L415.3 471.2L406.3 472.3L397.4 473.2L388.4 473.8L379.4 474.2L370.5 474.3L361.6 474.3L352.8 474.1L344.1 473.6L335.5 473L327 472.2L318.7 471.2L310.5 470.1L302.5 468.8L294.7 467.3L287.1 465.7L279.8 464L272.7 462.1L265.9 460.1L259.4 457.9L253.2 455.7L247.3 453.3A3 3 0 0 0 244.7 458.7Z"/></g><g class="fv-logo-plane"><g transform="translate(610 340) rotate(-39) scale(1.0) translate(-52.5 -52)"><path d="M92 46C98 46 100 49 100 52S98 58 92 58L71 58 48 95C46 99 41 100 38 98L34 96 47 58 22 58 11 70 5 70 10 53 5 36 11 36 22 46 47 46 34 8 38 6C41 4 46 5 48 9L71 46Z"/></g></g></svg>`;
  function swap(img){
    if(!img||img.dataset.fvLogo)return;
    const tmp=document.createElement('div');tmp.innerHTML=SVG;const svg=tmp.firstElementChild;
    if(/light/.test(img.getAttribute('src')||''))svg.classList.add('is-light');
    const w=img.getAttribute('width'),h=img.getAttribute('height');if(w)svg.setAttribute('width',w);if(h)svg.setAttribute('height',h);
    svg.dataset.fvLogo='1';img.replaceWith(svg);
    setTimeout(()=>svg.classList.add('fv-logo-ready'),2440);
    const link=svg.closest('a');
    if(link&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches){
      let busy=false;
      const fly=()=>{if(busy)return;busy=true;svg.classList.remove('fv-logo-fly');void svg.getBoundingClientRect();svg.classList.add('fv-logo-fly');setTimeout(()=>{svg.classList.remove('fv-logo-fly');busy=false;},2550);};
      link.addEventListener('pointerenter',fly);link.addEventListener('focus',fly);
    }
  }
  function init(){
    document.querySelectorAll('#flyvis-site-header img.flyvis-wordmark, #flyvis-site-footer img, .nav-logo-mini img.flyvis-wordmark').forEach(swap);
    // The side menu re-renders its markup, so swap its logo whenever it changes.
    const sb=()=>document.querySelectorAll('#flyvis-app-sidebar img.flyvis-wordmark').forEach(swap);
    sb();new MutationObserver(sb).observe(document.body,{childList:true,subtree:false});
    const watch=()=>{const el=document.getElementById('flyvis-app-sidebar');if(el&&!el.dataset.fvLogoWatch){el.dataset.fvLogoWatch='1';new MutationObserver(sb).observe(el,{childList:true});sb();}};
    watch();setTimeout(watch,800);
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
/* Loading moments. Each wait gets its own small animation:
   page changes (contrail bar), flight search (plane on an arc), re-search (shimmering list),
   visa details (stamp), visa list (placeholder cards), my flights (printing pass), wallet (shuffling docs). */
(()=>{
  'use strict';
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const plane='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5Z"/></svg>';
  /* 1. Page changes: a contrail bar along the top */
  function navBar(){
    let bar=null;
    window.addEventListener('click',e=>{
      if(e.defaultPrevented||e.button||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
      const a=e.target.closest('a[href]');if(!a||a.target==='_blank'||a.hasAttribute('download'))return;
      const u=new URL(a.href,location.href);
      if(u.origin!==location.origin||(u.pathname===location.pathname&&u.search===location.search))return;
      if(!bar){bar=document.createElement('div');bar.className='fv-navbar-load';bar.innerHTML=`<i></i>${plane}`;document.body.appendChild(bar);}
      bar.classList.remove('on');void bar.offsetWidth;bar.classList.add('on');
    });
    window.addEventListener('pageshow',ev=>{if(ev.persisted)bar?.classList.remove('on');});
  }
  /* 2. Flight search overlay */
  function flightSearch(){
    const o=document.getElementById('ota-scanner-overlay');if(!o)return;
    o.classList.add('fv-search-load');
    o.innerHTML=`<div class="fsl-card" role="status" aria-live="polite"><div class="fsl-route"><b data-fsl-from>---</b><div class="fsl-arc"><svg viewBox="0 0 220 70" aria-hidden="true"><path d="M8 62 Q110 -18 212 62" pathLength="1"/></svg><span class="fsl-plane">${plane}</span></div><b data-fsl-to>---</b></div><p class="fsl-msg" data-fsl-msg>Looking up flights…</p><div class="fsl-dots" aria-hidden="true"><i></i><i></i><i></i></div></div>`;
    let timer=0;
    const msgs=r=>[`Looking up flights for ${r.from} → ${r.to}`,'Comparing times and fares','Putting the best options first','Almost there'];
    const show=()=>{
      const r=(window.FlyvisOtaState&&FlyvisOtaState.route)||{};const from=r.origCode||document.getElementById('ota-orig-code')?.value||'---',to=r.destCode||document.getElementById('ota-dest-code')?.value||'---';
      o.querySelector('[data-fsl-from]').textContent=from;o.querySelector('[data-fsl-to]').textContent=to;
      const list=msgs({from,to});let k=0;const m=o.querySelector('[data-fsl-msg]');m.textContent=list[0];
      clearInterval(timer);timer=setInterval(()=>{k=Math.min(k+1,list.length-1);m.classList.remove('in');void m.offsetWidth;m.textContent=list[k];m.classList.add('in');},1700);
    };
    new MutationObserver(()=>{const on=o.style.display&&o.style.display!=='none';o.classList.toggle('is-on',!!on);if(on)show();else clearInterval(timer);}).observe(o,{attributes:true,attributeFilter:['style']});
  }
  /* 3. Re-search from the results page: shimmer the list */
  function reSearch(){
    const f=document.getElementById('results-quick-search');if(!f)return;
    new MutationObserver(()=>document.body.classList.toggle('fv-researching',f.getAttribute('aria-busy')==='true')).observe(f,{attributes:true,attributeFilter:['aria-busy']});
  }
  /* 4. Visa details: a stamp coming down on a passport */
  function visaDetail(){
    const l=document.getElementById('visa-detail-loading');if(!l||l.querySelector('.vdl-art'))return;
    l.classList.add('fv-vd-load');
    l.insertAdjacentHTML('afterbegin','<div class="vdl-art" aria-hidden="true"><span class="vdl-pass"><i></i><i></i><i></i></span><span class="vdl-stamp">ok!</span></div>');
  }
  /* 5. Visa list: placeholder cards */
  function visaList(){
    const p=document.querySelector('#browse-grid .visa-loading');if(!p)return;
    p.outerHTML=Array.from({length:8},(_,i)=>`<div class="fv-skel-card" style="--i:${i}" aria-hidden="true"><span></span><b></b><em></em><em></em></div>`).join('')+'<p class="sr-only">Finding your next destination…</p>';
  }
  /* 6. My flights: a pass printing */
  function myFlights(){
    const m=document.querySelector('.mf-loading');if(!m||m.querySelector('.mfl-slot'))return;
    m.innerHTML=`<div class="mfl-slot" aria-hidden="true"><span class="mfl-pass"><b></b><i></i><i></i><em></em></span></div><p>Loading your flights…</p>`;
  }
  /* 7. Wallet: documents shuffling */
  function wallet(){
    document.querySelectorAll('#my-wallet-content .loading-spinner').forEach(s=>{s.className='fv-shuffle';s.setAttribute('aria-label','Loading your documents');s.innerHTML='<i></i><i></i><i></i>';});
  }
  function init(){navBar();flightSearch();reSearch();visaDetail();visaList();myFlights();wallet();if(reduced)document.documentElement.classList.add('fv-still');}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();

/* A photo that fails to load (e.g. an outside photo link that was removed) is hidden,
   so visitors see the plain card colour instead of a broken-image "?" icon. 24 Nov 2026. */
(function(){
  function hide(img){img.style.visibility='hidden';img.classList.add('fv-img-failed');}
  document.addEventListener('error',function(e){var t=e.target;if(t&&t.tagName==='IMG')hide(t);},true);
  window.addEventListener('load',function(){document.querySelectorAll('img[src]').forEach(function(i){if(i.complete&&i.naturalWidth===0)hide(i);});});
})();
