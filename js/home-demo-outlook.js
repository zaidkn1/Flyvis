/* An explicitly illustrative, interactive outlook; never a live pricing claim. */
(function(){
  'use strict';
  const routes={dubai:{from:'DEL',to:'DXB',name:'New Delhi → Dubai',fare:18400},singapore:{from:'BOM',to:'SIN',name:'Mumbai → Singapore',fare:21200},bali:{from:'BLR',to:'DPS',name:'Bengaluru → Bali',fare:27800}};
  const format=n=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:0}).format(Math.round(n));
  function makeModel(routeId,days,scenario){
    const route=routes[routeId]||routes.dubai,d=Math.max(7,Math.min(90,Number(days)||30)),t=(d-7)/83;
    const mode=['rise','ease','uncertain'].includes(scenario)?scenario:'uncertain';
    const change=mode==='rise'?.04+.14*(1-t):mode==='ease'?-.03-.08*t:.005;
    const past=[1.17,1.12,1.105,1.16,1.08,1.02,1.04,1.01,1].map((factor,i)=>({x:44+310*i/8,value:route.fare*factor,label:i===8?'Today · example fare':`${Math.round(14*(8-i)/8)} days ago · sample fare`}));
    const future=Array.from({length:6},(_,i)=>{const progress=i/5;return{x:354+220*progress,value:route.fare*(1+change*progress+(mode==='uncertain'?Math.sin(i*2.1)*.022:0)),label:i===0?'Today · example fare':`In ${Math.round(7*progress)} days · sample outlook`};});
    const spread=.025+t*.055,upper=future.map((p,i)=>({...p,value:p.value*(1+spread*i/5)})),lower=future.map((p,i)=>({...p,value:p.value*(1-spread*i/5)}));
    const values=[...past,...upper,...lower].map(p=>p.value),min=Math.floor(Math.min(...values)*.94/1000)*1000,max=Math.ceil(Math.max(...values)*1.04/1000)*1000;
    const project=p=>({...p,y:198-(p.value-min)/(max-min)*168});
    return{route,days:d,scenario:mode,min,max,past:past.map(project),future:future.map(project),upper:upper.map(project),lower:lower.map(project),points:[...past,...future.slice(1)].map(project)};
  }
  function curve(points){return points.map((p,i)=>{if(!i)return`M${p.x.toFixed(2)} ${p.y.toFixed(2)}`;const a=points[i-1],mid=(a.x+p.x)/2;return`C${mid.toFixed(2)} ${a.y.toFixed(2)} ${mid.toFixed(2)} ${p.y.toFixed(2)} ${p.x.toFixed(2)} ${p.y.toFixed(2)}`;}).join('');}
  function init(){
    const panel=document.querySelector('.outlook-panel');if(!panel)return;
    const $=id=>document.getElementById(id),svg=$('fare-demo-chart'),range=$('outlook-days'),tooltip=$('demo-chart-tooltip');
    const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');let routeId='dubai',scenario='rise',model,index=8,timer;
    const ns='http://www.w3.org/2000/svg';const line=document.createElementNS(ns,'line'),dot=document.createElementNS(ns,'circle');
    line.setAttribute('id','demo-chart-crosshair');line.setAttribute('class','demo-chart-crosshair');line.setAttribute('y1','24');line.setAttribute('y2','198');line.style.display='none';dot.setAttribute('r','4');dot.setAttribute('class','demo-chart-hover-dot');dot.style.display='none';svg.append(line,dot);
    function showPoint(i){
      index=Math.max(0,Math.min(model.points.length-1,i));const p=model.points[index];line.setAttribute('x1',p.x);line.setAttribute('x2',p.x);line.style.display='';dot.setAttribute('cx',p.x);dot.setAttribute('cy',p.y);dot.style.display='';
      tooltip.replaceChildren();const label=document.createElement('span'),price=document.createElement('strong');label.textContent=p.label;price.textContent=format(p.value);tooltip.append(label,price);tooltip.hidden=false;tooltip.style.left=`${Math.max(4,Math.min(72,p.x/600*100-9))}%`;
      svg.setAttribute('aria-label',`${model.route.name}. ${p.label}, ${format(p.value)}. Illustrative data.`);
    }
    function hidePoint(){line.style.display='none';dot.style.display='none';tooltip.hidden=true;}
    function render(animate=true){
      model=makeModel(routeId,range.value,scenario);const current=model.past.at(-1);
      $('history-fill').setAttribute('d',curve(model.past)+`L354 198L44 198Z`);panel.querySelector('.history-line').setAttribute('d',curve(model.past));$('forecast-line').setAttribute('d',curve(model.future));$('forecast-range').setAttribute('d',curve(model.upper)+curve([...model.lower].reverse()).replace(/^M/,'L')+'Z');
      panel.querySelectorAll('.current-halo,.current-dot').forEach(el=>el.setAttribute('cy',current.y));
      panel.querySelectorAll('.chart-grid text').forEach((el,i)=>el.textContent='₹'+((model.max-(model.max-model.min)*i/3)/1000).toFixed(1).replace(/\.0$/,'')+'k');
      panel.querySelector('.outlook-panel-head h3').textContent=model.route.name;$('example-fare').textContent=format(model.route.fare);$('outlook-days-label').textContent=model.days+' days away';
      const copy=scenario==='rise'?['A reason to book','Fares may rise from here','In this example, an upward outlook gives you a reason to consider booking sooner.']:scenario==='ease'?['A reason to watch','There may be room to fall','In this example, a downward outlook may be worth watching if your dates and plans allow it.']:['A less certain outlook','The signal is mixed','A wider range means less certainty. The current fare and your flexibility matter more than expecting a drop.'];
      $('outlook-signal').textContent=copy[0];$('outlook-short').textContent=copy[1];$('outlook-explanation').textContent=copy[2];
      const date=new Date();date.setDate(date.getDate()+model.days);const iso=`${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
      $('outlook-route-search').href='/flights?'+new URLSearchParams({from:model.route.from,to:model.route.to,date:iso});$('outlook-window-caption').textContent=`${model.route.from} → ${model.route.to} · departing in ${model.days} days`;
      document.querySelectorAll('[data-scenario]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.scenario===scenario)));document.querySelectorAll('[data-outlook-route]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.outlookRoute===routeId)));
      $('fare-chart-description').textContent=`Illustrative fares for ${model.route.name}, with departure ${model.days} days away. This is sample data, not a live quote.`;
      hidePoint();if(animate&&!reduced.matches){panel.classList.remove('chart-changing');void panel.offsetWidth;panel.classList.add('chart-changing');window.clearTimeout(timer);timer=window.setTimeout(()=>panel.classList.remove('chart-changing'),600);}
    }
    document.querySelectorAll('[data-outlook-route]').forEach(b=>b.addEventListener('click',()=>{routeId=b.dataset.outlookRoute;render();}));
    document.querySelectorAll('[data-scenario]').forEach(b=>b.addEventListener('click',()=>{scenario=b.dataset.scenario;render();}));
    range.addEventListener('input',()=>render(false));
    svg.addEventListener('pointermove',e=>{const r=svg.getBoundingClientRect(),x=(e.clientX-r.left)/r.width*600;const nearest=model.points.reduce((best,p,i)=>Math.abs(p.x-x)<Math.abs(model.points[best].x-x)?i:best,0);showPoint(nearest);});
    svg.addEventListener('pointerleave',hidePoint);svg.addEventListener('focus',()=>showPoint(index));svg.addEventListener('blur',hidePoint);
    svg.addEventListener('keydown',e=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;e.preventDefault();showPoint(e.key==='Home'?0:e.key==='End'?model.points.length-1:index+(e.key==='ArrowRight'?1:-1));});
    render(false);
  }
  window.FlyvisDemoOutlook={init,makeModel,curve};
})();
