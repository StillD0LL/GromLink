// "Info / Gameplay": the source's flat five-state swiper on a 1960x1080 artboard.
// Slides never fade: side cards sit at full opacity under a 20% white mask, and
// the two hidden cards stay tucked behind the visible ones. The one card that
// wraps from one end to the other jumps while covered instead of sliding across.
// The entrance (title from the right, swiper and pagination from below) replays
// on every visit.
import { $, $$, A, onSwipe } from '../lib/dom.js';
import { openModal } from '../lib/modal.js';

const STATES = { '-2': 'hidden-prev', '-1': 'prev', 0: 'active', 1: 'next', 2: 'hidden-next' };

export function initFeature(el, { site }) {
  const KEYS = ['zero', 'first', 'second', 'fourth', 'third'];
  const slides = KEYS.map((k, i) => ({ img: A(`imgs/feature/pc/${i}-en.webp`), title: site.text.feature?.[k]?.mainText || '' }));
  const n = slides.length;
  let index = 0;
  let timer = 0;
  let hover = false;
  const offsets = new Array(n).fill(null);

  el.innerHTML = `
    <img class="ft-bg" src="${A('imgs/bg/pc/bg.jpg')}" alt="">
    <img class="ft-deco1" src="${A('imgs/role/pc/deco-01.png')}" alt="">
    <img class="ft-deco2" src="${A('imgs/role/pc/deco-02.png')}" alt="">
    <img class="ft-text f-anim-title" src="${A('imgs/feature/pc/deco-feature-text.png')}" alt="">
    <div class="ft-board">
      <img class="ft-en f-anim-title" src="${A('imgs/player/pc/deco-en.png')}" alt="">
      <div class="f-anim-img ft-arrows">
        <button class="ft-arrow ft-arrow--prev" aria-label="Previous"><img src="${A('imgs/feature/pc/arrow-left.png')}" alt=""></button>
        <button class="ft-arrow ft-arrow--next" aria-label="Next"><img src="${A('imgs/feature/pc/arrow-right.png')}" alt=""></button>
      </div>
      <div class="ft-swiper f-anim-img" data-swipe>
        ${slides
          .map(
            (s, i) => `<div class="ft-slide" data-i="${i}">
              <div class="ft-clip">
                <img class="ft-img" src="${s.img}" alt="${s.title}" draggable="false">
                <img class="ft-frame" src="${A('imgs/feature/pc/img-wrapper.webp')}" alt="">
                <div class="ft-mask"></div>
              </div>
            </div>`,
          )
          .join('')}
      </div>
      <div class="ft-pages f-anim-page">
        ${slides.map((_, i) => `<button data-i="${i}" aria-label="Slide ${i + 1}"><img src="${A('imgs/feature/square.png')}" alt=""></button>`).join('')}
      </div>
    </div>
  `;

  const cards = $$('.ft-slide', el);
  const pages = $$('.ft-pages button', el);
  const swiper = $('.ft-swiper', el);

  function layout() {
    cards.forEach((c, i) => {
      let off = (((i - index) % n) + n) % n;
      if (off > 2) off -= n;
      const prev = offsets[i];
      // a card that crosses from one side to the other (or drops into a hidden
      // slot from far away) teleports while it is covered by the visible cards
      const jump = prev !== null && (Math.abs(off - prev) >= 3 || (Math.abs(off) === 2 && Math.abs(off - prev) >= 2));
      c.classList.toggle('no-move', jump);
      c.className = c.className.replace(/\b(hidden-prev|prev|active|next|hidden-next)\b/g, '').trim();
      c.classList.add(STATES[off]);
      offsets[i] = off;
    });
    pages.forEach((p, i) => p.classList.toggle('is-on', i === index));
  }
  const go = (i) => {
    index = (i + n) % n;
    layout();
    restart();
  };

  cards.forEach((c) =>
    c.addEventListener('click', () => {
      const i = +c.dataset.i;
      if (i !== index) return go(i);
      openModal({ className: 'modal--image', content: `<img class="zoom-img" src="${slides[i].img}" alt="">` });
    }),
  );
  pages.forEach((p) => p.addEventListener('click', () => go(+p.dataset.i)));
  $('.ft-arrow--prev', el).addEventListener('click', () => go(index - 1));
  $('.ft-arrow--next', el).addEventListener('click', () => go(index + 1));
  onSwipe(swiper, (d) => go(index + d));
  swiper.addEventListener('mouseenter', () => ((hover = true), clearInterval(timer)));
  swiper.addEventListener('mouseleave', () => ((hover = false), restart()));

  function restart() {
    clearInterval(timer);
    if (el.classList.contains('is-active') && !hover) timer = setInterval(() => go(index + 1), 5000);
  }
  window.addEventListener('keydown', (e) => {
    if (!el.classList.contains('is-active') || document.querySelector('.modal')) return;
    if (e.key === 'ArrowLeft') go(index - 1);
    if (e.key === 'ArrowRight') go(index + 1);
  });

  // first layout without transitions so nothing slides in from nowhere
  el.classList.add('ft-init');
  layout();
  requestAnimationFrame(() => requestAnimationFrame(() => el.classList.remove('ft-init')));

  return {
    enter() {
      el.classList.remove('ft-play');
      void el.offsetWidth;
      el.classList.add('ft-play');
      restart();
    },
    leave() {
      clearInterval(timer);
      // reset after the page has slid away so the entrance replays next visit
      setTimeout(() => {
        if (!el.classList.contains('is-active')) el.classList.remove('ft-play');
      }, 1000);
    },
  };
}
