/* Traveler details: passport autofill, a Flyvo date picker, inline errors in our own cards,
   and a final "check everything" sheet before payment. Nothing here talks to a server. */
(() => {
  'use strict';
  const el=id=>document.getElementById(id),state=()=>FlyvisOtaState;
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const fields=['firstName','lastName','dob','gender','nationality','passportNumber','passportExpiry'];
  const ids={title:'title',firstName:'fname',lastName:'lname',dob:'dob',gender:'gender',nationality:'nat',passportNumber:'passport',passportExpiry:'expiry'};
  const LABEL={title:'Title',firstName:'First & middle name',lastName:'Last name',dob:'Date of birth',gender:'Gender',nationality:'Nationality',passportNumber:'Passport number',passportExpiry:'Expiry date'};
  const MONTHS=['January','February','March','April','May','June','July','August','September','October','November','December'];
  const jobs=new WeakMap();let queue=Promise.resolve(),reviewed=false;

  /* ---------- Small date helpers (all dates are ISO yyyy-mm-dd strings) ---------- */
  const pad=n=>String(n).padStart(2,'0');
  const iso=(y,m,d)=>`${y}-${pad(m)}-${pad(d)}`;
  const today=()=>{const t=new Date();return iso(t.getFullYear(),t.getMonth()+1,t.getDate());};
  const validIso=v=>/^\d{4}-\d{2}-\d{2}$/.test(v||'')&&(()=>{const [y,m,d]=v.split('-').map(Number),t=new Date(Date.UTC(y,m-1,d));return t.getUTCFullYear()===y&&t.getUTCMonth()===m-1&&t.getUTCDate()===d;})();
  const toText=v=>validIso(v)?`${v.slice(8,10)} / ${v.slice(5,7)} / ${v.slice(0,4)}`:'';
  const pretty=v=>validIso(v)?`${Number(v.slice(8,10))} ${MONTHS[Number(v.slice(5,7))-1].slice(0,3)} ${v.slice(0,4)}`:'—';
  const addYears=(v,n)=>`${Number(v.slice(0,4))+n}${v.slice(4)}`;
  const addMonths=(v,n)=>{const [y,m,d]=v.split('-').map(Number),t=new Date(Date.UTC(y,m-1+n,d));return t.toISOString().slice(0,10);};
  const limits=kind=>kind==='birth'?{min:'1900-01-01',max:today()}:{min:today(),max:addYears(today(),20)};

  /* Passports carry an ICAO three-letter code; people expect the word. */
  const DEMONYM={IND:'Indian',USA:'American',GBR:'British',ARE:'Emirati',AUS:'Australian',CAN:'Canadian',NZL:'New Zealander',SGP:'Singaporean',MYS:'Malaysian',THA:'Thai',IDN:'Indonesian',PHL:'Filipino',VNM:'Vietnamese',JPN:'Japanese',KOR:'South Korean',CHN:'Chinese',HKG:'Hong Konger',LKA:'Sri Lankan',NPL:'Nepali',BGD:'Bangladeshi',PAK:'Pakistani',BTN:'Bhutanese',MDV:'Maldivian',SAU:'Saudi',QAT:'Qatari',OMN:'Omani',KWT:'Kuwaiti',BHR:'Bahraini',DEU:'German',D:'German',FRA:'French',ITA:'Italian',ESP:'Spanish',NLD:'Dutch',IRL:'Irish',CHE:'Swiss',SWE:'Swedish',NOR:'Norwegian',DNK:'Danish',PRT:'Portuguese',RUS:'Russian',TUR:'Turkish',ZAF:'South African',KEN:'Kenyan',EGY:'Egyptian',BRA:'Brazilian',MEX:'Mexican'};
  const nationality=code=>DEMONYM[String(code||'').replace(/</g,'')]||code;

  /* ---------- Rendering ---------- */
  const calSvg='<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/><rect class="fvd-dot" x="13.6" y="13.4" width="3.4" height="3.4" rx=".8"/></svg>';
  function field(index,key,required=false) {
    const pax=state().modalTravelers[index],id=`pax-input-${ids[key]}-${index}`,label=LABEL[key];
    const ocr=(pax.ocrFilled||[]).includes(key),tag=ocr&&key!=='title'?'<em class="tf-ocr">from passport</em>':'',star=required?' <span aria-hidden="true">*</span>':'';
    if(key==='dob'||key==='passportExpiry') {
      const kind=key==='dob'?'birth':'expiry';
      return `<div class="traveler-field fvd${ocr?' is-ocr':''}" data-kind="${kind}" data-index="${index}" data-key="${key}"><label for="${id}-text">${label}${star}${tag}</label><div class="fvd-wrap"><input type="text" id="${id}-text" class="fvd-text" inputmode="numeric" autocomplete="off" placeholder="DD / MM / YYYY" value="${esc(toText(pax[key]))}" aria-describedby="${id}-err"><button type="button" class="fvd-btn" aria-label="Pick ${label.toLowerCase()} from a calendar" aria-haspopup="dialog" aria-expanded="false">${calSvg}</button></div><input type="hidden" id="${id}" value="${esc(pax[key]||'')}"></div>`;
    }
    const handler=key==='gender'||key==='title'?'onchange':'oninput';
    const attrs=`id="${id}" ${handler}="syncModalPaxField(${index}, '${key}', this.value)" aria-describedby="${id}-err"`;
    let control;
    if(key==='title'||key==='gender') {
      const options=key==='title'?['Mr','Ms','Mrs','Dr','Mstr']:['Male','Female','Other'],val=pax[key]||'';
      const native=`<select ${attrs} class="fvs-native" tabindex="-1" aria-hidden="true">${key==='gender'?'<option value="">Select</option>':''}${options.map(value=>`<option value="${value}" ${val===value?'selected':''}>${value}</option>`).join('')}</select>`;
      return `<div class="traveler-field fvs${ocr?' is-ocr':''}" data-key="${key}" data-index="${index}"><label for="${id}-btn">${label}${star}${tag}</label><div class="fvs-wrap">${native}<button type="button" id="${id}-btn" class="fvs-btn${val?'':' is-empty'}" aria-haspopup="listbox" aria-expanded="false" aria-describedby="${id}-err"><span class="fvs-val">${esc(val||'Select')}</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 10 5 5 5-5"/></svg></button></div></div>`;
    } else control=`<input type="text" ${attrs} value="${esc(pax[key])}" ${key==='passportNumber'?'autocomplete="off" spellcheck="false" maxlength="12"':key==='firstName'?'autocomplete="given-name"':key==='lastName'?'autocomplete="family-name"':key==='nationality'?'autocomplete="off"':''}>`;
    return `<div class="traveler-field${ocr?' is-ocr':''}"><label for="${id}">${label}${star}${tag}</label>${control}</div>`;
  }

  /* ---------- Flyvo dropdown for Title and Gender (the native select stays hidden as the value store) ---------- */
  let menu=null;
  const HINT={Mr:'Adult male',Ms:'Adult female',Mrs:'Married female',Dr:'Doctor',Mstr:'Boy under 12',Male:'',Female:'',Other:'Shown as X on some passports'};
  function closeMenu(focusBtn){if(!menu)return;const m=menu;menu=null;m.btn.setAttribute('aria-expanded','false');m.field.classList.remove('is-open');m.pop.remove();if(focusBtn)m.btn.focus();}
  function openMenu(f) {
    closeMenu();closePicker();
    const sel=f.querySelector('select'),btn=f.querySelector('.fvs-btn'),opts=[...sel.options].filter(o=>o.value);
    const pop=document.createElement('div');pop.className='fvs-pop';pop.setAttribute('role','listbox');pop.setAttribute('aria-label',LABEL[f.dataset.key]);
    pop.innerHTML=opts.map(o=>`<button type="button" role="option" class="fvs-opt" data-v="${esc(o.value)}" aria-selected="${o.value===sel.value}"><span><b>${esc(o.value)}</b>${HINT[o.value]?`<small>${esc(HINT[o.value])}</small>`:''}</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg></button>`).join('');
    document.body.appendChild(pop);menu={field:f,btn,sel,pop};btn.setAttribute('aria-expanded','true');f.classList.add('is-open');
    const r=btn.getBoundingClientRect();pop.style.minWidth=`${Math.max(r.width,180)}px`;
    let left=Math.min(r.left,window.innerWidth-pop.offsetWidth-12),top=r.bottom+6;if(top+pop.offsetHeight>window.innerHeight-8&&r.top-pop.offsetHeight-6>8)top=r.top-pop.offsetHeight-6;
    pop.style.left=`${left+scrollX}px`;pop.style.top=`${top+scrollY}px`;
    requestAnimationFrame(()=>pop.classList.add('is-in'));
    (pop.querySelector('[aria-selected="true"]')||pop.querySelector('.fvs-opt'))?.focus();
  }
  function pick(value) {
    const {sel,btn,field:f}=menu;sel.value=value;btn.querySelector('.fvs-val').textContent=value;btn.classList.remove('is-empty');
    closeMenu(true);sel.dispatchEvent(new Event('change',{bubbles:true}));
    f.classList.add('is-picked');setTimeout(()=>f.classList.remove('is-picked'),400);
  }
  function setSelect(index,key,value){const s=el(`pax-input-${ids[key]}-${index}`),b=el(`pax-input-${ids[key]}-${index}-btn`);if(s)s.value=value;if(b){b.querySelector('.fvs-val').textContent=value||'Select';b.classList.toggle('is-empty',!value);}}
  document.addEventListener('click',e=>{
    const b=e.target.closest?.('.fvs-btn');
    if(b){const f=b.closest('.fvs');menu?.field===f?closeMenu():openMenu(f);return;}
    if(menu&&!menu.pop.contains(e.target))closeMenu();
    const o=e.target.closest?.('.fvs-opt');if(o&&menu)pick(o.dataset.v);
  });
  document.addEventListener('keydown',e=>{
    const b=e.target.closest?.('.fvs-btn');
    if(b&&!menu&&['ArrowDown','ArrowUp','Enter',' '].includes(e.key)){e.preventDefault();openMenu(b.closest('.fvs'));return;}
    if(!menu)return;
    if(e.key==='Escape'||e.key==='Tab'){if(e.key==='Escape')e.preventDefault();closeMenu(e.key==='Escape');return;}
    const items=[...menu.pop.querySelectorAll('.fvs-opt')],i=items.indexOf(document.activeElement);
    if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();items[(i+(e.key==='ArrowDown'?1:-1)+items.length)%items.length].focus();}
    else if(e.key==='Home'||e.key==='End'){e.preventDefault();items[e.key==='Home'?0:items.length-1].focus();}
    else if(/^[a-z]$/i.test(e.key)){const hit=items.find(x=>x.dataset.v.toLowerCase().startsWith(e.key.toLowerCase()));hit?.focus();}
  });
  window.addEventListener('resize',()=>closeMenu());
  function renderCards() {
    const container=el('modal-passengers-container');if(!container)return;
    closePicker();
    const flight=state().selectedFlightForBooking,route=state().route,summary=el('flight-tracking-review');
    if(flight&&route&&summary) {
      const date=route.departureDate?new Date(route.departureDate+'T12:00:00').toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'}):'';
      summary.textContent=[flight.name,flight.flightNum||flight.flightNumber||'',`${route.origCode} → ${route.destCode}`,date].filter(Boolean).join(' · ');
    }
    const passengers=state().modalTravelers||[];
    container.innerHTML=passengers.map((pax,index)=>{
      const doc=pax.docAttachment,inputId=index===0?'direct-passport-file-input':`pax-file-input-${index}`;
      const reading=pax.ocrBusy?' is-reading':'',done=doc&&!pax.ocrBusy&&(pax.ocrFilled||[]).length?' is-read':'';
      return `<section class="traveler-person" id="modal-pax-card-${index}" aria-labelledby="traveler-person-title-${index}"><header class="traveler-person-header"><div><h3 id="traveler-person-title-${index}">Traveler ${index+1}${index===0?' <span>Lead traveller</span>':''}${pax.ptype==='CHILD'?' <span>Child (2–11)</span>':pax.ptype==='INFANT'?' <span>Infant (under 2)</span>':''}</h3></div>${index?`<button type="button" class="traveler-text-button" onclick="removeCoTravelerModalCard(${index})">Remove</button>`:''}</header>
<div class="traveler-passport-upload${reading}${done}" id="pax-upload-${index}" ${index===0?'data-lead="1"':''}><span class="tv-up-ico" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="5" y="2.8" width="14" height="18.4" rx="2.4"/><circle cx="12" cy="10.4" r="3.6"/><path d="M8.4 10.4h7.2M12 6.8c-1.5 2-1.5 5.2 0 7.2M12 6.8c1.5 2 1.5 5.2 0 7.2M9.4 17.4h5.2"/></svg></span><div class="tv-up-text"><strong>${pax.ocrBusy?'Reading your passport…':done?'Details filled from your passport':'Fill details from a passport'}</strong><p id="pax-read-status-${index}" class="traveler-read-status ${pax.passportReadError?'is-error':''}" role="status" aria-live="polite">${esc(pax.passportReadStatus||'Upload the photo page and we’ll fill the boxes for you. JPG, PNG, WebP or PDF · up to 10 MB.')}</p>${pax.ocrBusy?`<span class="tv-scan-bar"><i id="pax-read-bar-${index}" style="width:${pax.ocrPercent||4}%"></i></span>`:''}</div><input type="file" id="${inputId}" accept="image/jpeg,image/png,image/webp,application/pdf" hidden onchange="handleModalPaxFileUpload(this,${index})"><button type="button" class="traveler-upload-button" id="pax-upload-btn-${index}" onclick="document.getElementById('${inputId}').click()" ${pax.ocrBusy?'disabled':''}>${doc?'Replace passport':'Upload passport'} <span aria-hidden="true">↑</span></button></div>
${doc?`<div class="traveler-file-row"><span title="${esc(doc.name)}">${esc(doc.name)}${doc.size?` <small>${esc(doc.size)}</small>`:''}</span><div><button type="button" class="traveler-text-button" onclick="previewPaxPassportDoc(${index})">Preview</button><button type="button" class="traveler-text-button" onclick="removeModalPaxFile(${index})">Remove</button></div></div>`:''}
<div class="traveler-name-grid">${field(index,'title')}${field(index,'firstName',true)}${field(index,'lastName',true)}</div><div class="traveler-details-grid">${field(index,'dob',true)}${field(index,'gender',true)}${field(index,'nationality',true)}</div><div class="traveler-passport-grid">${field(index,'passportNumber',true)}${field(index,'passportExpiry',true)}</div></section>`;
    }).join('');
    wireDates(container);
  }
  function syncField(index,key,value) {
    const pax=state().modalTravelers?.[index];if(!pax||!Object.hasOwn(ids,key))return;
    pax[key]=key==='passportNumber'?value.toUpperCase().replace(/\s+/g,''):value;
    if(key==='title')pax.titleTouched=true;
    if(key==='gender'&&!pax.titleTouched&&(value==='Female'||value==='Male')){pax.title=value==='Female'?'Ms':(pax.ptype==='CHILD'||pax.ptype==='INFANT')?'Mstr':'Mr';setSelect(index,'title',pax.title);}
    if(pax.ocrFilled?.includes(key)){pax.ocrFilled=pax.ocrFilled.filter(k=>k!==key);const f=el(`pax-input-${ids[key]}-${index}`)?.closest('.traveler-field');f?.classList.remove('is-ocr');f?.querySelector('.tf-ocr')?.remove();}
    reviewed=false;clearError(el(`pax-input-${ids[key]}-${index}`));
  }

  /* ---------- Date picker ---------- */
  let picker=null;
  function setDate(wrapField,value) {
    const index=+wrapField.dataset.index,key=wrapField.dataset.key,hidden=el(`pax-input-${ids[key]}-${index}`),text=wrapField.querySelector('.fvd-text');
    if(hidden)hidden.value=value;if(text&&value)text.value=toText(value);
    syncField(index,key,value);
  }
  /* Airlines price by age on the day of the flight: infant under 2, child 2-11, adult 12 and over. */
  function ageOn(dob,day) {
    const b=String(dob||'').split('-').map(Number),d=String(day||'').split('-').map(Number);
    if(b.length<3||d.length<3||b.some(isNaN)||d.some(isNaN))return null;
    let age=d[0]-b[0];if(d[1]<b[1]||(d[1]===b[1]&&d[2]<b[2]))age-=1;
    return age;
  }
  function ageProblem(pax,dep) {
    const age=ageOn(pax.dob,dep);if(age===null||age<0)return '';
    const t=pax.ptype||'ADULT';
    if(t==='INFANT'&&age>=2)return 'An infant must be under 2 on the day of the flight. Go back and add this traveller as a child or an adult.';
    if(t==='CHILD'&&(age<2||age>11))return age<2?'A child must be at least 2 on the day of the flight. Go back and add this traveller as an infant.':'A child must be under 12 on the day of the flight. Go back and add this traveller as an adult.';
    if(t==='ADULT'&&age<12)return 'Travellers under 12 are added as a child or an infant in the search. Go back and change the travellers.';
    return '';
  }
  function dateProblem(kind,value) {
    const {min,max}=limits(kind);
    if(!validIso(value))return 'That date doesn’t exist. Use DD / MM / YYYY.';
    if(kind==='birth'&&value>max)return 'Date of birth can’t be in the future.';
    if(kind==='birth'&&value<min)return 'Check the year of birth.';
    if(kind==='expiry'&&value<today())return 'This passport has already expired.';
    if(kind==='expiry'&&value>max)return 'Check the expiry year.';
    return '';
  }
  function wireDates(root) {
    root.querySelectorAll('.fvd').forEach(f=>{
      const text=f.querySelector('.fvd-text'),btn=f.querySelector('.fvd-btn');
      text.addEventListener('input',()=>{
        const digits=text.value.replace(/\D/g,'').slice(0,8);
        text.value=digits.slice(0,2)+(digits.length>2?' / '+digits.slice(2,4):'')+(digits.length>4?' / '+digits.slice(4):'');
        if(digits.length===8){const v=iso(digits.slice(4),digits.slice(2,4),digits.slice(0,2)),p=dateProblem(f.dataset.kind,v);if(p){setDate(f,'');showFieldError(text,p);}else setDate(f,v);}
        else{const hidden=el(`pax-input-${ids[f.dataset.key]}-${f.dataset.index}`);if(hidden?.value){hidden.value='';syncField(+f.dataset.index,f.dataset.key,'');}else clearError(text);}
      });
      text.addEventListener('blur',()=>{const n=text.value.replace(/\D/g,'').length;if(n&&n<8)showFieldError(text,'Enter the full date as DD / MM / YYYY.');});
      text.addEventListener('keydown',e=>{if(e.key==='ArrowDown'&&e.altKey){e.preventDefault();openPicker(f);}});
      btn.addEventListener('click',()=>picker?.field===f?closePicker():openPicker(f));
    });
  }
  function openPicker(f) {
    closePicker();
    const kind=f.dataset.kind,hidden=el(`pax-input-${ids[f.dataset.key]}-${f.dataset.index}`),value=validIso(hidden?.value)?hidden.value:'';
    const base=value||(kind==='birth'?addYears(today(),-30):addMonths(today(),24));
    const pop=document.createElement('div');pop.className='fvd-pop';pop.setAttribute('role','dialog');pop.setAttribute('aria-label',`Choose ${LABEL[f.dataset.key].toLowerCase()}`);
    picker={field:f,pop,kind,value,y:+base.slice(0,4),m:+base.slice(5,7),view:value?'days':(kind==='birth'?'years':'days'),yearPage:Math.floor(+base.slice(0,4)/12)*12};
    document.body.appendChild(pop);f.querySelector('.fvd-btn').setAttribute('aria-expanded','true');f.classList.add('is-open');
    drawPicker();place();
    requestAnimationFrame(()=>pop.classList.add('is-in'));
    setTimeout(()=>(pop.querySelector('[aria-selected="true"]')||pop.querySelector('.fvd-cell:not([disabled])'))?.focus(),30);
  }
  function place() {
    if(!picker)return;const r=picker.field.querySelector('.fvd-wrap').getBoundingClientRect(),w=picker.pop.offsetWidth,h=picker.pop.offsetHeight;
    let left=Math.min(Math.max(12,r.left),window.innerWidth-w-12),top=r.bottom+8;
    if(top+h>window.innerHeight-8&&r.top-h-8>8)top=r.top-h-8;
    picker.pop.style.left=`${left+scrollX}px`;picker.pop.style.top=`${top+scrollY}px`;
  }
  function closePicker(restoreFocus) {
    if(!picker)return;const {pop,field:f}=picker;picker=null;
    f.classList.remove('is-open');f.querySelector('.fvd-btn')?.setAttribute('aria-expanded','false');pop.remove();
    if(restoreFocus)f.querySelector('.fvd-text')?.focus();
  }
  function drawPicker() {
    const p=picker,{min,max}=limits(p.kind),minY=+min.slice(0,4),maxY=+max.slice(0,4);
    let head='',body='',cls='';
    const nav=(dir,dis,label)=>`<button type="button" class="fvd-nav" data-nav="${dir}" aria-label="${label}" ${dis?'disabled':''}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${dir<0?'m14.5 6-6 6 6 6':'m9.5 6 6 6-6 6'}"/></svg></button>`;
    if(p.view==='years') {
      const start=p.yearPage;cls='is-grid';
      head=`${nav(-1,start<=minY,'Earlier years')}<span class="fvd-title">${start} – ${start+11}</span>${nav(1,start+11>=maxY,'Later years')}`;
      body=Array.from({length:12},(_,i)=>start+i).map(y=>`<button type="button" class="fvd-cell" data-year="${y}" ${y<minY||y>maxY?'disabled':''} aria-selected="${p.value&&+p.value.slice(0,4)===y}">${y}</button>`).join('');
    } else if(p.view==='months') {
      cls='is-grid';
      head=`${nav(-1,p.y<=minY,'Previous year')}<button type="button" class="fvd-title is-btn" data-to="years">${p.y}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 10 5 5 5-5"/></svg></button>${nav(1,p.y>=maxY,'Next year')}`;
      body=MONTHS.map((n,i)=>{const lo=iso(p.y,i+1,1)>max,hi=iso(p.y,i+1,new Date(p.y,i+1,0).getDate())<min;return `<button type="button" class="fvd-cell" data-month="${i+1}" ${lo||hi?'disabled':''} aria-selected="${p.value&&p.value.slice(0,7)===iso(p.y,i+1,1).slice(0,7)}">${n.slice(0,3)}</button>`;}).join('');
    } else {
      const first=new Date(p.y,p.m-1,1),lead=(first.getDay()+6)%7,days=new Date(p.y,p.m,0).getDate(),t=today();
      head=`${nav(-1,iso(p.y,p.m,1)<=min,'Previous month')}<button type="button" class="fvd-title is-btn" data-to="months">${MONTHS[p.m-1]} ${p.y}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 10 5 5 5-5"/></svg></button>${nav(1,iso(p.y,p.m,days)>=max,'Next month')}`;
      body=['Mo','Tu','We','Th','Fr','Sa','Su'].map(d=>`<span class="fvd-wd">${d}</span>`).join('')+'<span></span>'.repeat(lead)+Array.from({length:days},(_,i)=>{const v=iso(p.y,p.m,i+1);return `<button type="button" class="fvd-cell${v===t?' is-today':''}" data-day="${v}" ${v<min||v>max?'disabled':''} aria-selected="${v===p.value}" aria-label="${pretty(v)}">${i+1}</button>`;}).join('');
    }
    const hint=p.kind==='birth'?'Tip: you can also type it, e.g. 15 03 1990':'As printed on the passport photo page';
    p.pop.innerHTML=`<div class="fvd-head">${head}</div><div class="fvd-body ${cls} v-${p.view}">${body}</div><p class="fvd-hint">${hint}</p>`;
  }
  document.addEventListener('click',e=>{
    if(!picker)return;const p=picker;
    if(!p.pop.contains(e.target)){if(!p.field.contains(e.target))closePicker();return;}
    const b=e.target.closest('button');if(!b||b.disabled)return;
    if(b.dataset.nav){const d=+b.dataset.nav;if(p.view==='years')p.yearPage+=12*d;else if(p.view==='months')p.y+=d;else{p.m+=d;if(p.m<1){p.m=12;p.y--;}if(p.m>12){p.m=1;p.y++;}}}
    else if(b.dataset.to){p.view=b.dataset.to;if(p.view==='years')p.yearPage=Math.floor(p.y/12)*12;}
    else if(b.dataset.year){p.y=+b.dataset.year;p.view='months';}
    else if(b.dataset.month){p.m=+b.dataset.month;p.view='days';}
    else if(b.dataset.day){setDate(p.field,b.dataset.day);closePicker(true);return;}
    drawPicker();place();(p.pop.querySelector('[aria-selected="true"]')||p.pop.querySelector('.fvd-cell:not([disabled])'))?.focus();
  });
  document.addEventListener('keydown',e=>{
    if(!picker)return;
    if(e.key==='Escape'){e.preventDefault();closePicker(true);return;}
    const cell=e.target.closest?.('.fvd-cell');if(!cell||!picker.pop.contains(cell))return;
    const step={ArrowLeft:-1,ArrowRight:1,ArrowUp:picker.view==='days'?-7:-3,ArrowDown:picker.view==='days'?7:3}[e.key];if(!step)return;
    e.preventDefault();const cells=[...picker.pop.querySelectorAll('.fvd-cell:not([disabled])')],i=cells.indexOf(cell);cells[Math.max(0,Math.min(cells.length-1,i+step))]?.focus();
  });
  window.addEventListener('resize',()=>place());window.addEventListener('scroll',()=>place(),{passive:true});

  /* ---------- Errors, shown in our own cards ---------- */
  function fieldBox(node){return node?.closest?.('.traveler-field,.traveler-passport-upload,.traveler-save-vault');}
  function showFieldError(node,message) {
    const box=fieldBox(node);if(!box)return;
    box.classList.add('has-error');box.querySelectorAll('input:not([type=hidden]),select,.fvs-btn').forEach(i=>i.setAttribute('aria-invalid','true'));
    let p=box.querySelector(':scope > .tf-err');
    if(!p){p=document.createElement('p');p.className='tf-err';const input=box.querySelector('input:not([type=hidden]),select');if(input)p.id=(input.getAttribute('aria-describedby')||`${input.id}-err`);box.appendChild(p);}
    p.innerHTML=`<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="7"/><path d="M8 4.4v4.4M8 11.2v.2"/></svg><span>${esc(message)}</span>`;
  }
  function clearError(node) {
    const box=fieldBox(node);if(!box||!box.classList.contains('has-error'))return;
    box.classList.remove('has-error');box.querySelector(':scope > .tf-err')?.remove();box.querySelectorAll('[aria-invalid]').forEach(i=>i.removeAttribute('aria-invalid'));
    const key=box.dataset.errKey;if(key){el('traveler-errors')?.querySelector(`[data-err="${CSS.escape(key)}"]`)?.remove();}
    const card=el('traveler-errors');if(card&&!card.querySelector('li')){card.classList.remove('is-shown');setTimeout(()=>{if(!card.querySelector('li'))card.hidden=true;},250);}
  }
  function errorCard() {
    let card=el('traveler-errors');
    if(!card){card=document.createElement('div');card.id='traveler-errors';card.className='tv-alert';card.setAttribute('role','alert');card.tabIndex=-1;card.hidden=true;
      const anchor=el('modal-passengers-container')?.closest('section');anchor?.parentNode.insertBefore(card,anchor);
      card.addEventListener('click',e=>{const b=e.target.closest('[data-goto]');if(!b)return;const t=el(b.dataset.goto);t?.scrollIntoView({behavior:'smooth',block:'center'});setTimeout(()=>t?.focus({preventScroll:true}),350);});}
    return card;
  }
  function showErrors(list,quiet) {
    document.querySelectorAll('#smart-pane-4 .has-error').forEach(b=>{b.classList.remove('has-error');b.querySelector(':scope > .tf-err')?.remove();});
    const card=errorCard();
    list.forEach((e,i)=>{const node=el(e.id);showFieldError(node,e.msg);const box=fieldBox(node);if(box)box.dataset.errKey=`e${i}`;});
    const many=list.length>1;
    card.innerHTML=`<span class="tv-alert-ico" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 3.5 2.8 19.5h18.4z"/><path d="M12 10v4.2M12 17v.2"/></svg></span><div><strong>${many?`${list.length} details need a look before you continue`:'One detail needs a look before you continue'}</strong><ul>${list.map((e,i)=>`<li data-err="e${i}"><button type="button" data-goto="${esc(e.focus||e.id)}"><b>${esc(e.where)}</b> · ${esc(e.msg)}</button></li>`).join('')}</ul></div>`;
    card.hidden=false;requestAnimationFrame(()=>card.classList.add('is-shown'));
    if(!quiet){card.scrollIntoView({behavior:'smooth',block:'center'});setTimeout(()=>card.focus({preventScroll:true}),400);}
  }
  // After the passport fills boxes (or the form re-renders), keep the summary honest.
  function refreshErrors() {
    const card=el('traveler-errors');if(!card||card.hidden)return;
    if(typeof syncDomToModalTravelers==='function')syncDomToModalTravelers();
    const list=collect();if(!list.length){card.classList.remove('is-shown');card.hidden=true;return;}
    showErrors(list,true);
  }

  /* ---------- Passport reading ---------- */
  function status(pax,message,error=false) {
    pax.passportReadStatus=message;pax.passportReadError=error;
    const index=state().modalTravelers?.indexOf(pax),node=el(`pax-read-status-${index}`);
    if(node){node.textContent=message;node.className=`traveler-read-status ${error?'is-error':''}`;}
    const m=/(\d+)%/.exec(message);if(m){pax.ocrPercent=Math.max(4,+m[1]);const bar=el(`pax-read-bar-${index}`);if(bar)bar.style.width=`${pax.ocrPercent}%`;}
  }
  function cancel(pax) {
    const job=jobs.get(pax);if(job){job.canceled=true;job.rejectCancel?.(Error('Canceled'));if(job.worker){job.worker.terminate().catch(()=>{});job.worker=null;}jobs.delete(pax);}
    pax.ocrBusy=false;
  }
  function current(pax,job) {return jobs.get(pax)===job&&!job.canceled&&state().modalTravelers?.includes(pax);}
  async function validateFile(file) {
    if(!file||file.size===0)throw Error('That file is empty. Choose the passport photo page.');
    if(file.size>10*1024*1024)throw Error('That file is over 10 MB. Try a smaller photo or PDF.');
    const bytes=new Uint8Array(await file.slice(0,12).arrayBuffer());
    const text=String.fromCharCode(...bytes);
    if(bytes[0]===0xff&&bytes[1]===0xd8)return 'image/jpeg';
    if(bytes[0]===0x89&&text.slice(1,4)==='PNG')return 'image/png';
    if(text.startsWith('%PDF-'))return 'application/pdf';
    if(text.startsWith('RIFF')&&text.slice(8,12)==='WEBP')return 'image/webp';
    throw Error('Use a JPG, PNG, WebP image or a PDF of the passport photo page.');
  }
  function fileData(file) {return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(Error('The file could not be opened.'));reader.readAsDataURL(file);});}
  function applyFields(pax,extracted,snapshot) {
    const applied=[],data={...extracted};
    if(data.nationality)data.nationality=nationality(data.nationality);
    for(const key of fields)if(data[key]&&(pax[key]===snapshot[key]||!pax[key])){pax[key]=data[key];applied.push(key);}
    if(applied.includes('gender')&&!pax.titleTouched&&(pax.gender==='Female'||pax.gender==='Male')){pax.title=pax.gender==='Female'?'Ms':(pax.ptype==='CHILD'||pax.ptype==='INFANT')?'Mstr':'Mr';applied.push('title');}
    return applied;
  }
  async function upload(input,index) {
    const file=input?.files?.[0],pax=state().modalTravelers?.[index];if(!file||!pax)return;
    if(typeof syncDomToModalTravelers==='function')syncDomToModalTravelers();
    cancel(pax);const job={canceled:false,worker:null,snapshot:Object.fromEntries(fields.map(key=>[key,pax[key]]))};jobs.set(pax,job);reviewed=false;
    try {
      const type=await validateFile(file),scanFile=file.type===type?file:new File([file],file.name,{type}),dataUrl=await fileData(scanFile);if(!current(pax,job))return;
      const size=typeof formatBytes==='function'?formatBytes(file.size):`${Math.ceil(file.size/1024)} KB`;
      pax.docAttachment={name:file.name,size,fileType:type,dataUrl,isVault:false};pax.ocrFilled=[];pax.ocrBusy=true;pax.ocrPercent=4;
      if(index===0)state().uploadedPassportFile={fileName:file.name,fileSize:size,fileType:type,dataUrl};
      if(location.protocol==='file:'){pax.ocrBusy=false;status(pax,'Passport attached. Reading needs the site to be opened from a web address, not as a file. Run python3 server.py, open http://localhost:8000, and upload again.',true);renderCards();return;}
      status(pax,'Getting the reader ready…');renderCards();
      const task=async()=>{
        if(!current(pax,job))return;
        status(pax,'Reading the details on the photo page…');let timeout;
        try {
          const result=await Promise.race([
            window.FlyvisPassportReader.read(scanFile,job,percent=>{if(current(pax,job))status(pax,`Reading the details on the photo page… ${percent}%`);}),
            new Promise((_,reject)=>{timeout=setTimeout(()=>{job.timedOut=true;if(job.worker){job.worker.terminate().catch(()=>{});job.worker=null;}reject(Error('Timed out'));},120000);}),
            new Promise((_,reject)=>{job.rejectCancel=reject;})
          ]);
          if(!current(pax,job))return;
          const applied=applyFields(pax,result.fields||{},job.snapshot);pax.ocrBusy=false;pax.ocrFilled=applied;
          const missing=fields.filter(k=>!pax[k]).map(k=>LABEL[k].toLowerCase());
          status(pax,!applied.length?'We couldn’t read the details clearly. Type them in below, or try a sharper photo in good light.':missing.length?`We filled what we could read. Please add the ${missing.join(', ')}.`:'All set. Check each box against your passport — we’ll ask you to confirm before payment.');
          renderCards();refreshErrors();
          if(applied.length)el(`modal-pax-card-${index}`)?.querySelectorAll('.is-ocr').forEach((n,i)=>{n.style.setProperty('--d',`${i*70}ms`);n.classList.add('is-pop');});
        } catch(error) {
          if(current(pax,job)){pax.ocrBusy=false;status(pax,'Passport attached, but we couldn’t read it. Type the details below, or try a clearer copy.',true);renderCards();}
        } finally {clearTimeout(timeout);if(current(pax,job))jobs.delete(pax);}
      };
      const scheduled=queue.then(task,task);queue=scheduled.catch(()=>{});await scheduled;
    } catch(error) {
      if(current(pax,job)){jobs.delete(pax);pax.ocrBusy=false;status(pax,error.message,true);renderCards();}
    } finally {if(input)input.value='';}
  }
  function removeFile(index) {
    const pax=state().modalTravelers?.[index];if(!pax)return;
    cancel(pax);pax.docAttachment=null;pax.ocrFilled=[];status(pax,'');pax.passportReadStatus='';reviewed=false;
    if(index===0)state().uploadedPassportFile=null;renderCards();
  }
  let previewUrl=null;
  async function preview(index) {
    const doc=state().modalTravelers?.[index]?.docAttachment,modal=el('client-passport-preview-modal'),body=el('client-pv-body');
    const content=body||el('client-passport-preview-body');if(!doc||!modal||!content)return;
    let url=doc.dataUrl||'';
    if(!/^data:(?:image\/(?:jpeg|png|webp)|application\/pdf);base64,[A-Za-z0-9+/=\r\n]+$/i.test(url)){
      // From the customer's wallet (13 Nov 2026): fetched with their sign-in, shown from memory.
      if(!(doc.isVault&&doc.docId&&window.FlyvoVault)){status(state().modalTravelers[index],'Upload the saved passport again to preview it.');return;}
      const blob=await window.FlyvoVault.blob(doc.docId).catch(()=>null);
      if(!blob){status(state().modalTravelers[index],'We couldn’t open the saved passport just now. Try again, or upload it again.');return;}
      if(previewUrl)URL.revokeObjectURL(previewUrl);previewUrl=url=URL.createObjectURL(blob);
      if(/pdf/i.test(blob.type)||doc.fileType==='pdf')url+='#pdf';
    }
    const isImg=/^data:image\//i.test(url)||(url.startsWith('blob:')&&!url.endsWith('#pdf'));url=url.replace(/#pdf$/,'');
    const title=el('client-pv-title');if(title)title.textContent=doc.name||'Passport copy';
    const sub=el('client-pv-sub');if(sub)sub.textContent='Attached passport copy';
    content.innerHTML=isImg?`<img src="${url}" alt="Uploaded passport photo page" style="max-width:100%;max-height:65vh;object-fit:contain">`:`<iframe src="${url}" title="Uploaded passport copy" style="width:100%;height:65vh;border:0"></iframe>`;
    modal.style.display='flex';
  }
  async function restoreVault() {
    const doc=state().vaultPassport,pax=state().modalTravelers?.[0];if(!doc||!pax)return;
    if(typeof syncDomToModalTravelers==='function')syncDomToModalTravelers();
    if(doc.travelerDetails)for(const key of fields)if(doc.travelerDetails[key])pax[key]=doc.travelerDetails[key];
    if(doc.passportNumber)pax.passportNumber=doc.passportNumber;
    if(doc.expiryDate)pax.passportExpiry=doc.expiryDate;
    reviewed=false;renderCards();
    const blob=window.FlyvoVault?await window.FlyvoVault.blob(doc.id).catch(()=>null):null;   // the copy in the customer's wallet
    if(blob) {
      await upload({files:[new File([blob],doc.fileName||'Passport.pdf',{type:blob.type})],value:''},0);
      const att=state().modalTravelers?.[0]?.docAttachment;if(att)att.vaultDocId=doc.id;   // saving later updates this entry, no second copy
    } else {status(pax,'Saved details loaded. Check them and upload a passport copy if needed.');renderCards();}
  }

  /* ---------- Validation: every problem at once, each next to its box ---------- */
  function collect() {
    const out=[],passengers=state().modalTravelers||[],dep=state().route?.departureDate||today();
    passengers.forEach((pax,i)=>{
      const who=`Traveller ${i+1}`,id=k=>`pax-input-${ids[k]}-${i}`,dateId=k=>`${id(k)}-text`;
      if(pax.ocrBusy){out.push({id:`pax-upload-${i}`,focus:`pax-upload-btn-${i}`,where:who,msg:'We’re still reading the passport. Give it a few seconds.'});return;}
      for(const k of ['firstName','lastName']){const v=String(pax[k]||'').trim();
        if(!v)out.push({id:id(k),where:`${who} · ${LABEL[k]}`,msg:'Enter it exactly as printed on the passport.'});
        else if(!/^[A-Za-z][A-Za-z '.-]*$/.test(v))out.push({id:id(k),where:`${who} · ${LABEL[k]}`,msg:'Use English letters only, as printed on the passport.'});}
      const dobText=el(dateId('dob'))?.value.replace(/\D/g,'')||'';
      if(!pax.dob)out.push({id:dateId('dob'),where:`${who} · Date of birth`,msg:dobText.length?'Enter the full date as DD / MM / YYYY.':'Add the date of birth.'});
      else{const p=dateProblem('birth',pax.dob)||ageProblem(pax,dep);if(p)out.push({id:dateId('dob'),where:`${who} · Date of birth`,msg:p});}
      if(!pax.gender)out.push({id:id('gender'),focus:`${id('gender')}-btn`,where:`${who} · Gender`,msg:'Choose the gender shown on the passport.'});
      if(!String(pax.nationality||'').trim())out.push({id:id('nationality'),where:`${who} · Nationality`,msg:'Add the nationality.'});
      const num=String(pax.passportNumber||'').replace(/\s+/g,'').toUpperCase();
      if(!num)out.push({id:id('passportNumber'),where:`${who} · Passport number`,msg:'Add the passport number.'});
      else if(!/^[A-Z0-9]{6,9}$/.test(num))out.push({id:id('passportNumber'),where:`${who} · Passport number`,msg:'Passport numbers are 6–9 letters and numbers, like Z1234567.'});
      if(!pax.passportExpiry)out.push({id:dateId('passportExpiry'),where:`${who} · Expiry date`,msg:'Add the passport expiry date.'});
      else{const p=dateProblem('expiry',pax.passportExpiry);if(p)out.push({id:dateId('passportExpiry'),where:`${who} · Expiry date`,msg:p});else if(pax.passportExpiry<dep)out.push({id:dateId('passportExpiry'),where:`${who} · Expiry date`,msg:'This passport expires before your flight.'});}
      if(!pax.docAttachment&&!(i===0&&state().uploadedPassportFile))out.push({id:`pax-upload-${i}`,focus:`pax-upload-btn-${i}`,where:`${who} · Passport copy`,msg:'Upload the photo page. The airline needs it to issue the ticket.'});
    });
    const phone=(el('modal-contact-phone')?.value||'').trim(),email=(el('modal-contact-email')?.value||'').trim(),digits=phone.replace(/\D/g,'');
    if(!phone)out.push({id:'modal-contact-phone',where:'Contact · Mobile',msg:'Add a mobile number for flight updates.'});
    else if(digits.length<10||digits.length>15||/[^\d\s+()-]/.test(phone))out.push({id:'modal-contact-phone',where:'Contact · Mobile',msg:'Enter a 10-digit mobile number, with country code if outside India.'});
    if(!email)out.push({id:'modal-contact-email',where:'Contact · Email',msg:'Add an email address for your ticket.'});
    else if(!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email))out.push({id:'modal-contact-email',where:'Contact · Email',msg:'That email address doesn’t look right.'});
    return out;
  }
  function validate() {
    if(typeof syncDomToModalTravelers==='function')syncDomToModalTravelers();
    closePicker();
    const list=collect();
    if(list.length){reviewed=false;showErrors(list);return false;}
    const card=el('traveler-errors');if(card){card.hidden=true;card.classList.remove('is-shown');}
    return true;
  }

  /* ---------- Final check before payment ---------- */
  function openReview(onConfirm) {
    el('tv-review')?.remove();
    const passengers=state().modalTravelers||[],dep=state().route?.departureDate||today(),flight=el('flight-tracking-review')?.textContent||'';
    const phone=(el('modal-contact-phone')?.value||'').trim(),email=(el('modal-contact-email')?.value||'').trim();
    const warn=passengers.map((p,i)=>p.passportExpiry&&p.passportExpiry<addMonths(dep,6)?`Traveller ${i+1}’s passport expires on ${pretty(p.passportExpiry)}, less than 6 months after the flight. Many countries and airlines refuse boarding in that case.`:'').filter(Boolean);
    const row=(k,v,mono)=>`<div><dt>${k}</dt><dd${mono?' class="is-mono"':''}>${esc(v||'—')}</dd></div>`;
    const people=passengers.map((p,i)=>`<section class="tvr-pax"><header><span class="tvr-num">${i+1}</span><div><h3>${esc([p.title,p.firstName,p.lastName].filter(Boolean).join(' ').toUpperCase())}</h3><p>${i===0?'Lead traveller':'Traveller '+(i+1)}${p.docAttachment?` · passport copy attached`:''}</p></div><button type="button" class="tvr-edit" data-edit="${i}">Edit</button></header><dl>${row('Date of birth',pretty(p.dob))}${row('Gender',p.gender)}${row('Nationality',p.nationality)}${row('Passport no.',String(p.passportNumber||'').toUpperCase(),true)}${row('Expires',pretty(p.passportExpiry))}</dl></section>`).join('');
    const box=document.createElement('div');box.id='tv-review';box.className='tvr';
    box.innerHTML=`<div class="tvr-scrim" data-close></div><div class="tvr-card" role="dialog" aria-modal="true" aria-labelledby="tvr-title" aria-describedby="tvr-sub"><button type="button" class="tvr-x" data-close aria-label="Close and keep editing"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
<p class="tvr-kicker">Last check before payment</p><h2 id="tvr-title">Does this match the passport?</h2><p id="tvr-sub">Airlines compare these letter by letter. A wrong name or passport number can mean a fee to fix it, or being turned away at the gate.</p>${flight?`<p class="tvr-flight"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.6c.9 0 1.5 1 1.5 2.4v4.3l7 4.1v1.9l-7-2v4.5l2.2 1.7v1.6L12 20.2l-3.7.9v-1.6l2.2-1.7v-4.5l-7 2v-1.9l7-4.1V5c0-1.4.6-2.4 1.5-2.4z" transform="rotate(90 12 12)"/></svg>${esc(flight)}</p>`:''}
<div class="tvr-list">${people}<section class="tvr-pax tvr-contact"><header><span class="tvr-num is-c"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5.2" width="18" height="13.6" rx="2.4"/><path d="m3.8 6.6 8.2 6.2 8.2-6.2"/></svg></span><div><h3>Ticket goes to</h3><p>Updates by WhatsApp and email</p></div><button type="button" class="tvr-edit" data-edit="contact">Edit</button></header><dl>${row('Mobile',phone)}${row('Email',email)}</dl></section></div>
${warn.map(w=>`<div class="tvr-warn" role="note"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5 2.8 19.5h18.4z"/><path d="M12 10v4.2M12 17v.2"/></svg><span>${esc(w)}</span></div>`).join('')}
<label class="tvr-check"><input type="checkbox" id="tvr-ok"><span class="tvr-box" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg></span><span>I’ve checked every detail against ${passengers.length>1?'each passport':'the passport'}.</span></label>
<div class="tvr-actions"><button type="button" class="tvr-back" data-close>Go back and edit</button><button type="button" class="tvr-go" id="tvr-go" disabled>Confirm and continue <span aria-hidden="true">→</span></button></div></div>`;
    document.body.appendChild(box);document.documentElement.classList.add('tvr-open');
    const last=document.activeElement,ok=box.querySelector('#tvr-ok'),go=box.querySelector('#tvr-go');
    const close=(focusId)=>{box.classList.remove('is-in');document.documentElement.classList.remove('tvr-open');setTimeout(()=>box.remove(),260);document.removeEventListener('keydown',key);
      const t=focusId&&el(focusId);if(t){t.scrollIntoView({behavior:'smooth',block:'center'});setTimeout(()=>t.focus({preventScroll:true}),300);}else last?.focus?.();};
    const key=e=>{if(e.key==='Escape')close();if(e.key==='Tab'){const f=[...box.querySelectorAll('button:not([disabled]),input')],a=f[0],z=f[f.length-1];if(e.shiftKey&&document.activeElement===a){e.preventDefault();z.focus();}else if(!e.shiftKey&&document.activeElement===z){e.preventDefault();a.focus();}}};
    document.addEventListener('keydown',key);
    ok.addEventListener('change',()=>{go.disabled=!ok.checked;box.querySelector('.tvr-check').classList.toggle('is-on',ok.checked);});
    box.addEventListener('click',e=>{
      if(e.target.closest('[data-close]')){close();return;}
      const ed=e.target.closest('[data-edit]');if(ed){close(ed.dataset.edit==='contact'?'modal-contact-phone':`pax-input-fname-${ed.dataset.edit}`);return;}
    });
    go.addEventListener('click',()=>{reviewed=true;close();onConfirm?.();});
    requestAnimationFrame(()=>box.classList.add('is-in'));setTimeout(()=>ok.focus(),60);
  }
  function consumeReview(){const r=reviewed;reviewed=false;return r;}

  // Contact boxes clear their own error as you type.
  document.addEventListener('input',e=>{if(e.target?.id==='modal-contact-phone'||e.target?.id==='modal-contact-email'){reviewed=false;clearError(e.target);}});

  window.FlyvisTraveler={renderCards,syncField,confirmReview(){},upload,removeFile,preview,restoreVault,validate,validateFile,applyFields,cancel,openReview,consumeReview,nationality};
})();
