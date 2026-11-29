/* Country-based detail links use the existing /visa contract. */
(function(){
  'use strict';
  const normal=v=>String(v||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
  // Countries from the same live visa list as the Visas page (data.js) when it's on the page.
  const seedsNow=()=>typeof getVisas==='function'&&getVisas().length?getVisas():(typeof FRESH_ALL_COUNTRIES_DATA!=='undefined'?FRESH_ALL_COUNTRIES_DATA:[]);
  let seeds=seedsNow();
  let countries=[...new Map(seeds.filter(v=>v.active!==false&&v.country).map(v=>[v.country,{country:v.country,code:v.countryCode||'',id:v.id}])).values()].sort((a,b)=>a.country.localeCompare(b.country));
  const refresh=()=>{seeds=seedsNow();countries=[...new Map(seeds.filter(v=>v.active!==false&&v.country).map(v=>[v.country,{country:v.country,code:v.countryCode||'',id:v.id}])).values()].sort((a,b)=>a.country.localeCompare(b.country));};
  window.addEventListener('visasUpdated',refresh);document.readyState==='loading'?document.addEventListener('DOMContentLoaded',refresh,{once:true}):refresh();
  const aliases={dubai:'United Arab Emirates',uae:'United Arab Emirates',bali:'Indonesia',kyoto:'Japan',tokyo:'Japan',uk:'United Kingdom',britain:'United Kingdom'};
  function resolve(value){const key=normal(aliases[normal(value)]||value);return countries.find(c=>normal(c.country)===key||normal(c.code)===key)||null;}
  function href(value){const c=resolve(value);return c?'/visa?'+new URLSearchParams({country:c.country}):null;}
  function init(){
    const input=document.getElementById('demo-visa-country'),list=document.getElementById('demo-visa-options'),error=document.getElementById('visa-search-error');if(!input||!list)return;
    let results=[],index=-1;
    const esc=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    function close(){list.hidden=true;input.setAttribute('aria-expanded','false');input.removeAttribute('aria-activedescendant');index=-1;}
    function choose(c){input.value=c.country;input.dataset.country=c.country;close();if(error)error.hidden=true;}
    function open(query=''){
      const q=normal(query),popular=['Japan','United Arab Emirates','Singapore','Indonesia','Thailand','United Kingdom'];
      results=(q?countries.filter(c=>normal(c.country+' '+c.code).includes(q)||normal(aliases[q]||'')===normal(c.country)):popular.map(resolve).filter(Boolean)).slice(0,15);index=-1;
      list.innerHTML=results.length?results.map((c,i)=>`<div id="visa-option-${i}" role="option" aria-selected="false" data-country-index="${i}"><span><strong>${esc(c.country)}</strong><small>Visa requirements &amp; application</small></span><b>${esc(c.code)}</b></div>`).join(''):'<p>No matching destination. <a href="/visas">See all visa destinations →</a></p>';
      list.hidden=false;input.setAttribute('aria-expanded','true');input.removeAttribute('aria-activedescendant');
    }
    input.addEventListener('focus',()=>open());input.addEventListener('input',()=>{input.dataset.country='';if(error)error.hidden=true;open(input.value);});
    input.addEventListener('keydown',e=>{
      if(['ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();if(list.hidden)open(input.value);if(!results.length)return;index=(index+(e.key==='ArrowDown'?1:-1)+results.length)%results.length;list.querySelectorAll('[role=option]').forEach((el,i)=>el.setAttribute('aria-selected',String(i===index)));const active=list.querySelector(`[data-country-index="${index}"]`);input.setAttribute('aria-activedescendant',active.id);active.scrollIntoView({block:'nearest'});}
      if(e.key==='Enter'&&!list.hidden&&index>=0){e.preventDefault();choose(results[index]);}
      if(e.key==='Escape'||e.key==='Tab')close();
    });
    list.addEventListener('pointerdown',e=>{const option=e.target.closest('[data-country-index]');if(option){e.preventDefault();choose(results[Number(option.dataset.countryIndex)]);}});
    input.addEventListener('blur',()=>window.setTimeout(()=>{if(!input.parentElement.contains(document.activeElement))close();},0));
    document.addEventListener('pointerdown',e=>{if(!input.parentElement.contains(e.target))close();});
  }
  window.FlyvisDemoVisa={resolve,href,countries,init};init();
})();
