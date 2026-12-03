import './styles/base.css';
import './styles/sections.css';
import './styles/roles.css';
import rawSite from './data/site.json';
import { $, $$, A, html, withBase } from './lib/dom.js';

const site = withBase(rawSite);
import { createPager } from './lib/pager.js';
import { createBgm } from './lib/audio.js';
import { initModal } from './lib/modal.js';
import { initHome } from './sections/home.js';
import { initRoles } from './sections/roles.js';
import { initFeature } from './sections/feature.js';
import { initWorld } from './sections/world.js';
import { initNews } from './sections/news.js';

const OFFICIAL = 'https://duetnightabyss.dna-panstudio.com/en/';

const NAV = [
  { route: 'home', label: 'Home', sub: 'Home' },
  { route: 'role_weapon', label: 'Characters & Weapons', sub: 'Characters And Weapons' },
  { route: 'feature', label: 'Info', sub: 'Gameplay' },
  { route: 'worldview', label: 'Atlasia', sub: 'The World' },
  { route: 'news', label: 'News', sub: 'News' },
  { href: OFFICIAL, label: 'TOP-UP', sub: 'TOP-UP' },
];

const SOCIAL = ['facebook', 'x', 'instagram', 'youtube', 'discord', 'tiktok'];

// ---------- loader ----------
async function preload(urls) {
  const bar = $('.loader__bar span');
  const pct = $('.loader__pct');
  let n = 0;
  const tick = () => {
    n++;
    const p = Math.round((n / urls.length) * 100);
    bar.style.width = p + '%';
    pct.textContent = p + '%';
  };
  await Promise.all(
    urls.map(
      (u) =>
        new Promise((res) => {
          const img = new Image();
          img.onload = img.onerror = () => (tick(), res());
          img.src = u;
        }),
    ),
  );
}

// ---------- nav ----------
function buildNav(pager, bgm) {
  const nav = $('#nav');
  nav.innerHTML = `
    <div class="nav__tools">
      <button class="nav__icon nav__user" title="User"><img src="${A('imgs/icon/user.png')}" alt=""></button>
      <button class="nav__icon nav__music" title="Music"><img alt=""></button>
      <div class="nav__lang">
        <button class="nav__icon" title="Language"><img src="${A('imgs/icon/world.png')}" alt=""></button>
        <ul class="nav__lang-menu"><li class="is-active">English</li><li>日本語</li><li>한국어</li><li>繁體中文</li></ul>
      </div>
    </div>
    <button class="nav__burger" aria-label="Menu"><span></span><span></span><span></span></button>
    <ul class="nav__menu">
      ${NAV.map(
        (n, i) => `<li><a ${n.href ? `href="${n.href}" target="_blank" rel="noopener"` : `href="#/${n.route}" data-i="${i}"`}>
          <span class="nav__label">${n.label}</span><span class="nav__sub">${n.sub}</span></a></li>`,
      ).join('')}
    </ul>`;

  const links = $$('.nav__menu a[data-i]', nav);
  links.forEach((a) =>
    a.addEventListener('click', (e) => {
      e.preventDefault();
      nav.classList.remove('is-open');
      pager.go(+a.dataset.i);
    }),
  );
  pager.onChange((i) => {
    links.forEach((a) => a.classList.toggle('is-active', +a.dataset.i === i));
  });

  // music toggle
  const musicBtn = $('.nav__music', nav);
  bgm.onChange((muted) => {
    musicBtn.querySelector('img').src = A(`imgs/icon/music-${muted ? 'off' : 'on'}.png`);
    musicBtn.classList.toggle('is-muted', muted);
  });
  musicBtn.addEventListener('click', () => bgm.toggle());

  $('.nav__lang > button', nav).addEventListener('click', () => $('.nav__lang', nav).classList.toggle('is-open'));
  $$('.nav__lang-menu li', nav).forEach((li) =>
    li.addEventListener('click', () => {
      $$('.nav__lang-menu li', nav).forEach((x) => x.classList.toggle('is-active', x === li));
      $('.nav__lang', nav).classList.remove('is-open');
    }),
  );
  $('.nav__burger', nav).addEventListener('click', () => nav.classList.toggle('is-open'));
  $('.nav__user', nav).addEventListener('click', () => window.open(OFFICIAL, '_blank', 'noopener'));
}

function buildSocial() {
  $('#social').innerHTML = SOCIAL.map(
    (s) => `<a href="#" title="${s}" data-s="${s}"><img src="${A(`imgs/icon/share-${s}.png`)}" alt="${s}"></a>`,
  ).join('') +
    `<button class="social__copy" title="Copy link"><img src="${A('imgs/icon/share-copy.png')}" alt="copy"></button>`;
  $$('#social a').forEach((a) => a.addEventListener('click', (e) => e.preventDefault()));
  $('.social__copy').addEventListener('click', async (e) => {
    try {
      await navigator.clipboard.writeText(location.href);
      e.currentTarget.classList.add('is-copied');
      setTimeout(() => $('.social__copy').classList.remove('is-copied'), 1200);
    } catch {}
  });
}

function buildDots(pager) {
  const dots = $('#dots');
  dots.innerHTML = pager.routes.map((r, i) => `<button data-i="${i}" title="${NAV[i].label}"></button>`).join('');
  $$('button', dots).forEach((b) => b.addEventListener('click', () => pager.go(+b.dataset.i)));
  pager.onChange((i) => $$('button', dots).forEach((b, k) => b.classList.toggle('is-active', k === i)));
}

// ---------- artboard scale (source: 1920x1080 scaled by viewport height) ----------
function setScale() {
  const mobile = innerWidth <= 860;
  const s = mobile ? innerWidth / 1920 : innerHeight / 1080;
  document.documentElement.style.setProperty('--s', s);
}
setScale();
addEventListener('resize', setScale);

// ---------- boot ----------
async function boot() {
  await preload([
    A('imgs/home/pc/bg.webp'),
    A('imgs/home/pc/slogan-en.webp'),
    A('imgs/icon/white-logo-en.png'),
    A('imgs/role/pc/Pan01_intact.png'),
    A('imgs/feature/pc/0-en.webp'),
  ]);

  const pager = createPager($('#pager'));
  const bgm = createBgm(site.music);
  const ctx = { site, pager, bgm };
  initModal(ctx);

  buildNav(pager, bgm);
  buildSocial();
  buildDots(pager);

  const sections = [initHome, initRoles, initFeature, initWorld, initNews].map((init, i) => init(pager.pages[i], ctx));

  pager.onChange((i, prev) => {
    if (prev >= 0) sections[prev]?.leave?.();
    sections[i]?.enter?.();
    bgm.playIndex(i);
    document.body.classList.toggle('show-social', i === 0);
  });
  pager.start();

  $('#loader').classList.add('is-done');
  setTimeout(() => $('#loader').remove(), 900);
}

boot();
