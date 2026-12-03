// Image gallery for an entry: main viewer + thumbnail strip, full-screen lightbox,
// WebP display, download in the original format.
import { html, esc } from '../lib/dom.js';
import { webp, webpFallback, downloadOriginal } from '../lib/images.js';
import { openModal } from '../lib/modal.js';
import { toast, hostOf } from '../lib/ui.js';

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
    const how = await downloadOriginal(url);
    toast(DL_MSG[how]);
  } finally {
    btn.disabled = false;
    btn.innerHTML = label;
  }
}

export function gallery(images, { title = '' } = {}) {
  let cur = 0;
  const multi = images.length > 1;
  const el = html(`<section class="gallery ${multi ? '' : 'gallery--single'}" aria-label="Images">
    <div class="gallery__stage">
      <button class="gallery__main" aria-label="View full size"><img alt="" decoding="async" referrerpolicy="no-referrer"></button>
      ${multi ? `<button class="gallery__nav gallery__nav--prev" aria-label="Previous image">‹</button><button class="gallery__nav gallery__nav--next" aria-label="Next image">›</button>` : ''}
      <div class="gallery__bar">
        ${multi ? `<span class="gallery__pos"></span>` : '<span></span>'}
        <span class="gallery__tools">
          <a class="gallery__tool" target="_blank" rel="noopener nofollow ugc" data-orig title="Open the original image">↗ Original</a>
          <button class="gallery__tool" data-dl title="Download in the original file format">⤓ Download</button>
        </span>
      </div>
    </div>
    ${multi ? `<ol class="gallery__thumbs">${images.map((u, i) => `<li><button data-i="${i}" aria-label="Image ${i + 1}"><img src="${esc(webp(u, 240))}" data-src="${esc(u)}" alt="" loading="lazy" referrerpolicy="no-referrer"></button></li>`).join('')}</ol>` : ''}
  </section>`);

  const mainImg = el.querySelector('.gallery__main img');
  mainImg.addEventListener('error', () => webpFallback(mainImg));
  function show(i) {
    cur = (i + images.length) % images.length;
    const u = images[cur];
    mainImg.dataset.src = u;
    mainImg.classList.remove('is-broken');
    mainImg.parentElement.classList.remove('img-blocked');
    mainImg.src = webp(u, 1600);
    mainImg.alt = `${title} (image ${cur + 1} of ${images.length})`;
    el.querySelector('[data-orig]').href = u;
    el.querySelector('[data-orig]').title = `Open the original on ${hostOf(u)}`;
    const pos = el.querySelector('.gallery__pos');
    if (pos) pos.textContent = `${cur + 1} / ${images.length}`;
    el.querySelectorAll('.gallery__thumbs button').forEach((b) => b.classList.toggle('is-on', +b.dataset.i === cur));
    el.querySelector(`.gallery__thumbs [data-i="${cur}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  el.addEventListener('click', (e) => {
    const t = e.target;
    if (t.closest('.gallery__nav--prev')) show(cur - 1);
    else if (t.closest('.gallery__nav--next')) show(cur + 1);
    else if (t.closest('.gallery__thumbs [data-i]')) show(+t.closest('[data-i]').dataset.i);
    else if (t.closest('[data-dl]')) download(t.closest('[data-dl]'), images[cur]);
    else if (t.closest('.gallery__main')) lightbox(images, cur, { title, onMove: show });
  });

  show(0);
  return el;
}

/** Full-screen viewer with arrow keys and swipe. */
export function lightbox(images, start = 0, { title = '', onMove } = {}) {
  let cur = start;
  const multi = images.length > 1;
  const box = html(`<div class="lightbox">
    <img class="lightbox__img" alt="" referrerpolicy="no-referrer">
    ${multi ? `<button class="lightbox__nav lightbox__nav--prev" aria-label="Previous image">‹</button><button class="lightbox__nav lightbox__nav--next" aria-label="Next image">›</button>` : ''}
    <div class="lightbox__bar">
      <span class="lightbox__pos"></span>
      <a class="gallery__tool" target="_blank" rel="noopener nofollow ugc" data-orig>↗ Original</a>
      <button class="gallery__tool" data-dl>⤓ Download</button>
    </div>
  </div>`);
  const img = box.querySelector('.lightbox__img');
  img.addEventListener('error', () => webpFallback(img));
  const show = (i) => {
    cur = (i + images.length) % images.length;
    img.dataset.src = images[cur];
    img.classList.remove('is-broken');
    box.classList.remove('img-blocked');
    img.src = webp(images[cur], 2560);
    img.alt = `${title} (image ${cur + 1} of ${images.length})`;
    box.querySelector('[data-orig]').href = images[cur];
    box.querySelector('.lightbox__pos').textContent = multi ? `${cur + 1} / ${images.length}` : '';
    onMove?.(cur);
  };
  const onKey = (e) => {
    if (!multi) return;
    if (e.key === 'ArrowLeft') show(cur - 1);
    if (e.key === 'ArrowRight') show(cur + 1);
  };
  addEventListener('keydown', onKey);
  const m = openModal({ content: box, className: 'modal--lightbox', onClose: () => removeEventListener('keydown', onKey) });
  box.addEventListener('click', (e) => {
    if (e.target.closest('.lightbox__nav--prev')) show(cur - 1);
    else if (e.target.closest('.lightbox__nav--next')) show(cur + 1);
    else if (e.target.closest('[data-dl]')) download(e.target.closest('[data-dl]'), images[cur]);
    else if (e.target === box) m.close();
  });
  let sx = null;
  box.addEventListener('pointerdown', (e) => (sx = e.clientX));
  box.addEventListener('pointerup', (e) => {
    if (sx == null || !multi) return;
    const d = e.clientX - sx;
    sx = null;
    if (Math.abs(d) > 60) show(cur + (d < 0 ? 1 : -1));
  });
  show(start);
}
