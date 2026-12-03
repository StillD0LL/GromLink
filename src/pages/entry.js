// Entry detail: link card, GitHub stats for repos, description, tags, actions, comments.
import { html, esc } from '../lib/dom.js';
import { catById, entryTitle, getEntry, deleteEntry, githubRepo, parseGithub, listEntries } from '../lib/api.js';
import { configured } from '../lib/supabase.js';
import { auth } from '../lib/auth.js';
import { href, go } from '../lib/router.js';
import { markdown } from '../lib/markdown.js';
import { applyMarks, onActClick, renderGrid } from '../components/entryCard.js';
import { commentList } from '../components/commentList.js';
import { avatar } from '../components/avatar.js';
import { gallery } from '../components/gallery.js';
import { fmtDate, timeAgo, hostOf, favicon, toast, errMsg, confirmDialog, loading, emptyState, errorState } from '../lib/ui.js';

const VISIT = { link: 'Visit website', file: 'Go to download', repo: 'Open repository', guide: 'Read guide', tool: 'Open tool', image: 'Open source', other: 'Open link' };

export async function entryPage(root, { params, query }) {
  root.innerHTML = `<div class="wrap page-pad">${loading()}</div>`;
  if (!configured) return (root.innerHTML = `<div class="wrap page-pad">${emptyState('The database is not connected yet.')}</div>`);

  let e;
  try {
    e = await getEntry(params.id);
  } catch (err) {
    return (root.innerHTML = `<div class="wrap page-pad">${errorState(err)}</div>`);
  }
  if (!e) return (root.innerHTML = `<div class="wrap page-pad">${emptyState('This entry does not exist or was deleted.', ' <a class="link" href="#/browse">Browse entries →</a>')}</div>`);

  const c = catById(e.category);
  const a = e.author || {};
  const mine = auth.user?.id === e.author_id;
  document.title = `${entryTitle(e)} · Abyss Archive`;

  const el = html(`<div class="wrap page-pad entry" data-id="${e.id}">
    <nav class="crumbs"><a href="#/browse">Browse</a> / <a href="${href('/browse', { cat: e.category })}">${c.label}</a></nav>
    <div class="entry__layout">
      <article class="entry__main panel">
        <header class="entry__head">
          <span class="chip chip--${e.category}">${c.icon} ${c.label}</span>
          <h1 class="entry__title ${e.title ? '' : 'is-untitled'}">${esc(entryTitle(e))}</h1>
          ${e.url ? `<a class="entry__url" href="${esc(e.url)}" target="_blank" rel="noopener nofollow ugc">
            <img src="${esc(favicon(e.url))}" alt="" onerror="this.remove()">${esc(hostOf(e.url))}<span class="muted entry__path">${esc(e.url.replace(/^https?:\/\/[^/]+/, '').slice(0, 80))}</span></a>` : ''}
        </header>
        <div class="gallery-slot"></div>
        <div class="entry__actions">
          ${e.url ? `<a class="btn-gold" href="${esc(e.url)}" target="_blank" rel="noopener nofollow ugc">${VISIT[e.category] || 'Open link'} ↗</a>` : ''}
          <button class="act act--big act--like" data-act="like" aria-pressed="false"><span class="act__ico">♥</span><span class="act__n">${e.like_count}</span><span class="act__lbl">Like</span></button>
          <button class="act act--big act--save" data-act="save" aria-pressed="false"><span class="act__ico">🔖</span><span class="act__lbl">Bookmark</span></button>
          <button class="act act--big" data-copy><span class="act__ico">⧉</span><span class="act__lbl">Copy link</span></button>
          ${mine ? `<span class="entry__own"><a class="btn btn--ghost btn--sm" href="#/e/${e.id}/edit">Edit</a><button class="btn btn--danger btn--sm" data-del>Delete</button></span>` : ''}
        </div>
        <div class="gh-slot"></div>
        ${e.description ? `<div class="md entry__desc">${markdown(e.description)}</div>` : `<p class="muted">No description.</p>`}
        ${e.tags.length ? `<div class="tags">${e.tags.map((t) => `<a class="tag" href="${href('/browse', { tag: t })}">#${esc(t)}</a>`).join('')}</div>` : ''}
      </article>
      <aside class="entry__side">
        <a class="panel author-card" href="#/u/${esc(a.handle)}" style="--acc:${esc(a.accent || '#d8b678')}">
          ${avatar(a, 56)}
          <div><b>${esc(a.display_name || a.handle)}</b><span class="muted">@${esc(a.handle)}</span></div>
        </a>
        <dl class="panel meta">
          <dt>Shared</dt><dd title="${esc(e.created_at)}">${fmtDate(e.created_at)} (${timeAgo(e.created_at)})</dd>
          ${e.updated_at && new Date(e.updated_at) - new Date(e.created_at) > 60e3 ? `<dt>Updated</dt><dd>${fmtDate(e.updated_at)}</dd>` : ''}
          <dt>Likes</dt><dd>${e.like_count}</dd>
          <dt>Comments</dt><dd class="meta__comments">${e.comment_count}</dd>
        </dl>
      </aside>
    </div>
    <div class="entry__comments"></div>
    <section class="entry__more" hidden>
      <div class="sec-head"><h2 class="sec-title">More from ${esc(a.display_name || a.handle)}</h2><a class="link" href="#/u/${esc(a.handle)}">View profile →</a></div>
      <div class="grid"></div>
    </section>
  </div>`);
  root.innerHTML = '';
  root.append(el);

  if (e.images?.length) el.querySelector('.gallery-slot').append(gallery(e.images, { title: entryTitle(e) }));

  el.querySelector('.entry__actions').addEventListener('click', onActClick);
  applyMarks(el, [e.id]);

  el.querySelector('[data-copy]').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(location.href);
      toast('Link copied');
    } catch {
      toast('Could not copy the link', 'error');
    }
  });

  el.querySelector('[data-del]')?.addEventListener('click', async () => {
    if (!(await confirmDialog(`Delete “${entryTitle(e)}”? Its likes and comments are deleted too. This cannot be undone.`, { ok: 'Delete', danger: true }))) return;
    try {
      await deleteEntry(e.id);
      toast('Entry deleted');
      go(`/u/${auth.profile?.handle || a.handle}`);
    } catch (err) {
      toast(errMsg(err), 'error');
    }
  });

  const comments = commentList(e.id, { onCount: (n) => (el.querySelector('.meta__comments').textContent = n) });
  el.querySelector('.entry__comments').append(comments);
  if (query.c) setTimeout(() => comments.scrollIntoView({ behavior: 'smooth' }), 300);

  if (parseGithub(e.url)) {
    githubRepo(e.url)
      .then((g) => {
        if (!g) return;
        el.querySelector('.gh-slot').innerHTML = `<div class="gh">
          <b class="gh__name">${esc(g.name)}</b>
          ${g.description ? `<p>${esc(g.description)}</p>` : ''}
          <div class="gh__stats">
            <span>★ ${g.stars.toLocaleString()}</span><span>⑂ ${g.forks.toLocaleString()}</span>
            ${g.language ? `<span>● ${esc(g.language)}</span>` : ''}${g.license ? `<span>⚖ ${esc(g.license)}</span>` : ''}
            ${g.updated ? `<span>updated ${timeAgo(g.updated)}</span>` : ''}
          </div></div>`;
      })
      .catch(() => {});
  }

  listEntries({ author: e.author_id, size: 4 })
    .then(({ data }) => {
      const others = data.filter((x) => x.id !== e.id).slice(0, 3);
      if (!others.length) return;
      const sec = el.querySelector('.entry__more');
      sec.hidden = false;
      renderGrid(sec.querySelector('.grid'), others);
    })
    .catch(() => {});

  return () => (document.title = 'Abyss Archive');
}
