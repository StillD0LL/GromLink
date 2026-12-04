// Entry images: one picture shown large, or a set shown as a justified grid (rows fill the
// width, each picture keeps its shape). Clicking opens the viewer: swipe, arrow keys, pinch,
// wheel or double-click to zoom, "Image 3 of 8", the next picture preloaded.
// Spoiler entries start blurred until someone clicks "Show".
import { html, esc } from '../lib/dom.js';
import { webp, imgAttrs, imageMeta, extOf, webpFallback, downloadOriginal } from '../lib/images.js';
import { openModal } from '../lib/modal.js';
import { toast, hostOf } from '../lib/ui.js';
import { copyText } from '../lib/share.js';

const DL_MSG = {
  original: 'Downloaded the original file',
  proxy: 'Downloaded in the original format',
  opened: 'Opened the original image in a new tab: right-click it and choose “Save image as”.',
};

async function download(btn, url) {
  btn.disabled = true;
  const label = btn.innerHTML;
  btn.innerHTML = 'Downloading…';
  try {
    toast(DL_MSG[await downloadOriginal(url)]);
  } finally {
    btn.disabled = false;
    btn.innerHTML = label;
  }
}

/** "2048×2732 · PNG · pbs.twimg.com": the type and host at once, the size when the proxy answers. */
function infoLine(target, url) {
  const host = hostOf(url);
  const put = (m) => {
    target.textContent = [m?.width ? `${m.width}×${m.height}` : '', m?.format || extOf(url), host].filter(Boolean).join(' · ');
  };
  put(null);
  target.dataset.for = url;
  imageMeta(url).then((m) => m && target.dataset.for === url && put(m));
}

const spoilerCover = (n) => `<div class="spoiler-cover"><button type="button" class="btn btn--ghost" data-reveal>
  <b>⚠ Spoiler or sensitive</b><small>Show the ${n > 1 ? `${n} images` : "image"}</small></button></div>`;

/**
 * gallery(images, { title, captions, spoiler, hero, onOpen }) → element.
 * hero: the picture is the page (image entries), shown larger on a dark stage.
 * onOpen(i | null): called when the viewer moves to image i, and with null when it closes.
 * linkFor(i): the link the viewer's 🔗 button copies for image i.
 */
export function gallery(images, { title = '', captions = [], spoiler = false, hero = false, onOpen, linkFor } = {}) {
  const multi = images.length > 1;
  const cap = (i) => (captions[i] || '').trim();
  const many = images.length > 4;
  const el = html(`<section class="gallery ${multi ? 'gallery--grid' : 'gallery--single'} ${hero ? 'gallery--hero' : ''} ${spoiler ? 'is-spoiler' : ''}" aria-label="Images">
    ${multi
      ? `<div class="jg ${many ? '' : 'jg--few'}">${images.map((u, i) => `<button type="button" class="jg__item" data-i="${i}" aria-label="View image ${i + 1} of ${images.length}${cap(i) ? `: ${esc(cap(i))}` : ''}">
          <img class="js-ratio" ${imgAttrs(u, [320, 480, 720, 1080], many ? '(max-width: 700px) 50vw, 360px' : '(max-width: 700px) 100vw, 600px')} alt="${esc(cap(i))}" loading="lazy" decoding="async">
          ${cap(i) ? `<span class="jg__cap">${esc(cap(i))}</span>` : ''}
        </button>`).join('')}</div>`
      : `<figure class="gallery__one">
          <button type="button" class="gallery__main" data-i="0" aria-label="View full size">
            <img ${imgAttrs(images[0], [720, 1080, 1600, 2400], hero ? 'min(100vw, 1300px)' : '(max-width: 900px) 100vw, 800px')} alt="${esc(cap(0) || title)}" decoding="async">
          </button>
          ${cap(0) ? `<figcaption class="gallery__cap">${esc(cap(0))}</figcaption>` : ''}
        </figure>`}
    ${spoiler ? spoilerCover(images.length) : ''}
    <div class="gallery__foot">
      <span class="gallery__info muted">${multi ? `${images.length} images · click one to view it full size` : ''}</span>
      ${multi ? '' : `<span class="gallery__tools">
        <a class="gallery__tool" href="${esc(images[0])}" target="_blank" rel="noopener nofollow ugc" title="Open the original on ${esc(hostOf(images[0]))}">↗ Original</a>
        <button type="button" class="gallery__tool" data-dl title="Download in the original file format">⤓ Download</button>
      </span>`}
    </div>
  </section>`);

  if (!multi) infoLine(el.querySelector('.gallery__info'), images[0]);

  const open = (i) => lightbox(images, i, { title, captions, linkFor, onMove: onOpen, onClose: () => onOpen?.(null) });
  el.addEventListener('click', (ev) => {
    const t = ev.target;
    if (t.closest('[data-reveal]')) return el.classList.remove('is-spoiler');
    if (el.classList.contains('is-spoiler')) return;
    if (t.closest('[data-dl]')) return download(t.closest('[data-dl]'), images[0]);
    const item = t.closest('[data-i]');
    if (item) open(+item.dataset.i);
  });
  return Object.assign(el, {
    /** Open the viewer at image i (from a ?i= link). Spoilers first ask to be shown. */
    openAt(i) {
      if (!(i >= 0 && i < images.length)) return;
      if (el.classList.contains('is-spoiler')) {
        el.scrollIntoView({ block: 'center' });
        el.querySelector('[data-reveal]').addEventListener('click', () => open(i), { once: true });
      } else open(i);
    },
  });
}

/** Full-screen viewer. */
export function lightbox(images, start = 0, { title = '', captions = [], linkFor, onMove, onClose } = {}) {
  let cur = start;
  const multi = images.length > 1;
  const box = html(`<div class="lightbox">
    <div class="lightbox__top">
      <span class="lightbox__pos" aria-live="polite"></span>
      <span class="lightbox__zoom muted" hidden></span>
    </div>
    <div class="lightbox__view"><img class="lightbox__img" alt="" draggable="false"></div>
    ${multi ? `<button class="lightbox__nav lightbox__nav--prev" aria-label="Previous image">‹</button><button class="lightbox__nav lightbox__nav--next" aria-label="Next image">›</button>` : ''}
    <div class="lightbox__bar">
      <p class="lightbox__cap" hidden></p>
      <div class="lightbox__row">
        <span class="lightbox__info muted"></span>
        <span class="lightbox__tools">
          ${multi ? '<button class="gallery__tool" data-link title="Copy a link that opens this image">🔗 Link</button>' : ''}
          <a class="gallery__tool" target="_blank" rel="noopener nofollow ugc" data-orig>↗ Original</a>
          <button class="gallery__tool" data-dl>⤓ Download</button>
        </span>
      </div>
    </div>
  </div>`);
  const view = box.querySelector('.lightbox__view');
  const img = box.querySelector('.lightbox__img');
  const SIZES = [1080, 1600, 2400, 3200];
  img.sizes = '100vw';

  // ---- zoom and pan: screen point = t + s × image point (from the view's centre)
  let s = 1, tx = 0, ty = 0;
  const zoomLbl = box.querySelector('.lightbox__zoom');
  const apply = (animate = false) => {
    // keep the picture on screen: it can move only as far as it is larger than its resting size
    const mx = (img.offsetWidth * (s - 1)) / 2, my = (img.offsetHeight * (s - 1)) / 2;
    tx = Math.max(-mx, Math.min(mx, tx));
    ty = Math.max(-my, Math.min(my, ty));
    img.style.transition = animate ? 'transform 0.2s ease' : 'none';
    img.style.transform = `translate(${tx}px, ${ty}px) scale(${s})`;
    box.classList.toggle('is-zoomed', s > 1.01);
    zoomLbl.hidden = s <= 1.01;
    zoomLbl.textContent = `${Math.round(s * 100)}%`;
  };
  const centre = () => {
    const r = view.getBoundingClientRect();
    return [r.left + r.width / 2, r.top + r.height / 2];
  };
  // zoom to `to`, keeping the picture point under (x, y) in place
  const zoomAt = (to, x, y, animate) => {
    to = Math.max(1, Math.min(6, to));
    const [cx, cy] = centre();
    const px = x - cx, py = y - cy;
    tx = px - ((px - tx) / s) * to;
    ty = py - ((py - ty) / s) * to;
    s = to;
    if (s === 1) tx = ty = 0;
    apply(animate);
  };
  const resetZoom = () => { s = 1; tx = ty = 0; apply(); };

  // ---- showing an image
  const preload = (i) => {
    const u = images[(i + images.length) % images.length];
    const p = new Image();
    p.sizes = '100vw';
    p.srcset = SIZES.map((w) => `${webp(u, w)} ${w}w`).join(', ');
  };
  const show = (i) => {
    cur = (i + images.length) % images.length;
    const u = images[cur];
    resetZoom();
    img.classList.remove('is-broken');
    box.classList.remove('img-blocked');
    img._failedSrc = null;
    img.dataset.src = u;
    img.sizes = '100vw';
    img.srcset = SIZES.map((w) => `${webp(u, w)} ${w}w`).join(', ');
    img.src = webp(u, 1600);
    img.alt = captions[cur] || `${title} (image ${cur + 1} of ${images.length})`;
    box.querySelector('[data-orig]').href = u;
    box.querySelector('.lightbox__pos').textContent = multi ? `Image ${cur + 1} of ${images.length}` : '';
    const capEl = box.querySelector('.lightbox__cap');
    capEl.textContent = captions[cur] || '';
    capEl.hidden = !captions[cur];
    infoLine(box.querySelector('.lightbox__info'), u);
    if (multi) { preload(cur + 1); preload(cur - 1); }
    onMove?.(cur);
  };
  img.addEventListener('error', () => webpFallback(img));

  const onKey = (e) => {
    if (e.target.closest?.('input, textarea')) return;
    if (multi && e.key === 'ArrowLeft') show(cur - 1);
    else if (multi && e.key === 'ArrowRight') show(cur + 1);
    else if (e.key === '+' || e.key === '=') zoomAt(s * 1.5, ...centre(), true);
    else if (e.key === '-') zoomAt(s / 1.5, ...centre(), true);
    else if (e.key === '0') { s = 1; tx = ty = 0; apply(true); }
    else return;
    e.preventDefault();
  };
  addEventListener('keydown', onKey);
  const m = openModal({
    content: box,
    className: 'modal--lightbox',
    onClose: () => { removeEventListener('keydown', onKey); onClose?.(); },
  });

  box.addEventListener('click', async (e) => {
    if (e.target.closest('.lightbox__nav--prev')) show(cur - 1);
    else if (e.target.closest('.lightbox__nav--next')) show(cur + 1);
    else if (e.target.closest('[data-dl]')) download(e.target.closest('[data-dl]'), images[cur]);
    else if (e.target.closest('[data-link]')) {
      const u = linkFor?.(cur) || location.href;
      toast((await copyText(u)) ? `Link to image ${cur + 1} copied` : 'Could not copy the link', 'info');
    }
  });

  // ---- pointer gestures: swipe to move, pinch / double-tap to zoom, drag to pan, tap the dark area to close
  const pts = new Map();
  let gesture = null; // { kind: 'swipe' | 'pan' | 'pinch', ... }
  let lastTap = { t: 0, x: 0, y: 0 };
  view.addEventListener('pointerdown', (e) => {
    if (e.button > 0) return;
    try { view.setPointerCapture(e.pointerId); } catch {}
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 2) {
      const [a, b] = [...pts.values()];
      gesture = { kind: 'pinch', d0: Math.hypot(a.x - b.x, a.y - b.y) || 1, s0: s, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, moved: true };
    } else if (pts.size === 1) {
      gesture = { kind: s > 1.01 ? 'pan' : 'swipe', x0: e.clientX, y0: e.clientY, tx0: tx, ty0: ty, moved: false };
    }
  });
  view.addEventListener('pointermove', (e) => {
    if (!pts.has(e.pointerId) || !gesture) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (gesture.kind === 'pinch' && pts.size === 2) {
      const [a, b] = [...pts.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      // follow the fingers' midpoint while scaling around it
      tx += mx - gesture.mx;
      ty += my - gesture.my;
      gesture.mx = mx;
      gesture.my = my;
      zoomAt(gesture.s0 * (d / gesture.d0), mx, my);
      return;
    }
    const dx = e.clientX - gesture.x0, dy = e.clientY - gesture.y0;
    if (Math.hypot(dx, dy) > 6) gesture.moved = true;
    if (gesture.kind === 'pan') {
      tx = gesture.tx0 + dx;
      ty = gesture.ty0 + dy;
      apply();
    } else if (gesture.kind === 'swipe' && multi && gesture.moved) {
      img.style.transition = 'none';
      img.style.transform = `translateX(${dx}px)`;
      img.style.opacity = String(1 - Math.min(Math.abs(dx) / 600, 0.5));
    }
  });
  const end = (e) => {
    if (!pts.has(e.pointerId)) return;
    pts.delete(e.pointerId);
    const g = gesture;
    if (!g) return;
    if (g.kind === 'pinch') {
      if (pts.size === 1) {
        // one finger still down: carry on as a pan
        const [p] = [...pts.values()];
        gesture = { kind: 'pan', x0: p.x, y0: p.y, tx0: tx, ty0: ty, moved: true };
      } else gesture = null;
      if (s < 1.05) { s = 1; tx = ty = 0; apply(true); }
      return;
    }
    gesture = null;
    if (e.type === 'pointercancel') return resetSwipe();
    const dx = e.clientX - g.x0;
    if (g.kind === 'swipe' && multi && g.moved && Math.abs(dx) > 60) {
      img.style.opacity = '';
      return show(cur + (dx < 0 ? 1 : -1));
    }
    if (g.kind === 'swipe') resetSwipe();
    if (g.moved) return;
    // a tap: double-tap zooms in or out; a single tap outside the picture closes
    const now = performance.now();
    if (now - lastTap.t < 320 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 30) {
      lastTap.t = 0;
      clearTimeout(lastTap.timer);
      if (s > 1.01) { s = 1; tx = ty = 0; apply(true); }
      else zoomAt(2.5, e.clientX, e.clientY, true);
      return;
    }
    const onPicture = e.target === img;
    lastTap = { t: now, x: e.clientX, y: e.clientY, timer: !onPicture && s <= 1.01 ? setTimeout(() => m.close(), 330) : 0 };
  };
  const resetSwipe = () => {
    img.style.transition = 'transform 0.2s ease, opacity 0.2s';
    img.style.transform = `translate(${tx}px, ${ty}px) scale(${s})`;
    img.style.opacity = '';
  };
  view.addEventListener('pointerup', end);
  view.addEventListener('pointercancel', end);
  view.addEventListener('wheel', (e) => {
    e.preventDefault();
    zoomAt(s * Math.exp(-e.deltaY * 0.0018), e.clientX, e.clientY);
  }, { passive: false });

  show(start);
  return m;
}
