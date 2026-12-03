// Generic overlay/modal.
import { html } from './dom.js';

const stack = [];

/**
 * open({ content: Element|string, className, onClose })
 * returns { el, close }
 */
export function openModal({ content, className = '', onClose } = {}) {
  const el = html(`
    <div class="modal ${className}" role="dialog" aria-modal="true">
      <div class="modal__backdrop"></div>
      <div class="modal__body"></div>
      <button class="modal__close" aria-label="Close"></button>
    </div>`);
  const body = el.querySelector('.modal__body');
  if (typeof content === 'string') body.innerHTML = content;
  else if (content) body.append(content);

  document.getElementById('modal-root').append(el);
  requestAnimationFrame(() => el.classList.add('is-open'));

  let closed = false;
  function close() {
    if (closed) return;
    closed = true;
    stack.splice(stack.indexOf(api), 1);
    el.classList.remove('is-open');
    el.querySelectorAll('video,audio').forEach((m) => m.pause());
    onClose?.();
    setTimeout(() => el.remove(), 450);
  }
  el.querySelector('.modal__close').addEventListener('click', close);
  el.querySelector('.modal__backdrop').addEventListener('click', close);
  const api = { el, body, close };
  stack.push(api);
  return api;
}

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && stack.length) stack[stack.length - 1].close();
});

/** Video modal; shows a notice if the file isn't available locally. */
export function openVideo(src, { poster = '' } = {}) {
  const wrap = html(`<div class="video-modal"></div>`);
  const video = html(`<video controls autoplay playsinline ${poster ? `poster="${poster}"` : ''}></video>`);
  video.src = src;
  video.addEventListener('error', () => {
    wrap.innerHTML = `<div class="video-missing">
      <p>Video not available offline.</p>
      <small>Place the file at <code>public${src}</code> to enable playback.</small></div>`;
  });
  wrap.append(video);
  return openModal({ content: wrap, className: 'modal--video' });
}
