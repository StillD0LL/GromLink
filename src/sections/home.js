import { $, $$, A, assetExists, reducedMotion } from '../lib/dom.js';
import { openVideo } from '../lib/modal.js';
import { openArticle } from './news.js';

const DOWNLOADS = [
  { label: 'Google Play', top: 'GET IT ON', icon: 'imgs/home/pc/pt-google.png' },
  { label: 'App Store', top: 'Download on the', icon: 'imgs/home/pc/d-ios.png' },
  { label: 'PC', top: 'Download', icon: 'imgs/home/pc/d-pc.png' },
  { label: 'Epic Games', top: 'Download', icon: 'imgs/home/pc/pt-epic.png' },
  { label: 'Steam', top: 'Download', icon: 'imgs/home/pc/pt-steam.png', tall: true },
];

export function initHome(el, { site }) {
  const featured = site.news.featured[0] || site.news.latest.find((n) => n.thumb);

  el.innerHTML = `
    <div class="home__bg" data-depth="0.015">
      <img class="home__poster" src="${A('imgs/home/pc/bg.webp')}" alt="">
      <video class="home__video" muted loop playsinline preload="none" poster="${A('imgs/home/pc/bg.webp')}"></video>
    </div>
    <canvas class="home__particles"></canvas>
    <div class="home__shade"></div>

    <button class="home__play reveal d1" aria-label="Play trailer">
      <span class="home__play-ring"></span>
      <img class="home__play-img" src="${A('imgs/icon/play.png')}" alt="">
      <img class="home__play-hover" src="${A('imgs/icon/play-hover.png')}" alt="">
    </button>

    <div class="home__center" data-depth="-0.01">
      <img class="home__slogan reveal d1" src="${A('imgs/home/pc/slogan-en.webp')}" alt="Where the Whistle Calls">
      <div class="home__title reveal d2">
        <img src="${A('imgs/icon/title-nstar.png')}" alt=""><span>${site.text.home.firstTitle}</span><img class="flip" src="${A('imgs/icon/title-nstar.png')}" alt="">
      </div>
      <div class="home__downloads reveal d3">
        <div class="home__qr"><img src="${A('imgs/home/pc/d-code-global.png')}" alt="QR"></div>
        <div class="home__btns">
          ${DOWNLOADS.map(
            (d) => `<a href="#" class="dl ${d.tall ? 'dl--tall' : ''}">
              <img class="dl__icon" src="${A(d.icon)}" alt="">
              <span class="dl__txt"><small>${d.top}</small><b>${d.label}</b></span>
            </a>`,
          ).join('')}
        </div>
      </div>
    </div>

    ${
      featured
        ? `<button class="home__promo reveal d4">
            <span class="home__promo-tag">NEW</span>
            <img class="home__promo-img" src="${featured.thumb}" alt="">
            <span class="home__promo-title">${featured.title}</span>
            <span class="home__promo-close" aria-label="Hide">×</span>
          </button>`
        : ''
    }
    <div class="home__scroll reveal d4"><span>SCROLL</span><i></i></div>
  `;

  // Background video: only if the mp4 was placed locally.
  const video = $('.home__video', el);
  assetExists(site.videos.homeBg).then((ok) => {
    if (!ok) return;
    video.src = site.videos.homeBg;
    video.addEventListener('playing', () => el.classList.add('has-video'), { once: true });
    if (el.classList.contains('is-active')) video.play().catch(() => {});
  });

  $('.home__play', el).addEventListener('click', () => openVideo(site.videos.trailer, { poster: A('imgs/home/pc/bg.webp') }));
  $$('.dl', el).forEach((a) => a.addEventListener('click', (e) => e.preventDefault()));

  const promo = $('.home__promo', el);
  promo?.addEventListener('click', (e) => {
    if (e.target.closest('.home__promo-close')) {
      promo.classList.add('is-hidden');
      return;
    }
    openArticle(featured);
  });

  // Mouse parallax on layered elements
  const layers = $$('[data-depth]', el);
  let mx = 0, my = 0, raf = 0;
  el.addEventListener('mousemove', (e) => {
    mx = e.clientX - innerWidth / 2;
    my = e.clientY - innerHeight / 2;
    if (!raf && !reducedMotion()) raf = requestAnimationFrame(applyParallax);
  });
  function applyParallax() {
    raf = 0;
    layers.forEach((l) => {
      const d = +l.dataset.depth;
      l.style.translate = `${mx * d}px ${my * d}px`;
    });
  }

  const particles = startParticles($('.home__particles', el));

  return {
    enter() {
      if (video.src) video.play().catch(() => {});
      particles.run();
    },
    leave() {
      video.pause();
      particles.stop();
    },
  };
}

/** Floating golden motes drifting upward. */
function startParticles(canvas) {
  const ctx = canvas.getContext('2d');
  let w, h, dots = [], running = false, id = 0;
  const resize = () => {
    w = canvas.width = innerWidth * devicePixelRatio;
    h = canvas.height = innerHeight * devicePixelRatio;
    dots = Array.from({ length: 70 }, () => spawn(true));
  };
  const spawn = (any) => ({
    x: Math.random() * w,
    y: any ? Math.random() * h : h + 10,
    r: (Math.random() * 1.8 + 0.4) * devicePixelRatio,
    v: (Math.random() * 0.4 + 0.15) * devicePixelRatio,
    a: Math.random() * 0.6 + 0.2,
    p: Math.random() * Math.PI * 2,
  });
  const frame = () => {
    ctx.clearRect(0, 0, w, h);
    for (const d of dots) {
      d.y -= d.v;
      d.p += 0.02;
      d.x += Math.sin(d.p) * 0.3;
      if (d.y < -10) Object.assign(d, spawn(false));
      ctx.beginPath();
      ctx.fillStyle = `rgba(255, 214, 150, ${d.a * (0.6 + 0.4 * Math.sin(d.p * 2))})`;
      ctx.shadowColor = 'rgba(255,190,120,0.9)';
      ctx.shadowBlur = 8 * devicePixelRatio;
      ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
      ctx.fill();
    }
    if (running) id = requestAnimationFrame(frame);
  };
  addEventListener('resize', resize);
  resize();
  return {
    run() {
      if (running || reducedMotion()) return;
      running = true;
      frame();
    },
    stop() {
      running = false;
      cancelAnimationFrame(id);
    },
  };
}
