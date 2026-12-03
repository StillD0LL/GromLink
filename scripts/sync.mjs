// One-time sync: fetches news from the official API, resolves the extracted
// raw data (scripts/raw/*.json) into src/data/site.json, and downloads every
// referenced asset into public/assets so the site runs fully offline.
//
//   node scripts/sync.mjs            -> data + images/audio (skips videos)
//   node scripts/sync.mjs --videos   -> also downloads the mp4 files
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RAW = path.join(ROOT, 'scripts/raw');
const PUBLIC = path.join(ROOT, 'public');
const BASE = 'https://cdnstatic.herogame.com/static/duetnightabyss_gw_1_8';
const API = 'https://duetnightabyss.dna-panstudio.com/api/common/get-list.html';
const WITH_VIDEOS = process.argv.includes('--videos');

const readRaw = async (f) => JSON.parse(await fs.readFile(path.join(RAW, f), 'utf8'));

// ---------- remote URL -> local path ----------
function localPath(url) {
  if (!url) return url;
  if (url.startsWith('//')) url = 'https:' + url;
  if (url.startsWith(BASE)) return '/assets' + url.slice(BASE.length).replace(/\/{2,}/g, '/');
  const u = new URL(url);
  if (u.host === 'video.yingxiong.com') return '/assets/video/' + path.basename(u.pathname);
  if (u.host === 'gwhw-cdn.herogame.com') return '/assets/news/' + path.basename(u.pathname);
  return '/assets/ext/' + u.host + u.pathname;
}

const assets = new Set();
const use = (url) => {
  if (!url) return url;
  if (url.startsWith('/') && !url.startsWith('//')) url = BASE + url; // site-relative
  if (url.startsWith('//')) url = 'https:' + url;
  assets.add(url);
  return localPath(url);
};

// ---------- i18n resolution ----------
const en = await readRaw('en.json');
const get = (key) => key.split('.').reduce((o, k) => (o == null ? o : o[k]), en);
const clean = (s) => (typeof s === 'string' ? s.replace(/\n\s*/g, ' ').trim() : s);
function resolve(v) {
  if (typeof v === 'string') {
    return clean(v.replace(/\{\{t:([^}]+)\}\}/g, (_, k) => get(k) ?? '').replace(/\{\{[A-Za-z]{1,3}\}\}/g, BASE));
  }
  if (Array.isArray(v)) return v.map(resolve);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, resolve(x)]));
  return v;
}

// ---------- news ----------
async function fetchCategory(id) {
  const fd = new FormData();
  fd.append('id', String(id));
  fd.append('pageSize', '100');
  fd.append('page', '1');
  const res = await fetch(API, { method: 'POST', body: fd });
  const j = await res.json();
  return j?.data?.data ?? [];
}
const NEWS_CATS = { updates: 871, info: 872, events: 873, featured: 1105 };
const news = {};
for (const [k, id] of Object.entries(NEWS_CATS)) {
  try {
    const items = await fetchCategory(id);
    news[k] = items.map((n) => ({
      id: n.id,
      type: k,
      title: n.title,
      date: n.created_at_formate,
      thumb: n.thumb ? use(n.thumb) : '',
      body: (n.body || '').replace(/src="(\/\/[^"]+)"/g, (_, u) => `src="${use(u)}"`),
    }));
    console.log(`news ${k}: ${items.length}`);
  } catch (e) {
    console.warn(`news ${k} failed:`, e.message);
    news[k] = [];
  }
}
news.latest = [...news.updates, ...news.info, ...news.events].sort((a, b) => b.date.localeCompare(a.date));

// ---------- characters ----------
const rolesRaw = resolve(await readRaw('roles.json'));
const factionsRaw = resolve(await readRaw('factions.json'));
const roles = rolesRaw.map((r) => {
  const voice = r.cv?.en?.audios?.[0];
  return {
    id: r.id,
    name: r.name,
    talk: r.talk_en || r.talk,
    desc: r.desc,
    faction: r.influence_id,
    cv: r.cv?.en?.name ?? '',
    voice: voice ? use(`${BASE}/audio/${voice}`) : '',
    art: use(`${BASE}/imgs/role/pc/detail/role-${r.id}.webp`),
    bg: use(`${BASE}/imgs/role/pc/detail/bg-${r.id}.webp`),
    nameImg: use(`${BASE}/imgs/role/pc/detail/name-${r.id}.webp`),
    avatar: use(`${BASE}/imgs/role/pc/detail/avatar-${r.id}.webp`),
  };
});
const factions = factionsRaw.map((f) => ({
  id: f.id,
  name: f.name || f.name_en,
  members: f.members,
  emblem: use(f.emblem_img.replace('/detail/icon0', '/detail/icon')),
}));
const influenceInfo = resolve(await readRaw('influence.json')).map((f) => ({
  id: f.id,
  name: f.name,
  info: f.info,
  emblem: use(f.emblem_img),
}));

// ---------- weapons ----------
const mapWeapon = (w, kind) => ({
  id: w.id,
  kind,
  name: w.name,
  type: w.type,
  info: w.info,
  img: use(w.img),
  imgWhite: use(w.img_w),
  num: use(w.num),
  icon: use(w.icon),
  video: WITH_VIDEOS ? use(w.video) : localPath(BASE + w.video),
});
const weapons = [
  ...resolve(await readRaw('weapons-ranged.json')).map((w) => mapWeapon(w, 'ranged')),
  ...resolve(await readRaw('weapons-melee.json')).map((w) => mapWeapon(w, 'melee')),
];

// ---------- world ----------
const history = resolve(await readRaw('history.json')).map((h, i) => ({
  name: h.name,
  info: h.info,
  img: use(h.emblem_img),
  icon: use(`${BASE}/imgs/worldview/pc/history/${i + 1}.png`),
}));

// ---------- media ----------
const VIDEOS = {
  homeBg: 'https://video.yingxiong.com/fhd/42145451eb84445fae558d7e76fe43ca.mp4',
  trailer: 'https://video.yingxiong.com/fhd/31e3445c95c543b18c37e7ad25ac09cf.mp4',
  newsPv: 'https://video.yingxiong.com/fhd/75303483ab8f49d0a944c80e050207cd.mp4',
};
const videos = Object.fromEntries(
  // video.yingxiong.com refuses direct downloads (403); these paths are filled
  // only if you place the mp4 files in public/assets/video yourself.
  Object.entries(VIDEOS).map(([k, u]) => [k, localPath(u)]),
);
const MUSIC = ['theme0-5bdc16d3', 'theme1-f0af692d', 'theme2-51179355', 'theme3-22a27a7c', 'theme4-e6c9ae53', 'theme5-c33ecb9e', 'BinaryFate-73f0c310'];
const music = MUSIC.map((m) => use(`${BASE}/resource_assets/${m}.mp3`));

// every preloaded (pc) image + every static URL found in the bundles
const preload = await readRaw('preload.json');
for (const [dir, files] of Object.entries(preload)) for (const f of files) use(`${BASE}${dir}${f}`.replace(/(?<!:)\/{2,}/g, '/'));
for (const line of (await fs.readFile(path.join(RAW, 'bundle-urls.txt'), 'utf8')).split(/\r?\n/)) {
  if (!line.trim()) continue;
  if (/\.mp4$/.test(line) && (!WITH_VIDEOS || line.includes('video.yingxiong.com'))) continue;
  use(line.trim());
}
// assets that are only referenced from templates at runtime
for (const p of [
  '/imgs/home/pc/bg.webp', '/imgs/feature/square.png', '/imgs/home/pc/pt-steam.png', '/imgs/icon/title-nstar.png',
  '/imgs/role/pc/detail/square.png', '/imgs/role/pc/detail/star.png', '/imgs/role/pc/detail/shadow.png',
  '/imgs/role/pc/detail/deco-01.png', '/imgs/role/pc/detail/deco-02.png', '/imgs/role/pc/detail/deco-03.png',
]) use(BASE + p);

const site = {
  text: resolve({ home: en.home, feature: en.feature, protagonist: en.protagonist, footer: en.footer, news: en.news, common: en.common }),
  videos,
  music,
  roles,
  factions,
  influence: influenceInfo,
  weapons,
  history,
  news,
};
await fs.writeFile(path.join(ROOT, 'src/data/site.json'), JSON.stringify(site, null, 1));
console.log(`site.json written; ${assets.size} assets referenced`);

// ---------- download ----------
let done = 0, skipped = 0, failed = [];
const queue = [...assets];
async function worker() {
  while (queue.length) {
    const url = queue.shift();
    const dest = path.join(PUBLIC, decodeURIComponent(localPath(url)));
    try {
      await fs.access(dest);
      skipped++;
      continue;
    } catch {}
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(String(res.status));
      await fs.mkdir(path.dirname(dest), { recursive: true });
      await fs.writeFile(dest, Buffer.from(await res.arrayBuffer()));
      done++;
      if (done % 25 === 0) console.log(`downloaded ${done}...`);
    } catch (e) {
      failed.push(`${url} (${e.message})`);
    }
  }
}
await Promise.all(Array.from({ length: 8 }, worker));
console.log(`downloaded ${done}, already present ${skipped}, failed ${failed.length}`);
if (failed.length) {
  await fs.writeFile(path.join(ROOT, 'scripts/failed.txt'), failed.join('\n'));
  console.log('see scripts/failed.txt');
}
