// A public collection: a named list of entries put together by one user.
import { html, esc } from '../lib/dom.js';
import { getCollection, collectionEntries, saveCollection, deleteCollection, setInCollection, isAdmin, PAGE_SIZE } from '../lib/api.js';
import { configured } from '../lib/supabase.js';
import { auth } from '../lib/auth.js';
import { go } from '../lib/router.js';
import { markdown } from '../lib/markdown.js';
import { renderGrid } from '../components/entryCard.js';
import { avatar } from '../components/avatar.js';
import { fmtDate, timeAgo, toast, errMsg, confirmDialog, promptDialog, loading, emptyState, errorState } from '../lib/ui.js';

/** Card used on profiles' Collections tab. */
export const collectionCard = (c) => `
  <a class="panel ccard" href="#/c/${c.id}">
    <span class="ccard__count">${c.count} entr${c.count === 1 ? 'y' : 'ies'}</span>
    <h3 class="ccard__title">${esc(c.title)}</h3>
    ${c.description ? `<p class="ccard__desc">${esc(c.description.slice(0, 160))}${c.description.length > 160 ? '…' : ''}</p>` : ''}
    <span class="muted ccard__time">updated ${timeAgo(c.updated_at)}</span>
  </a>`;

export async function collectionPage(root, { params }) {
  root.innerHTML = `<div class="wrap page-pad">${loading()}</div>`;
  if (!configured) return (root.innerHTML = `<div class="wrap page-pad">${emptyState('The database is not connected yet.')}</div>`);

  let c;
  try {
    c = await getCollection(params.id);
  } catch (err) {
    return (root.innerHTML = `<div class="wrap page-pad">${errorState(err)}</div>`);
  }
  if (!c) return (root.innerHTML = `<div class="wrap page-pad">${emptyState('This collection does not exist or was deleted.')}</div>`);

  const o = c.owner || {};
  const mine = auth.user?.id === c.owner_id;
  document.title = `${c.title} · Abyss Archive`;

  const el = html(`<div class="wrap page-pad collection">
    <nav class="crumbs"><a href="#/u/${esc(o.handle)}">@${esc(o.handle)}</a> / <a href="#/u/${esc(o.handle)}?tab=collections">Collections</a></nav>
    <header class="page-head collection__head">
      <div>
        <h1 class="page-title">${esc(c.title)}</h1>
        <p class="muted collection__by"><a class="collection__owner" href="#/u/${esc(o.handle)}">${avatar(o, 22)} ${esc(o.display_name || o.handle)}</a>
          · ${c.count} entr${c.count === 1 ? 'y' : 'ies'} · created ${fmtDate(c.created_at)}</p>
        ${c.description ? `<div class="md collection__desc">${markdown(c.description)}</div>` : ''}
      </div>
      ${mine || isAdmin() ? `<div class="collection__tools">
        ${mine ? '<button class="btn btn--ghost btn--sm" data-rename>Rename</button><button class="btn btn--ghost btn--sm" data-describe>Edit description</button>' : ''}
        <button class="btn btn--danger btn--sm" data-del>Delete collection</button>
      </div>` : ''}
    </header>
    <div class="grid">${loading()}</div>
    <div class="more"><button class="btn btn--ghost" hidden>Load more</button></div>
  </div>`);
  root.innerHTML = '';
  root.append(el);

  const grid = el.querySelector('.grid');
  const moreBtn = el.querySelector('.more button');
  let page = 0;

  async function load(append) {
    moreBtn.disabled = true;
    try {
      const { data, count } = await collectionEntries(c.id, page);
      if (!append && !data.length) {
        grid.innerHTML = emptyState(mine ? 'This collection is empty. Use the ＋ Collection button on any entry to add it here.' : 'This collection is empty.');
      } else {
        await renderGrid(grid, data, { append });
        // owners can take entries out right from the grid
        if (mine) data.forEach((e) => grid.querySelector(`[data-id="${e.id}"] .card__foot`)?.insertAdjacentHTML('beforeend', `<button class="link link--danger card__remove" data-remove="${e.id}">Remove</button>`));
      }
      moreBtn.hidden = (page + 1) * PAGE_SIZE >= count;
    } catch (err) {
      grid.innerHTML = errorState(err);
    } finally {
      moreBtn.disabled = false;
    }
  }
  moreBtn.addEventListener('click', () => (page++, load(true)));

  grid.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-remove]');
    if (!b) return;
    e.preventDefault();
    try {
      await setInCollection(c.id, b.dataset.remove, false);
      b.closest('.card').remove();
      toast('Removed from the collection');
    } catch (err) {
      toast(errMsg(err), 'error');
    }
  });

  const refresh = () => dispatchEvent(new HashChangeEvent('hashchange'));
  el.querySelector('[data-rename]')?.addEventListener('click', async () => {
    const t = await promptDialog('Rename this collection', { value: c.title, max: 80, required: true });
    if (!t) return;
    try { await saveCollection({ title: t, description: c.description }, c.id); refresh(); } catch (err) { toast(errMsg(err), 'error'); }
  });
  el.querySelector('[data-describe]')?.addEventListener('click', async () => {
    const d = await promptDialog('Describe this collection (Markdown supported)', { value: c.description, max: 600, multiline: true });
    if (d === null) return;
    try { await saveCollection({ title: c.title, description: d }, c.id); refresh(); } catch (err) { toast(errMsg(err), 'error'); }
  });
  el.querySelector('[data-del]')?.addEventListener('click', async () => {
    if (!(await confirmDialog(`Delete the collection “${c.title}”? The entries themselves are not deleted.`, { ok: 'Delete', danger: true }))) return;
    try {
      await deleteCollection(c.id);
      toast('Collection deleted');
      go(`/u/${o.handle}`, { tab: 'collections' });
    } catch (err) {
      toast(errMsg(err), 'error');
    }
  });

  await load(false);
  return () => (document.title = 'Abyss Archive');
}
