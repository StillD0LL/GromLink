// Public profile with tabs: Contributions, Liked, Bookmarks (owner only), About.
import { html, esc } from '../lib/dom.js';
import { getProfileByHandle, getEntry, listEntries, listMarked, PAGE_SIZE, CATEGORIES } from '../lib/api.js';
import { configured } from '../lib/supabase.js';
import { auth } from '../lib/auth.js';
import { href } from '../lib/router.js';
import { markdown } from '../lib/markdown.js';
import { bannerSrc } from '../lib/banners.js';
import { renderGrid } from '../components/entryCard.js';
import { avatar } from '../components/avatar.js';
import { fmtDate, hostOf, loading, emptyState, errorState } from '../lib/ui.js';

export async function profilePage(root, { params, query }) {
  root.innerHTML = `<div class="wrap page-pad">${loading()}</div>`;
  if (!configured) return (root.innerHTML = `<div class="wrap page-pad">${emptyState('The database is not connected yet.')}</div>`);

  let p;
  try {
    p = await getProfileByHandle(params.handle);
  } catch (e) {
    return (root.innerHTML = `<div class="wrap page-pad">${errorState(e)}</div>`);
  }
  if (!p) return (root.innerHTML = `<div class="wrap page-pad">${emptyState(`No user called @${params.handle}.`)}</div>`);

  const mine = auth.user?.id === p.id;
  const tabs = [
    { id: 'entries', label: 'Contributions' },
    { id: 'liked', label: 'Liked' },
    ...(mine ? [{ id: 'saved', label: 'Bookmarks 🔒' }] : []),
    { id: 'about', label: 'About' },
  ];
  const tab = tabs.some((t) => t.id === query.tab) ? query.tab : 'entries';
  const cat = query.cat || '';
  const links = Array.isArray(p.links) ? p.links.filter((l) => /^https?:\/\//i.test(l?.url || '')) : [];
  document.title = `${p.display_name || p.handle} (@${p.handle}) · Abyss Archive`;

  const el = html(`<div class="profile profile--${p.theme}" style="--acc:${esc(p.accent)}">
    <div class="profile__banner" style="background-image:url('${esc(bannerSrc(p.banner_url))}')"></div>
    <div class="wrap profile__head">
      <div class="profile__avatar">${avatar(p, 132)}</div>
      <div class="profile__id">
        <h1 class="profile__name">${esc(p.display_name || p.handle)}</h1>
        <div class="muted">@${esc(p.handle)} · joined ${fmtDate(p.created_at)}</div>
      </div>
      <div class="profile__acts">${mine ? `<a class="btn btn--ghost" href="#/settings">Customize profile</a>` : ''}</div>
    </div>
    <div class="wrap profile__info">
      ${p.bio ? `<div class="md profile__bio">${markdown(p.bio)}</div>` : ''}
      ${links.length ? `<ul class="profile__links">${links.map((l) => `<li><a href="${esc(l.url)}" target="_blank" rel="noopener nofollow ugc me">↗ ${esc(l.label || hostOf(l.url))}</a></li>`).join('')}</ul>` : ''}
      <div class="profile__stats"><span><b data-stat="entries">–</b> contributions</span><span><b data-stat="likes">–</b> likes received</span></div>
    </div>
    <div class="wrap profile__pinned" hidden></div>
    <nav class="wrap tabs" role="tablist">
      ${tabs.map((t) => `<a role="tab" class="tab ${t.id === tab ? 'is-on' : ''}" aria-selected="${t.id === tab}" href="${href(`/u/${p.handle}`, { tab: t.id })}">${t.label}</a>`).join('')}
    </nav>
    <section class="wrap profile__body page-pad--b"></section>
  </div>`);
  root.innerHTML = '';
  root.append(el);

  // stats: contributions + likes received (sum over their entries)
  listEntries({ author: p.id, size: 1000 })
    .then(({ data, count }) => {
      el.querySelector('[data-stat="entries"]').textContent = count;
      el.querySelector('[data-stat="likes"]').textContent = data.reduce((s, e) => s + e.like_count, 0);
    })
    .catch(() => {});

  if (p.pinned_entry) {
    getEntry(p.pinned_entry)
      .then((e) => {
        if (!e) return;
        const box = el.querySelector('.profile__pinned');
        box.hidden = false;
        box.innerHTML = `<h2 class="sec-title sec-title--sm">📌 Pinned</h2><div class="grid grid--one"></div>`;
        renderGrid(box.querySelector('.grid'), [e]);
      })
      .catch(() => {});
  }

  const body = el.querySelector('.profile__body');

  if (tab === 'about') {
    body.innerHTML = `<div class="panel about">
      <h2 class="sec-title sec-title--sm">About ${esc(p.display_name || p.handle)}</h2>
      ${p.bio ? `<div class="md">${markdown(p.bio)}</div>` : `<p class="muted">No bio yet.</p>`}
      <dl class="meta"><dt>Handle</dt><dd>@${esc(p.handle)}</dd><dt>Joined</dt><dd>${fmtDate(p.created_at)}</dd></dl>
      ${links.length ? `<h3 class="sec-title sec-title--xs">Links</h3><ul class="profile__links">${links.map((l) => `<li><a href="${esc(l.url)}" target="_blank" rel="noopener nofollow ugc me">↗ ${esc(l.label || hostOf(l.url))}</a> <span class="muted">${esc(l.url)}</span></li>`).join('')}</ul>` : ''}
    </div>`;
    return;
  }

  if (tab === 'entries') {
    body.insertAdjacentHTML(
      'beforeend',
      `<nav class="chips chips--sm"><a class="chip ${!cat ? 'is-on' : ''}" href="${href(`/u/${p.handle}`, { tab })}">All</a>${CATEGORIES.map(
        (c) => `<a class="chip chip--${c.id} ${cat === c.id ? 'is-on' : ''}" href="${href(`/u/${p.handle}`, { tab, cat: c.id })}">${c.icon} ${c.label}</a>`,
      ).join('')}</nav>`,
    );
  }
  body.insertAdjacentHTML('beforeend', `<div class="grid">${loading()}</div><div class="more"><button class="btn btn--ghost" hidden>Load more</button></div>`);
  const grid = body.querySelector('.grid');
  const moreBtn = body.querySelector('.more button');
  let page = 0;

  const fetchPage = () => {
    if (tab === 'entries') return listEntries({ author: p.id, cat, page });
    return listMarked(tab === 'liked' ? 'likes' : 'bookmarks', p.id, page);
  };
  const emptyText = {
    entries: mine ? 'You have not shared anything yet.' : `@${p.handle} has not shared anything yet.`,
    liked: mine ? 'Entries you like show up here.' : 'No liked entries yet.',
    saved: 'Bookmark entries to keep them here. Only you can see this tab.',
  }[tab];

  async function load(append) {
    moreBtn.disabled = true;
    try {
      const { data, count } = await fetchPage();
      if (!append && !data.length) {
        grid.innerHTML = emptyState(emptyText, mine && tab === 'entries' ? ' <a class="link" href="#/submit">Share your first entry →</a>' : '');
      } else await renderGrid(grid, data, { append });
      moreBtn.hidden = (page + 1) * PAGE_SIZE >= count;
    } catch (e) {
      grid.innerHTML = errorState(e);
    } finally {
      moreBtn.disabled = false;
    }
  }
  moreBtn.addEventListener('click', () => (page++, load(true)));
  await load(false);

  return () => (document.title = 'Abyss Archive');
}
