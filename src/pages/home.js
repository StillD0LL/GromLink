// Landing page: game-art hero, category tiles, popular + newest entries.
import { A, html, esc } from '../lib/dom.js';
import { CATEGORIES, listEntries, followingIds } from '../lib/api.js';
import { configured } from '../lib/supabase.js';
import { auth } from '../lib/auth.js';
import { href } from '../lib/router.js';
import { renderGrid } from '../components/entryCard.js';
import { docList } from '../components/docList.js';
import { loading, emptyState, errorState } from '../lib/ui.js';

const TILE_ART = {
  link: 'imgs/worldview/1-3-1.webp',
  file: 'imgs/worldview/1-3-2.webp',
  repo: 'imgs/worldview/1-3-3.webp',
  doc: 'imgs/home/pc/bg.webp',
  guide: 'imgs/worldview/1-3-4.webp',
  tool: 'imgs/worldview/1-3-8.webp',
  image: 'imgs/news/default.jpg',
  poll: 'imgs/worldview/1-3-3.webp',
  feed: 'imgs/worldview/1-3-1.webp',
  other: 'imgs/worldview/pc/bg.jpg',
};
// Two rows of four on the home page; the other types fold away under "More types".
const TOP_TILES = 8;
const catTile = (c) => `
  <a class="cat-tile" href="${href('/browse', { cat: c.id })}" style="--art:url('${A(TILE_ART[c.id] || TILE_ART.other)}')">
    <span class="cat-tile__ico">${c.icon}</span>
    <span class="cat-tile__name">${c.label}</span>
    <span class="cat-tile__hint">${c.hint}</span>
  </a>`;

export async function homePage(root) {
  const el = html(`<div class="home">
    <section class="hero" style="--hero:url('${A('imgs/home/pc/bg.webp')}')">
      <div class="hero__shade"></div>
      <div class="hero__inner wrap">
        <img class="hero__slogan" src="${A('imgs/home/pc/slogan-en.webp')}" alt="">
        <h1 class="hero__title">The Abyss Archive</h1>
        <p class="hero__lead">A community vault of links, files, repositories, guides and tools. Find what others found, and share what you found.</p>
        <div class="hero__cta">
          <a class="btn-gold" href="#/browse">Browse the archive</a>
          <a class="btn btn--ghost btn--lg" href="#/submit">Share an entry</a>
        </div>
      </div>
    </section>

    <section class="wrap home__cats">
      ${CATEGORIES.slice(0, TOP_TILES).map(catTile).join('')}
    </section>
    ${CATEGORIES.length > TOP_TILES ? `<details class="wrap home__morecats">
      <summary>More types <small>(${CATEGORIES.slice(TOP_TILES).map((c) => esc(c.label)).join(', ')})</small></summary>
      <div class="home__cats home__cats--more">${CATEGORIES.slice(TOP_TILES).map(catTile).join('')}</div>
    </details>` : ''}

    <section class="wrap home__block home__featured" hidden>
      <div class="sec-head"><h2 class="sec-title">★ Featured</h2></div>
      <div class="grid" data-k="featured"></div>
    </section>

    <section class="wrap home__block home__docs">
      <div class="sec-head"><h2 class="sec-title">Documents &amp; guides</h2></div>
      <div data-k="docs"></div>
    </section>

    <section class="wrap home__block">
      <div class="sec-head"><h2 class="sec-title">Popular this month</h2><a class="link" href="${href('/browse', { sort: 'popular' })}">See all →</a></div>
      <div class="grid" data-k="popular">${loading()}</div>
    </section>

    <section class="wrap home__block">
      <div class="sec-head"><h2 class="sec-title">Newest entries</h2>
        ${auth.user ? `<div class="seg" role="tablist"><button type="button" class="is-on" data-feed="all">Everyone</button><button type="button" data-feed="following">Following</button></div>` : ''}
        <a class="link" href="#/browse">Browse all →</a></div>
      <div class="grid" data-k="new">${loading()}</div>
    </section>
  </div>`);
  root.append(el);

  const popular = el.querySelector('[data-k="popular"]');
  const fresh = el.querySelector('[data-k="new"]');
  if (!configured) {
    popular.innerHTML = fresh.innerHTML = emptyState('The database is not connected yet. See SETUP.md to link a Supabase project.');
    return;
  }
  el.querySelector('[data-k="docs"]').append(docList());

  // Featured picks (chosen by admins) sit at the top when there are any.
  listEntries({ featured: true, size: 3 })
    .then(({ data }) => {
      if (!data.length) return;
      el.querySelector('.home__featured').hidden = false;
      renderGrid(el.querySelector('[data-k="featured"]'), data);
    })
    .catch(() => {});

  const since = new Date(Date.now() - 30 * 864e5).toISOString();
  const [p, n] = await Promise.allSettled([
    listEntries({ sort: 'popular', since, size: 6 }),
    listEntries({ sort: 'new', size: 9 }),
  ]);
  const fill = (grid, res, emptyText, extra) => {
    if (res.status === 'rejected') return (grid.innerHTML = errorState(res.reason));
    const rows = res.value.data;
    if (!rows.length) {
      grid.innerHTML = emptyState(emptyText, extra ?? (auth.user ? ` <a class="link" href="#/submit">Share the first one →</a>` : ''));
      return;
    }
    renderGrid(grid, rows);
  };
  fill(popular, p, 'Nothing popular yet this month.');
  fill(fresh, n, 'No entries yet.');

  // Everyone / Following switch on "Newest entries".
  const seg = el.querySelector('.seg');
  seg?.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-feed]');
    if (!b || b.classList.contains('is-on')) return;
    seg.querySelectorAll('button').forEach((x) => x.classList.toggle('is-on', x === b));
    fresh.innerHTML = loading();
    if (b.dataset.feed === 'all') return fill(fresh, { status: 'fulfilled', value: await listEntries({ sort: 'new', size: 9 }) }, 'No entries yet.');
    try {
      const ids = await followingIds();
      const value = await listEntries({ authors: ids, sort: 'new', size: 9 });
      fill(fresh, { status: 'fulfilled', value }, ids.length ? 'The people you follow have not shared anything yet.' : 'You are not following anyone yet.',
        ids.length ? '' : ' Open someone’s profile and press Follow to see their new entries here.');
    } catch (err) {
      fill(fresh, { status: 'rejected', reason: err });
    }
  });
}
