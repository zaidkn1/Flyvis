/* Guide page arrival, continuing the homepage disc "opening": the full-screen photo closes into
   this page's photo frame while the page is zoomed in, then the camera pulls back to the whole page.
   Every frame only changes transforms and a clip, so it stays smooth. */
(() => {
  'use strict';
  const root = document.documentElement;
  let a = null;
  try { a = JSON.parse(sessionStorage.getItem('flyvis-arrive') || 'null'); sessionStorage.removeItem('flyvis-arrive'); } catch (_) {}
  if (!a || !root.classList.contains('dg-arriving') || Date.now() - (a.t || 0) > 15000) { root.classList.remove('dg-arriving'); return; }

  const src = String(a.img).replace(/"/g, '');
  const cover = document.createElement('div');
  cover.className = 'dg-arrive';
  cover.innerHTML = `<img src="${src}" alt=""><span>${String(a.name || '').replace(/[<&>"]/g, '')}</span>`;
  document.body.appendChild(cover);
  root.classList.remove('dg-arriving');
  root.classList.add('dg-arrived');
  const pic = cover.querySelector('img'), label = cover.querySelector('span');
  label.animate([{ opacity: 1 }, { opacity: 0, transform: 'translate(-50%,-14px)' }], { duration: 420, easing: 'ease-out', fill: 'forwards' });

  const easeInOut = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  const lerp = (x, y, t) => x + (y - x) * t;
  const fail = () => { cover.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 400, fill: 'forwards' }).onfinish = () => cover.remove(); };
  const t0 = performance.now();
  (function wait() {
    const frame = document.querySelector('.guide-photo'), img = frame?.querySelector('img'), page = document.getElementById('destination-guide');
    if (frame && img && page) return run(frame, img, page);
    if (performance.now() - t0 > 2500) return fail();
    requestAnimationFrame(wait);
  })();

  async function run(frame, img, page) {
    try { await Promise.all([img.decode(), pic.decode()]); } catch (_) {}
    const vw = innerWidth, vh = innerHeight;
    page.style.transform = 'none';
    const r = frame.getBoundingClientRect();
    const fit = getComputedStyle(img).objectPosition;
    pic.style.objectPosition = fit;
    const S = Math.max(1.3, Math.min(2.4, vw * .78 / r.width, vh * .82 / r.height));
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const pr = page.getBoundingClientRect();
    page.style.transformOrigin = `${cx - pr.left}px ${cy - pr.top}px`;
    const zoomed = `translate(${vw / 2 - cx}px,${vh / 2 - cy}px) scale(${S})`;
    page.style.transform = zoomed;
    const rad = parseFloat(getComputedStyle(frame).borderBottomLeftRadius) || 0, radS = parseFloat(getComputedStyle(frame).borderTopLeftRadius) || 0;
    const zw = r.width * S, zh = r.height * S, zl = vw / 2 - zw / 2, zt = vh / 2 - zh / 2;
    // Photo "cover" crop for a box, relative to the full-screen crop, so the end frame matches the page's photo exactly.
    const nw = pic.naturalWidth || vw, nh = pic.naturalHeight || vh, k0 = Math.max(vw / nw, vh / nh);
    const D = 1000;
    const step = now => {
      const t = Math.min(1, (now - start) / D), e = easeInOut(t);
      const fr = frame.getBoundingClientRect();   // follow the frame live, in case the page settles mid-way
      const l = lerp(0, fr.left, e), tp = lerp(0, fr.top, e), w = lerp(vw, fr.width, e), h = lerp(vh, fr.height, e);
      const rr = lerp(0, radS * S, e), rb = lerp(0, rad * S, e);
      cover.style.clipPath = `inset(${tp}px ${vw - l - w}px ${vh - tp - h}px ${l}px round ${rr}px ${rr}px ${rr}px ${rb}px)`;
      const k = Math.max(w / nw, h / nh) * lerp(1.06, 1, e);
      pic.style.transform = `translate(${l + w / 2 - vw / 2}px,${tp + h / 2 - vh / 2}px) scale(${k / k0})`;
      if (t < 1) requestAnimationFrame(step); else handOver();
    };
    const start = performance.now();
    requestAnimationFrame(step);

    async function handOver() {
      await cover.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, easing: 'linear', fill: 'forwards' }).finished.catch(() => {});
      cover.remove();
      const zoom = page.animate([{ transform: zoomed }, { transform: 'translate(0px,0px) scale(1)' }], { duration: 1300, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'forwards' });
      await zoom.finished.catch(() => {});
      zoom.cancel(); page.style.transform = ''; page.style.transformOrigin = '';
      // Keep the frame exactly as it landed (no tilt or slide-in replaying afterwards).
    }
  }
})();
