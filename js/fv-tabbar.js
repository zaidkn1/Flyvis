/* Phone-only bottom tab bar (Nov 2026). The bar is hidden on screens wider than 767px by css/fv-mobile.css,
   so the desktop site is unchanged. */
(function(){
  'use strict';
  if(window.FlyvisTabbar)return;
  var phone=window.matchMedia('(max-width:767px)');
  /* Colour "sticker" icons: ink outline, brand fills, a darker depth layer and a soft floor shadow for a light 3D feel. */
  var K='stroke="#0e2d37" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"';
  var floor=function(cx,rx){return '<ellipse class="fv-ti-floor" cx="'+cx+'" cy="29.6" rx="'+rx+'" ry="1.7" fill="#0e2d37" opacity=".16"/>';};
  var ic={
    home:floor(16,10)+
      '<path d="M7.5 15v11.3c0 .9.7 1.6 1.6 1.6h13.8c.9 0 1.6-.7 1.6-1.6V15" fill="#fff7e3" '+K+'/>'+
      '<path d="M8.6 27.9h14.3c.9 0 1.6-.7 1.6-1.6V24c-4.8 2.6-11 3.3-15.9 3.9z" fill="#f3dfb5"/>'+
      '<path d="M3.6 15.4 16 4.6l12.4 10.8c.6.5.2 1.5-.6 1.5h-1.5L16 8 5.7 16.9H4.2c-.8 0-1.2-1-.6-1.5z" fill="#e8704f" '+K+'/>'+
      '<path d="M7.8 13.6 13 9.1" stroke="#fff" stroke-width="1.4" stroke-linecap="round" opacity=".7"/>'+
      '<path d="M13 28v-6.1a3 3 0 0 1 6 0V28z" fill="#14857c" '+K+'/>'+
      '<circle cx="16" cy="14.6" r="2" fill="#ffe38f" '+K+' stroke-width="1.3"/>',
    plane:floor(14.5,8.5)+
      '<g transform="rotate(45 16 15)"><path d="M16 2.6c1.3 0 2.1 1.4 2.1 3.2v5.9l9.4 5.5v2.6l-9.4-2.7v6l3 2.3v2.2L16 26.4l-5.1 1.2v-2.2l3-2.3v-6l-9.4 2.7v-2.6l9.4-5.5V5.8c0-1.8.8-3.2 2.1-3.2z" fill="#ffe38f" '+K+'/>'+
      '<path d="M16 5v18" stroke="#fff" stroke-width="1.3" stroke-linecap="round" opacity=".75"/>'+
      '<path d="M18.1 14.6v2.4l9.4 2.7v-1.3z" fill="#e0a92a"/><path d="M13.9 14.6v2.4l-9.4 2.7v-1.3z" fill="#e0a92a"/>'+
      '<rect x="15" y="6.4" width="2" height="2.2" rx=".8" fill="#0e2d37"/></g>',
    passport:floor(17,9.5)+
      '<rect x="8.6" y="5.4" width="17" height="22.6" rx="3" fill="#0b4f4b" '+K+'/>'+
      '<rect x="6.6" y="3.6" width="17" height="22.6" rx="3" fill="#14857c" '+K+'/>'+
      '<path d="M9.2 6.4v17.2" stroke="#fff" stroke-width="1.2" stroke-linecap="round" opacity=".35"/>'+
      '<circle cx="15.1" cy="12.6" r="4.4" fill="#0f6b66" stroke="#ffe38f" stroke-width="1.7"/>'+
      '<path d="M10.8 12.6h8.6M15.1 8.3c-1.6 2.4-1.6 6.2 0 8.6M15.1 8.3c1.6 2.4 1.6 6.2 0 8.6" stroke="#ffe38f" stroke-width="1.3" fill="none"/>'+
      '<rect x="11" y="20.2" width="8.2" height="2.2" rx="1.1" fill="#ffe38f"/>',
    compass:floor(16.5,10)+
      '<circle cx="17.2" cy="16.8" r="11" fill="#0e2d37"/>'+
      '<circle cx="15.8" cy="15.4" r="11" fill="#fff" '+K+'/>'+
      '<circle cx="15.8" cy="15.4" r="7.9" fill="#e3f3ef"/>'+
      '<path d="M15.8 5.6v1.8M15.8 23.4v1.8M6 15.4h1.8M23.8 15.4h1.8" stroke="#0e2d37" stroke-width="1.5" stroke-linecap="round"/>'+
      '<g transform="rotate(38 15.8 15.4)"><path d="M15.8 7.6 18.3 15.4h-5z" fill="#e8704f" '+K+' stroke-width="1.3"/><path d="M15.8 23.2 13.3 15.4h5z" fill="#0e2d37" '+K+' stroke-width="1.3"/></g>'+
      '<circle cx="15.8" cy="15.4" r="1.5" fill="#ffe38f" '+K+' stroke-width="1.1"/>'+
      '<path d="M9 10.6a8 8 0 0 1 4-3.6" stroke="#fff" stroke-width="1.4" stroke-linecap="round" opacity=".9"/>',
    ticket:floor(16,10.5)+
      '<g transform="rotate(-10 16 16)">'+
      '<path d="M6.4 10.6c0-1.1.9-2 2-2h18c1.1 0 2 .9 2 2v2.9a2.8 2.8 0 0 0 0 5.6v2.9c0 1.1-.9 2-2 2h-18c-1.1 0-2-.9-2-2v-2.9a2.8 2.8 0 0 0 0-5.6z" fill="#b8492c" '+K+'/>'+
      '<path d="M4.6 9.2c0-1.1.9-2 2-2h18c1.1 0 2 .9 2 2v2.9a2.8 2.8 0 0 0 0 5.6v2.9c0 1.1-.9 2-2 2h-18c-1.1 0-2-.9-2-2v-2.9a2.8 2.8 0 0 0 0-5.6z" fill="#e8704f" '+K+'/>'+
      '<path d="M19.6 8.6v14" stroke="#fff7e3" stroke-width="1.5" stroke-dasharray="1.8 1.9" stroke-linecap="round"/>'+
      '<rect x="8.4" y="11.6" width="8" height="2" rx="1" fill="#fff7e3"/><rect x="8.4" y="15.6" width="5.4" height="2" rx="1" fill="#fff7e3" opacity=".8"/>'+
      '<path d="M22.1 13.4h1.6M22.1 16.4h1.6" stroke="#fff7e3" stroke-width="1.6" stroke-linecap="round"/>'+
      '<path d="M7.2 9.8h6" stroke="#fff" stroke-width="1.2" stroke-linecap="round" opacity=".55"/></g>'
  };
  var tabs=[
    ['home','/','Home','home'],
    ['flights','/flights','Flights','plane'],
    ['visas','/visas','Visas','passport'],
    ['explore','/explore','Explore','compass'],
    ['trips','/my-flights','My Flights','ticket']
  ];
  var page=location.pathname.replace(/\.html$/,'').split('/').pop().toLowerCase();
  var active=/^(index|home|)$/.test(page)?'home':/^(flights|flight-fares)$/.test(page)?'flights':/visa|arrival-card/.test(page)?'visas':/explore|destination/.test(page)?'explore':/my-flights|my-wallet|documents/.test(page)?'trips':'';

  function build(){
    if(document.getElementById('fv-tabbar'))return;
    var nav=document.createElement('nav');
    nav.id='fv-tabbar';nav.className='fv-tabbar';nav.setAttribute('aria-label','Quick navigation');
    nav.innerHTML=tabs.map(function(t){
      var on=t[0]===active;
      return '<a href="'+t[1]+'" class="fv-tab'+(on?' is-active':'')+'"'+(on?' aria-current="page"':'')+'>'+
        '<span class="fv-tab-icon"><svg viewBox="0 0 32 32" aria-hidden="true" focusable="false">'+ic[t[3]]+'</svg></span>'+
        '<span class="fv-tab-label">'+t[2]+'</span></a>';
    }).join('');
    document.body.appendChild(nav);
    document.body.classList.add('fv-has-tabbar');
  }

  /* Let the page reach under the iPhone home bar so the tab bar can pad itself above it (phones only). */
  function fitNotch(){
    if(!phone.matches)return;
    var m=document.querySelector('meta[name=viewport]');
    if(m&&!/viewport-fit/.test(m.content))m.content+=', viewport-fit=cover';
  }

  /* Slide the bar away while the on-screen keyboard is up, so it never sits on top of a field. */
  var typing=/^(INPUT|TEXTAREA|SELECT)$/,skip=/^(checkbox|radio|button|submit|file|range|color|reset|image)$/;
  document.addEventListener('focusin',function(e){var t=e.target;if(t&&(t.isContentEditable||(typing.test(t.tagName)&&!skip.test(t.type||''))))document.body.classList.add('fv-typing');});
  document.addEventListener('focusout',function(){setTimeout(function(){var t=document.activeElement;if(!t||!(t.isContentEditable||(typing.test(t.tagName)&&!skip.test(t.type||''))))document.body.classList.remove('fv-typing');},60);});

  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',function(){build();fitNotch();});else{build();fitNotch();}
  window.FlyvisTabbar={active:active};
})();
