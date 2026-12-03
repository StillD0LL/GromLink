import './styles/base.css';
import './styles/app.css';
import { $, A, esc } from './lib/dom.js';
import { configured } from './lib/supabase.js';
import { auth, initAuth, onAuthChange, signOut, takeAfterLogin } from './lib/auth.js';
import { route, startRouter } from './lib/router.js';
import { createBgm } from './lib/audio.js';
import { initModal } from './lib/modal.js';
import { avatar } from './components/avatar.js';
import { homePage } from './pages/home.js';
import { browsePage } from './pages/browse.js';
import { entryPage } from './pages/entry.js';
import { submitPage } from './pages/submit.js';
import { profilePage } from './pages/profile.js';
import { settingsPage } from './pages/settings.js';
import { loginPage } from './pages/login.js';

const MUSIC = ['theme0-5bdc16d3.mp3', 'theme1-f0af692d.mp3', 'theme3-22a27a7c.mp3', 'theme5-c33ecb9e.mp3'].map(
  (f) => A(`resource_assets/${f}`),
);

const NAV = [
  { path: '/', label: 'Home', sub: 'Home' },
  { path: '/browse', label: 'Browse', sub: 'Archive' },
  { path: '/submit', label: 'Share', sub: 'Submit' },
];

// ---------- loader ----------
async function preload(urls) {
  const bar = $('.loader__bar span');
  const pct = $('.loader__pct');
  let n = 0;
  await Promise.all(
    urls.map(
      (u) =>
        new Promise((res) => {
          const img = new Image();
          img.onload = img.onerror = () => {
            n++;
            const p = Math.round((n / urls.length) * 100);
            bar.style.width = p + '%';
            pct.textContent = p + '%';
            res();
          };
          img.src = u;
        }),
    ),
  );
}

// ---------- nav ----------
function buildNav(bgm) {
  const nav = $('#nav');
  nav.innerHTML = `
    <div class="nav__in wrap">
      <a class="nav__brand" href="#/"><img src="${A('imgs/icon/white-logo-en.png')}" alt=""><span>Abyss Archive</span></a>
      <ul class="nav__links">
        ${NAV.map((n) => `<li><a href="#${n.path}" data-path="${n.path}"><span class="nav__label">${n.label}</span><span class="nav__sub">${n.sub}</span></a></li>`).join('')}
      </ul>
      <form class="nav__search" role="search"><input type="search" name="q" placeholder="Search…" aria-label="Search entries"></form>
      <button class="nav__music" title="Music" aria-label="Toggle music"><img alt=""></button>
      <div class="nav__user"></div>
      <button class="nav__burger" aria-label="Menu"><span></span><span></span><span></span></button>
    </div>`;

  const musicBtn = $('.nav__music', nav);
  bgm.onChange((muted) => {
    musicBtn.querySelector('img').src = A(`imgs/icon/music-${muted ? 'off' : 'on'}.png`);
    musicBtn.classList.toggle('is-muted', muted);
  });
  musicBtn.addEventListener('click', () => bgm.toggle());

  $('.nav__search', nav).addEventListener('submit', (e) => {
    e.preventDefault();
    const q = e.target.q.value.trim();
    location.hash = q ? `#/browse?q=${encodeURIComponent(q)}` : '#/browse';
    e.target.q.value = '';
    nav.classList.remove('is-open');
  });
  $('.nav__burger', nav).addEventListener('click', () => nav.classList.toggle('is-open'));
  nav.addEventListener('click', (e) => {
    if (e.target.closest('.nav__links a, .menu a')) nav.classList.remove('is-open');
    const userBtn = e.target.closest('.nav__me');
    if (userBtn) $('.nav__user', nav).classList.toggle('is-open');
    if (e.target.closest('[data-signout]')) signOut();
  });
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.nav__user')) $('.nav__user', nav)?.classList.remove('is-open');
  });

  addEventListener('scroll', () => nav.classList.toggle('is-solid', scrollY > 30), { passive: true });
}

function drawUser() {
  const box = $('.nav__user');
  if (!configured) return (box.innerHTML = '');
  if (!auth.user) return (box.innerHTML = `<a class="btn btn--ghost btn--sm" href="#/login">Sign in</a>`);
  const p = auth.profile || { handle: '', display_name: auth.user.email };
  box.innerHTML = `
    <button class="nav__me" aria-haspopup="menu">${avatar(p, 32)}</button>
    <div class="menu" role="menu">
      <div class="menu__who"><b>${esc(p.display_name || p.handle)}</b><span class="muted">@${esc(p.handle)}</span></div>
      <a role="menuitem" href="#/u/${esc(p.handle)}">My profile & contributions</a>
      <a role="menuitem" href="#/u/${esc(p.handle)}?tab=saved">Bookmarks</a>
      <a role="menuitem" href="#/submit">Share an entry</a>
      <a role="menuitem" href="#/settings">Customize profile</a>
      <button role="menuitem" data-signout>Sign out</button>
    </div>`;
}

function buildFooter() {
  $('#footer').innerHTML = `<div class="wrap footer__in">
    <img src="${A('imgs/icon/white-logo-en.png')}" alt="">
    <p>Abyss Archive is a fan-made community site. Entries are posted by users; links point to third-party sites.<br>
    Game art and music © Pan Studio / Hero Games. Not affiliated with or endorsed by them.</p>
  </div>`;
}

function showNotice() {
  if (configured) return;
  $('#notice').innerHTML = `<div class="notice">Read-only preview: no database is connected. Add <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> (see SETUP.md).</div>`;
}

// ---------- boot ----------
async function boot() {
  await Promise.all([
    preload([A('imgs/home/pc/bg.webp'), A('imgs/home/pc/slogan-en.webp'), A('imgs/icon/white-logo-en.png')]),
    initAuth(),
  ]);
  // Drop the one-time ?code=… left by the Google / magic-link redirect.
  if (/[?&](code|error)=/.test(location.search)) history.replaceState(null, '', location.pathname + location.hash);

  const bgm = createBgm(MUSIC);
  initModal({ bgm });
  buildNav(bgm);
  buildFooter();
  showNotice();
  drawUser();
  onAuthChange(() => {
    drawUser();
    // Came back from Google / a magic link: return to where sign-in started.
    if (auth.user) {
      const back = takeAfterLogin();
      if (back && back !== location.hash) location.hash = back;
      else if (location.hash.startsWith('#/login')) location.hash = '#/';
    }
  });

  route('/', homePage);
  route('/browse', browsePage);
  route('/submit', submitPage);
  route('/e/:id/edit', submitPage);
  route('/e/:id', entryPage);
  route('/u/:handle', profilePage);
  route('/settings', settingsPage);
  route('/login', loginPage);

  let trackIdx = -1;
  await startRouter($('#app'), {
    onChange: ({ path }) => {
      const top = '/' + (path.split('/')[1] || '');
      document.querySelectorAll('.nav__links a').forEach((a) => a.classList.toggle('is-active', a.dataset.path === top));
      document.body.dataset.page = top.slice(1) || 'home';
      // a different theme per area of the site
      const idx = { '/': 0, '/browse': 1, '/e': 1, '/u': 2, '/settings': 2, '/submit': 3, '/login': 3 }[top] ?? 0;
      if (idx !== trackIdx) (trackIdx = idx), bgm.playIndex(idx);
    },
  });

  // Signed in on page load after a redirect.
  if (auth.user) {
    const back = takeAfterLogin();
    if (back && back !== location.hash) location.hash = back;
  }

  $('#loader').classList.add('is-done');
  setTimeout(() => $('#loader').remove(), 900);
}

boot();
