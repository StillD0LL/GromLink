// Characters & Weapons. Everything is laid out on the source's 1920x1080
// artboard (scaled by viewport height via --s) using coordinates measured
// from the official site, so plates, menus and hover states line up 1:1.
import { $, $$, A, esc, plain, onSwipe } from '../lib/dom.js';
import { openModal, openVideo } from '../lib/modal.js';

const R = (p) => A(`imgs/role/pc/${p}`);
const W = (p) => A(`imgs/weapon/pc/${p}`);
const D = (p) => A(`imgs/role/pc/detail/${p}`);
const px = (x, y, w, h) =>
  `left:${x}px;top:${y}px;${w != null ? `width:${w}px;` : ''}${h != null ? `height:${h}px;` : ''}`;
const poly = (pts, dx = 0, dy = 0) => {
  const out = [];
  for (let i = 0; i < pts.length; i += 2) out.push(`${+(pts[i] + dx).toFixed(1)}px ${+(pts[i + 1] + dy).toFixed(1)}px`);
  return `polygon(${out.join(',')})`;
};

// Plate geometry, measured on the source artboard (screen coordinates).
// box/top: the plate's 1600px clip box x and y; poly: its compact clip polygon
// (box-local); ax: clip box x when expanded; base+t: art position and idle offset.
const EXP = [750, 0, 1635, 0, 1111, 1080, 50, 1080];
const AREA = [574, 0, 998, 0, 473, 1080, 49, 1080];
const PLATES = [
  { id: 'sq', n: 1, w: 931, base: [-1, 5], t: [-66, -30], box: -861, top: 139, poly: [1460, 0, 1600, 0, 1390, 430, 1250, 430], ax: -544, shape: [390, 139, 349, 430], mask: 'shadow01', back: [142, 71], line: [550, 71], name: [331, 901, 197], dark: 1, shift: 285 },
  { id: 'lbk', n: 2, w: 1074, base: [9.6, 0], t: [-251.6, 276], box: -775, top: 264, poly: [1457, 0, 1546, 106, 1267, 677, 1128, 677], ax: -400, exp: [914, 0, 1635, 0, 1110, 1080, 456, 1080], area: [575, 0, 1025, 0, 964, 1080, 49, 1080], shape: [353, 264, 418, 677], back: [340, 71], line: [694, 71], name: [485, 901, 234], dark: 0, shift: 282 },
  { id: 'blnk', n: 3, w: 576, base: [594, 117.5], t: [-95, 76.5], box: -538, top: 71, poly: [1460, 0, 1549, 107, 1185, 852, 1098, 745], ax: -254, shape: [560, 71, 450, 853], mask: 'shadow03', back: [432, 72], line: [839, 71], name: [599, 899, 245], dark: 1, shift: 285, particle: 1 },
  { id: 'fs', n: 4, w: 1126, base: [279, 9], t: [-219, 314], box: -479, top: 252, poly: [1458, 0, 1600, 0, 1304, 611, 1161, 611], ax: -108, shape: [683, 252, 438, 611], back: [578, 71], line: [985, 71], name: [785, 901, 174], dark: 0, shift: 282, particle: 1 },
  { id: 'flora', n: 5, w: 1176, base: [452, 0], t: [-108, 344], box: -378, top: 344, poly: [1460, 0, 1547, 109, 1242, 737, 1102, 737], ax: 35, shape: [724, 344, 447, 737], mask: 'shadow05', back: [721, 73], line: [1128, 71], name: [929, 901, 162], dark: 1, shift: 282, particle: 1 },
  { id: 'slyzz', n: 6, w: 789, base: [828, 108], t: [-65, 160], box: -187, top: 252, poly: [1460, 0, 1600, 0, 1290, 633, 1203, 528], ax: 182, shape: [1015, 252, 398, 636], back: [868, 71], line: [1277, 71], name: [995, 901, 325], dark: 0, shift: 282, particle: 1 },
];
// Katya: a full-artboard plate that expands in place (others don't move)
const KAJIA = {
  compact: [1476, 145, 1564, 252, 1254, 889, 1114, 889], exp: [1517, 72, 1937, 72, 1447, 1080, 1023, 1080],
  w: 789, base: [-65, 0], t: [1074, 125], t2: [1035, 5], shape: [1114, 145, 450, 745], back: [1023, 72], name: [1160, 905, 265],
};

export function initRoles(el, ctx) {
  const { site, bgm } = ctx;
  const roles = Object.fromEntries(site.roles.map((r) => [r.id, r]));
  const factions = site.factions.filter((f) => f.id > 0);
  const factionOf = (id) => factions.find((f) => f.members.includes(id));

  let view = '';
  let current = null;
  let voice = null;
  let wKind = 'ranged';
  let wIndex = 0;
  let lead = 0;

  const nameHTML = (r, n, icoW, name) => `
    <div class="pl__name" style="${px(name[0], name[1], name[2])}">
      <img class="pl__icon" src="${R(`icon0${n}.png`)}" style="width:${icoW}px" alt="">
      <div class="pl__zh">${esc(r.name)}</div>
      <div class="pl__en">${esc(r.name)}</div>
      <img class="pl__arrow" src="${R('arrow.png')}" alt="">
      <div class="pl__more">More Details</div>
    </div>`;

  const plateHTML = (p, i) => {
    const r = roles[p.id];
    const icoW = [201, 187, 140, 211, 172, 210][i];
    return `<div class="pl ${p.dark ? 'pl--dark' : 'pl--light'}" data-i="${i}" style="--cp:${poly(p.poly, p.box, p.top)};--cpx:${poly(p.exp || EXP, p.ax, 0)};--dx:${p.ax - p.box}px;--d:${(i * 0.07).toFixed(2)}s">
      <div class="pl__in">
        <img class="pl__shape" src="${R(`0${p.n}.png`)}" style="${px(...p.shape)}" alt="">
        <div class="pl__clip">
          <img class="pl__back" src="${R(p.dark ? 'back_pan01_level1.png' : 'back_white_level1.png')}" style="${px(p.back[0], p.back[1], 914, 1008)}" alt="">
          <img class="pl__line" src="${R(p.dark ? 'line_level1.png' : 'line_level1_white.png')}" style="${px(p.line[0], p.line[1], 490, 1009)}" alt="">
          <img class="pl__art" src="${R(`Pan0${p.n}_intact.png`)}" style="${px(p.base[0], p.base[1], p.w)};--tx:${p.t[0]}px;--ty:${p.t[1]}px" alt="${esc(r.name)}">
          ${p.mask ? `<img class="pl__mask" src="${R(p.mask + '.png')}" style="${px(...p.shape)}" alt="">` : ''}
        </div>
        ${nameHTML(r, p.n, icoW, p.name)}
        <button class="pl__area" style="--area:${poly(p.area || AREA, p.box + 636, p.top)}" aria-label="${esc(r.name)}"></button>
      </div>
    </div>`;
  };
  const K = KAJIA;
  const kajiaHTML = `<div class="pl pl--k pl--dark" data-i="6" style="--cp:${poly(K.compact)};--cpx:${poly(K.exp)};--d:0.42s">
      <div class="pl__in">
        <img class="pl__shape" src="${R('07.png')}" style="${px(...K.shape)}" alt="">
        <div class="pl__clip">
          <img class="pl__back" src="${R('back_pan01_level1.png')}" style="${px(K.back[0], K.back[1], 914, 1008)}" alt="">
          <img class="pl__art" src="${R('Pan07_intact.png')}" style="${px(K.base[0], K.base[1], K.w)};--tx:${K.t[0]}px;--ty:${K.t[1]}px;--tx2:${K.t2[0]}px;--ty2:${K.t2[1]}px" alt="${esc(roles.kajia.name)}">
        </div>
        ${nameHTML(roles.kajia, 7, 139, K.name)}
        <button class="pl__area" style="--area:${poly(K.compact)}" aria-label="${esc(roles.kajia.name)}"></button>
      </div>
    </div>`;

  el.innerHTML = `
    <div class="rw-bg"></div>
    <div class="artboard rw">
      <img class="rw-deco rw-deco--1" src="${R('deco-01.png')}" style="${px(1399, 0, 521, 546)}" alt="">
      <img class="rw-deco rw-deco--2" src="${R('deco-02.png')}" style="${px(0, 772, 406, 308)}" alt="">
      <img class="rw-deco rw-deco--3" src="${R('deco-03.png')}" style="${px(1446, 719, 395, 251)}" alt="">

      <div class="rplates">${PLATES.map(plateHTML).join('')}${kajiaHTML}</div>

      <div class="rdetail">
        <img class="rd-bg" style="${px(0, 0, 1529, 600)}" alt="">
        <img class="rd-nameimg" style="${px(0, 610, 480, 470)}" alt="">
        <img class="rd-panel" src="${R('bg-detail.png')}" style="${px(799, 0, 1049, 1080)}" alt="">
        <div class="rd-art-wrap" data-swipe><img class="rd-art" style="${px(550, 0, 1300, 1080)}" alt=""></div>
        <img class="rd-shadow" src="${D('shadow.png')}" style="${px(802, 0, 1046, 1080)}" alt="">
        <img class="rd-deco1" src="${D('deco-01.png')}" style="${px(1847, 37, 52, 343)}" alt="">
        <img class="rd-deco3" src="${D('deco-03.png')}" style="${px(1621, 699, 299, 12)}" alt="">

        <button class="rd-return" style="${px(53, 21)}"><img src="${A('imgs/icon/arrow.png')}" alt=""><span>Return</span></button>
        <img class="rd-deco2" src="${D('deco-02.png')}" style="${px(229, 29, 360, 8)}" alt="">
        <ul class="rd-factions"></ul>

        <div class="rd-text" style="${px(472, 707, 323)}">
          <div class="rd-talk"></div>
          <div class="rd-desc"></div>
          <button class="rd-more">Read More <img src="${A('imgs/icon/more.png')}" alt=""></button>
        </div>
        <div class="rd-namerow" style="${px(326, 923)}">
          <button class="rd-change" title="Next character"><img src="${A('imgs/icon/change.png')}" alt=""></button>
          <h2 class="rd-name"></h2>
          <button class="rd-cv" title="Play voice line"><img src="${A('imgs/icon/cv.png')}" alt=""><span>EN</span><i></i><i></i><i></i></button>
          <span class="rd-va"></span>
        </div>
        <div class="rd-avatars" style="${px(1422, 724, 498, 270)}">
          <div class="rd-strip"></div>
          <div class="rd-dots"></div>
        </div>
      </div>

      <div class="rweap"></div>
      <div class="rlead"></div>
      <nav class="rmenu"></nav>
    </div>
  `;

  const board = $('.rw', el);
  const platesBox = $('.rplates', el);
  const plates = $$('.pl', platesBox);
  const detail = $('.rdetail', el);
  const menu = $('.rmenu', el);

  // ---------- plates hover ----------
  let hoverT = 0;
  let active = -1;
  function activate(i) {
    if (i === active) return;
    active = i;
    platesBox.classList.toggle('has-active', i >= 0);
    const shift = i >= 0 && i < 6 ? PLATES[i].shift : 0;
    plates.forEach((p, k) => {
      p.classList.toggle('is-active', k === i);
      p.style.setProperty('--shift', shift && k > i ? `${shift}px` : '0px');
    });
  }
  plates.forEach((p) => {
    const area = $('.pl__area', p);
    area.addEventListener('mouseenter', () => {
      clearTimeout(hoverT);
      hoverT = setTimeout(() => activate(+p.dataset.i), active < 0 ? 120 : 60);
    });
    area.addEventListener('mouseleave', () => {
      clearTimeout(hoverT);
      hoverT = setTimeout(() => activate(-1), 150);
    });
    area.addEventListener('click', () => showDetail(p.dataset.i === '6' ? 'kajia' : PLATES[+p.dataset.i].id));
  });


  // ---------- side menu (rebuilt per view, positions from the source) ----------
  const mainItem = (y, name, en, go) =>
    `<button class="rm-main" data-go="${go}" style="top:${y}px"><img src="${W('main-icon.png')}" alt=""><b>${name}</b><small>${en}</small></button>`;
  const bar = (y, name, en) =>
    `<div class="rm-bar" style="top:${y}px"><img src="${W('menu-active.png')}" alt=""><small>${en}</small><b>${name}</b></div>`;
  const sub = (y, label, attr, on) =>
    `<button class="rm-sub ${on ? 'is-on' : ''}" ${attr} style="top:${y}px"><img src="${W(on ? 'sub-icon-active.png' : 'sub-icon.png')}" alt=""><span>${esc(label)}</span></button>`;

  function renderMenu() {
    let h = '';
    if (view === 'plates') {
      h = bar(328, 'Characters', 'characters') +
        factions.map((f, k) => sub(394 + 50 * k, f.name, `data-faction="${f.id}"`, false)).join('') +
        mainItem(743, 'Protagonist', 'protagonist', 'protagonist') +
        mainItem(793, 'Weapons', 'weapons', 'weapons');
    } else if (view === 'weapons') {
      h = mainItem(268, 'Characters', 'characters', 'plates') +
        mainItem(321, 'Protagonist', 'protagonist', 'protagonist') +
        bar(378, 'Weapons', 'weapons') +
        sub(444, 'Ranged', 'data-kind="ranged"', wKind === 'ranged') +
        sub(494, 'Melee', 'data-kind="melee"', wKind === 'melee');
    } else if (view === 'protagonist') {
      h = mainItem(268, 'Characters', 'characters', 'plates') +
        bar(328, 'Protagonist', 'protagonist') +
        mainItem(394, 'Weapons', 'weapons', 'weapons');
    }
    menu.innerHTML = h;
    $$('[data-go]', menu).forEach((b) => b.addEventListener('click', () => setView(b.dataset.go)));
    $$('[data-faction]', menu).forEach((b) =>
      b.addEventListener('click', () => showDetail(factions.find((f) => f.id === +b.dataset.faction).members[0])),
    );
    $$('[data-kind]', menu).forEach((b) =>
      b.addEventListener('click', () => {
        if (wKind === b.dataset.kind) return;
        wKind = b.dataset.kind;
        wIndex = 0;
        renderMenu();
        renderWeapons(0);
      }),
    );
  }

  // ---------- views ----------
  function setView(v) {
    const changed = v !== view;
    view = v;
    board.dataset.view = v;
    document.body.classList.toggle('roles-detail', v === 'detail' && el.classList.contains('is-active'));
    stopVoice();
    activate(-1);
    if (v !== 'detail' && changed) renderMenu();
    if (v === 'protagonist') renderLead(true);
    if (v === 'weapons' && changed) renderWeapons(0);
    if (v === 'plates' && changed) replayPlates();
  }
  function replayPlates() {
    platesBox.classList.remove('is-in');
    void platesBox.offsetWidth;
    platesBox.classList.add('is-in');
  }

  // ---------- detail ----------
  const allIds = factions.flatMap((f) => f.members);
  function showDetail(id) {
    const r = roles[id];
    const f = factionOf(id);
    if (view !== 'detail') setView('detail');
    stopVoice();
    current = id;

    $('.rd-factions', detail).innerHTML = factions
      .map((x, k) => {
        const on = x.id === f.id;
        return `<li style="top:${141 + 59 * k}px" class="${on ? 'is-on' : ''}"><button data-f="${x.id}">
          <img src="${D(on ? 'star.png' : 'square.png')}" alt=""><span>${esc(x.name)}</span>${on ? `<small>${esc(x.name)}</small>` : ''}</button></li>`;
      })
      .join('');
    $$('[data-f]', detail).forEach((b) =>
      b.addEventListener('click', () => showDetail(factions.find((x) => x.id === +b.dataset.f).members[0])),
    );

    detail.classList.remove('is-in');
    void detail.offsetWidth;
    $('.rd-bg', detail).src = r.bg;
    $('.rd-nameimg', detail).src = r.nameImg;
    $('.rd-art', detail).src = r.art;
    $('.rd-art', detail).alt = r.name;
    $('.rd-name', detail).textContent = r.name;
    $('.rd-va', detail).textContent = r.cv ? `VA: ${r.cv}` : '';
    $('.rd-cv', detail).hidden = !r.voice;
    $('.rd-talk', detail).innerHTML = r.talk;
    $('.rd-desc', detail).textContent = plain(r.desc);

    const idx = f.members.indexOf(id);
    const strip = $('.rd-strip', detail);
    strip.innerHTML = f.members
      .map((m, k) => `<button class="rd-av ${m === id ? 'is-on' : ''}" data-id="${m}" style="left:${214 * k}px" title="${esc(roles[m].name)}">
          <img src="${roles[m].avatar}" alt="${esc(roles[m].name)}"></button>`)
      .join('');
    strip.style.transform = `translateX(${-214 * Math.max(0, Math.min(idx - 1, f.members.length - 2))}px)`;
    $$('.rd-av', strip).forEach((a) => a.addEventListener('click', () => showDetail(a.dataset.id)));
    $('.rd-dots', detail).innerHTML = f.members.length > 1
      ? f.members.map((m) => `<button data-id="${m}" class="${m === id ? 'is-on' : ''}" aria-label="${esc(roles[m].name)}"></button>`).join('')
      : '';
    $$('.rd-dots button', detail).forEach((a) => a.addEventListener('click', () => showDetail(a.dataset.id)));
    detail.classList.add('is-in');
  }
  const cycle = (d) => {
    const i = allIds.indexOf(current);
    showDetail(allIds[(i + d + allIds.length) % allIds.length]);
  };
  $('.rd-return', detail).addEventListener('click', () => setView('plates'));
  $('.rd-change', detail).addEventListener('click', () => cycle(1));
  onSwipe($('.rd-art-wrap', detail), (d) => cycle(d));
  $('.rd-more', detail).addEventListener('click', () => {
    const r = roles[current];
    openModal({
      className: 'modal--story',
      content: `<article class="story-card">
        <img class="story-card__avatar" src="${r.avatar}" alt="">
        <h3>${esc(r.name)}</h3>
        <div class="story-card__text" data-scroll>${r.desc}</div>
      </article>`,
    });
  });
  $('.rd-cv', detail).addEventListener('click', () => {
    if (voice) return stopVoice();
    voice = new Audio(roles[current].voice);
    bgm.duck(true);
    $('.rd-cv', detail).classList.add('is-playing');
    voice.play().catch(stopVoice);
    voice.addEventListener('ended', stopVoice);
  });
  function stopVoice() {
    if (!voice) return;
    voice.pause();
    voice = null;
    bgm.duck(false);
    $('.rd-cv', detail).classList.remove('is-playing');
  }

  // ---------- protagonist ----------
  const lead$ = $('.rlead', el);
  function renderLead(first) {
    const t = site.text.protagonist;
    const P = (n, b = '') => A(`imgs/player/pc/player_0${n}${b}.webp`);
    if (first && !lead$.innerHTML) {
      lead$.innerHTML = `
        <img class="rl-deco" src="${A('imgs/player/pc/deco-en.png')}" style="${px(369, 243, 913, 166)}" alt="">
        <div class="rl-info" style="${px(372, 324, 545)}">
          <div class="rl-title"><h2></h2><button class="rl-switch" title="Switch"><img src="${A('imgs/icon/switch.png')}" alt=""></button></div>
          <div class="rl-talk" data-scroll></div>
        </div>
        <img class="rl-plate" src="${A('imgs/player/pc/plate.webp')}" style="${px(730, 0, 1056, 1080)}" alt="">
        <img class="rl-p rl-p--a" src="${P(1)}" style="${px(829, 212, 616)}" alt="">
        <img class="rl-p rl-p--b" src="${P(4)}" style="${px(769, 2, 889)}" alt="">
        <img class="rl-fly rl-fly--1" src="${A('imgs/player/pc/butterfly1.png')}" style="${px(1574, 97, 91)}" alt="">
        <img class="rl-fly rl-fly--3" src="${A('imgs/player/pc/butterfly3.png')}" style="${px(748, 890, 95)}" alt="">
        <button class="rl-small" style="${px(1402, 334, 408, 482)}" aria-label="Switch">
          <img src="${A('imgs/player/pc/plate-small.png')}" alt="">
        </button>
        <img class="rl-s rl-s--a" src="${P(2, '_black')}" style="${px(1314, 462, 465)}" alt="">
        <img class="rl-s rl-s--b" src="${P(3, '_black')}" style="${px(1329, 333, 591)}" alt="">`;
      const sw = () => {
        lead = 1 - lead;
        renderLead(false);
      };
      $('.rl-switch', lead$).addEventListener('click', sw);
      $('.rl-small', lead$).addEventListener('click', sw);
    }
    lead$.dataset.lead = lead;
    const info = $('.rl-info', lead$);
    info.classList.remove('is-in');
    void info.offsetWidth;
    $('h2', info).textContent = lead === 0 ? t.youAndGirl : t.youAndBoy;
    $('.rl-talk', info).innerHTML = lead === 0 ? t.youAndGirlText : t.youAndBoyText;
    info.classList.add('is-in');
  }

  // ---------- weapons (slanted carousel) ----------
  const weap = $('.rweap', el);
  function renderWeapons(dir) {
    const list = site.weapons.filter((w) => w.kind === wKind);
    const n = list.length;
    const w = list[wIndex];
    const at = (k) => list[(wIndex + k + n * 2) % n];
    const slot = (x, it, d) =>
      `<button class="rwp-item" data-d="${d}" style="left:${x}px" aria-label="${esc(it.name)}"><img class="rwp-w" src="${it.imgWhite}" alt="">
        <img class="rwp-num" src="${it.num}" alt=""></button>`;
    weap.innerHTML = `
      <div class="rwp-win rwp-win--l">${slot(162, at(-1), -1)}</div>
      <img class="rwp-line" src="${W('tab-line.png')}" style="${px(161, 69, 495, 1012)}" alt="">
      <div class="rwp-win rwp-win--r">${slot(1064, at(1), 1)}${slot(1401, at(2), 2)}${slot(1738, at(3), 3)}</div>
      <img class="rwp-line" src="${W('tab-line.png')}" style="${px(1398, 69, 495, 1012)}" alt="">
      <img class="rwp-line" src="${W('tab-line.png')}" style="${px(1735, 69, 495, 1012)}" alt="">
      <div class="rwp-active ${dir < 0 ? 'from-l' : 'from-r'}">
        <div class="rwp-tab" style="${px(500, 72, 1056, 1008)}"></div>
        <img class="rwp-shadow" src="${W('shadow.png')}" style="${px(817, 72, 735, 993)}" alt="">
        <img class="rwp-img" src="${w.img}" style="${px(598, 80, 820, 1000)}" alt="${esc(w.name)}">
        <div class="rwp-type" style="${px(1126, 95, 110)}">
          <img src="${w.icon}" alt="">
          <span class="rwp-tname tx">${esc(w.type)}</span>
          <span class="rwp-tworld tx">${esc(w.type)}</span>
        </div>
        <div class="rwp-name" style="${px(810, 205, 746)}"><span class="tx">${esc(w.name)}</span></div>
        <div class="rwp-info" style="${px(639, 953, 426)}"><span class="tx">${plain(w.info)}</span></div>
      </div>
      <div class="rwp-swipe" data-swipe style="${px(560, 72, 700, 760)}"></div>
      <button class="rwp-play" style="${px(812, 863, 70, 70)}" aria-label="Play weapon video"></button>
      <button class="rwp-arrow" data-d="-1" style="${px(636, 561, 61, 60)}" aria-label="Previous"><img src="${W('arrow-left.png')}" alt=""></button>
      <button class="rwp-arrow" data-d="1" style="${px(1333, 561, 61, 60)}" aria-label="Next"><img src="${W('arrow-right.png')}" alt=""></button>`;
    const step = (d) => {
      wIndex = (wIndex + d + n * 4) % n;
      renderWeapons(d);
    };
    $$('[data-d]', weap).forEach((b) => b.addEventListener('click', () => step(+b.dataset.d)));
    onSwipe($('.rwp-swipe', weap), step);
    $('.rwp-play', weap).addEventListener('click', () => openVideo(w.video));
  }

  window.addEventListener('keydown', (e) => {
    if (!el.classList.contains('is-active') || document.querySelector('.modal')) return;
    const d = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
    if (d && view === 'detail') cycle(d);
    if (d && view === 'weapons') $(`.rwp-arrow[data-d="${d}"]`, weap)?.click();
    if (e.key === 'Escape' && view !== 'plates') setView('plates');
  });

  setView('plates');

  return {
    enter() {
      if (view === 'detail') document.body.classList.add('roles-detail');
      if (view === 'plates') replayPlates();
    },
    leave() {
      stopVoice();
      activate(-1);
      document.body.classList.remove('roles-detail');
    },
  };
}
