/* Flyvo form fields: site-styled date picker and dropdown, plus passport auto-fill.
   The browser's own <select> and <input type="date"> stay in the page (invisible, laid over the new
   control), so required checks, form submission and existing scripts keep working unchanged.
   Used by the arrival card page and the arrival card pop-up on visa detail pages.
   Any container marked data-fvf-scope is enhanced, including rows added later (extra travellers). */
(() => {
  'use strict';
  const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
  const SHORT = MONTHS.map(m => m.slice(0, 3));
  const DAYS = ['Mo','Tu','We','Th','Fr','Sa','Su'];
  const pad = n => String(n).padStart(2, '0');
  const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parse = v => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v || ''); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; };
  const pretty = v => { const d = parse(v); return d ? `${d.getDate()} ${SHORT[d.getMonth()]} ${d.getFullYear()}` : ''; };
  const todayIso = () => iso(new Date());
  const uid = p => p + Math.random().toString(36).slice(2, 9);
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const fire = node => { node.dispatchEvent(new Event('input', { bubbles: true })); node.dispatchEvent(new Event('change', { bubbles: true })); };
  const ICON_CAL = '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4M16 3v4M3 10h18"/></svg>';
  const ICON_DOWN = '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 12 8"><path d="M1 1.5l5 5 5-5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const ICON_PREV = '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 6l-6 6 6 6"/></svg>';
  const ICON_NEXT = '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg>';

  /* ---------- shared popover: one open at a time, attached to <body> so a scrolling pop-up can't clip it ---------- */
  let open = null;
  function closePop(restoreFocus) {
    if (!open) return;
    const { pop, trigger } = open; open = null;
    pop.remove();
    trigger.setAttribute('aria-expanded', 'false');
    trigger.classList.remove('is-open');
    if (restoreFocus) trigger.focus();
  }
  function place(pop, trigger) {
    const r = trigger.getBoundingClientRect();
    if (pop.classList.contains('fvf-list')) pop.style.width = Math.max(r.width, 200) + 'px';
    const w = pop.offsetWidth, h = pop.offsetHeight;
    const left = Math.min(Math.max(8, r.left), innerWidth - w - 8);
    let top = r.bottom + 8;
    if (top + h > innerHeight - 8 && r.top - h - 8 > 8) top = r.top - h - 8;
    pop.style.left = Math.max(8, left) + 'px';
    pop.style.top = Math.max(8, top) + 'px';
  }
  function showPop(pop, trigger, onKey) {
    closePop(false);
    document.body.appendChild(pop);
    open = { pop, trigger, onKey };
    trigger.setAttribute('aria-expanded', 'true');
    trigger.classList.add('is-open');
    place(pop, trigger);
  }
  document.addEventListener('mousedown', e => { if (open && !open.pop.contains(e.target) && !open.trigger.contains(e.target)) closePop(false); }, true);
  document.addEventListener('keydown', e => {
    if (!open) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closePop(true); }
    else if (open.onKey && open.pop.contains(document.activeElement)) open.onKey(e);
  }, true);
  addEventListener('resize', () => open && place(open.pop, open.trigger));
  addEventListener('scroll', e => { if (open && !open.pop.contains(e.target)) place(open.pop, open.trigger); }, true);
  function trapTab(e, pop) {
    if (e.key !== 'Tab') return;
    const f = [...pop.querySelectorAll('button:not(:disabled),[tabindex="0"]')].filter(x => x.tabIndex !== -1);
    if (!f.length) return;
    const i = f.indexOf(document.activeElement);
    if (e.shiftKey ? i <= 0 : i === f.length - 1) { e.preventDefault(); (e.shiftKey ? f[f.length - 1] : f[0]).focus(); }
  }

  function makeTrigger(native, kind, icon) {
    const wrap = el('div', `fvf-wrap fvf-${kind}-wrap`);
    native.parentNode.insertBefore(wrap, native);
    wrap.appendChild(native);
    native.classList.add('fvf-native');
    native.tabIndex = -1;
    native.setAttribute('aria-hidden', 'true');
    const btn = el('button', 'fvf-trigger'); btn.type = 'button';
    const text = el('span', 'fvf-text');
    btn.append(text);
    btn.insertAdjacentHTML('beforeend', `<span class="fvf-icon">${icon}</span>`);
    wrap.appendChild(btn);
    const label = native.closest('.ac-field')?.querySelector('label');
    const labelText = () => (label ? label.textContent.replace('*', '').trim() : (native.getAttribute('aria-label') || ''));
    native.addEventListener('invalid', () => wrap.classList.add('is-invalid'));
    // Clicking the field label opens the control, like a normal input.
    if (label && !label.dataset.fvf) { label.dataset.fvf = '1'; label.addEventListener('click', e => { e.preventDefault(); btn.focus(); btn.click(); }); }
    return { wrap, btn, text, labelText };
  }

  /* ---------- dropdown ---------- */
  function enhanceSelect(sel) {
    if (sel.dataset.fvf) return; sel.dataset.fvf = '1';
    const { wrap, btn, text, labelText } = makeTrigger(sel, 'select', ICON_DOWN);
    if (sel.style.maxWidth) { wrap.style.maxWidth = sel.style.maxWidth; wrap.style.flex = '0 0 ' + sel.style.maxWidth; sel.style.maxWidth = ''; }
    btn.setAttribute('aria-haspopup', 'listbox'); btn.setAttribute('aria-expanded', 'false');
    const render = () => {
      const opt = sel.options[sel.selectedIndex];
      text.textContent = opt ? opt.textContent : '';
      btn.classList.toggle('is-empty', !sel.value);
      btn.setAttribute('aria-label', `${labelText()}${labelText() ? ': ' : ''}${sel.value ? opt.textContent : 'not chosen'}`);
      if (sel.value) wrap.classList.remove('is-invalid');
    };
    sel.addEventListener('change', render); sel.addEventListener('input', render);
    sel.form && sel.form.addEventListener('reset', () => setTimeout(render));
    const choose = i => { sel.selectedIndex = i; fire(sel); render(); closePop(true); };
    const openList = () => {
      const pop = el('div', 'fvf-pop fvf-list'); pop.setAttribute('role', 'listbox'); pop.id = uid('fvf-lb-');
      pop.setAttribute('aria-label', labelText() || 'Options');
      const items = [];
      [...sel.options].forEach((o, i) => {
        if (o.value === '' || o.disabled) return;
        const it = el('div', 'fvf-option', o.textContent);
        it.setAttribute('role', 'option'); it.tabIndex = -1; it.dataset.i = i;
        const on = i === sel.selectedIndex; it.setAttribute('aria-selected', String(on)); if (on) it.classList.add('is-selected');
        it.addEventListener('click', () => choose(i));
        items.push(it); pop.appendChild(it);
      });
      let active = Math.max(0, items.findIndex(x => +x.dataset.i === sel.selectedIndex));
      const focusItem = k => { active = Math.max(0, Math.min(items.length - 1, k)); const it = items[active]; if (it) { it.focus(); it.scrollIntoView({ block: 'nearest' }); } };
      let typed = '', typedAt = 0;
      showPop(pop, btn, e => {
        if (e.key === 'ArrowDown') { e.preventDefault(); focusItem(active + 1); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); focusItem(active - 1); }
        else if (e.key === 'Home') { e.preventDefault(); focusItem(0); }
        else if (e.key === 'End') { e.preventDefault(); focusItem(items.length - 1); }
        else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (items[active]) choose(+items[active].dataset.i); }
        else if (e.key === 'Tab') closePop(false);
        else if (e.key.length === 1 && /\S/.test(e.key)) {
          const now = Date.now(); typed = (now - typedAt < 700 ? typed : '') + e.key.toLowerCase(); typedAt = now;
          const k = items.findIndex(x => x.textContent.toLowerCase().startsWith(typed)); if (k >= 0) focusItem(k);
        }
      });
      focusItem(active);
    };
    btn.addEventListener('click', () => (open && open.trigger === btn) ? closePop(true) : openList());
    btn.addEventListener('keydown', e => { if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key) && !(open && open.trigger === btn)) { e.preventDefault(); openList(); } });
    render();
  }

  /* ---------- date picker ---------- */
  function enhanceDate(input) {
    if (input.dataset.fvf) return; input.dataset.fvf = '1';
    const { wrap, btn, text, labelText } = makeTrigger(input, 'date', ICON_CAL);
    btn.setAttribute('aria-haspopup', 'dialog'); btn.setAttribute('aria-expanded', 'false');
    const render = () => {
      const v = input.value;
      text.textContent = v ? pretty(v) : 'Choose a date';
      btn.classList.toggle('is-empty', !v);
      btn.setAttribute('aria-label', `${labelText()}: ${v ? pretty(v) : 'not chosen'}. Open calendar`);
      if (v) wrap.classList.remove('is-invalid');
    };
    input.addEventListener('change', render); input.addEventListener('input', render);
    input.form && input.form.addEventListener('reset', () => setTimeout(render));
    const inRange = d => { const v = iso(d); return !(input.min && v < input.min) && !(input.max && v > input.max); };
    const set = v => { input.value = v; fire(input); render(); };

    function openCal() {
      const sel = parse(input.value);
      const today = new Date();
      let anchor = sel || parse(input.dataset.fvfStart || '') || today;
      if (!sel && input.min && iso(anchor) < input.min) anchor = parse(input.min);
      if (!sel && input.max && iso(anchor) > input.max) anchor = parse(input.max);
      const view = { y: anchor.getFullYear(), m: anchor.getMonth(), mode: (!sel && input.dataset.fvfView === 'years') ? 'years' : 'days' };
      let focusDay = sel || anchor;
      const pop = el('div', 'fvf-pop fvf-cal'); pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-label', labelText() || 'Choose a date');
      const head = el('div', 'fvf-cal-head');
      const prev = el('button', 'fvf-nav'); prev.type = 'button'; prev.innerHTML = ICON_PREV;
      const title = el('button', 'fvf-cal-title'); title.type = 'button';
      const next = el('button', 'fvf-nav'); next.type = 'button'; next.innerHTML = ICON_NEXT;
      head.append(prev, title, next);
      const body = el('div', 'fvf-cal-body');
      const foot = el('div', 'fvf-cal-foot');
      const hint = el('span', 'fvf-hint');
      const clear = el('button', 'fvf-link', 'Clear'); clear.type = 'button';
      foot.append(hint, clear);
      pop.append(head, body, foot);
      clear.addEventListener('click', () => { set(''); closePop(true); });

      function draw() {
        body.innerHTML = '';
        if (view.mode === 'days') {
          title.textContent = `${MONTHS[view.m]} ${view.y}`;
          title.setAttribute('aria-label', `${MONTHS[view.m]} ${view.y}. Change month or year`);
          prev.setAttribute('aria-label', 'Previous month'); next.setAttribute('aria-label', 'Next month');
          hint.textContent = 'Tap the month to pick a year';
          const grid = el('div', 'fvf-days');
          DAYS.forEach(d => grid.appendChild(el('span', 'fvf-dow', d)));
          const first = new Date(view.y, view.m, 1), offset = (first.getDay() + 6) % 7, count = new Date(view.y, view.m + 1, 0).getDate();
          for (let i = 0; i < offset; i++) grid.appendChild(el('span', 'fvf-blank'));
          const t = todayIso();
          for (let d = 1; d <= count; d++) {
            const date = new Date(view.y, view.m, d), v = iso(date);
            const b = el('button', 'fvf-day', String(d)); b.type = 'button'; b.dataset.v = v; b.tabIndex = -1;
            b.setAttribute('aria-label', `${d} ${MONTHS[view.m]} ${view.y}`);
            if (v === t) b.classList.add('is-today');
            if (v === input.value) { b.classList.add('is-selected'); b.setAttribute('aria-pressed', 'true'); }
            if (!inRange(date)) b.disabled = true;
            b.addEventListener('click', () => { set(v); closePop(true); });
            grid.appendChild(b);
          }
          body.appendChild(grid);
          const want = (focusDay && focusDay.getFullYear() === view.y && focusDay.getMonth() === view.m) ? grid.querySelector(`[data-v="${iso(focusDay)}"]:not(:disabled)`) : null;
          const pick = want || grid.querySelector('.fvf-day.is-selected:not(:disabled)') || grid.querySelector('.fvf-day.is-today:not(:disabled)') || grid.querySelector('.fvf-day:not(:disabled)');
          if (pick) pick.tabIndex = 0;
        } else if (view.mode === 'months') {
          title.textContent = String(view.y); title.setAttribute('aria-label', `${view.y}. Change year`);
          prev.setAttribute('aria-label', 'Previous year'); next.setAttribute('aria-label', 'Next year');
          hint.textContent = 'Choose a month';
          const grid = el('div', 'fvf-grid3');
          SHORT.forEach((m, i) => {
            const b = el('button', 'fvf-cell', m); b.type = 'button'; b.setAttribute('aria-label', `${MONTHS[i]} ${view.y}`);
            const last = iso(new Date(view.y, i + 1, 0)), firstD = iso(new Date(view.y, i, 1));
            if ((input.min && last < input.min) || (input.max && firstD > input.max)) b.disabled = true;
            if (sel && sel.getFullYear() === view.y && sel.getMonth() === i) b.classList.add('is-selected');
            b.addEventListener('click', () => { view.m = i; view.mode = 'days'; draw(); body.querySelector('.fvf-day[tabindex="0"]')?.focus(); });
            grid.appendChild(b);
          });
          body.appendChild(grid);
        } else {
          const start = view.y - (((view.y % 12) + 12) % 12);
          title.textContent = `${start} – ${start + 11}`; title.setAttribute('aria-label', 'Choose a year');
          prev.setAttribute('aria-label', 'Earlier years'); next.setAttribute('aria-label', 'Later years');
          hint.textContent = 'Choose a year';
          const grid = el('div', 'fvf-grid3');
          for (let y = start; y < start + 12; y++) {
            const b = el('button', 'fvf-cell', String(y)); b.type = 'button';
            if ((input.min && `${y}-12-31` < input.min) || (input.max && `${y}-01-01` > input.max)) b.disabled = true;
            if (sel && sel.getFullYear() === y) b.classList.add('is-selected');
            b.addEventListener('click', () => { view.y = y; view.mode = 'months'; draw(); (body.querySelector('.fvf-cell.is-selected:not(:disabled)') || body.querySelector('.fvf-cell:not(:disabled)'))?.focus(); });
            grid.appendChild(b);
          }
          body.appendChild(grid);
        }
        if (open && open.pop === pop) place(pop, btn);
      }
      prev.addEventListener('click', () => { if (view.mode === 'days') { if (--view.m < 0) { view.m = 11; view.y--; } } else if (view.mode === 'months') view.y--; else view.y -= 12; draw(); });
      next.addEventListener('click', () => { if (view.mode === 'days') { if (++view.m > 11) { view.m = 0; view.y++; } } else if (view.mode === 'months') view.y++; else view.y += 12; draw(); });
      title.addEventListener('click', () => { view.mode = view.mode === 'days' ? 'years' : view.mode === 'years' ? 'days' : 'years'; draw(); title.focus(); });
      draw();
      showPop(pop, btn, e => {
        const cur = document.activeElement;
        if (cur && cur.classList.contains('fvf-day')) {
          const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
          if (step) {
            e.preventDefault();
            const d = parse(cur.dataset.v); d.setDate(d.getDate() + step);
            if (!inRange(d)) return;
            focusDay = d;
            if (d.getMonth() !== view.m || d.getFullYear() !== view.y) { view.m = d.getMonth(); view.y = d.getFullYear(); draw(); }
            body.querySelectorAll('.fvf-day').forEach(x => { x.tabIndex = -1; });
            const nb = body.querySelector(`[data-v="${iso(d)}"]`); if (nb) { nb.tabIndex = 0; nb.focus(); }
            return;
          }
          if (e.key === 'PageUp' || e.key === 'PageDown') { e.preventDefault(); (e.key === 'PageUp' ? prev : next).click(); body.querySelector('.fvf-day[tabindex="0"]')?.focus(); return; }
        }
        trapTab(e, pop);
      });
      (body.querySelector('.fvf-day[tabindex="0"]') || body.querySelector('.fvf-cell.is-selected:not(:disabled)') || body.querySelector('.fvf-cell:not(:disabled)') || title).focus();
    }
    btn.addEventListener('click', () => (open && open.trigger === btn) ? closePop(true) : openCal());
    btn.addEventListener('keydown', e => { if (e.key === 'ArrowDown' && !(open && open.trigger === btn)) { e.preventDefault(); openCal(); } });
    render();
  }

  /* ---------- date limits that make sense for an arrival card ---------- */
  function applyLimits(root) {
    const t = todayIso();
    root.querySelectorAll('input[type=date][name=dob]').forEach(i => {
      i.max = t; if (!i.min) i.min = '1900-01-01';
      i.dataset.fvfView = 'years'; if (!i.dataset.fvfStart) i.dataset.fvfStart = '1990-06-15';
    });
    root.querySelectorAll('input[type=date][name=passportExpiry]').forEach(i => { i.min = t; if (!i.max) i.max = `${new Date().getFullYear() + 15}-12-31`; });
    const arr = root.querySelector('input[type=date][name=arrDate]'), ret = root.querySelector('input[type=date][name=retDate]');
    if (arr) arr.min = t;
    if (ret) {
      ret.min = (arr && arr.value) || t;
      if (arr && !arr.dataset.fvfLink) {
        arr.dataset.fvfLink = '1';
        arr.addEventListener('change', () => {
          ret.min = arr.value || t;
          if (ret.value && arr.value && ret.value < arr.value) { ret.value = ''; fire(ret); }
        });
      }
    }
  }

  /* ---------- passport auto-fill (read on this device by js/passport_reader.js) ---------- */
  const FILL = ['firstName', 'lastName', 'dob', 'gender', 'passportNumber', 'passportExpiry'];
  let queue = Promise.resolve();
  function passportStatus(input, text, tone) {
    const box = input.closest('.ac-upload-box');
    const s = box && box.querySelector('[data-passport-status]');
    if (s) s.textContent = text;
    if (box) ['busy', 'done', 'warn'].forEach(k => box.classList.toggle('is-' + k, tone === k));
  }
  async function readPassport(input) {
    const file = input.files && input.files[0]; if (!file) return;
    const block = input.closest('.traveler-block, .ac-traveler-block') || input.closest('form') || document;
    const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
    if (!isPdf && !/^image\/(jpeg|png|webp)$/i.test(file.type)) { passportStatus(input, 'Please use a JPG or PNG photo, or a PDF, of the passport photo page.', 'warn'); return; }
    if (file.size > 15 * 1024 * 1024) { passportStatus(input, 'That file is over 15 MB. Please use a smaller photo.', 'warn'); return; }
    if (location.protocol === 'file:') { passportStatus(input, 'Attached. Reading only works when the site is opened from a web address (run python3 server.py).', 'warn'); return; }
    if (!window.FlyvisPassportReader) { passportStatus(input, `Attached ${file.name}. Please type the details below.`, 'warn'); return; }
    if (input._fvfJob) input._fvfJob.canceled = true;
    const job = { canceled: false, worker: null }; input._fvfJob = job;
    passportStatus(input, 'Getting the reader ready…', 'busy');
    const task = async () => {
      if (job.canceled) return;
      let timer;
      try {
        passportStatus(input, 'Reading your passport…', 'busy');
        const result = await Promise.race([
          window.FlyvisPassportReader.read(file, job, p => { if (!job.canceled) passportStatus(input, `Reading your passport… ${p}%`, 'busy'); }),
          new Promise((_, reject) => { timer = setTimeout(() => { job.timedOut = true; if (job.worker) { job.worker.terminate().catch(() => {}); job.worker = null; } reject(Error('timeout')); }, 120000); })
        ]);
        if (job.canceled) return;
        const found = (result && result.fields) || {}, filled = [], kept = [];
        FILL.forEach(name => {
          const field = block.querySelector(`[name="${name}"]`), value = found[name];
          if (!field || !value) return;
          if (field.tagName === 'SELECT' && ![...field.options].some(o => o.value === value)) return;
          if (field.value && field.value !== value) { kept.push(name); return; }
          field.value = value; fire(field);
          const box = field.closest('.fvf-wrap') || field;
          box.classList.remove('fvf-filled'); void box.offsetWidth; box.classList.add('fvf-filled');
          filled.push(name);
        });
        const missing = FILL.filter(n => { const x = block.querySelector(`[name="${n}"]`); return x && x.required && !x.value; });
        const NAMES = { firstName: 'first name', lastName: 'last name', dob: 'date of birth', gender: 'gender', passportNumber: 'passport number', passportExpiry: 'expiry date' };
        const keptNote = kept.length ? ` We kept the ${kept.map(n => NAMES[n]).join(' and ')} you'd already entered.` : '';
        if (!filled.length && !kept.length) passportStatus(input, 'We couldn’t read the details clearly. Type them below, or try a sharper photo of the photo page.', 'warn');
        else passportStatus(input, `Filled ${filled.length} detail${filled.length === 1 ? '' : 's'} from your passport.${keptNote}${missing.length ? ' Please add the rest.' : ''} Check them before you submit.`, 'done');
      } catch (err) {
        if (!job.canceled) passportStatus(input, 'Passport attached, but we couldn’t read it. Type the details below, or try a clearer copy.', 'warn');
      } finally { clearTimeout(timer); }
    };
    const run = queue.then(task, task); queue = run.catch(() => {}); await run;
  }

  /* ---------- province / state picker (type to search; list per country from assets/data/regions.json) ---------- */
  let regionsPromise = null;
  const loadRegions = () => regionsPromise || (regionsPromise = fetch('assets/data/regions.json', { cache: 'no-cache' })
    .then(r => r.ok ? r.json() : { regions: {} }).then(d => d.regions || {}).catch(() => { regionsPromise = null; return {}; }));
  const fold = s => String(s || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  function enhanceRegion(input) {
    if (input.dataset.fvf) return; input.dataset.fvf = '1';
    const scope = input.closest('[data-fvf-scope]') || input.form || document.body;
    const field = input.closest('.ac-field'), label = field && field.querySelector('label');
    const wrap = el('div', 'fvf-wrap fvf-region-wrap'); input.parentNode.insertBefore(wrap, input); wrap.appendChild(input);
    wrap.insertAdjacentHTML('beforeend', `<span class="fvf-icon fvf-region-icon" aria-hidden="true">${ICON_DOWN}</span>`);
    input.setAttribute('role', 'combobox'); input.setAttribute('aria-autocomplete', 'list'); input.setAttribute('aria-expanded', 'false'); input.autocomplete = 'off';
    let list = null, kind = 'Province', country = '', code = '', active = -1, shown = [];
    const term = () => kind.toLowerCase();
    async function refresh() {
      const cc = String(scope.dataset.countryCode || '').toUpperCase(), name = scope.dataset.countryName || '';
      if (cc === code && name === country && list !== undefined) return;
      code = cc; country = name;
      const all = await loadRegions(); const entry = all[cc];
      list = entry ? entry.r : null; kind = entry ? entry.t : 'Region';
      if (label) label.innerHTML = (list ? `${kind}${country ? ' in ' + country.replace(/[<>&]/g, '') : ''}` : `City or region${country ? ' in ' + country.replace(/[<>&]/g, '') : ''}`) + (input.required ? ' <span class="req">*</span>' : '');
      input.placeholder = list ? `Start typing to find your ${term()}` : 'e.g. the city you are staying in';
      wrap.classList.toggle('has-list', !!list);
      validate();
    }
    function validate() {
      if (!list || !input.value.trim()) { input.setCustomValidity(''); return true; }
      const hit = list.find(n => fold(n) === fold(input.value));
      if (hit) { if (hit !== input.value) input.value = hit; input.setCustomValidity(''); return true; }
      input.setCustomValidity(`Please choose a ${term()} from the list.`); return false;
    }
    const matches = q => {
      if (!list) return [];
      const f = fold(q); if (!f) return list.slice();
      const starts = [], words = [], contains = [];
      list.forEach(n => { const x = fold(n); if (x.startsWith(f)) starts.push(n); else if (x.split(' ').some(w => w.startsWith(f))) words.push(n); else if (x.includes(f)) contains.push(n); });
      return starts.concat(words, contains);
    };
    function openList() {
      if (!list) return;
      shown = matches(input.value);
      const pop = el('div', 'fvf-pop fvf-list'); pop.setAttribute('role', 'listbox'); pop.id = input.id ? input.id + '-list' : uid('fvf-rg-');
      input.setAttribute('aria-controls', pop.id);
      if (!shown.length) { pop.appendChild(el('div', 'fvf-empty', `No ${term()} matches “${input.value.trim()}”. Check the spelling, or pick from the list.`)); }
      shown.slice(0, 200).forEach((n, i) => {
        const it = el('div', 'fvf-option', n); it.setAttribute('role', 'option'); it.id = pop.id + '-' + i;
        if (fold(n) === fold(input.value)) { it.classList.add('is-selected'); it.setAttribute('aria-selected', 'true'); }
        it.addEventListener('mousedown', e => { e.preventDefault(); choose(n); });
        pop.appendChild(it);
      });
      active = -1;
      if (open && open.trigger === input) { open.pop.replaceWith(pop); open.pop = pop; place(pop, input); }
      else showPop(pop, input, null);
      input.setAttribute('aria-expanded', 'true');
    }
    function setActive(i) {
      if (!open || open.trigger !== input) return;
      const items = [...open.pop.querySelectorAll('.fvf-option')]; if (!items.length) return;
      active = (i + items.length) % items.length;
      items.forEach((x, k) => x.classList.toggle('is-active', k === active));
      input.setAttribute('aria-activedescendant', items[active].id); items[active].scrollIntoView({ block: 'nearest' });
    }
    function choose(n) { input.value = n; validate(); fire(input); closePop(false); input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); wrap.classList.remove('is-invalid'); }
    input.addEventListener('focus', async () => { await refresh(); openList(); });
    input.addEventListener('click', async () => { await refresh(); if (!(open && open.trigger === input)) openList(); });
    input.addEventListener('input', () => { if (list) openList(); input.setCustomValidity(''); });
    input.addEventListener('keydown', e => {
      const isOpen = open && open.trigger === input;
      if (e.key === 'ArrowDown') { e.preventDefault(); if (!isOpen) openList(); setActive(active + 1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); if (isOpen) setActive(active - 1); }
      else if (e.key === 'Enter' && isOpen) { const items = open.pop.querySelectorAll('.fvf-option'); const pick = items[active] || (items.length === 1 ? items[0] : null); if (pick) { e.preventDefault(); choose(pick.textContent); } }
      else if (e.key === 'Tab' && isOpen) closePop(false);
    });
    input.addEventListener('blur', () => { setTimeout(() => { if (!(open && open.trigger === input)) { input.setAttribute('aria-expanded', 'false'); if (!validate()) wrap.classList.add('is-invalid'); else wrap.classList.remove('is-invalid'); } }, 150); });
    input.addEventListener('invalid', () => wrap.classList.add('is-invalid'));
    new MutationObserver(() => refresh()).observe(scope, { attributes: true, attributeFilter: ['data-country-code', 'data-country-name'] });
    list = undefined; refresh();
  }

  /* ---------- wiring ---------- */
  function enhance(root) {
    root = root || document;
    applyLimits(root);
    root.querySelectorAll('select.ac-select').forEach(enhanceSelect);
    root.querySelectorAll('input.ac-input[type=date]').forEach(enhanceDate);
    root.querySelectorAll('input[data-fvf-regions]').forEach(enhanceRegion);
    root.querySelectorAll('input[type=file][data-passport-fill]').forEach(i => {
      if (i.dataset.fvfFile) return; i.dataset.fvfFile = '1';
      i.addEventListener('change', () => readPassport(i));
    });
  }
  function start() {
    document.querySelectorAll('[data-fvf-scope]').forEach(scope => {
      enhance(scope);
      new MutationObserver(list => { if (list.some(m => m.addedNodes.length)) enhance(scope); }).observe(scope, { childList: true, subtree: true });
    });
  }
  window.FlyvisFields = { enhance, readPassport };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
