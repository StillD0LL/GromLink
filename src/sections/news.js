// News: banner header, tabbed list, featured-image carousel, full list and
// article reader (content captured from the official news API).
import { $, $$, A, esc, onSwipe } from '../lib/dom.js';
import { openModal } from '../lib/modal.js';

const TABS = [
  { key: 'latest', label: 'Latest' },
  { key: 'updates', label: 'Updates' },
  { key: 'info', label: 'Info' },
  { key: 'events', label: 'Events' },
];
const TYPE_LABEL = { updates: 'Updates', info: 'Info', events: 'Events' };

let siteRef = null;

export function initNews(el, { site }) {
  siteRef = site;
  let tab = 'latest';
  let slide = 0;
  let timer = 0;
  const banners = site.news.latest.filter((n) => n.thumb).slice(0, 6);

  el.innerHTML = `
    <div class="news__top">
      <img class="news__top-bg" src="${A('imgs/news/pc/bg-top.jpg')}" alt="">
      <img class="news__top-cover" src="${A('imgs/news/pc/bg-cover-top.png')}" alt="">
      <img class="news__deco-right" src="${A('imgs/news/pc/deco-right.webp')}" alt="">
    </div>
    <div class="news__body">
      <div class="news__list-col reveal">
        <div class="news__tabs">
          ${TABS.map((t) => `<button data-tab="${t.key}">${t.label}</button>`).join('')}
          <span class="news__tab-ink"></span>
        </div>
        <ul class="news__list"></ul>
        <button class="news__more">More <img src="${A('imgs/news/pc/news-arrow.png')}" alt=""></button>
      </div>
      <div class="news__carousel reveal d1" data-swipe>
        <div class="news__headline"><span class="news__headline-type"></span><span class="news__headline-title"></span></div>
        <div class="news__track">
          ${banners.map((b, i) => `<button class="news__slide" data-i="${i}"><img src="${b.thumb}" alt="${esc(b.title)}" loading="lazy"></button>`).join('')}
        </div>
        <div class="news__cdots">${banners.map((_, i) => `<button data-i="${i}"></button>`).join('')}</div>
      </div>
    </div>
    <footer class="footer">
      <div class="footer__logos">
        <img src="${A('imgs/icon/logo-hero.png')}" alt="Hero Games">
        <img src="${A('imgs/icon/logo-pan.png')}" alt="Pan Studio">
        <img src="${A('imgs/icon/age12.png')}" alt="12+">
      </div>
      <nav class="footer__links">
        <a href="#">${site.text.footer.agreement}</a><a href="#">${site.text.footer.policy}</a>
        <a href="#">${site.text.footer.about}</a><a href="#">${site.text.footer.join}</a>
      </nav>
      <p>Copyright © 2025 Pan Studio. All rights reserved.</p>
    </footer>
  `;
  $$('.footer__links a', el).forEach((a) => a.addEventListener('click', (e) => e.preventDefault()));

  // ---------- tabs + list ----------
  const list = $('.news__list', el);
  const ink = $('.news__tab-ink', el);
  function setTab(k) {
    tab = k;
    const btns = $$('.news__tabs button', el);
    btns.forEach((b) => b.classList.toggle('is-active', b.dataset.tab === k));
    const active = btns.find((b) => b.dataset.tab === k);
    ink.style.transform = `translateX(${active.offsetLeft}px)`;
    ink.style.width = active.offsetWidth + 'px';
    const items = site.news[k].slice(0, 5);
    list.innerHTML = items.length
      ? items.map((n, i) => `<li style="--d:${i * 60}ms"><button data-id="${n.id}">
          <span class="news__type">${TYPE_LABEL[n.type] || ''}</span>
          <span class="news__title">${esc(n.title)}</span>
          <time>${n.date}</time></button></li>`).join('')
      : `<li class="news__empty">${site.text.news.empty}</li>`;
    $$('button[data-id]', list).forEach((b) => b.addEventListener('click', () => openArticle(findNews(+b.dataset.id))));
  }
  $$('.news__tabs button', el).forEach((b) => b.addEventListener('click', () => setTab(b.dataset.tab)));
  $('.news__more', el).addEventListener('click', () => openList(tab));

  // ---------- carousel ----------
  const track = $('.news__track', el);
  const cdots = $$('.news__cdots button', el);
  function go(i) {
    if (!banners.length) return;
    slide = (i + banners.length) % banners.length;
    track.style.transform = `translateX(${-slide * 100}%)`;
    cdots.forEach((d, k) => d.classList.toggle('is-active', k === slide));
    $('.news__headline-type', el).textContent = TYPE_LABEL[banners[slide].type] || 'News';
    $('.news__headline-title', el).textContent = banners[slide].title;
  }
  cdots.forEach((d) => d.addEventListener('click', () => (go(+d.dataset.i), restart())));
  $$('.news__slide', el).forEach((s) => s.addEventListener('click', () => openArticle(banners[+s.dataset.i])));
  onSwipe($('.news__carousel', el), (d) => (go(slide + d), restart()));
  const restart = () => {
    clearInterval(timer);
    timer = setInterval(() => go(slide + 1), 4500);
  };
  go(0);

  return {
    enter() {
      setTab(tab);
      restart();
    },
    leave: () => clearInterval(timer),
  };
}

function findNews(id) {
  return Object.values(siteRef.news).flat().find((n) => n.id === id);
}

/** Full article reader. */
export function openArticle(n) {
  if (!n) return;
  openModal({
    className: 'modal--article',
    content: `<article class="article">
      <header class="article__head">
        <span class="article__type">${TYPE_LABEL[n.type] || 'News'}</span>
        <h2>${esc(n.title)}</h2>
        <time>${n.date}</time>
      </header>
      <div class="article__body" data-scroll>${n.body || (n.thumb ? `<img src="${n.thumb}" alt="">` : '<p>No content.</p>')}</div>
    </article>`,
  });
}

/** Paged list of every article in a category. */
function openList(startTab) {
  const PER = 8;
  let tab = startTab;
  let page = 0;
  const m = openModal({ className: 'modal--list', content: `<div class="nlist"></div>` });
  const box = $('.nlist', m.el);
  function render() {
    const items = siteRef.news[tab];
    const pages = Math.max(1, Math.ceil(items.length / PER));
    page = Math.min(page, pages - 1);
    box.innerHTML = `
      <div class="nlist__tabs">${TABS.map((t) => `<button data-tab="${t.key}" class="${t.key === tab ? 'is-active' : ''}">${t.label}</button>`).join('')}</div>
      <ul class="nlist__items" data-scroll>
        ${items.slice(page * PER, page * PER + PER).map((n) => `<li><button data-id="${n.id}">
            ${n.thumb ? `<img src="${n.thumb}" alt="" loading="lazy">` : `<span class="nlist__ph"><img src="${A('imgs/icon/white-logo-en.png')}" alt=""></span>`}
            <span class="nlist__meta"><span class="news__type">${TYPE_LABEL[n.type]}</span><b>${esc(n.title)}</b><time>${n.date}</time></span>
          </button></li>`).join('')}
      </ul>
      <div class="nlist__pages">
        <button data-p="-1" ${page === 0 ? 'disabled' : ''}>‹</button>
        ${Array.from({ length: pages }, (_, i) => `<button data-page="${i}" class="${i === page ? 'is-active' : ''}">${i + 1}</button>`).join('')}
        <button data-p="1" ${page === pages - 1 ? 'disabled' : ''}>›</button>
      </div>`;
    $$('[data-tab]', box).forEach((b) => b.addEventListener('click', () => ((tab = b.dataset.tab), (page = 0), render())));
    $$('[data-page]', box).forEach((b) => b.addEventListener('click', () => ((page = +b.dataset.page), render())));
    $$('[data-p]', box).forEach((b) => b.addEventListener('click', () => ((page += +b.dataset.p), render())));
    $$('[data-id]', box).forEach((b) => b.addEventListener('click', () => openArticle(findNews(+b.dataset.id))));
  }
  render();
}
