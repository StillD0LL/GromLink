// Entry card + feed grid with like/bookmark toggles.
import { esc, plain, $$ } from '../lib/dom.js';
import { catById, entryTitle, wasUpdated, myMarks, setLike, setBookmark, pollClosed, parseGithub, githubIndex } from '../lib/api.js';
import { pollMini } from './poll.js';
import { isSiteEntry } from './sitePanel.js';
import { auth, requireAuth } from '../lib/auth.js';
import { href } from '../lib/router.js';
import { timeAgo, hostOf, favicon, toast, errMsg } from '../lib/ui.js';
import { avatar } from './avatar.js';
import { imgAttrs } from '../lib/images.js';
import { linkStatus, brokenNote, siteInfoQuick } from '../lib/linkStatus.js';
import { feedIndexQuick } from '../lib/feeds.js';

/** Small labels: hidden (admin/author only), featured, marked as updated. */
export const entryFlags = (e) =>
  (e.hidden ? '<span class="flag flag--hidden" title="Only the author and admins can see this entry">Hidden</span>' : '') +
  (e.featured_at ? '<span class="flag flag--featured">★ Featured</span>' : '') +
  (wasUpdated(e) ? `<span class="flag flag--updated" title="Marked as updated ${esc(timeAgo(e.bumped_at))}">Updated</span>` : '');

// Card widths: one column on phones, ~300-420 px columns elsewhere.
const FULL = '(max-width: 700px) 100vw, 420px';
const tile = (u, sizes, widths = [240, 320, 480, 640]) =>
  `<img ${imgAttrs(u, widths, sizes)} alt="" loading="lazy" decoding="async">`;

/**
 * The picture at the top of a card. One image fills the 16:9 box, or, if it's tall (portrait
 * art, phone screenshots), shows whole over a blurred copy. Two images sit side by side; three
 * or more show one large and two small, with "+N" on the last.
 */
function cardCover(imgs, { site = false, spoiler = false, direct = false } = {}) {
  const n = imgs.length;
  // feed pictures load from their own address, never through the proxy; a refused one drops the cover
  if (direct) {
    return `<div class="card__cover ${spoiler ? 'is-spoiler' : ''}"><img class="js-fit" src="${esc(imgs[0])}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer"
      onerror="this.closest('.card')?.classList.remove('card--img');this.parentElement.remove()">${spoiler ? `<button type="button" class="card__spoiler" data-act="reveal" title="Show the picture">⚠ Spoiler · show</button>` : ''}</div>`;
  }
  const extra = spoiler ? `<button type="button" class="card__spoiler" data-act="reveal" title="Show the picture">⚠ Spoiler · show</button>` : '';
  const cls = `card__cover ${site ? 'card__cover--site' : ''} ${spoiler ? 'is-spoiler' : ''}`;
  if (n === 1) return `<div class="${cls}">${tile(imgs[0], FULL, [320, 480, 640, 960]).replace('<img ', '<img class="js-fit" ')}${extra}</div>`;
  if (n === 2) {
    return `<div class="${cls} card__cover--m2">${imgs.map((u) => tile(u, '(max-width: 700px) 50vw, 210px')).join('')}${extra}</div>`;
  }
  return `<div class="${cls} card__cover--m3">
    ${tile(imgs[0], '(max-width: 700px) 66vw, 280px', [320, 480, 640])}
    ${tile(imgs[1], '(max-width: 700px) 33vw, 140px', [160, 240, 320])}
    <span class="card__more">${tile(imgs[2], '(max-width: 700px) 33vw, 140px', [160, 240, 320])}${n > 3 ? `<b>+${n - 3}</b>` : ''}</span>
    ${extra}</div>`;
}

export function entryCard(e, sites = {}, feeds = {}) {
  const c = catById(e.category);
  const a = e.author || {};
  // plain-text preview: drop Markdown syntax, keep link text
  const desc = plain(
    (e.description || '')
      .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/^\s{0,3}(#{1,6}|>|[-*]|\d+[.)])\s+/gm, '')
      .replace(/(\*\*|__|~~|`|\*)/g, ''),
  ).slice(0, 180);
  const imgs = e.images || [];
  // a feed's address and source are private: show how many posts it has instead of its host
  const host = e.category === 'feed'
    ? `<span class="card__host">📡 ${feeds[e.id]?.count ? `${feeds[e.id].count} post${feeds[e.id].count === 1 ? '' : 's'}` : 'Feed'}</span>`
    : e.url
    ? `<span class="card__host"><img src="${esc(favicon(e.url))}" alt="" loading="lazy" onerror="this.remove()">${esc(hostOf(e.url))}</span>`
    : imgs.length
      ? `<span class="card__host">${imgs.length} image${imgs.length === 1 ? '' : 's'}</span>`
      : e.category === 'poll'
        ? `<span class="card__host">${pollClosed(e) ? 'Closed' : 'Open'} poll</span>`
        : `<span class="card__host">Written here</span>`;
  // no pictures of its own: show the linked site's preview image (from the hourly job), if any
  const site = sites[e.id];
  const siteImg = !imgs.length && isSiteEntry(e) && site?.url === e.url ? site.meta?.image : '';
  // feeds: the newest post's picture (from the hourly feed reader)
  const feed = e.category === 'feed' ? feeds[e.id] || null : null;
  const feedImg = !imgs.length && /^https:\/\//i.test(feed?.newest?.image || '') ? feed.newest.image : '';
  const coverSrc = imgs[0] || siteImg || feedImg;
  const cover = feedImg && !imgs.length
    ? cardCover([feedImg], { direct: true, spoiler: e.spoiler })
    : coverSrc ? cardCover(imgs.length ? imgs : [siteImg], { site: !!siteImg, spoiler: e.spoiler }) : '';
  const newPost = feed?.newest?.date && Date.now() - Date.parse(feed.newest.date) < 3 * 86400e3
    ? `<span class="flag flag--feed" title="${esc(feed.newest.title || '')}">📡 New post · ${esc(timeAgo(feed.newest.date))}</span>` : '';
  return `
  <article class="card ${coverSrc ? 'card--img' : ''} ${e.hidden ? 'card--hidden' : ''}" data-id="${e.id}" data-cat="${e.category}">
    <a class="card__link" href="#/e/${e.id}" aria-label="${esc(entryTitle(e))}"></a>
    ${cover}
    <header class="card__head">
      <span class="chip chip--${e.category}">${c.icon} ${c.label}</span>
      ${host}
    </header>
    <div class="card__flags">${entryFlags(e)}${newPost}</div>
    <h3 class="card__title ${e.title ? '' : 'is-untitled'}">${esc(entryTitle(e))}</h3>
    ${desc ? `<p class="card__desc">${esc(desc)}${e.description.length > 180 ? '…' : ''}</p>` : ''}
    ${pollMini(e)}
    ${e.tags?.length ? `<div class="tags">${e.tags.map((t) => `<a class="tag" href="${href('/browse', { tag: t })}">#${esc(t)}</a>`).join('')}</div>` : ''}
    <footer class="card__foot">
      <a class="card__author" href="#/u/${esc(a.handle)}">${avatar(a, 22)}<span>${esc(a.display_name || a.handle || 'unknown')}</span></a>
      <span class="card__time" title="${esc(e.sort_at || e.created_at)}">${timeAgo(e.sort_at || e.created_at)}</span>
      <span class="card__acts">
        <button class="act act--like" data-act="like" aria-pressed="false" title="Like"><span class="act__ico">♥</span><span class="act__n">${e.like_count}</span></button>
        <a class="act" href="#/e/${e.id}?c=1" title="Comments"><span class="act__ico">💬</span><span class="act__n">${e.comment_count}</span></a>
        <button class="act act--save" data-act="save" aria-pressed="false" title="Bookmark"><span class="act__ico">🔖</span></button>
      </span>
    </footer>
  </article>`;
}

/** Render entries into a grid element and wire toggles. Appends when append=true. */
export async function renderGrid(grid, entries, { append = false } = {}) {
  // site preview images for cards without their own, and feeds' newest posts
  const [sites, feeds] = await Promise.all([siteInfoQuick(), entries.some((e) => e.category === 'feed') ? feedIndexQuick() : {}]);
  const htmlStr = entries.map((e) => entryCard(e, sites, feeds)).join('');
  if (append) grid.insertAdjacentHTML('beforeend', htmlStr);
  else grid.innerHTML = htmlStr;
  if (!grid.dataset.wired) {
    grid.dataset.wired = '1';
    grid.addEventListener('click', onActClick);
  }
  flagBroken(grid, entries.map((e) => e.id));
  flagReleases(grid, entries);
  await applyMarks(grid, entries.map((e) => e.id));
}

/** "⇣ v1.4.2 · 3 days ago" on GitHub repository cards, from the hourly snapshot (no GitHub calls). */
export async function flagReleases(root, entries) {
  const repos = entries.map((e) => [e.id, parseGithub(e.url)]).filter(([, g]) => g);
  if (!repos.length) return;
  const idx = await githubIndex();
  repos.forEach(([id, g]) => {
    const latest = idx[`${g.owner}/${g.repo}`.toLowerCase()]?.latest;
    if (!latest) return;
    $$(`[data-id="${id}"] .card__flags`, root).forEach((box) => {
      if (box.querySelector('.flag--release')) return;
      box.insertAdjacentHTML('beforeend', `<span class="flag flag--release" title="Latest release on GitHub">⇣ ${esc(latest.tag)} · ${esc(timeAgo(latest.published_at))}</span>`);
    });
  });
}

/** Add a "may be broken" flag to cards whose link or images failed the last scheduled check. */
export async function flagBroken(root, ids) {
  const { broken } = await linkStatus();
  ids.forEach((id) => {
    const note = brokenNote(broken[id]);
    if (!note) return;
    $$(`[data-id="${id}"] .card__flags`, root).forEach((box) => {
      if (box.querySelector('.flag--broken')) return;
      box.insertAdjacentHTML('beforeend', `<span class="flag flag--broken" title="When last checked, ${esc(note)}.">⚠ Link may be broken</span>`);
    });
  });
}

export async function applyMarks(root, ids) {
  if (!auth.user || !ids.length) return;
  try {
    const { liked, saved } = await myMarks(ids);
    ids.forEach((id) => {
      // querySelectorAll skips root itself, which is the [data-id] element on the entry page
      const sel = `[data-id="${id}"]`;
      [...(root.matches?.(sel) ? [root] : []), ...$$(sel, root)].forEach((card) => {
        card.querySelector('[data-act="like"]')?.setAttribute('aria-pressed', liked.has(id));
        card.querySelector('[data-act="save"]')?.setAttribute('aria-pressed', saved.has(id));
      });
    });
  } catch {}
}

/** Shared toggle handler: works for cards and the entry detail page (any [data-id] ancestor). */
export async function onActClick(ev) {
  const btn = ev.target.closest('button[data-act]');
  if (!btn) return;
  ev.preventDefault();
  ev.stopPropagation();
  if (btn.dataset.act === 'reveal') return btn.closest('.card__cover')?.classList.remove('is-spoiler'), btn.remove();
  if (!requireAuth()) return;
  const id = btn.closest('[data-id]').dataset.id;
  const on = btn.getAttribute('aria-pressed') !== 'true';
  const n = btn.querySelector('.act__n');
  btn.setAttribute('aria-pressed', on);
  if (n) n.textContent = Math.max(0, +n.textContent + (on ? 1 : -1));
  btn.disabled = true;
  try {
    if (btn.dataset.act === 'like') await setLike(id, on);
    else {
      await setBookmark(id, on);
      toast(on ? 'Saved to your bookmarks' : 'Removed from bookmarks');
    }
  } catch (e) {
    btn.setAttribute('aria-pressed', !on);
    if (n) n.textContent = Math.max(0, +n.textContent + (on ? -1 : 1));
    toast(errMsg(e), 'error');
  } finally {
    btn.disabled = false;
  }
}
