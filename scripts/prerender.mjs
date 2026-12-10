// Runs after `vite build` in the deploy workflow (and hourly on a schedule). It:
//  1. writes dist/e/<id>/index.html for every visible entry: a tiny page with Open Graph /
//     Twitter tags (title, description, image) so links pasted into Discord, X, Reddit…
//     show a preview, which then opens the entry in the app;
//  2. writes dist/404.html so share links to entries newer than the last build still work;
//  3. adds site-wide preview tags to dist/index.html;
//  4. checks entry links and images and writes dist/link-status.json, which the site uses
//     for its "Link may be broken" flags. Each entry is re-checked at most once a day
//     (earlier results are carried over from the live site), at most 300 per run;
//  5. reads Feed entries' RSS / Atom / JSON feeds and writes dist/feeds/ (scripts/feeds.mjs). Their
//     addresses are private: read with SUPABASE_SERVICE_ROLE_KEY, never written out.
//
// Env: VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, SITE_URL (e.g. https://user.github.io/GromLink/),
//      SUPABASE_SERVICE_ROLE_KEY (a secret: only to read Feed entries' private addresses)
// Usage: node scripts/prerender.mjs [distDir]
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { githubSnapshot, parseGithub } from './github-snapshot.mjs';
import { visitSite } from './site-meta.mjs';
import { feedSnapshot } from './feeds.mjs';

const DIST = process.argv[2] || 'dist';
const SUPA = (process.env.VITE_SUPABASE_URL || '').replace(/\/$/, '');
const KEY = process.env.VITE_SUPABASE_ANON_KEY || '';
const SITE = (process.env.SITE_URL || '').replace(/\/?$/, '/');
const BASE = SITE ? new URL(SITE).pathname : '/';
const NAME = 'Abyss Archive';
const RECHECK_MS = 24 * 3600e3;
const MAX_CHECKS = 300;
const UA = `Mozilla/5.0 (compatible; AbyssArchiveLinkCheck/1.0; +${SITE || 'https://github.com'})`;

const esc = (s = '') => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const plain = (md = '') =>
  md.replace(/```[\s\S]*?```/g, ' ').replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/^\s{0,3}(#{1,6}|>|[-*]|\d+[.)])\s+/gm, '')
    .replace(/(\*\*|__|~~|`|\*)/g, '').replace(/\s+/g, ' ').trim();
const clip = (s, n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);
const LABEL = { link: 'Website', file: 'File', repo: 'Repository', doc: 'Document', guide: 'Guide', tool: 'Tool', image: 'Images', poll: 'Poll', feed: 'Feed', other: 'Entry' };
const ogImage = (src) => `https://wsrv.nl/?url=${encodeURIComponent(src)}&w=1200&h=630&fit=cover&a=attention&output=jpg&q=82`;
const DEFAULT_IMG = SITE ? ogImage(`${SITE}assets/imgs/home/pc/bg.webp`) : '';

function tags({ title, desc, url, image, sized = true, type = 'website' }) {
  return [
    `<meta name="description" content="${esc(desc)}">`,
    `<meta property="og:site_name" content="${NAME}">`,
    `<meta property="og:type" content="${type}">`,
    `<meta property="og:title" content="${esc(title)}">`,
    `<meta property="og:description" content="${esc(desc)}">`,
    url && `<meta property="og:url" content="${esc(url)}">`,
    url && `<link rel="canonical" href="${esc(url)}">`,
    image && `<meta property="og:image" content="${esc(image)}">`,
    image && sized && `<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">`,
    `<meta name="twitter:card" content="${image ? 'summary_large_image' : 'summary'}">`,
    `<meta name="twitter:title" content="${esc(title)}">`,
    `<meta name="twitter:description" content="${esc(desc)}">`,
    image && `<meta name="twitter:image" content="${esc(image)}">`,
    `<meta name="theme-color" content="#d8b678">`,
  ].filter(Boolean).join('\n    ');
}

async function api(path) {
  const out = [];
  for (let from = 0; from < 5000; from += 1000) {
    const r = await fetch(`${SUPA}/rest/v1/${path}`, {
      headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, Range: `${from}-${from + 999}`, 'Range-Unit': 'items' },
    });
    if (!r.ok) throw new Error(`${r.status} ${await r.text()}`);
    const rows = await r.json();
    out.push(...rows);
    if (rows.length < 1000) break;
  }
  return out;
}

// ---------- link checking ----------

const timeoutFetch = async (url, opts = {}, ms = 12000) => {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), ms);
  try {
    return await fetch(url, { redirect: 'follow', ...opts, signal: ac.signal, headers: { 'User-Agent': UA, Accept: '*/*', ...(opts.headers || {}) } });
  } finally {
    clearTimeout(t);
  }
};
const drain = (r) => r.body?.cancel().catch(() => {});
// Only clear-cut failures count: the site is gone (DNS / refused / bad certificate) or the page
// is gone (404 / 410). Bot blocks (401/403/429), slow sites and server hiccups do not.
const DEAD_CODES = new Set(['ENOTFOUND', 'ECONNREFUSED', 'EAI_AGAIN', 'CERT_HAS_EXPIRED', 'ERR_TLS_CERT_ALTNAME_INVALID', 'DEPTH_ZERO_SELF_SIGNED_CERT', 'UNABLE_TO_VERIFY_LEAF_SIGNATURE']);

async function checkLink(url) {
  try {
    let r = await timeoutFetch(url, { method: 'HEAD' });
    if ([403, 405, 501].includes(r.status)) {
      drain(r);
      r = await timeoutFetch(url, { method: 'GET' });
    }
    drain(r);
    return r.status === 404 || r.status === 410 ? String(r.status) : '';
  } catch (e) {
    const code = e.cause?.code || e.code || '';
    return DEAD_CODES.has(code) ? code.toLowerCase().replace(/^e/, '') || 'unreachable' : '';
  }
}

// An image is fine if the site can show it: through the WebP proxy, or straight from its host.
async function imageOk(src) {
  const isImage = (r) => r.ok && /^image\//i.test(r.headers.get('content-type') || '');
  try {
    const r = await timeoutFetch(`https://wsrv.nl/?url=${encodeURIComponent(src)}&w=16&output=webp`);
    const ok = isImage(r);
    drain(r);
    if (ok) return true;
  } catch {}
  try {
    const r = await timeoutFetch(src, { headers: { Accept: 'image/*' }, referrerPolicy: 'no-referrer' });
    const ok = isImage(r);
    drain(r);
    return ok;
  } catch {
    return false;
  }
}

// Entries whose link is a site to visit (not GitHub repos, which have their own panel, and not
// image entries, whose link is only the picture's source).
const isSiteEntry = (e) => Boolean(e.url) && e.category !== 'image' && e.category !== 'feed' && !parseGithub(e.url);

/** { problem: {link?, images?} | null, site: sites.json record | null } */
async function checkEntry(e) {
  const problem = {};
  let site = null;
  if (isSiteEntry(e)) {
    const v = await visitSite(e.url, UA);
    if (v.dead) problem.link = v.dead;
    site = { checked_at: new Date().toISOString(), state: v.state, code: v.code, final_url: v.final_url, https: v.https, meta: v.meta || null };
    if (site.meta?.image && !(await imageOk(site.meta.image))) site.meta.image = '';
  } else if (e.url) {
    const bad = await checkLink(e.url);
    if (bad) problem.link = bad;
  }
  const bad = [];
  for (const src of (e.images || []).slice(0, 20)) if (!(await imageOk(src))) bad.push(src);
  if (bad.length) problem.images = bad;
  return { problem: Object.keys(problem).length ? problem : null, site };
}

async function pool(items, n, fn) {
  let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) await fn(items[i++]); }));
}

// ---------- main ----------

async function main() {
  const indexPath = join(DIST, 'index.html');
  let index = await readFile(indexPath, 'utf8');

  // 404.html: /e/<id>/ (an entry newer than this build) → the app; anything else → home.
  await writeFile(join(DIST, '404.html'), `<!doctype html><meta charset="utf-8"><title>${NAME}</title>
<script>
  var base = ${JSON.stringify(BASE)};
  var m = location.pathname.slice(base.length - 1).match(/^\\/e\\/([0-9a-f-]{36})\\/?$/i);
  var i = /[?&]i=(\\d{1,2})\\b/.exec(location.search);
  location.replace(base + (m ? '#/e/' + m[1] + (i ? '?i=' + i[1] : '') : ''));
</script>
<p><a href="${esc(BASE)}">Go to ${NAME}</a></p>
`);

  if (!SUPA || !KEY || !SITE) {
    console.log('prerender: VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY or SITE_URL missing; wrote 404.html only.');
    return;
  }

  // Site-wide preview tags on the main page.
  if (!index.includes('og:title')) {
    index = index.replace(/\s*<meta name="description"[^>]*>/, '').replace('</head>', `  ${tags({ title: NAME, desc: 'A community archive of links, files, repositories, documents, guides and tools.', url: SITE, image: DEFAULT_IMG })}\n  </head>`);
    await writeFile(indexPath, index);
  }

  const cols = 'id,title,description,category,url,images,created_at,author:profiles!entries_author_id_fkey(handle,display_name)';
  let entries;
  try {
    entries = await api(`entries?select=${cols},poll_options,spoiler&order=sort_at.desc`).catch(() => api(`entries?select=${cols},poll_options&order=sort_at.desc`));
  } catch {
    entries = await api(`entries?select=${cols}&order=created_at.desc`); // database not upgraded yet
  }
  console.log(`prerender: ${entries.length} entries`);

  // Earlier link-check results from the live site.
  let prev = { checked: {}, broken: {} };
  try {
    const r = await fetch(`${SITE}link-status.json`, { cache: 'no-store' });
    if (r.ok) prev = { checked: {}, broken: {}, ...(await r.json()) };
  } catch {}

  // Earlier site previews and status (sites.json) from the live site.
  let prevSites = {};
  try {
    const r = await fetch(`${SITE}sites.json`, { cache: 'no-store' });
    if (r.ok) prevSites = await r.json();
  } catch {}

  const now = Date.now();
  const ids = new Set(entries.map((e) => e.id));
  const keep = (obj) => Object.fromEntries(Object.entries(obj || {}).filter(([id]) => ids.has(id)));
  const checked = keep(prev.checked);
  const broken = keep(prev.broken);
  // a site entry whose link changed since its last visit is checked again too
  const sites = Object.fromEntries(Object.entries(keep(prevSites)).filter(([id]) => isSiteEntry(entries.find((e) => e.id === id))));
  const siteStale = (e) => isSiteEntry(e) && (!sites[e.id] || sites[e.id].url !== e.url);
  const due = entries
    .filter((e) => (e.url || e.images?.length) && (siteStale(e) || !(now - Date.parse(checked[e.id] || 0) < RECHECK_MS)))
    .sort((a, b) => Number(siteStale(b)) - Number(siteStale(a)) || Date.parse(checked[a.id] || 0) - Date.parse(checked[b.id] || 0))
    .slice(0, MAX_CHECKS);
  if (process.env.SKIP_LINK_CHECK !== '1') {
    await pool(due, 6, async (e) => {
      const { problem, site } = await checkEntry(e);
      checked[e.id] = new Date().toISOString();
      if (problem) broken[e.id] = problem;
      else delete broken[e.id];
      if (site) {
        // a timeout says nothing about the page: keep the preview we had
        if (!site.meta && sites[e.id]?.url === e.url) site.meta = sites[e.id].meta || null;
        sites[e.id] = { url: e.url, ...site };
      }
    });
    console.log(`prerender: checked ${due.length} entries, ${Object.keys(broken).length} with problems, ${Object.keys(sites).length} site previews`);
  }
  await writeFile(join(DIST, 'link-status.json'), JSON.stringify({ checked_at: new Date().toISOString(), broken, checked }));
  await writeFile(join(DIST, 'sites.json'), JSON.stringify(sites));

  // GitHub info + latest releases for repository entries (scripts/github-snapshot.mjs).
  try {
    await githubSnapshot({ entries, dist: DIST, site: SITE });
  } catch (err) {
    console.error('github snapshot failed:', err);
  }

  // Feed entries: newest posts, read every run (scripts/feeds.mjs). Only text and image addresses.
  let feeds = {};
  try {
    feeds = await feedSnapshot({ entries, dist: DIST, site: SITE, ua: UA, supa: SUPA, serviceKey: process.env.SUPABASE_SERVICE_ROLE_KEY || '' });
  } catch (err) {
    console.error('feed snapshot failed:', err);
  }

  // One preview page per entry.
  for (const e of entries) {
    const a = e.author || {};
    const label = LABEL[e.category] || 'Entry';
    const title = e.title || (e.images?.length > 1 ? 'Untitled gallery' : e.images?.length ? 'Untitled image' : label);
    const by = a.display_name || a.handle ? ` · shared by ${a.display_name || '@' + a.handle}` : '';
    const answers = e.poll_options?.length ? `Vote: ${e.poll_options.join(' · ')}` : '';
    const desc = clip(plain(e.description || '') || answers || `${label}${by} on ${NAME}`, 200);
    // the entry's own first working image, else the linked site's preview image;
    // spoiler / sensitive entries show the site's default art instead
    const okImg = e.spoiler ? '' : (e.images || []).find((src) => !broken[e.id]?.images?.includes(src)) || sites[e.id]?.meta?.image;
    // feeds: the newest post's picture, straight from its own address (never through the proxy)
    const feedImg = e.spoiler || okImg ? '' : feeds[e.id]?.newest?.image || '';
    const url = `${SITE}e/${e.id}/`;
    const app = `${BASE}#/e/${e.id}`;
    const page = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${esc(clip(title, 90))} · ${NAME}</title>
    ${tags({ title: `${clip(title, 90)} · ${label}`, desc, url, image: okImg ? ogImage(okImg) : feedImg || DEFAULT_IMG, sized: !feedImg, type: 'article' })}
    <meta http-equiv="refresh" content="0; url=${esc(app)}">
    <script>var i = /[?&]i=(\\d{1,2})\\b/.exec(location.search); location.replace(${JSON.stringify(app)} + (i ? '?i=' + i[1] : ''));</script>
  </head>
  <body style="background:#0d0c10;color:#ece8e1;font-family:system-ui,sans-serif;padding:40px">
    <p><a style="color:#f2dcaa" href="${esc(app)}">Open “${esc(title)}” on ${NAME}</a></p>
  </body>
</html>
`;
    await mkdir(join(DIST, 'e', e.id), { recursive: true });
    await writeFile(join(DIST, 'e', e.id, 'index.html'), page);
  }
  console.log(`prerender: wrote ${entries.length} preview pages`);
}

main().catch((e) => {
  // Never fail the deploy over previews or link checks.
  console.error('prerender failed:', e);
});
