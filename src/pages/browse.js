// Browse / search: category chips, tag filter, search, sort, load more.
import { html, esc } from '../lib/dom.js';
import { CATEGORIES, listEntries, popularTags, PAGE_SIZE } from '../lib/api.js';
import { configured } from '../lib/supabase.js';
import { href, go } from '../lib/router.js';
import { renderGrid } from '../components/entryCard.js';
import { loading, emptyState, errorState } from '../lib/ui.js';

export async function browsePage(root, { query }) {
  const f = { q: query.q || '', cat: query.cat || '', tag: query.tag || '', sort: query.sort === 'popular' ? 'popular' : 'new' };
  const link = (over) => href('/browse', { ...f, ...over });

  const el = html(`<div class="wrap page-pad browse">
    <header class="page-head">
      <h1 class="page-title">Browse</h1>
      <p class="muted">Everything the community has shared.</p>
    </header>
    <form class="toolbar" role="search">
      <input class="input toolbar__q" name="q" type="search" placeholder="Search titles, tags, links, authors…" value="${esc(f.q)}">
      <select class="input toolbar__sort" name="sort" aria-label="Sort">
        <option value="new" ${f.sort === 'new' ? 'selected' : ''}>Newest</option>
        <option value="popular" ${f.sort === 'popular' ? 'selected' : ''}>Most liked</option>
      </select>
      <button class="btn btn--gold">Search</button>
    </form>
    <nav class="chips" aria-label="Categories">
      <a class="chip ${!f.cat ? 'is-on' : ''}" href="${link({ cat: '' })}">All</a>
      ${CATEGORIES.map((c) => `<a class="chip chip--${c.id} ${f.cat === c.id ? 'is-on' : ''}" href="${link({ cat: c.id })}">${c.icon} ${c.label}</a>`).join('')}
    </nav>
    ${f.tag ? `<p class="filter-note">Tagged <span class="tag">#${esc(f.tag)}</span> <a class="link" href="${link({ tag: '' })}">clear</a></p>` : ''}
    <div class="browse__body">
      <div>
        <p class="muted browse__count"></p>
        <div class="grid">${loading()}</div>
        <div class="more"><button class="btn btn--ghost" hidden>Load more</button></div>
      </div>
      <aside class="side">
        <h2 class="side__title">Popular tags</h2>
        <div class="tags side__tags">${loading('')}</div>
      </aside>
    </div>
  </div>`);
  root.append(el);

  el.querySelector('form').addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    go('/browse', { ...f, q: fd.get('q').trim(), sort: fd.get('sort') });
  });
  el.querySelector('.toolbar__sort').addEventListener('change', (e) => go('/browse', { ...f, sort: e.target.value }));

  const grid = el.querySelector('.grid');
  const moreBtn = el.querySelector('.more button');
  const count = el.querySelector('.browse__count');

  if (!configured) {
    grid.innerHTML = emptyState('The database is not connected yet. See SETUP.md.');
    el.querySelector('.side__tags').innerHTML = '';
    return;
  }

  popularTags(30)
    .then((tags) => {
      el.querySelector('.side__tags').innerHTML = tags.length
        ? tags.map((t) => `<a class="tag ${t.tag === f.tag ? 'is-on' : ''}" href="${link({ tag: t.tag === f.tag ? '' : t.tag })}">#${esc(t.tag)} <small>${t.uses}</small></a>`).join('')
        : '<span class="muted">No tags yet.</span>';
    })
    .catch(() => (el.querySelector('.side__tags').innerHTML = ''));

  let page = 0;
  async function load(append) {
    moreBtn.disabled = true;
    try {
      const { data, count: total, loose } = await listEntries({ ...f, page });
      count.textContent = loose
        ? `Nothing matched every word of “${f.q}”, so here ${total === 1 ? 'is 1 entry' : `are ${total} entries`} matching some of them`
        : `${total} entr${total === 1 ? 'y' : 'ies'}${f.q ? ` matching “${f.q}”` : ''}`;
      if (!append && !data.length) {
        grid.innerHTML = emptyState('No entries match these filters.', ` <a class="link" href="#/browse">Reset filters</a>`);
      } else await renderGrid(grid, data, { append });
      moreBtn.hidden = (page + 1) * PAGE_SIZE >= total;
    } catch (e) {
      grid.innerHTML = errorState(e);
    } finally {
      moreBtn.disabled = false;
    }
  }
  moreBtn.addEventListener('click', () => (page++, load(true)));
  await load(false);
}
