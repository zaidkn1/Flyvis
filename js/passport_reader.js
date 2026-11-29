/* Local passport reading. TD3 MRZ layout/check digits follow ICAO Doc 9303, Part 4. */
(() => {
  'use strict';
  const root=typeof window!=='undefined'?window:globalThis;
  const BASE='assets/vendor/passport-ocr/';
  const weights=[7,3,1];
  const checksum=value=>[...value].reduce((sum,c,i)=>sum+(c==='<'?0:/\d/.test(c)?Number(c):c.charCodeAt(0)-55)*weights[i%3],0)%10;
  const numeric=value=>value.replace(/[OQ]/g,'0').replace(/[IL]/g,'1').replace(/Z/g,'2').replace(/S/g,'5').replace(/B/g,'8');
  const check=(value,digit)=>/^\d$/.test(numeric(digit))&&checksum(value)===Number(numeric(digit));
  const name=value=>value.replace(/<+/g,' ').trim().replace(/\s+/g,' ');
  const validIso=value=>/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(`${value}T12:00:00Z`).toISOString().slice(0,10)===value;
  function mrzDate(raw,kind,reference=new Date()) {
    const text=numeric(raw);if(!/^\d{6}$/.test(text))return '';
    const yy=Number(text.slice(0,2)),now=reference.getUTCFullYear();
    let year=Math.floor(now/100)*100+yy;
    if(kind==='birth'&&`${year}-${text.slice(2,4)}-${text.slice(4,6)}`>reference.toISOString().slice(0,10))year-=100;
    if(kind==='expiry'){if(year-now>50)year-=100;else if(now-year>50)year+=100;}
    const result=`${year}-${text.slice(2,4)}-${text.slice(4,6)}`;
    return validIso(result)?result:'';
  }
  function strictNames(top) {
    const match=/^([A-Z]+(?:<[A-Z]+)*)<<([A-Z]+(?:<[A-Z]+)*)?<*$/.exec(top.slice(5));
    return match?{lastName:name(match[1]),firstName:match[2]?name(match[2]):''}:null;
  }
  function parsePair(top,bottom,reference) {
    if(top.length!==44||bottom.length!==44||!/^P[A-Z<][A-Z<]{3}/.test(top))return null;
    const number=bottom.slice(0,9),birth=numeric(bottom.slice(13,19)),expiry=numeric(bottom.slice(21,27));
    const checks={number:check(number,bottom[9]),birth:check(birth,bottom[19]),expiry:check(expiry,bottom[27])};
    if(Object.values(checks).filter(Boolean).length<2)return null;
    const fields={};
    // Document numbers may be shorter than nine characters with filler at the end.
    if(checks.number&&/^[A-Z0-9]{5,9}$/.test(number.replace(/<+$/,'')))fields.passportNumber=number.replace(/<+$/,'');
    if(checks.birth){const value=mrzDate(birth,'birth',reference);if(value)fields.dob=value;}
    if(checks.expiry){const value=mrzDate(expiry,'expiry',reference);if(value)fields.passportExpiry=value;}
    const nationality=bottom.slice(10,13).replace(/0/g,'O').replace(/1/g,'I').replace(/5/g,'S').replace(/8/g,'B');
    if(/^[A-Z]{3}$/.test(nationality))fields.nationality=nationality;
    if(bottom[20]==='M')fields.gender='Male';else if(bottom[20]==='F')fields.gender='Female';else if(bottom[20]==='X')fields.gender='Other';
    // Names have no check digit, and OCR often reads the < filler as letters (L, K, S...). Only trust the
    // name line when it has the exact TD3 shape: SURNAME<<GIVEN<NAMES followed by nothing but filler.
    const names=strictNames(top);
    if(names){if(names.lastName)fields.lastName=names.lastName;if(names.firstName)fields.firstName=names.firstName;}
    return {fields,checks,source:'mrz',complete:!!(fields.firstName&&fields.lastName&&fields.dob&&fields.passportNumber&&fields.passportExpiry)};
  }
  function parseMrz(text,reference=new Date()) {
    const lines=String(text||'').toUpperCase().replace(/[«‹>]/g,'<').split(/[\r\n]+/).map(line=>line.replace(/[^A-Z0-9<]/g,''));
    let best=null;
    for(let i=0;i<lines.length;i++) {
      const start=lines[i].indexOf('P<');if(start<0)continue;
      const top=lines[i].slice(start);
      const tops=top.length>=44?[top.slice(0,44)]:top.length>=35?[top.padEnd(44,'<')]:[];
      const bottoms=[top.length>=88?top.slice(44,88):'',lines[i+1]||''].filter(value=>value.length>=44);
      for(const first of tops)for(const next of bottoms)for(let offset=0;offset<=Math.min(2,next.length-44);offset++) {
        const result=parsePair(first,next.slice(offset,offset+44),reference);
        if(result&&(!best||Object.keys(result.fields).length>Object.keys(best.fields).length))best=result;
      }
    }
    return best;
  }
  // Printed fields: labels are matched loosely because OCR misreads them (e.g. "Sumame"), and the value
  // is taken from the same line after the label or from the next lines (Indian passports print it below).
  const LABELS=/PASSPORT|NATIONALITY|DATE|S[UV]R?[NM]{1,2}AME|GIVEN|NAME|SEX|PLACE|TYPE|CODE|REPUBLIC|AUTHORITY|ISSUE|BIRTH/;
  function printedValue(lines,label) {
    for(let i=0;i<lines.length;i++) {
      const hit=label.exec(lines[i]);if(!hit)continue;
      const rest=lines[i].slice(hit.index+hit[0].length).replace(/^\s*(?:\(S\))?\s*[:/.-]?\s*/,'').trim();
      const candidates=[rest,...lines.slice(i+1,i+4)];
      for(const raw of candidates) {
        const value=(raw||'').replace(/\s+/g,' ').trim();
        if(!value)continue;
        if(/^[A-Z][A-Z' -]{1,40}$/.test(value)&&!LABELS.test(value))return value;
        if(raw!==rest)break; // the first non-empty line after the label is the value, or there is none
      }
    }
    return '';
  }
  function parsePrinted(text) {
    const normalized=String(text||'').toUpperCase(),fields={};
    const lines=normalized.split(/\r?\n/).map(line=>line.trim());
    const last=printedValue(lines,/S[UV]R?[NM]{1,2}AME|FAMILY\s*NAME|LAST\s*NAME/);
    const first=printedValue(lines,/GIVEN\s*NAMES?(?:\s*\(S\))?|FIRST\s*NAMES?|FORENAMES?/);
    if(last)fields.lastName=last;
    if(first)fields.firstName=first;
    const number=normalized.match(/(?:PASSPORT\s*(?:NO\.?|NUMBER)|DOCUMENT\s*(?:NO\.?|NUMBER))\s*[:#.-]?\s*([A-Z0-9]{6,12})\b/);
    if(number&&!/PASSPORT|NUMBER|DOCUMENT/.test(number[1]))fields.passportNumber=number[1];
    // Numeric day/month ordering varies between countries; leave ambiguous printed dates for manual entry.
    return {fields,checks:{},source:'printed',complete:false};
  }
  const isComplete=f=>!!(f.firstName&&f.lastName&&f.dob&&f.passportNumber&&f.passportExpiry);
  // Machine-readable values win (they have check digits); printed names fill any name the MRZ couldn't give.
  function merge(mrz,printed) {
    if(!mrz)return printed||null;
    const fields={...mrz.fields};
    if(printed){if(!fields.lastName&&printed.fields.lastName)fields.lastName=printed.fields.lastName;if(!fields.firstName&&printed.fields.firstName)fields.firstName=printed.fields.firstName;}
    return {...mrz,fields,complete:isComplete(fields)};
  }
  const score=r=>r?Object.keys(r.fields).length+(r.complete?10:0):-1;
  const best=(...list)=>list.reduce((a,b)=>score(b)>score(a)?b:a,null);
  function parse(text,reference=new Date()) {return merge(parseMrz(text,reference),parsePrinted(text))||parsePrinted(text);}
  const scriptPromise={};
  function loadScript(url) {
    if(!scriptPromise[url])scriptPromise[url]=new Promise((resolve,reject)=>{
      const script=document.createElement('script');script.src=url;script.onload=resolve;script.onerror=()=>{delete scriptPromise[url];script.remove();reject(Error('The passport reader could not load.'));};document.head.appendChild(script);
    });
    return scriptPromise[url];
  }
  let pdfPromise;
  async function pdfLibrary() {
    if(!pdfPromise)pdfPromise=import(new URL(BASE+'pdf/pdf.min.mjs',document.baseURI).href).then(lib=>{lib.GlobalWorkerOptions.workerSrc=new URL(BASE+'pdf/pdf.worker.min.mjs',document.baseURI).href;return lib;}).catch(error=>{pdfPromise=null;throw error;});
    return pdfPromise;
  }
  function alive(job){if(job.canceled||job.timedOut)throw Error('Canceled');}
  async function workerFor(job,progress) {
    if(job.worker)return job.worker;
    await loadScript(BASE+'tesseract/tesseract.min.js');alive(job);
    const absolute=path=>new URL(BASE+path,document.baseURI).href;
    const worker=await root.Tesseract.createWorker('eng',1,{workerPath:absolute('tesseract/worker.min.js'),corePath:absolute('core/'),langPath:absolute('lang/'),gzip:false,cacheMethod:'none',workerBlobURL:false,logger:event=>{if(!job.canceled&&event.status==='recognizing text')progress(Math.round(event.progress*100));}});
    job.worker=worker;alive(job);return worker;
  }
  function canvas(width,height) {const result=document.createElement('canvas');result.width=Math.max(1,Math.round(width));result.height=Math.max(1,Math.round(height));return result;}
  async function imageCanvas(file) {
    let image;
    if(typeof createImageBitmap==='function')image=await createImageBitmap(file);
    else {
      const url=URL.createObjectURL(file);
      try{image=await new Promise((resolve,reject)=>{const img=new Image();img.onload=()=>resolve(img);img.onerror=()=>reject(Error('This image could not be opened.'));img.src=url;});}finally{URL.revokeObjectURL(url);}
    }
    try {
      const width=image.width||image.naturalWidth,height=image.height||image.naturalHeight;
      if(!width||!height||width*height>80000000)throw Error('Please use a smaller, clear passport image.');
      const scale=Math.min(1,2400/Math.max(width,height)),result=canvas(width*scale,height*scale);
      result.getContext('2d').drawImage(image,0,0,result.width,result.height);return result;
    } finally {image.close?.();}
  }
  async function readCanvas(page,job,progress) {
    const worker=await workerFor(job,progress);alive(job);
    await worker.setParameters({tessedit_pageseg_mode:'3',tessedit_char_whitelist:'',preserve_interword_spaces:'1'});
    const first=await worker.recognize(page);alive(job);
    const printed=parsePrinted(first.data.text);
    const result=parse(first.data.text);
    if(result.complete&&first.data.confidence>=92)return result;
    // Retry the lower part of the page with the restricted MRZ character set.
    const crop=canvas(page.width,(page.height*.45));crop.getContext('2d').drawImage(page,0,page.height*.55,page.width,page.height*.45,0,0,crop.width,crop.height);
    try {
      await worker.setParameters({tessedit_pageseg_mode:'6',tessedit_char_whitelist:'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789<',preserve_interword_spaces:'1'});
      const retry=await worker.recognize(crop);alive(job);
      const mrz=merge(parseMrz(retry.data.text),printed);
      if(mrz?.complete)return mrz;
      // A passport can occupy only part of an A4 scan; retry the entire page if the crop missed a line.
      const full=await worker.recognize(page);alive(job);
      return best(result,mrz,merge(parseMrz(full.data.text),printed));
    } finally {crop.width=crop.height=1;}
  }
  class LocalCanvasFactory {
    create(width,height){const surface=canvas(width,height);return {canvas:surface,context:surface.getContext('2d')};}
    reset(target,width,height){target.canvas.width=width;target.canvas.height=height;}
    destroy(target){target.canvas.width=target.canvas.height=1;target.canvas=null;target.context=null;}
  }
  async function read(file,job,progress=()=>{}) {
    let pdf,task;
    try {
      alive(job);
      if(file.type==='application/pdf'||/\.pdf$/i.test(file.name)) {
        const lib=await pdfLibrary();alive(job);
        task=lib.getDocument({data:new Uint8Array(await file.arrayBuffer()),CanvasFactory:LocalCanvasFactory,isEvalSupported:false,wasmUrl:new URL(BASE+'pdf/wasm/',document.baseURI).href,standardFontDataUrl:new URL(BASE+'pdf/standard_fonts/',document.baseURI).href});
        pdf=await task.promise;alive(job);let best={fields:{},source:'none',complete:false};
        for(let i=1;i<=Math.min(pdf.numPages,3);i++) {
          const page=await pdf.getPage(i),content=await page.getTextContent();alive(job);
          const text=content.items.map(item=>item.str+(item.hasEOL?'\n':' ')).join('');
          const extracted=parse(text);if(extracted.complete)return extracted;
          const size=page.getViewport({scale:1}),scale=Math.min(3,2200/Math.max(size.width,size.height));
          const viewport=page.getViewport({scale}),rendered=canvas(viewport.width,viewport.height);
          try {
            await page.render({canvasContext:rendered.getContext('2d'),viewport}).promise;alive(job);
            const result=await readCanvas(rendered,job,progress);
            if(Object.keys(result.fields).length>Object.keys(best.fields).length)best=result;
            if(result.complete)return result;
          } finally {rendered.width=rendered.height=1;page.cleanup();}
        }
        return best;
      }
      const image=await imageCanvas(file);
      try {return await readCanvas(image,job,progress);}finally{image.width=image.height=1;}
    } finally {
      if(task)await task.destroy().catch(()=>{});
      if(job.worker)await job.worker.terminate().catch(()=>{});job.worker=null;
    }
  }
  root.FlyvisPassportReader={read,parse,parseMrz,parsePrinted,mrzDate,checksum};
})();
