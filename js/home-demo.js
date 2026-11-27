/* Standalone Flyvo homepage concept. No production page or account state is modified. */
(function () {
  'use strict';
  const data = window.FlyvisHomeDemoData;
  if (!data) return;
  const $ = id => document.getElementById(id);
  const esc = value => String(value ?? '').replace(/[&<>"']/g,c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon = name => `<svg class="icon" aria-hidden="true"><use href="#i-${name}"/></svg>`;
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const iso = d => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  const today = new Date(); today.setHours(0,0,0,0);
  // Example date matches the fare chart on the home page (DEL → DXB · 10 DEC) while it's still ahead; otherwise three weeks out.
  const exampleDate = new Date(2026, 11, 10), defaultDate = exampleDate > today ? new Date(exampleDate) : new Date(today); if (!(exampleDate > today)) defaultDate.setDate(defaultDate.getDate()+21);
  let revealObserver;
  function revealElements() {
    if (!('IntersectionObserver' in window) || motion.matches) return;
    if (!revealObserver) revealObserver = new IntersectionObserver(entries => entries.forEach(entry => {
      if (entry.isIntersecting) { entry.target.classList.add('in-view'); revealObserver.unobserve(entry.target); }
    }),{threshold:.12,rootMargin:'0px 0px -20px 0px'});
    document.querySelectorAll('.reveal:not(.in-view)').forEach((el,i) => {
      // Only siblings in short sequences stagger; whole-page content never waits in a long queue.
      if (el.parentElement.classList.contains('journey-steps')) el.style.setProperty('--reveal-delay',`${(i%3)*.1}s`);
      revealObserver.observe(el);
    });
    document.documentElement.classList.add('is-enhanced');
  }
  // Photos are either local files in assets/home-demo or full image URLs.
  const photoSrc = file => /^(https?:\/\/|assets\/)/.test(String(file||'')) ? file : `assets/home-demo/${file}`;
  const onExplore = () => document.body.classList.contains('demo-hub-page');
  // The homepage keeps its original four; the Explore page shows the whole collection.
  const homeSet = () => data.destinations.filter(d => !d.explore);
  function visaLine(country) {
    // Live visa list (Admin → Visas) when it's loaded; the built-in list is only a fallback.
    const live = typeof getVisas === 'function' ? getVisas() : [];
    const all = live.length ? live : (Array.isArray(window.FRESH_ALL_COUNTRIES_DATA) ? window.FRESH_ALL_COUNTRIES_DATA : (typeof FRESH_ALL_COUNTRIES_DATA !== 'undefined' ? FRESH_ALL_COUNTRIES_DATA : []));
    const v = all.find(r => r && r.country === country && r.active !== false);
    if (!v) return '';
    const type = typeof fvVisaType === 'function' ? fvVisaType(v.visaType) : String(v.visaType || '').replace(/^E-?Visa$/i, 'e-Visa').replace(/ Visa$/, ' visa').replace(/ on Arrival$/, ' on arrival');
    return /free|not required|no visa/i.test(type) ? 'Visa-free' : type;
  }
  function destinationCard(d,i=0) {
    return `<a class="destination-card" style="animation-delay:${i*.07}s" href="/destination?place=${encodeURIComponent(d.id)}" aria-label="Explore ${esc(d.name)}, ${esc(d.country)}"><img src="${esc(photoSrc(d.image))}" alt="${esc(d.alt)}" width="600" height="800" loading="lazy" decoding="async"><span><span class="destination-tag">${esc(d.tag)}</span><h3>${esc(d.name)}</h3><span class="destination-bottom"><span>${d.country===d.name?'':esc(d.country)}${onExplore()&&d.region?`<small class="destination-region">${d.country===d.name?'':' · '}${esc(d.region)}</small>`:''}</span>${icon('diagonal')}</span>${onExplore()&&visaLine(d.visa)?`<span class="destination-visa${/free/i.test(visaLine(d.visa))?' is-free':''}">${esc(visaLine(d.visa))}</span>`:''}</span></a>`;
  }
  function initDestinations() {
    const grid = $('destination-grid'); if (!grid) return;
    const search = $('destination-search'), empty = $('destination-empty');
    let filter = 'all';
    const norm = v => String(v||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
    const render = () => {
      const q = norm(search?.value).trim();
      const rows = (onExplore() ? data.destinations : homeSet())
        .filter(d => filter === 'all' || d.category === filter)
        .filter(d => !q || norm(`${d.name} ${d.country} ${d.region||''} ${d.tag} ${d.airport}`).includes(q));
      grid.innerHTML = rows.map(destinationCard).join('');
      if (empty) empty.hidden = rows.length > 0;
      $('destination-status').textContent = `${rows.length} ${rows.length===1?'destination':'destinations'} shown`;
      const count = $('destination-count'); if (count) count.textContent = rows.length;
    };
    render();
    document.querySelectorAll('[data-destination-filter]').forEach(button => button.addEventListener('click',()=>{
      document.querySelectorAll('[data-destination-filter]').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));
      filter = button.dataset.destinationFilter; render();
    }));
    search?.addEventListener('input', render);
    document.querySelector('[data-clear-destination-search]')?.addEventListener('click',()=>{ if(search){search.value='';} filter='all'; document.querySelectorAll('[data-destination-filter]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.destinationFilter==='all'))); render(); search?.focus(); });
  }
  function initNavigation() {
    const header = document.querySelector('.site-header'), menu = $('mobile-menu'), toggle = document.querySelector('.menu-toggle');
    toggle?.addEventListener('click',()=>{
      const open = toggle.getAttribute('aria-expanded') !== 'true';
      toggle.setAttribute('aria-expanded',String(open)); toggle.setAttribute('aria-label',open?'Close navigation':'Open navigation'); menu.hidden = !open;
    });
    menu?.addEventListener('click',event=>{if(event.target.closest('a')){menu.hidden=true;toggle.setAttribute('aria-expanded','false');toggle.setAttribute('aria-label','Open navigation');}});
    document.addEventListener('keydown',event=>{if(event.key==='Escape'&&menu&&!menu.hidden){menu.hidden=true;toggle.setAttribute('aria-expanded','false');toggle.setAttribute('aria-label','Open navigation');toggle.focus();}});
    const hero = document.querySelector('.hero-image'), heroSection = document.querySelector('.hero');
    let scheduled=false,heroVisible=true;
    if (heroSection && 'IntersectionObserver' in window) new IntersectionObserver(entries=>{heroVisible=entries[0].isIntersecting;},{threshold:0}).observe(heroSection);
    function paint() {
      scheduled=false;
      header?.classList.toggle('scrolled',window.scrollY>12);
      if(hero && heroVisible && !motion.matches && window.innerWidth>680) hero.style.transform=`translateY(${Math.min(window.scrollY*.035,14)}px) scale(1.08)`;
      else if(hero && motion.matches) hero.style.transform='none';
    }
    window.addEventListener('scroll',()=>{if(!scheduled){scheduled=true;window.requestAnimationFrame(paint);}},{passive:true});
    motion.addEventListener?.('change',()=>{
      if(motion.matches){document.querySelectorAll('.reveal').forEach(el=>el.classList.add('in-view'));revealObserver?.disconnect();} else revealElements();
      paint();
    });
    paint();
  }
  function initSearch() {
    if (!$('flight-demo-search')) return;
    // Keep the actual search ahead of imagery on small screens, with natural DOM order.
    const searchSection=$('trip-search'),hero=document.querySelector('.hero'),visual=document.querySelector('.hero-visual');
    if (!hero.classList.contains('sky-opening')) {
      const marker=document.createComment('Desktop position of the demo trip search');searchSection.before(marker);
      const smallScreen=window.matchMedia('(max-width: 680px)');
      function arrangeSearch(){if(smallScreen.matches)hero.insertBefore(searchSection,visual);else marker.after(searchSection);}
      smallScreen.addEventListener?.('change',arrangeSearch);arrangeSearch();
    }
    const flightTab=$('flights-tab'),visaTab=$('visa-tab');
    const combos=[];
    function setTab(tab,focus=false) {
      const flights=tab===flightTab;
      [flightTab,visaTab].forEach(t=>{t.setAttribute('aria-selected',String(t===tab));t.tabIndex=t===tab?0:-1;});
      $('flight-demo-search').hidden=!flights;$('visa-demo-search').hidden=flights;
      closeCalendar();combos.forEach(c=>c.close());if(focus)tab.focus();
    }
    [flightTab,visaTab].forEach(tab=>{
      tab.addEventListener('click',()=>setTab(tab));
      tab.addEventListener('keydown',event=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(event.key)){event.preventDefault();setTab(event.key==='Home'?flightTab:event.key==='End'?visaTab:tab===flightTab?visaTab:flightTab,true);}});
    });
    const error=$('flight-error');
    function setError(message,input) {error.textContent=message;error.hidden=!message;if(input)input.focus();}
    function combo(id,listId,codeId) {
      const input=$(id),list=$(listId),code=$(codeId);let visible=[],index=-1;
      function close(){list.hidden=true;input.setAttribute('aria-expanded','false');input.removeAttribute('aria-activedescendant');index=-1;}
      function choose(airport){input.dataset.airport=airport.code;input.value=airport.city;code.textContent=airport.code;close();setError('');}
      function selected(){
        const stored=data.airports.find(a=>a.code===input.dataset.airport && a.city===input.value.trim());
        if(stored)return stored;
        const exact=data.airports.filter(a=>a.code.toLowerCase()===input.value.trim().toLowerCase() || a.city.toLowerCase()===input.value.trim().toLowerCase());
        return exact.length===1?exact[0]:null;
      }
      function activate(i){index=i;list.querySelectorAll('[role=option]').forEach((el,n)=>{el.classList.toggle('active',n===index);el.setAttribute('aria-selected',String(n===index));});const active=list.querySelector(`[data-index="${index}"]`);if(active){input.setAttribute('aria-activedescendant',active.id);active.scrollIntoView({block:'nearest'});}else input.removeAttribute('aria-activedescendant');}
      function open(query=''){
        combos.forEach(c=>{if(c.input!==input)c.close();});closeCalendar();
        const q=query.trim().toLowerCase();visible=data.airports.filter(a=>`${a.city} ${a.code} ${a.name}`.toLowerCase().includes(q));index=-1;
        list.innerHTML=visible.length?visible.map((a,i)=>`<div class="airport-option" role="option" aria-selected="false" id="${id}-option-${i}" data-index="${i}"><span><b>${esc(a.city)}</b><small>${esc(a.name)}</small></span><span>${a.code}</span></div>`).join(''):'<p class="airport-no-results">Try a city or airport code, or <a href="/flights">open the full flight search →</a>.</p>';
        list.hidden=false;input.setAttribute('aria-expanded','true');input.removeAttribute('aria-activedescendant');
      }
      input.addEventListener('focus',()=>open());
      input.addEventListener('input',()=>{input.dataset.airport='';code.textContent='';open(input.value);setError('');});
      input.addEventListener('blur',()=>{window.setTimeout(()=>{if(!input.parentElement.contains(document.activeElement))close();},0);});
      input.addEventListener('keydown',event=>{
        if(event.key==='ArrowDown'||event.key==='ArrowUp'){event.preventDefault();if(list.hidden)open(input.value);if(visible.length)activate((index+(event.key==='ArrowDown'?1:-1)+visible.length)%visible.length);}
        if(event.key==='Enter'&&!list.hidden&&index>=0){event.preventDefault();choose(visible[index]);}
        if(event.key==='Escape'){event.preventDefault();close();}
        if(event.key==='Tab')close();
      });
      list.addEventListener('pointerdown',event=>{const option=event.target.closest('[data-index]');if(option){event.preventDefault();choose(visible[+option.dataset.index]);}});
      return {input,close,choose,selected};
    }
    const from=combo('demo-from','from-options','from-code'),to=combo('demo-to','to-options','to-code');combos.push(from,to);
    $('demo-swap').addEventListener('click',()=>{
      const a=from.selected(),b=to.selected();
      if(!a)return setError('Choose a departure airport from the list.',from.input);
      if(!b)return setError('Choose an arrival airport from the list.',to.input);
      from.choose(b);to.choose(a);
      if(!motion.matches&&from.input.animate) [from.input,to.input].forEach(el=>el.animate([{opacity:.4,transform:'translateY(4px)'},{opacity:1,transform:'translateY(0)'}],{duration:350,easing:'cubic-bezier(.2,.7,.2,1)'}));
    });
    const calendar=$('demo-calendar'),trigger=$('demo-date-trigger'),dateInput=$('demo-date');let selected=new Date(defaultDate),month=new Date(selected.getFullYear(),selected.getMonth(),1);
    const lastDate=new Date(today);lastDate.setFullYear(today.getFullYear()+2);
    function updateDate(d){selected=new Date(d);dateInput.value=iso(selected);$('demo-date-text').textContent=selected.toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'});}
    function closeCalendar(restoreFocus=false){calendar.hidden=true;trigger.setAttribute('aria-expanded','false');if(restoreFocus)trigger.focus();}
    function renderCalendar(focusKey){
      $('calendar-month').textContent=month.toLocaleDateString('en-GB',{month:'long',year:'numeric'});
      const first=(month.getDay()+6)%7,days=new Date(month.getFullYear(),month.getMonth()+1,0).getDate();
      let html='<span aria-hidden="true"></span>'.repeat(first);
      for(let d=1;d<=days;d++){
        const date=new Date(month.getFullYear(),month.getMonth(),d),key=iso(date),disabled=date<today||date>lastDate;
        html+=`<button type="button" data-date="${key}" aria-label="${esc(date.toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long',year:'numeric'}))}" aria-pressed="${key===iso(selected)}" ${disabled?'disabled':''} class="${key===iso(today)?'is-today':''}">${d}</button>`;
      }
      $('calendar-days').innerHTML=html;
      $('calendar-prev').disabled=month.getFullYear()===today.getFullYear()&&month.getMonth()===today.getMonth();
      $('calendar-next').disabled=month.getFullYear()===lastDate.getFullYear()&&month.getMonth()===lastDate.getMonth();
      if(focusKey)$('calendar-days').querySelector(`[data-date="${focusKey}"]`)?.focus();
    }
    updateDate(selected);
    trigger.addEventListener('click',()=>{const open=calendar.hidden;combos.forEach(c=>c.close());calendar.hidden=!open;trigger.setAttribute('aria-expanded',String(open));if(open){month=new Date(selected.getFullYear(),selected.getMonth(),1);renderCalendar();
      if(hero.classList.contains('sky-opening')){
        const field=trigger.closest('.date-field').getBoundingClientRect(),height=calendar.getBoundingClientRect().height;
        calendar.classList.toggle('opens-up',window.innerHeight-field.bottom<height+18&&field.top>height+60);
      }
      $('calendar-days').querySelector(`[data-date="${iso(selected)}"]`)?.focus();
    }});
    $('calendar-prev').addEventListener('click',()=>{month=new Date(month.getFullYear(),month.getMonth()-1,1);renderCalendar();});
    $('calendar-next').addEventListener('click',()=>{month=new Date(month.getFullYear(),month.getMonth()+1,1);renderCalendar();});
    $('calendar-days').addEventListener('click',event=>{const button=event.target.closest('[data-date]');if(!button||button.disabled)return;updateDate(new Date(button.dataset.date+'T00:00:00'));closeCalendar(true);setError('');});
    calendar.addEventListener('keydown',event=>{
      if(event.key==='Escape'){event.preventDefault();closeCalendar(true);return;}
      const button=event.target.closest('[data-date]');if(!button)return;
      let d=new Date(button.dataset.date+'T00:00:00'),delta=0;
      if(event.key==='ArrowRight')delta=1;if(event.key==='ArrowLeft')delta=-1;if(event.key==='ArrowDown')delta=7;if(event.key==='ArrowUp')delta=-7;
      if(event.key==='Home')delta=-((d.getDay()+6)%7);if(event.key==='End')delta=6-((d.getDay()+6)%7);
      if(event.key==='PageUp'||event.key==='PageDown'){const day=d.getDate(),m=d.getMonth()+(event.key==='PageDown'?1:-1);d=new Date(d.getFullYear(),m,1);d.setDate(Math.min(day,new Date(d.getFullYear(),d.getMonth()+1,0).getDate()));}
      else if(['ArrowRight','ArrowLeft','ArrowDown','ArrowUp','Home','End'].includes(event.key))d.setDate(d.getDate()+delta);else return;
      event.preventDefault();if(d<today)d=new Date(today);if(d>lastDate)d=new Date(lastDate);month=new Date(d.getFullYear(),d.getMonth(),1);renderCalendar(iso(d));
    });
    document.addEventListener('pointerdown',event=>{if(!event.target.closest('.date-field'))closeCalendar();combos.forEach(c=>{if(!c.input.parentElement.contains(event.target))c.close();});});
    document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!calendar.hidden)closeCalendar(true);});
    // Keep keyboard focus inside the open calendar until Escape or a date selection.
    calendar.addEventListener('keydown',event=>{if(event.key!=='Tab')return;const focusable=[...calendar.querySelectorAll('button:not(:disabled)')];const first=focusable[0],last=focusable.at(-1);if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}});
    $('flight-demo-search').addEventListener('submit',event=>{
      event.preventDefault();const a=from.selected(),b=to.selected();
      if(!a)return setError('Choose a departure airport from the list.',from.input);
      if(!b)return setError('Choose an arrival airport from the list.',to.input);
      if(a.code===b.code)return setError('Choose different departure and arrival airports.',to.input);
      if(selected<today||selected>lastDate)return setError('Choose a future departure date.',trigger);
      const query=new URLSearchParams({from:a.code,to:b.code,date:dateInput.value});window.location.href=`/flights?${query}`;
    });
    $('visa-demo-search').addEventListener('submit',event=>{
      event.preventDefault();const url=window.FlyvisDemoVisa?.href($('demo-visa-country').value);
      if(!url){const error=$('visa-search-error');error.textContent='Choose a visa destination from the list.';error.hidden=false;$('demo-visa-country').focus();return;}
      window.location.href=url;
    });
  }

  function initHeroScenes() {
    const image=document.querySelector('.hero-image'),next=$('hero-scene-next'),prev=$('hero-scene-prev');if(!image||!next||!prev)return;
    const caption=document.querySelector('.photo-caption strong'),link=document.querySelector('.photo-arrow');let index=0,request=0;
    async function show(delta){
      const set=homeSet();index=(index+delta+set.length)%set.length;const d=set[index],token=++request;image.getAnimations?.().forEach(a=>a.cancel());
      const src=photoSrc(d.hero),preload=new Image();preload.src=src;
      try{await preload.decode();}catch(_){return;}if(token!==request)return;
      if(!motion.matches&&image.animate){try{await image.animate([{opacity:1},{opacity:0}],{duration:180,fill:'forwards',easing:'ease-out'}).finished;}catch(_){}}if(token!==request)return;
      image.getAnimations?.().forEach(a=>a.cancel());image.src=src;image.alt=d.id==='bali'?'Diamond Beach’s cliffs and turquoise water in Nusa Penida':d.alt;
      caption.textContent=d.id==='bali'?'Nusa Penida, Bali':`${d.name}${d.country===d.name?'':', '+d.country}`;
      link.href=`/destination?place=${encodeURIComponent(d.id)}`;link.setAttribute('aria-label',`Explore ${d.name}`);$('hero-scene-count').textContent=`${String(index+1).padStart(2,'0')} / ${String(set.length).padStart(2,'0')}`;
      if(!motion.matches&&image.animate)image.animate([{opacity:0},{opacity:1}],{duration:650,easing:'cubic-bezier(.2,.7,.2,1)'});
    }
    next.addEventListener('click',()=>show(1));prev.addEventListener('click',()=>show(-1));
  }
  function initOutlook() { window.FlyvisDemoOutlook?.init(); }
  function initCredits() {
    const dialog=$('credits-dialog');if(!dialog)return;
    $('photo-credits').innerHTML=data.photos.map(([title,url])=>`<li><a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(title)} — Unsplash</a></li>`).join('');
    document.querySelectorAll('[data-credits]').forEach(button=>button.addEventListener('click',()=>dialog.showModal()));
    document.querySelector('[data-close-credits]')?.addEventListener('click',()=>dialog.close());
    dialog.addEventListener('click',event=>{if(event.target===dialog){const r=dialog.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)dialog.close();}});
  }
  function initGuide() {
    const container=$('destination-guide');if(!container)return;
    const id=new URLSearchParams(window.location.search).get('place');const d=data.destinations.find(d=>d.id===id);
    if(!d){document.title='Destination not found — Flyvo demo';container.innerHTML='<section class="guide-empty shell"><h1>A little off the map.</h1><p>This destination isn’t in our collection yet. Explore the places in the Flyvo edit.</p><a class="button" href="/#destinations">Back to destinations →</a></section>';return;}
    document.title=`${d.name===d.country?d.name:`${d.name}, ${d.country}`} — The Flyvo Edit`;
    const visa=window.FlyvisDemoVisa?.href(d.visa)||`/visa?${new URLSearchParams({country:d.visa})}`;
    const flight=origin=>`/flights?${new URLSearchParams({from:origin,to:d.airport,date:iso(defaultDate)})}`;
    container.innerHTML=`<section class="guide-intro shell"><div class="guide-copy"><a href="/explore" class="guide-breadcrumb">${icon('arrow')}Back to all places</a><p class="eyebrow enter">${esc(d.tag)}</p><h1 class="enter" style="--delay:.08s">${esc(d.headline)}</h1><p class="enter" style="--delay:.16s">${esc(d.intro)}</p><span class="guide-country">${icon('location')}${esc(d.name)}${d.name===d.country?'':' / '+esc(d.country)}</span></div><div class="guide-photo enter-image"><img src="${esc(photoSrc(d.hero))}" alt="${esc(d.id==='bali'?'Diamond Beach’s cliffs and turquoise water in Nusa Penida':d.alt)}" width="1200" height="1300" fetchpriority="high"><span>${esc(d.name.toUpperCase())}</span></div></section><section class="guide-planner shell reveal" aria-label="Plan a trip to ${esc(d.name)}"><div><p class="eyebrow">TURN THE IDEA INTO A PLAN</p><h2>Next stop, ${esc(d.name)}.</h2><p>Fly into ${esc(d.airportLabel)}. Explore fares and visa options on Flyvo.</p></div><div><a class="button" href="${esc(flight('DEL'))}" id="guide-flight-link">Find flights ${icon('arrow')}</a><a class="button button-outline" href="${esc(visa)}">Explore visas ${icon('passport')}</a></div></section><section class="guide-section shell"><div class="reveal"><p class="eyebrow">A FEW WAYS IN</p><h2>Come for the view.<br>Stay for the details.</h2></div><div class="guide-highlights">${d.highlights.map(([title,text],i)=>`<article class="reveal"><span>0${i+1}</span><div><h3>${esc(title)}</h3><p>${esc(text)}</p></div></article>`).join('')}</div></section><aside class="guide-notes shell reveal"><h2>A little before-you-go perspective.</h2><p>${esc(d.note)}</p><a href="${esc(d.source)}" target="_blank" rel="noopener noreferrer">${esc(d.sourceLabel)} ${icon('diagonal')}</a></aside><section class="more-places shell"><div class="section-heading reveal"><div><p class="eyebrow">KEEP THE POSSIBILITIES OPEN</p><h2>Or perhaps somewhere else?</h2></div><a class="text-link" href="/explore">See all places ${icon('arrow')}</a></div><div class="destination-grid">${[...data.destinations.filter(p=>p.id!==d.id&&p.category===d.category),...data.destinations.filter(p=>p.id!==d.id&&p.category!==d.category)].slice(0,3).map(destinationCard).join('')}</div></section>`;
  }
  initGuide();initNavigation();initSearch();initDestinations();initHeroScenes();initOutlook();initCredits();revealElements();
  window.FlyvisHomeDemo = {dateISO:iso,destinationCard};
})();
