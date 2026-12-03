// Atlasia: Ken Burns scene slideshow, plus "Story" (history timeline) and
// "Faction" (rotating emblem ring) panels.
import { $, $$, A, esc, onSwipe } from '../lib/dom.js';

const SCENES = ['1-3-1', '1-3-2', '1-3-3', '1-3-4', '1-3-8'].map((s) => A(`imgs/worldview/${s}.webp`));

export function initWorld(el, ctx) {
  const { site, pager } = ctx;
  let scene = 0;
  let timer = 0;

  el.innerHTML = `
    <div class="world__scenes">
      ${SCENES.map((s, i) => `<div class="world__scene ${i === 0 ? 'is-on' : ''}" style="background-image:url(${s})"></div>`).join('')}
    </div>
    <img class="world__shadow" src="${A('imgs/worldview/pc/shadow.png')}" alt="">
    <div class="world__title reveal">
      <img src="${A('imgs/worldview/pc/deco.png')}" alt="">
      <h2>ATLASIA</h2>
      <p>The World</p>
    </div>
    <div class="world__btns reveal d1">
      <button class="world__btn" data-open="story"><span>Story</span></button>
      <button class="world__btn" data-open="faction"><span>Faction</span></button>
    </div>
    <div class="world__dots reveal d2">${SCENES.map((_, i) => `<button data-i="${i}"></button>`).join('')}</div>

    <div class="world-panel world-panel--story" hidden>
      <img class="world-panel__map" src="${A('imgs/worldview/pc/bg-map.png')}" alt="">
      <img class="spin spin--1" src="${A('imgs/worldview/pc/circle02.png')}" alt="">
      <img class="spin spin--2" src="${A('imgs/worldview/pc/circle03.png')}" alt="">
      <button class="world-panel__back">Return</button>
      <div class="story">
        <div class="story__img-wrap"><img class="story__img" alt=""></div>
        <div class="story__text">
          <img class="story__deco" src="${A('imgs/worldview/pc/history/deco-title.png')}" alt="">
          <h3 class="story__name"></h3>
          <div class="story__info" data-scroll></div>
        </div>
      </div>
      <div class="timeline">
        <img class="timeline__line" src="${A('imgs/worldview/pc/bg-line-circle.png')}" alt="">
        ${site.history.map((h, i) => `<button class="timeline__node" data-i="${i}">
            <span class="timeline__icon"><img src="${h.icon}" alt=""></span><span class="timeline__label">${esc(h.name)}</span></button>`).join('')}
      </div>
      <button class="world-arrow world-arrow--prev" aria-label="Previous"><img src="${A('imgs/worldview/pc/arrow-left.png')}" alt=""></button>
      <button class="world-arrow world-arrow--next" aria-label="Next"><img src="${A('imgs/worldview/pc/arrow-right.png')}" alt=""></button>
    </div>

    <div class="world-panel world-panel--faction" hidden>
      <img class="world-panel__map" src="${A('imgs/worldview/pc/bg-map.png')}" alt="">
      <button class="world-panel__back">Return</button>
      <div class="ring">
        <img class="ring__circle spin spin--slow" src="${A('imgs/worldview/pc/circle01.png')}" alt="">
        <img class="ring__core" src="${A('imgs/worldview/pc/ring.png')}" alt="">
        ${site.influence.map((f, i) => `<button class="ring__item" data-i="${i}" style="--a:${(360 / site.influence.length) * i}deg">
            <img src="${f.emblem}" alt="${esc(f.name)}"></button>`).join('')}
      </div>
      <div class="faction-info">
        <img class="faction-info__emblem" alt="">
        <h3 class="faction-info__name"></h3>
        <div class="faction-info__text" data-scroll></div>
      </div>
    </div>
  `;

  // ---------- scenes ----------
  const scenes = $$('.world__scene', el);
  const sdots = $$('.world__dots button', el);
  const showScene = (i) => {
    scene = (i + SCENES.length) % SCENES.length;
    scenes.forEach((s, k) => s.classList.toggle('is-on', k === scene));
    sdots.forEach((d, k) => d.classList.toggle('is-active', k === scene));
  };
  sdots.forEach((d) => d.addEventListener('click', () => (showScene(+d.dataset.i), restart())));
  const restart = () => {
    clearInterval(timer);
    timer = setInterval(() => showScene(scene + 1), 6500);
  };
  showScene(0);

  // ---------- panels ----------
  let openPanel = null;
  function open(name) {
    const p = $(`.world-panel--${name}`, el);
    p.hidden = false;
    requestAnimationFrame(() => p.classList.add('is-open'));
    openPanel = p;
    pager.suspend();
    document.body.classList.add('overlay-open');
    if (name === 'story') showStory(story);
    if (name === 'faction') showFaction(faction);
  }
  function close() {
    if (!openPanel) return;
    const p = openPanel;
    p.classList.remove('is-open');
    setTimeout(() => (p.hidden = true), 500);
    openPanel = null;
    pager.resume();
    document.body.classList.remove('overlay-open');
  }
  $$('[data-open]', el).forEach((b) => b.addEventListener('click', () => open(b.dataset.open)));
  $$('.world-panel__back', el).forEach((b) => b.addEventListener('click', close));

  // story
  let story = 0;
  const storyBox = $('.story', el);
  function showStory(i) {
    story = (i + site.history.length) % site.history.length;
    const h = site.history[story];
    storyBox.classList.remove('is-in');
    void storyBox.offsetWidth;
    $('.story__img', el).src = h.img;
    $('.story__name', el).textContent = h.name;
    $('.story__info', el).innerHTML = h.info;
    storyBox.classList.add('is-in');
    $$('.timeline__node', el).forEach((n, k) => n.classList.toggle('is-active', k === story));
  }
  $$('.timeline__node', el).forEach((n) => n.addEventListener('click', () => showStory(+n.dataset.i)));
  $('.world-arrow--prev', el).addEventListener('click', () => showStory(story - 1));
  $('.world-arrow--next', el).addEventListener('click', () => showStory(story + 1));
  onSwipe(storyBox, (d) => showStory(story + d));

  // faction
  let faction = 0;
  const ring = $('.ring', el);
  function showFaction(i) {
    const n = site.influence.length;
    faction = (i + n) % n;
    const f = site.influence[faction];
    ring.style.setProperty('--rot', `${(-360 / n) * faction}deg`);
    $$('.ring__item', el).forEach((b, k) => b.classList.toggle('is-active', k === faction));
    const info = $('.faction-info', el);
    info.classList.remove('is-in');
    void info.offsetWidth;
    $('.faction-info__emblem', el).src = f.emblem;
    $('.faction-info__name', el).textContent = f.name;
    $('.faction-info__text', el).innerHTML = f.info;
    info.classList.add('is-in');
  }
  $$('.ring__item', el).forEach((b) => b.addEventListener('click', () => showFaction(+b.dataset.i)));

  window.addEventListener('keydown', (e) => {
    if (!openPanel) return;
    if (e.key === 'Escape') close();
    const d = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
    if (!d) return;
    if (openPanel.classList.contains('world-panel--story')) showStory(story + d);
    else showFaction(faction + d);
  });

  return {
    enter: restart,
    leave() {
      clearInterval(timer);
      close();
    },
  };
}
