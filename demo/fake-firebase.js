
const VISA_ID="visa_ae_44";
const SEED=()=>({
 ['visas/'+VISA_ID]: {"id":"visa_ae_44","country":"United Arab Emirates","countryCode":"AE","flag":"","visaType":"E-Visa","purpose":"Tourism","category":"Tourism","entryType":"Single & Multiple Entry","entries":"Single & Multiple Entry","fee":"₹7,150","processingTime":"48 Hours","validity":"30 Days, 60 Days, 5 Years","validityPricing":[{"validity":"30 Days","entry":"Single Entry","fee":"₹7,150"},{"validity":"60 Days","entry":"Single Entry","fee":"₹13,990"},{"validity":"30 Days","entry":"Multiple Entry","fee":"₹14,500"},{"validity":"60 Days","entry":"Multiple Entry","fee":"₹19,900"},{"validity":"5 Years","entry":"Multiple Entry","fee":"₹42,000"}],"documents":"Passport Front & Back, Passport Size Photograph, Original Passport (Valid 6+ Months), Bank Statement (USD 4, 000+)","description":"Official E-Visa for United Arab Emirates. Processing typically takes 48 Hours.","notes":"Max Stay: Up to 30 Days.","customPhoto":"https://images.unsplash.com/photo-1512453979436-5a50ce8c8d05?auto=format&fit=crop&q=80&w=800","bgColor":"#312E81","bgGradient":"linear-gradient(135deg, #131063 0%, #312E81 50%, #5956a9 100%)","featured":true,"active":true,"hasArrivalCard":false,"arrivalCardName":"","arrivalCardTagline":"","arrivalCardMaxStay":"30 Days","arrivalCardFee":"Free","arrivalCardBgPhoto":""},
 'users/DEMO1': {name:'Priya Sharma',email:'priya.demo@example.com'},
 'admin_users/admin@example.com': {status:'Active',role:'Super Admin',name:'Zaid'},
 'flight_bookings/demo-48213': {userId:'DEMO1',bookingId:'FLY-48213',customer:'Priya Sharma',passengerName:'Priya Sharma',email:'priya.demo@example.com',phone:'9876500011',origin:'DEL',destination:'DXB',airline:'IndiGo',flightNumber:'',cabin:'Economy',paxCount:1,travelDate:new Date(Date.now()+6*864e5).toISOString().slice(0,10),bookingDate:new Date().toISOString(),createdAt:new Date().toISOString(),fareSecured:18450,amount:18450,paymentMethod:'UPI',paymentStatus:'Paid',paymentVerified:true,status:'Confirmed',costAtPaymentPaise:1750000,fareBreakdown:{totalPayable:18450},passengerList:[{title:'Ms',firstName:'Priya',lastName:'Sharma',passportNumber:'Z1234567',passportExpiry:'2031-08-14',nationality:'Indian'}],engine:{state:'queued',quote:{ok:true,markupTotal:700}}},
 'alert_log/d1': {kind:'booking',subject:'New booking: DEL to DXB',status:'sent',at:Date.now()-360e3}
});


(() => { if (!localStorage.getItem('demo_seeded_v1')) { localStorage.setItem('test_fs', JSON.stringify(SEED())); localStorage.setItem('demo_seeded_v1','1'); localStorage.setItem('test_uid','DEMO1'); } })();
(() => {
  const uid = localStorage.getItem('test_uid');
  const user = uid ? { uid, email: uid.toLowerCase() + '@example.com', displayName: 'Test ' + uid, photoURL: '', getIdToken: async () => 'tok:' + uid } : null;
  const store = JSON.parse(localStorage.getItem('test_fs') || '{}');
  const save = () => localStorage.setItem('test_fs', JSON.stringify(store));
  const anyStub = () => new Proxy(function () {}, { get: (t, k) => k === 'then' ? undefined : anyStub(), apply: () => anyStub() });
  function colRef(p) {
    return {
      doc: id => docRef(p + '/' + (id || 'x' + (Math.random().toString(36) + '0000000000000').slice(2, 18))),
      async get() { const docs = Object.keys(store).filter(k => k.startsWith(p + '/') && !k.slice(p.length + 1).includes('/')).map(k => ({ id: k.split('/').pop(), exists: true, metadata: { hasPendingWrites: false }, data: () => ({ ...store[k] }) })); return { docs, empty: !docs.length, size: docs.length, forEach: f => docs.forEach(f), docChanges: () => docs.map(doc => ({ type: 'added', doc })) }; },
      where() { return this; }, orderBy() { return this; }, limit() { return this; },
      onSnapshot(cb) { (window.__cbs = window.__cbs || {})[p] = cb; this.get().then(cb); return () => {}; }, add: async d => { const id = 'x' + Date.now(); store[p + '/' + id] = d; save(); return docRef(p + '/' + id); }
    };
  }
  function docRef(p) {
    return {
      id: p.split('/').pop(), collection: c => colRef(p + '/' + c),
      async get() { return { exists: p in store, id: p.split('/').pop(), data: () => store[p] ? { ...store[p] } : undefined }; },
      async set(d, o) { store[p] = o && o.merge ? { ...(store[p] || {}), ...d } : { ...d }; save(); },
      async update(d) { store[p] = { ...(store[p] || {}), ...d }; save(); },
      async delete() { delete store[p]; save(); },
      onSnapshot(cb) { this.get().then(cb); return () => {}; }
    };
  }
  const fsApi = Object.assign(() => ({ collection: c => colRef(c), doc: p => docRef(p), batch: anyStub, enablePersistence: async () => {} , settings() {} }), { FieldValue: { serverTimestamp: () => new Date().toISOString(), arrayUnion: (...a) => a, increment: n => n }, Timestamp: { now: () => ({ toDate: () => new Date() }) } });
  const authApi = Object.assign(() => ({ currentUser: user, onAuthStateChanged(cb) { setTimeout(() => cb(user), 30); return () => {}; }, signInWithPopup: async () => ({ user }), signOut: async () => {}, setPersistence: async () => {} }), { GoogleAuthProvider: function () { this.setCustomParameters = () => {}; this.addScope = () => {}; }, Auth: { Persistence: { LOCAL: 'local' } } });
  /* test hook: write a doc and push a live snapshot with just that change, like Firestore does */
  window.__emit = async (col, id, data, type) => { store[col + '/' + id] = data; save(); const all = await colRef(col).get(); const doc = all.docs.find(d => d.id === id); window.__cbs[col]({ ...all, docChanges: () => [{ type: type || 'added', doc }] }); };
  window.firebase = { apps: [1], initializeApp() { return {}; }, app: () => ({ options: { storageBucket: 'fly-s-8baec.firebasestorage.app' } }), auth: authApi, firestore: fsApi, functions: () => ({ httpsCallable: () => async () => ({ data: {} }) }) };
})();

/* ---- demo: in-browser Storage (files kept in localStorage), demo bar, seed data ---- */
(() => {
  const FK='demo_files', files=()=>{try{return JSON.parse(localStorage.getItem(FK)||'{}')}catch(e){return{}}};
  const b64=async blob=>{const r=new FileReader();return new Promise(res=>{r.onload=()=>res(r.result);r.readAsDataURL(blob)})};
  const realFetch=window.fetch.bind(window);
  window.fetch=async (url,opt={})=>{
    const u=String(url); if(!u.startsWith('https://firebasestorage.googleapis.com/')) return realFetch(url,opt);
    const m=new URL(u), method=opt.method||'GET', f=files();
    if(method==='POST'){const p=m.searchParams.get('name');f[p]=await b64(opt.body);localStorage.setItem(FK,JSON.stringify(f));return new Response('{}',{status:200,headers:{'Content-Type':'application/json'}});}
    const p=decodeURIComponent(m.pathname.split('/o/')[1]||'');
    if(!f[p]) return new Response('',{status:404});
    if(method==='DELETE'){delete f[p];localStorage.setItem(FK,JSON.stringify(f));return new Response('',{status:204});}
    return realFetch(f[p]);
  };
  const go=(uid,href)=>{localStorage.setItem('test_uid',uid);location.href=href;};
  window.addEventListener('DOMContentLoaded',()=>{
    const bar=document.createElement('div');
    bar.style.cssText='position:fixed;z-index:2147483647;left:50%;bottom:12px;transform:translateX(-50%);display:flex;gap:6px;align-items:center;padding:6px 8px;background:#0e2d37;color:#fff;border-radius:999px;font:600 12px system-ui,sans-serif;box-shadow:0 6px 24px #0006';
    const btn=(t,fn,hot)=>{const b=document.createElement('button');b.textContent=t;b.onclick=fn;b.style.cssText='border:0;border-radius:999px;padding:7px 12px;font:600 12px system-ui;cursor:pointer;background:'+(hot?'#f6c445':'#ffffff22')+';color:'+(hot?'#0e2d37':'#fff');return b;};
    const cur=localStorage.getItem('test_uid');
    const tag=document.createElement('span');tag.textContent='DEMO · '+(cur==='ADMIN'?'you are the admin':cur?'you are customer Priya':'signed out');tag.style.padding='0 6px';
    bar.append(tag,btn('Customer: apply for a visa',()=>go('DEMO1','/visa-detail.html?id='+VISA_ID),cur!=='ADMIN'),btn('Admin',()=>go('ADMIN','/admin.html#today'),cur==='ADMIN'),btn('Reset demo',()=>{['test_fs','demo_files','demo_seeded_v1'].forEach(k=>localStorage.removeItem(k));location.href='/visa-detail.html?id='+VISA_ID;}));
    document.body.appendChild(bar);
  });
})();