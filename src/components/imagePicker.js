// Image URL list for the submit form: paste/type URLs, drag images in from other web pages,
// reorder, remove. Thumbnails are WebP previews through the image proxy.
import { html, esc } from '../lib/dom.js';
import { MAX_IMAGES, webp, isHttpUrl, urlsFromTransfer } from '../lib/images.js';
import { toast } from '../lib/ui.js';

export function imagePicker(initial = [], initialCaptions = []) {
  let list = [...initial];
  // an optional caption per image, in the same order
  let caps = list.map((_, i) => initialCaptions[i] || '');
  const el = html(`<div class="imgpick">
    <div class="imgpick__drop" tabindex="0">
      <div class="imgpick__drop-in">
        <span class="imgpick__ico">🖼</span>
        <b>Drag images here from another web page</b>
        <small class="muted">or paste image links below. Files from your computer can't be added: upload them somewhere first (e.g. Imgur, Discord, Catbox), then use their link.</small>
      </div>
    </div>
    <div class="field__row">
      <input class="input" type="url" placeholder="https://…/picture.png" aria-label="Image URL">
      <button type="button" class="btn btn--ghost" data-add>Add image</button>
    </div>
    <ol class="imgpick__list"></ol>
    <small class="field__hint imgpick__count"></small>
  </div>`);
  const drop = el.querySelector('.imgpick__drop');
  const input = el.querySelector('input');
  const listEl = el.querySelector('.imgpick__list');
  const countEl = el.querySelector('.imgpick__count');

  function draw() {
    listEl.innerHTML = list
      .map((u, i) => `<li class="imgpick__item" data-i="${i}">
        <img src="${esc(webp(u, 320))}" data-src="${esc(u)}" alt="" loading="lazy" referrerpolicy="no-referrer">
        <span class="imgpick__n">${i + 1}${i === 0 ? ' · cover' : ''}</span>
        <span class="imgpick__btns">
          <button type="button" data-mv="-1" ${i === 0 ? 'disabled' : ''} aria-label="Move left">◀</button>
          <button type="button" data-mv="1" ${i === list.length - 1 ? 'disabled' : ''} aria-label="Move right">▶</button>
          <button type="button" data-rm aria-label="Remove image">✕</button>
        </span>
        <span class="imgpick__url" title="${esc(u)}">${esc(u.replace(/^https?:\/\//, ''))}</span>
        <input class="imgpick__cap" data-cap="${i}" maxlength="200" placeholder="Caption (optional)" aria-label="Caption for image ${i + 1}" value="${esc(caps[i] || '')}">
      </li>`)
      .join('');
    countEl.textContent = list.length ? `${list.length}/${MAX_IMAGES} images${list.length > 1 ? ' · shown as a gallery' : ''}` : `Up to ${MAX_IMAGES} images.`;
    input.disabled = list.length >= MAX_IMAGES;
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function add(urls) {
    let added = 0;
    for (const raw of urls) {
      const u = raw.trim();
      if (!u) continue;
      if (/^(data|blob):/i.test(u)) { toast('That image has no web address. Upload it somewhere first, then use its link.', 'error'); continue; }
      if (!isHttpUrl(u)) { toast(`Not a valid image link: ${u.slice(0, 60)}`, 'error'); continue; }
      if (list.includes(u)) continue;
      if (list.length >= MAX_IMAGES) { toast(`An entry can have up to ${MAX_IMAGES} images.`, 'error'); break; }
      list.push(u);
      caps.push('');
      added++;
    }
    if (added) draw();
    return added;
  }

  const addFromInput = () => {
    if (add(input.value.split(/\s+/))) input.value = '';
  };
  el.querySelector('[data-add]').addEventListener('click', addFromInput);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); addFromInput(); }
  });

  // drag & drop
  let depth = 0;
  drop.addEventListener('dragenter', (e) => { e.preventDefault(); depth++; drop.classList.add('is-over'); });
  drop.addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; drop.classList.remove('is-over'); } });
  drop.addEventListener('dragover', (e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; });
  function fromTransfer(dt) {
    const { urls, localFiles } = urlsFromTransfer(dt);
    if (urls.length) {
      const n = add(urls);
      if (n) toast(`Added ${n} image${n === 1 ? '' : 's'}`);
    } else if (localFiles) {
      toast("Files from your computer can't be added. Upload them somewhere first, then paste the link.", 'error');
    } else {
      toast('No image link found in what was dropped.', 'error');
    }
  }
  drop.addEventListener('drop', (e) => {
    e.preventDefault();
    e.stopPropagation();
    depth = 0;
    drop.classList.remove('is-over');
    fromTransfer(e.dataTransfer);
  });
  // paste anywhere in the drop zone
  drop.addEventListener('paste', (e) => {
    const { urls, localFiles } = urlsFromTransfer(e.clipboardData);
    e.preventDefault();
    if (urls.length) add(urls);
    else if (localFiles) toast("Copied image data has no link. Use “Copy image address” instead.", 'error');
  });

  listEl.addEventListener('click', (e) => {
    const item = e.target.closest('[data-i]');
    if (!item) return;
    const i = +item.dataset.i;
    const mv = e.target.closest('[data-mv]');
    if (mv) {
      const j = i + +mv.dataset.mv;
      [list[i], list[j]] = [list[j], list[i]];
      [caps[i], caps[j]] = [caps[j], caps[i]];
      draw();
    } else if (e.target.closest('[data-rm]')) {
      list.splice(i, 1);
      caps.splice(i, 1);
      draw();
    }
  });

  listEl.addEventListener('input', (e) => {
    const box = e.target.closest('[data-cap]');
    if (box) caps[+box.dataset.cap] = box.value;
  });
  // Enter in a caption shouldn't submit the form
  listEl.addEventListener('keydown', (e) => e.key === 'Enter' && e.target.closest('[data-cap]') && e.preventDefault());

  draw();
  return {
    el,
    /** Handle a drop that landed elsewhere on the page. */
    fromTransfer,
    flash() {
      drop.scrollIntoView({ behavior: 'smooth', block: 'center' });
      drop.classList.add('is-over');
      setTimeout(() => drop.classList.remove('is-over'), 700);
    },
    /** Captions, in the same order as value. */
    get captions() {
      return list.map((_, i) => (caps[i] || '').trim());
    },
    get value() {
      if (input.value.trim()) addFromInput();
      return [...list];
    },
  };
}
