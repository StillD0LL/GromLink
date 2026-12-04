// Landing page: game-art hero, category tiles, popular + newest entries.
import { A, html } from '../lib/dom.js';
import { CATEGORIES, listEntries } from '../lib/api.js';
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
  other: 'imgs/worldview/pc/bg.jpg',
};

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
      ${CATEGORIES.map((c) => `
        <a class="cat-tile" href="${href('/browse', { cat: c.id })}" style="--art:url('${A(TILE_ART[c.id])}')">
          <span class="cat-tile__ico">${c.icon}</span>
          <span class="cat-tile__name">${c.label}</span>
          <span class="cat-tile__hint">${c.hint}</span>
        </a>`).join('')}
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
      <div class="sec-head"><h2 class="sec-title">Newest entries</h2><a class="link" href="#/browse">Browse all →</a></div>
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

  const since = new Date(Date.now() - 30 * 864e5).toISOString();
  const [p, n] = await Promise.allSettled([
    listEntries({ sort: 'popular', since, size: 6 }),
    listEntries({ sort: 'new', size: 9 }),
  ]);
  const fill = (grid, res, emptyText) => {
    if (res.status === 'rejected') return (grid.innerHTML = errorState(res.reason));
    const rows = res.value.data;
    if (!rows.length) {
      grid.innerHTML = emptyState(emptyText, auth.user ? ` <a class="link" href="#/submit">Share the first one →</a>` : '');
      return;
    }
    renderGrid(grid, rows);
  };
  fill(popular, p, 'Nothing popular yet this month.');
  fill(fresh, n, 'No entries yet.');
}
