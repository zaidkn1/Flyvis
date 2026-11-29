/* Visa catalog: existing data and detail routes, with a shared visual system. */
(function(){
  'use strict';
  const $=id=>document.getElementById(id),motion=matchMedia('(prefers-reduced-motion: reduce)');
  const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const allowedTypes=['all','e-Visa','Sticker Visa','Visa on Arrival','ETA'];
  const params=new URLSearchParams(location.search);let filter=allowedTypes.find(x=>x.toLowerCase()===(params.get('type')||'all').toLowerCase())||'all',query=(params.get('q')||'').trim(),sort='featured',limit=24,observer;
  const aliases={uae:'United Arab Emirates',dubai:'United Arab Emirates',bali:'Indonesia',kyoto:'Japan',tokyo:'Japan',uk:'United Kingdom'};
  const localPhotos={JP:'kyoto.webp',AE:'dubai.webp',SG:'singapore.webp',ID:'bali.webp'};
  function feeValue(value){
    if(typeof value==='number')return Number.isFinite(value)?value:Infinity;
    const text=String(value??'').trim();if(/^free$/i.test(text))return 0;
    if(!/\d/.test(text))return Infinity;
    const amount=Number(text.replace(/[^\d.-]/g,''));return Number.isFinite(amount)?amount:Infinity;
  }
  function safeImage(value){const s=String(value||'');return /^(https?:\/\/|assets\/)/i.test(s)?s:'';}
  function observe(){
    if(motion.matches||!('IntersectionObserver' in window))return;
    document.documentElement.classList.add('visa-enhanced');
    if(!observer)observer=new IntersectionObserver(entries=>entries.forEach(e=>{if(e.isIntersecting){e.target.classList.add('is-visible');observer.unobserve(e.target);}}),{threshold:.07});
    document.querySelectorAll('.visa-reveal:not(.is-visible)').forEach(el=>observer.observe(el));
  }
  function matching(){
    const q=(aliases[query.toLowerCase()]||query).toLowerCase();
    let rows=getActiveVisas().filter(v=>filter==='all'||String(v.visaType||'').toLowerCase().includes(filter.toLowerCase()));
    rows=rows.map(v=>{const country=String(v.country||'').toLowerCase(),code=String(v.countryCode||'').toLowerCase(),type=String(v.visaType||'').toLowerCase();let score=!q?1:country===q?1000:country.startsWith(q)?800:code===q?700:country.includes(q)?500:type.includes(q)?100:0;return {v,score};}).filter(x=>x.score);
    rows.sort((a,b)=>{
      if(q&&a.score!==b.score)return b.score-a.score;
      if(sort==='fee'){const diff=feeValue(a.v.fee)-feeValue(b.v.fee);if(diff)return diff;}
      if(sort==='featured'&&Boolean(a.v.featured)!==Boolean(b.v.featured))return a.v.featured?-1:1;
      return String(a.v.country||'').localeCompare(String(b.v.country||''));
    });return rows.map(x=>x.v);
  }
  function card(v,index){
    const article=document.createElement('article');article.className='visa-destination-card visa-reveal';article.style.setProperty('--visa-delay',`${index%4*.045}s`);
    const cc=String(v.countryCode||'').toUpperCase();const photo=safeImage(typeof flyvoCountryPhoto==='function'?flyvoCountryPhoto(v.customPhoto,cc,'card'):v.customPhoto)||(localPhotos[cc]?`assets/home-demo/${localPhotos[cc]}`:safeImage(getCountryImage(cc)))||'assets/visa/japan-dawn.webp';
    const purpose=v.purpose||v.category||'Tourism',id=encodeURIComponent(v.id||v.country||'');
    const fee=feeValue(v.fee)===0?'Free':typeof formatCurrencyPrice==='function'?formatCurrencyPrice(v.fee):String(v.fee||'See details');
    article.innerHTML=`<a href="/visa?id=${id}&amp;country=${encodeURIComponent(v.country||'')}" aria-label="View ${escape(v.country)} visa details"><div class="visa-card-photo"><img src="${escape(photo)}" width="600" height="380" alt="${escape(v.country)}" loading="lazy" decoding="async"><span class="visa-card-type">${escape((typeof fvVisaType==='function'?fvVisaType(v.visaType):v.visaType)||'Visa')}</span><span class="visa-card-flag"><small>${escape(cc)}</small></span><span class="visa-card-purpose">${escape(purpose)}</span></div><div class="visa-card-details"><h3>${escape(v.country)}</h3><p class="visa-card-summary">${escape(v.entryType||v.entries||purpose)}</p><div class="visa-card-facts"><div><span>PROCESSING</span><strong>${escape(v.processingTime||'See details')}</strong></div><div><span>VALIDITY</span><strong>${escape(v.validity||'See details')}</strong></div></div><div class="visa-card-bottom"><div class="visa-card-price"><small>Total price</small><strong>${escape(fee)}</strong><em class="visa-card-incl">Govt + Flyvo fees</em></div><span class="visa-card-open" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M4 12h15m-6-6 6 6-6 6"/></svg></span></div></div></a>`;
    const detailLink=article.querySelector('a');
    detailLink.addEventListener('click',event=>{
      // Carry the selected public listing to the detail page so it can render immediately.
      try{sessionStorage.setItem('flyvis:selected-visa',JSON.stringify({visa:v,savedAt:Date.now()}));}catch(_){}
      if(event.button===0&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&!event.altKey){
        event.preventDefault();window.location.assign(detailLink.href);
      }
    });
    const img=article.querySelector('.visa-card-photo>img');img.addEventListener('error',()=>{img.src='assets/visa/japan-dawn.webp';},{once:true});
    const flagURL=safeImage(getFlagUrl(cc));if(flagURL){const flag=new Image();flag.alt='';flag.loading='lazy';flag.src=flagURL;flag.addEventListener('load',()=>article.querySelector('.visa-card-flag').replaceChildren(flag),{once:true});}
    return article;
  }
  function render(){
    const rows=matching(),grid=$('browse-grid');if(!grid)return;observer?.disconnect();grid.replaceChildren();
    if(rows.length){const frag=document.createDocumentFragment();rows.slice(0,limit).forEach((v,i)=>frag.append(card(v,i)));grid.append(frag);}
    else{grid.innerHTML='<div class="visa-empty"><h3>A little off the map.</h3><p>Try a different destination or clear your filters.</p><button type="button" data-clear-visas>Explore all destinations →</button></div>';}
    $('results-num').textContent=rows.length;$('results-count').lastChild.textContent=` ${rows.length===1?'destination':'destinations'} ${query?'matching your search':'to explore'}`;
    $('visa-clear-filters').hidden=!query&&filter==='all';$('visa-load-more').hidden=rows.length<=limit;$('visa-visible-count').textContent=rows.length?`Showing ${Math.min(limit,rows.length)} of ${rows.length} destinations`:'';
    grid.setAttribute('aria-busy','false');document.querySelectorAll('[data-filter]').forEach(b=>{const active=b.dataset.filter===filter;b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active));});observe();
  }
  function clear(){query='';filter='all';limit=24;$('browse-search-input').value='';render();}
  function goToResults(){document.querySelector('#visa-destinations').scrollIntoView({behavior:motion.matches?'instant':'smooth',block:'start'});}
  document.addEventListener('DOMContentLoaded',async()=>{
    $('browse-search-input').value=query;let timer;
    $('browse-search-input').addEventListener('input',e=>{clearTimeout(timer);timer=setTimeout(()=>{query=e.target.value.trim();limit=24;render();},180);});
    $('visa-hub-search').addEventListener('submit',e=>{e.preventDefault();clearTimeout(timer);query=$('browse-search-input').value.trim();limit=24;render();goToResults();});
    document.querySelectorAll('[data-filter]').forEach(b=>b.addEventListener('click',()=>{filter=b.dataset.filter;limit=24;render();}));
    document.querySelectorAll('[data-visa-query]').forEach(b=>b.addEventListener('click',()=>{query=b.dataset.visaQuery;$('browse-search-input').value=query;filter='all';limit=24;render();goToResults();}));
    $('visa-sort').addEventListener('change',e=>{sort=e.target.value;limit=24;render();});
    $('visa-clear-filters').addEventListener('click',clear);$('browse-grid').addEventListener('click',e=>{if(e.target.closest('[data-clear-visas]'))clear();});
    $('visa-load-more').addEventListener('click',()=>{const count=Math.min(limit,matching().length);limit+=24;render();$('browse-grid').children[count]?.querySelector('a')?.focus({preventScroll:true});});
    window.addEventListener('visasUpdated',render);window.addEventListener('flyvisCurrencyChanged',render);motion.addEventListener('change',()=>{if(motion.matches){document.querySelectorAll('.visa-reveal').forEach(el=>el.classList.add('is-visible'));observer?.disconnect();}else observe();});
    render();observe();try{await loadVisasFromDB();}catch(error){console.warn('Visa catalog could not refresh.',error);}render();
  });
})();
