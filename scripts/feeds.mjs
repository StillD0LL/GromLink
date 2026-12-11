// Feed entries (RSS 2.0, RSS 1.0/RDF, Atom, JSON Feed), read by the hourly deploy job.
//
// Only text and image *addresses* are kept: no image is downloaded, copied or re-hosted. The site
// shows each picture straight from where the feed points.
//
// Feed addresses are private (they can hold a password or key): they come from the
// feed_sources table, read with the service role key (SUPABASE_SERVICE_ROLE_KEY), and are never
// written out. Neither is the feed a page points to, nor the feed's own name or site address. Anything in
// the posts that carries a piece of the address (a token in a link…) is removed.
//
// Writes, under dist/feeds/:
//   <entry id>.json  { src, checked_at, changed_at, state, code?, items: [ … ] }
//   index.json       { "<entry id>": { src, checked_at, changed_at, state, count,
//                                       newest: { title, date, image } | null, direct?, etag?, modified? } }
// src is a keyed fingerprint of the address, so a changed address starts over.
// Each item: { id, title, link, date, author, summary, images: [ up to 4 ] }
//
// Every feed is read each run (conditional requests, so an unchanged feed costs one tiny reply).
// Posts that drop off a short feed are kept, up to the newest MAX_ITEMS. If a feed can't be read,
// the posts from the last good read stay, with state 'error'.
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createHmac } from 'node:crypto';

const MAX_ITEMS = 30;
const MAX_IMAGES = 4;
const MAX_FEEDS = 300;
const MAX_BYTES = 4 * 1024 * 1024;
const TIMEOUT_MS = 15000;

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '…', mdash: '—', ndash: '–', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', laquo: '«', raquo: '»', copy: '©', reg: '®', trade: '™' };
export const decode = (s = '') =>
  String(s).replace(/&(#x[0-9a-f]+|#\d+|[a-z0-9]+);/gi, (m, k) => {
    if (k[0] === '#') {
      const n = k[1].toLowerCase() === 'x' ? parseInt(k.slice(2), 16) : +k.slice(1);
      return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m;
    }
    return ENTITIES[k.toLowerCase()] ?? m;
  });
const clip = (s, n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);
const unCdata = (s = '') => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
// Plain text from (possibly escaped) HTML: tags, scripts and styles removed, entities decoded.
export function toText(s = '', n = 300) {
  let t = unCdata(s);
  // RSS descriptions are often HTML escaped once more (&lt;p&gt;…)
  if (/&lt;\/?[a-z]/i.test(t) && !/<\/?[a-z]/i.test(t)) t = decode(t);
  t = t.replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<br\s*\/?>|<\/p>|<\/div>|<\/li>/gi, ' ').replace(/<[^>]+>/g, ' ');
  return clip(decode(t).replace(/\s+/g, ' ').trim(), n);
}
const absUrl = (u, base) => {
  const v = decode(unCdata(String(u || ''))).trim();
  if (!v) return '';
  try {
    const x = new URL(v, base || undefined);
    return /^https?:$/.test(x.protocol) && x.href.length <= 1000 ? x.href : '';
  } catch {
    return '';
  }
};
// The site is HTTPS: browsers refuse http:// pictures on it anyway, so ask for the https:// copy.
const httpsImg = (u) => u.replace(/^http:/i, 'https:');

// attributes of one tag: name="value", name='value' or name=value
function attrs(tag) {
  const out = {};
  for (const m of tag.matchAll(/([a-zA-Z_:][\w:.-]*)\s*=\s*("([^"]*)"|'([^']*)'|([^\s"'>]+))/g)) out[m[1].toLowerCase()] = m[3] ?? m[4] ?? m[5] ?? '';
  return out;
}
const reName = (name) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Inner text of the first <name …>…</name> in block (namespace prefixes are part of the name). */
function tagText(block, ...names) {
  for (const name of names) {
    const m = block.match(new RegExp(`<${reName(name)}(?:\\s[^>]*)?>([\\s\\S]*?)</${reName(name)}>`, 'i'));
    if (m) return unCdata(m[1]).trim();
  }
  return '';
}
/** Every opening (or self-closing) <name …> tag in block, as attribute maps. */
const tagsOf = (block, name) => [...block.matchAll(new RegExp(`<${reName(name)}(\\s[^>]*)?/?>`, 'gi'))].map((m) => attrs(m[1] || ''));

const IMG_EXT = /\.(jpe?g|png|gif|webp|avif|bmp)(\?|#|$)/i;
// Tracking pixels and smileys that feeds put in their HTML
const JUNK_IMG = /feeds\.feedburner\.com\/~|\/~r\/|feedsportal|pixel|\/tracker|\/stat(s)?\?|s\.w\.org\/images\/core\/emoji|gravatar\.com\/avatar|avatars\.githubusercontent\.com|\/emoji\//i;

function itemImages(block, base) {
  const out = [];
  const add = (u) => {
    const v = absUrl(u, base);
    if (v && !JUNK_IMG.test(v) && !out.includes(httpsImg(v))) out.push(httpsImg(v));
  };
  // <media:content> / <media:thumbnail> (YouTube, Flickr, many news sites), <enclosure>, <itunes:image>
  for (const a of tagsOf(block, 'media:content')) if (a.url && (a.medium === 'image' || /^image\//i.test(a.type || '') || (!a.medium && !a.type && IMG_EXT.test(a.url)))) add(a.url);
  for (const a of tagsOf(block, 'media:thumbnail')) add(a.url);
  for (const a of tagsOf(block, 'enclosure')) if (a.url && (/^image\//i.test(a.type || '') || (!a.type && IMG_EXT.test(a.url)))) add(a.url);
  for (const a of tagsOf(block, 'itunes:image')) add(a.href);
  // Atom: <link rel="enclosure" type="image/…">
  for (const a of tagsOf(block, 'link')) if (a.rel === 'enclosure' && /^image\//i.test(a.type || '')) add(a.href);
  // <img> in the post's HTML (escaped or in CDATA)
  let body = unCdata(block);
  if (/&lt;img/i.test(body)) body = decode(body);
  for (const m of body.matchAll(/<img\b[^>]*>/gi)) {
    const a = attrs(m[0]);
    // tracking pixels, icons and avatars in the text (by their stated size)
    if ((+a.width && +a.width < 48) || (+a.height && +a.height < 48)) continue;
    add(a.src || a['data-src']);
  }
  return out.slice(0, MAX_IMAGES);
}

const iso = (s) => {
  const t = Date.parse(String(s || '').trim());
  return Number.isFinite(t) ? new Date(t).toISOString() : '';
};

/** { kind, title, site_url, items } from a feed's text, or null if it isn't a feed. */
export function parseFeed(text, feedUrl) {
  const src = String(text || '').replace(/^﻿/, '').trim();
  if (src.startsWith('{')) return parseJsonFeed(src, feedUrl);
  const atom = /<feed[\s>]/i.test(src.slice(0, 5000)) && !/<rss[\s>]/i.test(src.slice(0, 5000));
  if (!atom && !/<(rss|rdf:RDF|channel)[\s>]/i.test(src.slice(0, 5000))) return null;
  // strip comments so commented-out items don't count
  const xml = src.replace(/<!--[\s\S]*?-->/g, '');
  const itemTag = atom ? 'entry' : 'item';
  const blocks = [...xml.matchAll(new RegExp(`<${itemTag}(?:\\s[^>]*)?>([\\s\\S]*?)</${itemTag}>`, 'gi'))].map((m) => m[1]);
  const at = xml.search(new RegExp(`<${itemTag}[\\s>]`, 'i'));
  const head = at > 0 ? xml.slice(0, at) : xml;

  const atomLink = (block) => {
    const links = tagsOf(block, 'link');
    const l = links.find((a) => (a.rel || 'alternate') === 'alternate' && (!a.type || /html/i.test(a.type))) || links.find((a) => !a.rel);
    return l?.href || '';
  };
  const siteUrl = absUrl(atom ? atomLink(head) : tagText(head, 'link'), feedUrl);
  const base = siteUrl || feedUrl;
  const items = blocks.slice(0, 100).map((b) => {
    let link = atom ? atomLink(b) : tagText(b, 'link');
    const guid = tagText(b, 'guid');
    if (!link && !atom && /^https?:\/\//i.test(guid)) link = guid;
    if (!link && !atom) link = tagsOf(b, 'link').find((a) => a.href)?.href || '';
    link = absUrl(link, base);
    const author = toText(atom ? tagText(tagText(b, 'author'), 'name') : tagText(b, 'dc:creator', 'author'), 80);
    const summaryRaw = atom
      ? tagText(b, 'summary', 'content', 'media:description')
      : tagText(b, 'description', 'content:encoded', 'media:description', 'itunes:summary');
    const title = toText(tagText(b, 'title'), 200);
    return {
      id: clip(toText(tagText(b, atom ? 'id' : 'guid'), 300) || link || title, 300),
      title,
      link,
      date: iso(tagText(b, 'pubDate', 'published', 'updated', 'dc:date', 'a10:updated')),
      author,
      summary: toText(summaryRaw, 320),
      images: itemImages(b, link || base),
    };
  }).filter((i) => i.title || i.link || i.summary || i.images.length);
  return {
    kind: atom ? 'atom' : 'rss',
    title: toText(tagText(head, 'title'), 150),
    site_url: siteUrl,
    items,
  };
}

function parseJsonFeed(src, feedUrl) {
  let j;
  try { j = JSON.parse(src); } catch { return null; }
  if (!j || !/jsonfeed\.org/i.test(String(j.version || '')) || !Array.isArray(j.items)) return null;
  const site = absUrl(j.home_page_url, feedUrl);
  return {
    kind: 'json',
    title: toText(j.title || '', 150),
    site_url: site,
    items: j.items.slice(0, 100).map((i) => {
      const link = absUrl(i.url || i.external_url, site || feedUrl);
      const imgs = [i.image, i.banner_image, ...(i.attachments || []).filter((a) => /^image\//i.test(a.mime_type || '')).map((a) => a.url)];
      const fromHtml = itemImages(String(i.content_html || ''), link || feedUrl);
      const images = [...new Set([...imgs.map((u) => absUrl(u, link || feedUrl)).filter(Boolean).map(httpsImg), ...fromHtml])].filter((u) => !JUNK_IMG.test(u)).slice(0, MAX_IMAGES);
      return {
        id: clip(String(i.id ?? link ?? ''), 300),
        title: toText(i.title || '', 200),
        link,
        date: iso(i.date_published || i.date_modified),
        author: toText(i.authors?.[0]?.name || i.author?.name || '', 80),
        summary: toText(i.summary || i.content_text || i.content_html || '', 320),
        images,
      };
    }).filter((i) => i.title || i.link || i.summary || i.images.length),
  };
}

/** The feed a web page points to (<link rel="alternate" type="application/rss+xml" …>), or ''. */
export function findFeedLink(html, pageUrl) {
  const head = String(html).slice(0, 500000);
  for (const m of head.matchAll(/<link\b[^>]*>/gi)) {
    const a = attrs(m[0]);
    if (/\balternate\b/i.test(a.rel || '') && /application\/(rss|atom|feed)\+(xml|json)|application\/json/i.test(a.type || '') && a.href) {
      const u = absUrl(a.href, pageUrl);
      if (u) return u;
    }
  }
  return '';
}

// ---------- fetching ----------

async function readCapped(r) {
  const reader = r.body?.getReader();
  if (!reader) return new Uint8Array();
  const parts = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    size += value.length;
    if (size >= MAX_BYTES) { reader.cancel().catch(() => {}); break; }
  }
  const buf = new Uint8Array(size);
  let o = 0;
  for (const p of parts) { buf.set(p.subarray(0, size - o), o); o += p.length; if (o >= size) break; }
  return buf;
}
// Text in the feed's own encoding (from the header or the <?xml encoding="…"?> line), UTF-8 by default.
function decodeBody(buf, contentType) {
  const head = new TextDecoder('latin1').decode(buf.subarray(0, 200));
  const enc = (contentType.match(/charset=["']?([\w-]+)/i) || head.match(/encoding=["']([\w-]+)["']/i) || [])[1] || 'utf-8';
  try { return new TextDecoder(enc).decode(buf); } catch { return new TextDecoder('utf-8').decode(buf); }
}

async function get(url, ua, { etag, modified } = {}) {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), TIMEOUT_MS);
  // fetch() refuses addresses with a user name and password in them: send those as Basic auth
  let auth = '';
  try {
    const u = new URL(url);
    if (u.username || u.password) {
      auth = 'Basic ' + Buffer.from(`${decodeURIComponent(u.username)}:${decodeURIComponent(u.password)}`).toString('base64');
      u.username = u.password = '';
      url = u.href;
    }
  } catch {}
  try {
    const r = await fetch(url, {
      redirect: 'follow',
      signal: ac.signal,
      headers: {
        'User-Agent': ua,
        ...(auth && { Authorization: auth }),
        Accept: 'application/rss+xml, application/atom+xml, application/feed+json, application/xml;q=0.9, text/xml;q=0.9, text/html;q=0.5, */*;q=0.3',
        ...(etag && { 'If-None-Match': etag }),
        ...(modified && { 'If-Modified-Since': modified }),
      },
    });
    if (r.status === 304) return { status: 304 };
    const type = r.headers.get('content-type') || '';
    const text = r.ok ? decodeBody(await readCapped(r), type) : (r.body?.cancel().catch(() => {}), '');
    return { status: r.status, text, type, final: r.url, etag: r.headers.get('etag') || '', modified: r.headers.get('last-modified') || '' };
  } catch (e) {
    return { status: 0, error: e.cause?.code || e.name || 'error' };
  } finally {
    clearTimeout(t);
  }
}

/**
 * Read one feed. cond holds the conditional-request headers from the last read (only when the
 * address is the feed itself and the old posts are still on hand). The feed a web page points to
 * is looked up again every time rather than remembered, because it is never published.
 * direct: the address was the feed itself (not a page advertising one).
 */
export async function readFeed(url, ua, cond) {
  let r = await get(url, ua, cond || {});
  if (r.status === 304) return { unchanged: true, direct: true };
  if (r.status !== 200) return { error: r.status ? `HTTP ${r.status}` : r.error, code: r.status || null };
  let feed = parseFeed(r.text, r.final || url);
  if (feed) return { feed, direct: true, etag: r.etag, modified: r.modified };
  // a web page: follow the feed it advertises, once
  const alt = findFeedLink(r.text, r.final || url);
  if (!alt) return { error: 'not a feed' };
  r = await get(alt, ua);
  if (r.status !== 200) return { error: r.status ? `HTTP ${r.status}` : r.error, code: r.status || null };
  feed = parseFeed(r.text, r.final || alt);
  if (!feed) return { error: 'not a feed' };
  return { feed, direct: false, secrets: secretParts(alt) };
}

// New posts first; posts that dropped off the feed stay, newest first, up to MAX_ITEMS.
export function mergeItems(fresh, old = []) {
  const seen = new Set();
  const all = [...fresh, ...old].filter((i) => {
    const k = i.id || i.link || i.title;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  // feeds are usually newest-first already; sort by date only when every post has one
  if (all.every((i) => i.date)) all.sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
  return all.slice(0, MAX_ITEMS);
}

// ---------- keeping the address private ----------

/**
 * Pieces of a feed address that may be a password, key or token: the user name and password,
 * query values of 6+ characters, and long random-looking path segments.
 */
export function secretParts(url) {
  const out = new Set();
  let u;
  try { u = new URL(url); } catch { return []; }
  if (u.password) out.add(decodeURIComponent(u.password));
  if (u.username.length >= 6) out.add(decodeURIComponent(u.username)); // short ones ("user") are common words
  for (const [, v] of u.searchParams) if (v.length >= 6) out.add(v);
  for (const seg of u.pathname.split('/')) {
    const s = decodeURIComponent(seg).replace(/\.(rss|xml|atom|json)$/i, '');
    if (/^[A-Za-z0-9_-]{16,}$/.test(s)) out.add(s);
  }
  return [...out];
}

/**
 * The feed with anything that carries a secret from its address removed: links and pictures
 * containing one are dropped, and the text has it blanked out.
 */
export function scrubFeed(feed, secrets) {
  if (!secrets.length) return feed;
  const has = (s) => {
    const v = String(s || '');
    let d = v;
    try { d = decodeURIComponent(v); } catch {}
    return secrets.some((x) => v.includes(x) || d.includes(x));
  };
  const blank = (s) => secrets.reduce((t, x) => t.split(x).join('…'), String(s || ''));
  return {
    ...feed,
    title: blank(feed.title),
    items: feed.items.map((i) => ({
      ...i,
      id: has(i.id) ? '' : i.id,
      title: blank(i.title),
      author: blank(i.author),
      summary: blank(i.summary),
      link: has(i.link) ? '' : i.link,
      images: i.images.filter((x) => !has(x)),
    })),
  };
}

/** A short fingerprint of the address (keyed, so it can't be guessed back), to notice when it changes. */
export const srcTag = (url, key) => createHmac('sha256', key || 'feeds').update(url).digest('hex').slice(0, 16);

/**
 * The private addresses (entry id → url) from the feed_sources table, read with the service
 * role key. Never written anywhere public.
 */
export async function feedSources(supa, serviceKey) {
  // New secret keys (sb_secret_…) go in the apikey header only (they aren't JWTs); a legacy
  // service_role key (a JWT, eyJ…) is also sent as the bearer token.
  const legacy = !serviceKey.startsWith('sb_');
  const r = await fetch(`${supa}/rest/v1/feed_sources?select=entry_id,url`, {
    headers: { apikey: serviceKey, ...(legacy && { Authorization: `Bearer ${serviceKey}` }), Range: '0-999', 'Range-Unit': 'items' },
  });
  if (!r.ok) throw new Error(`feed_sources: HTTP ${r.status}`);
  return Object.fromEntries((await r.json()).map((x) => [x.entry_id, x.url]));
}

export async function feedSnapshot({ entries, dist, site, ua, supa, serviceKey }) {
  const dir = join(dist, 'feeds');
  await mkdir(dir, { recursive: true });
  if (!serviceKey) {
    console.log('feeds: SUPABASE_SERVICE_ROLE_KEY is not set, so feed addresses (kept private) cannot be read; skipping');
    await writeFile(join(dir, 'index.json'), '{}');
    return {};
  }
  const sources = await feedSources(supa, serviceKey);
  const missing = entries.filter((e) => e.category === 'feed' && !sources[e.id]);
  console.log(`feeds: ${Object.keys(sources).length} private addresses; ${missing.length} feed entr${missing.length === 1 ? 'y has' : 'ies have'} none${missing.length ? ` (${missing.map((e) => e.id).join(', ')})` : ''}`);
  const feeds =entries.filter((e) => e.category === 'feed' && sources[e.id]).map((e) => ({ id: e.id, url: sources[e.id] })).slice(0, MAX_FEEDS);

  let prev = {};
  try {
    const r = await fetch(`${site}feeds/index.json`, { cache: 'no-store' });
    if (r.ok) prev = await r.json();
  } catch {}
  const prevFile = async (id) => {
    try {
      const r = await fetch(`${site}feeds/${id}.json`, { cache: 'no-store' });
      return r.ok ? await r.json() : null;
    } catch {
      return null;
    }
  };

  const index = {};
  let ok = 0, unchanged = 0, failed = 0;
  let i = 0;
  await Promise.all(Array.from({ length: 6 }, async () => {
    while (i < feeds.length) {
      const e = feeds[i++];
      const p = prev[e.id];
      const src = srcTag(e.url, serviceKey);
      const old = p?.src === src ? await prevFile(e.id) : null;
      const same = Boolean(old && old.src === src); // posts read from this same address before
      const now = new Date().toISOString();
      const res = await readFeed(e.url, ua, same && p.direct ? { etag: p.etag, modified: p.modified } : null);
      let data;
      if (res.unchanged && same) {
        unchanged++;
        data = { ...old, checked_at: now, state: 'ok', error: undefined, code: undefined };
      } else if (res.feed) {
        ok++;
        // the address (and the feed a page points to) may hold a key: keep it out of everything published
        const feed = scrubFeed(res.feed, [...secretParts(e.url), ...(res.secrets || [])]);
        const items = mergeItems(feed.items, same ? old.items : []);
        const changed = !same || JSON.stringify(items) !== JSON.stringify(old.items);
        data = { src, checked_at: now, changed_at: changed ? now : old.changed_at || now, state: 'ok', items };
      } else {
        failed++;
        data = {
          ...(same ? old : { src, items: [], changed_at: null }),
          checked_at: now, state: 'error', error: res.error || 'error', code: res.code ?? null,
        };
      }
      await writeFile(join(dir, `${e.id}.json`), JSON.stringify(data));
      const top = data.items[0];
      // only keep the headers when we still have what they refer to, and only for direct feeds
      const keep = res.feed ? res.direct : res.unchanged;
      index[e.id] = {
        src, checked_at: data.checked_at, changed_at: data.changed_at, state: data.state,
        count: data.items.length,
        newest: top ? { title: top.title, date: top.date, image: data.items.find((x) => x.images.length)?.images[0] || '' } : null,
        direct: keep || undefined,
        etag: keep ? (res.feed ? res.etag : p?.etag) || undefined : undefined,
        modified: keep ? (res.feed ? res.modified : p?.modified) || undefined : undefined,
      };
    }
  }));
  await writeFile(join(dir, 'index.json'), JSON.stringify(index));
  console.log(`feeds: ${feeds.length} feeds, ${ok} read, ${unchanged} unchanged, ${failed} failed`);
  return index;
}
