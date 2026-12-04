// Entry detail: link card, gallery, GitHub stats, description with table of contents,
// version notes, share / collection / admin actions, comments.
import { html, esc } from '../lib/dom.js';
import {
  catById, entryTitle, wasUpdated, getEntry, deleteEntry, githubSnapshot, parseGithub, listEntries,
  markUpdated, isAdmin, setEntryHidden, setEntryFeatured, sameSiteEntries,
} from '../lib/api.js';
import { configured } from '../lib/supabase.js';
import { auth, requireAuth } from '../lib/auth.js';
import { href, go } from '../lib/router.js';
import { markdown } from '../lib/markdown.js';
import { applyMarks, onActClick, renderGrid, entryFlags } from '../components/entryCard.js';
import { commentList } from '../components/commentList.js';
import { avatar } from '../components/avatar.js';
import { gallery } from '../components/gallery.js';
import { openCollectionPicker } from '../components/collectionPicker.js';
import { pollBox } from '../components/poll.js';
import { repoHeader, latestReleaseCard, releasesSection } from '../components/repoPanel.js';
import { linkStatus, brokenNote, siteInfo } from '../lib/linkStatus.js';
import { isSiteEntry, siteCard, siteStrip } from '../components/sitePanel.js';
import { downloadButton, downloadInfo, linkState, releaseFileInfo, parseReleaseLink } from '../components/downloadBox.js';
import { shareUrl, copyText, shareTargets } from '../lib/share.js';
import { feedPanel } from '../components/feedPanel.js';
import { feedData } from '../lib/feeds.js';
import { fmtDate, timeAgo, hostOf, favicon, toast, errMsg, confirmDialog, promptDialog, loading, emptyState, errorState } from '../lib/ui.js';

const VISIT = { link: 'Visit website', file: 'Go to download', repo: 'Open repository', doc: 'Open document', guide: 'Read guide', tool: 'Open tool', image: 'Open source', poll: 'Open link', feed: 'Open feed', other: 'Open link' };
const UPDATABLE = ['doc', 'guide', 'file'];
const TOC_TYPES = ['doc', 'guide'];
// Re-run the current route (with its cleanup) to show changed data.
const refresh = () => dispatchEvent(new HashChangeEvent('hashchange'));

export async function entryPage(root, { params, query }) {
  root.innerHTML = `<div class="wrap page-pad">${loading()}</div>`;
  if (!configured) return (root.innerHTML = `<div class="wrap page-pad">${emptyState('The database is not connected yet.')}</div>`);

  let e;
  try {
    e = await getEntry(params.id);
  } catch (err) {
    return (root.innerHTML = `<div class="wrap page-pad">${errorState(err)}</div>`);
  }
  if (!e) return (root.innerHTML = `<div class="wrap page-pad">${emptyState('This entry does not exist, was deleted, or was hidden by a moderator.', ' <a class="link" href="#/browse">Browse entries →</a>')}</div>`);

  const c = catById(e.category);
  const a = e.author || {};
  const mine = auth.user?.id === e.author_id;
  const admin = isAdmin();
  const title = entryTitle(e);
  const site = isSiteEntry(e);
  // File entries: the download button names the host, with the link check right under it
  const dl = e.category === 'file' && Boolean(e.url);
  // image entries: the picture is the page, shown first on a wide dark stage
  const hero = e.category === 'image' && e.images?.length > 0;
  const notes = Array.isArray(e.changelog) ? e.changelog : [];
  document.title = `${title} · Abyss Archive`;

  const el = html(`<div class="wrap page-pad entry" data-id="${e.id}">
    <nav class="crumbs"><a href="#/browse">Browse</a> / <a href="${href('/browse', { cat: e.category })}">${c.label}</a></nav>
    ${e.hidden ? `<div class="notice-bar notice-bar--warn">This entry is hidden by a moderator. Only its author and admins can see it.</div>` : ''}
    <div class="notice-bar notice-bar--warn" data-broken hidden></div>
    ${hero ? '<div class="entry__stage"></div>' : ''}
    <div class="entry__layout">
      <article class="entry__main panel">
        <header class="entry__head">
          <div class="entry__chips"><span class="chip chip--${e.category}">${c.icon} ${c.label}</span>${entryFlags(e)}</div>
          <h1 class="entry__title ${e.title ? '' : 'is-untitled'}">${esc(title)}</h1>
          ${e.url && !site ? `<a class="entry__url" href="${esc(e.url)}" target="_blank" rel="noopener nofollow ugc">
            <img src="${esc(favicon(e.url))}" alt="" onerror="this.remove()">${esc(hostOf(e.url))}<span class="muted entry__path">${esc(e.url.replace(/^https?:\/\/[^/]+/, '').slice(0, 80))}</span></a>` : ''}
          ${site ? `<div class="site-strip-slot">${siteStrip(e, null, { state: !dl })}</div>` : ''}
        </header>
        <div class="site-card-slot"></div>
        <div class="gallery-slot"></div>
        <div class="poll-slot"></div>
        <div class="entry__actions">
          ${dl ? downloadButton(e, VISIT.file) : e.url ? `<a class="btn-gold btn-visit" href="${esc(e.url)}" target="_blank" rel="noopener nofollow ugc" title="${esc(e.url)}">
            <span>${VISIT[e.category] || 'Open link'} ↗</span><small>${/^http:/i.test(e.url) ? '⚠ not secure · ' : ''}${esc(hostOf(e.url))}</small></a>` : ''}
          <button class="act act--big act--like" data-act="like" aria-pressed="false"><span class="act__ico">♥</span><span class="act__n">${e.like_count}</span><span class="act__lbl">Like</span></button>
          <button class="act act--big act--save" data-act="save" aria-pressed="false"><span class="act__ico">🔖</span><span class="act__lbl">Bookmark</span></button>
          <button class="act act--big" data-collect><span class="act__ico">＋</span><span class="act__lbl">Collection</span></button>
          <span class="share">
            <button class="act act--big" data-copy><span class="act__ico">⧉</span><span class="act__lbl">Copy link</span></button>
            <button class="act act--big" data-share aria-haspopup="menu"><span class="act__ico">↗</span><span class="act__lbl">Share</span></button>
            <span class="menu share__menu" role="menu" hidden>
              ${shareTargets(shareUrl(e.id), title).map((t) => `<a role="menuitem" href="${esc(t.href)}" target="_blank" rel="noopener">${t.label}</a>`).join('')}
              <button role="menuitem" data-copy>Copy link (for Discord)</button>
            </span>
          </span>
        </div>
        ${dl ? `<div class="dlinfo">${downloadInfo(e, undefined)}</div>` : ''}
        ${mine || admin ? `<div class="entry__own">
          ${mine ? `<a class="btn btn--ghost btn--sm" href="#/e/${e.id}/edit">Edit</a>` : ''}
          ${(mine || admin) && UPDATABLE.includes(e.category) ? `<button class="btn btn--ghost btn--sm" data-bump>Mark as updated</button>` : ''}
          ${admin ? `<button class="btn btn--ghost btn--sm" data-feature>${e.featured_at ? 'Unfeature' : '★ Feature on home'}</button>
                     <button class="btn btn--ghost btn--sm" data-hide>${e.hidden ? 'Unhide' : 'Hide'}</button>` : ''}
          <button class="btn btn--danger btn--sm" data-del>Delete</button>
          ${admin && !mine ? '<span class="muted entry__admin-note">Admin tools</span>' : ''}
        </div>` : ''}
        ${e.category === 'feed' ? '<div class="feed-slot"></div>' : ''}
        <div class="gh-slot"></div>
        <details class="toc" hidden open><summary>Contents</summary><ol></ol></details>
        ${e.description ? `<div class="md entry__desc">${markdown(e.description)}</div>` : ['poll', 'feed'].includes(e.category) ? '' : `<p class="muted">No description.</p>`}
        ${e.tags.length ? `<div class="tags">${e.tags.map((t) => `<a class="tag" href="${href('/browse', { tag: t })}">#${esc(t)}</a>`).join('')}</div>` : ''}
        <div class="releases-slot"></div>
      </article>
      <aside class="entry__side">
        <a class="panel author-card" href="#/u/${esc(a.handle)}" style="--acc:${esc(a.accent || '#d8b678')}">
          ${avatar(a, 56)}
          <div><b>${esc(a.display_name || a.handle)}</b><span class="muted">@${esc(a.handle)}</span></div>
        </a>
        <dl class="panel meta">
          <dt>Shared</dt><dd title="${esc(e.created_at)}">${fmtDate(e.created_at)} (${timeAgo(e.created_at)})</dd>
          ${e.updated_at && new Date(e.updated_at) - new Date(e.created_at) > 60e3 ? `<dt>Edited</dt><dd>${fmtDate(e.updated_at)}</dd>` : ''}
          <dt>Likes</dt><dd>${e.like_count}</dd>
          <dt>Comments</dt><dd class="meta__comments">${e.comment_count}</dd>
        </dl>
        <div class="rel-side-slot"></div>
        ${notes.length ? `<section class="panel versions">
          <h2 class="side__title">Version notes</h2>
          <ol>${notes.map((n) => `<li><time title="${esc(n.at)}">${fmtDate(n.at)}</time>${n.note ? `<span>${esc(n.note)}</span>` : '<span class="muted">Updated</span>'}</li>`).join('')}</ol>
        </section>` : ''}
      </aside>
    </div>
    <div class="entry__comments"></div>
    <section class="entry__same" hidden>
      <div class="sec-head"><h2 class="sec-title">Also from ${esc(hostOf(e.url))}</h2><a class="link" href="${esc(e.url)}" target="_blank" rel="noopener nofollow ugc">Visit site ↗</a></div>
      <div class="grid"></div>
    </section>
    <section class="entry__more" hidden>
      <div class="sec-head"><h2 class="sec-title">More from ${esc(a.display_name || a.handle)}</h2><a class="link" href="#/u/${esc(a.handle)}">View profile →</a></div>
      <div class="grid"></div>
    </section>
  </div>`);
  root.innerHTML = '';
  root.append(el);

  if (e.images?.length) {
    // the viewer keeps "?i=3" in the address while it's open, so the link opens that image
    const base = `#/e/${e.id}`;
    const g = gallery(e.images, {
      title, hero, captions: e.image_captions || [], spoiler: !!e.spoiler,
      onOpen: (i) => history.replaceState(history.state, '', i == null || e.images.length < 2 ? base : `${base}?i=${i + 1}`),
      linkFor: (i) => `${shareUrl(e.id)}?i=${i + 1}`,
    });
    el.querySelector(hero ? '.entry__stage' : '.gallery-slot').append(g);
    if (query.i) setTimeout(() => g.openAt(+query.i - 1), 50);
  }
  if (e.category === 'poll' && e.poll_options?.length) el.querySelector('.poll-slot').append(pollBox(e));
  // feeds: the newest posts from the hourly reader; the visit button then goes to the site, not the XML
  if (e.category === 'feed') {
    feedData(e.id).then((d) => {
      el.querySelector('.feed-slot').replaceChildren(feedPanel(e, d));
      const site = d?.url === e.url && /^https?:\/\//i.test(d.site_url || '') ? d.site_url : '';
      const btn = el.querySelector('.entry__actions .btn-visit');
      if (site && btn) {
        btn.href = site;
        btn.title = site;
        btn.innerHTML = `<span>Visit site ↗</span><small>${esc(hostOf(site))}</small>`;
      }
    });
  }

  el.querySelector('.entry__actions').addEventListener('click', onActClick);
  applyMarks(el, [e.id]);

  // ---- table of contents for documents and guides, from their # headings
  if (TOC_TYPES.includes(e.category)) {
    const heads = [...el.querySelectorAll('.entry__desc h3[id], .entry__desc h4[id], .entry__desc h5[id]')];
    if (heads.length >= 2) {
      const toc = el.querySelector('.toc');
      toc.hidden = false;
      toc.querySelector('ol').innerHTML = heads
        .map((h) => `<li class="toc__l${+h.tagName[1] - 2}"><button type="button" data-to="${h.id}">${esc(h.textContent)}</button></li>`)
        .join('');
      toc.addEventListener('click', (ev) => {
        const b = ev.target.closest('[data-to]');
        if (!b) return;
        // (in-page "#anchors" would change the app's route, so scroll instead)
        document.getElementById(b.dataset.to)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }
  }

  // ---- share
  const menu = el.querySelector('.share__menu');
  el.querySelectorAll('[data-copy]').forEach((b) =>
    b.addEventListener('click', async () => {
      menu.hidden = true;
      toast((await copyText(shareUrl(e.id))) ? 'Link copied' : 'Could not copy the link', 'info');
    }),
  );
  el.querySelector('[data-share]').addEventListener('click', async (ev) => {
    ev.stopPropagation();
    if (navigator.share && matchMedia('(pointer: coarse)').matches) {
      try { await navigator.share({ title, url: shareUrl(e.id) }); } catch {}
      return;
    }
    menu.hidden = !menu.hidden;
  });
  const closeMenu = (ev) => !ev.target.closest('.share') && (menu.hidden = true);
  document.addEventListener('click', closeMenu);

  el.querySelector('[data-collect]').addEventListener('click', () => requireAuth() && openCollectionPicker(e.id));

  // ---- author / admin tools
  el.querySelector('[data-del]')?.addEventListener('click', async () => {
    const whose = mine ? '' : ` by @${a.handle}`;
    if (!(await confirmDialog(`Delete “${title}”${whose}? Its likes and comments are deleted too. This cannot be undone.`, { ok: 'Delete', danger: true }))) return;
    try {
      await deleteEntry(e.id);
      toast('Entry deleted');
      go(mine ? `/u/${auth.profile?.handle || a.handle}` : '/browse');
    } catch (err) {
      toast(errMsg(err), 'error');
    }
  });
  el.querySelector('[data-bump]')?.addEventListener('click', async () => {
    const note = await promptDialog('Mark this entry as updated? It moves back to the top of the newest lists with an “Updated” label.', {
      label: 'What changed? (optional, shown in the version notes)', placeholder: 'e.g. Added the 1.4 boss strategies', max: 300, ok: 'Mark as updated', multiline: true,
    });
    if (note === null) return;
    try {
      await markUpdated(e.id, note);
      toast('Marked as updated');
      refresh();
    } catch (err) {
      toast(errMsg(err), 'error');
    }
  });
  el.querySelector('[data-feature]')?.addEventListener('click', async () => {
    try {
      await setEntryFeatured(e.id, !e.featured_at);
      toast(e.featured_at ? 'Removed from the home page' : 'Featured on the home page');
      refresh();
    } catch (err) {
      toast(errMsg(err), 'error');
    }
  });
  el.querySelector('[data-hide]')?.addEventListener('click', async () => {
    if (!e.hidden && !(await confirmDialog(`Hide “${title}”? Only its author and admins will see it. You can unhide it later.`, { ok: 'Hide' }))) return;
    try {
      await setEntryHidden(e.id, !e.hidden);
      toast(e.hidden ? 'Entry visible again' : 'Entry hidden');
      refresh();
    } catch (err) {
      toast(errMsg(err), 'error');
    }
  });

  // one GitHub lookup shared by the repository panel and the download details
  let ghP;
  const ghSnap = () => (ghP ??= githubSnapshot(e.url));

  // ---- downloads: last check result under the button, then GitHub file details
  if (dl) {
    const box = el.querySelector('.dlinfo');
    Promise.all([linkStatus(), site ? siteInfo() : {}]).then(([status, all]) => {
      const s = all[e.id]?.url === e.url ? all[e.id] : null; // ignore a check of an older link
      box.innerHTML = downloadInfo(e, linkState(e, s, status));
      if (parseReleaseLink(e.url)) {
        ghSnap().then((snap) => (box.querySelector('.dlinfo__gh').innerHTML = releaseFileInfo(e.url, snap))).catch(() => {});
      }
    });
  }

  // ---- scheduled link check
  linkStatus().then(({ broken, checkedAt }) => {
    const note = brokenNote(broken[e.id]);
    if (!note) return;
    const bar = el.querySelector('[data-broken]');
    bar.hidden = false;
    bar.textContent = `⚠ When last checked${checkedAt ? ` (${timeAgo(checkedAt)})` : ''}, ${note}.${mine ? ' You may want to edit this entry.' : ''}`;
  });

  const comments = commentList(e.id, { entryAuthor: e.author_id, onCount: (n) => (el.querySelector('.meta__comments').textContent = n) });
  el.querySelector('.entry__comments').append(comments);
  if (query.c) setTimeout(() => comments.scrollIntoView({ behavior: 'smooth' }), 300);

  // ---- GitHub repository: info, latest release and releases (from the hourly snapshot)
  if (parseGithub(e.url)) {
    ghSnap()
      .then((s) => {
        if (!s?.repo) return;
        el.querySelector('.gh-slot').innerHTML = repoHeader(s);
        el.querySelector('.rel-side-slot').innerHTML = latestReleaseCard(s);
        el.querySelector('.releases-slot').innerHTML = releasesSection(s);
      })
      .catch(() => {});
  }

  // ---- website entries: preview card and status from the hourly job, other entries from the same site
  if (site) {
    siteInfo().then((all) => {
      const s = all[e.id]?.url === e.url ? all[e.id] : null; // ignore a check of an older link
      if (!s) return;
      el.querySelector('.site-strip-slot').innerHTML = siteStrip(e, s, { state: !dl });
      el.querySelector('.site-card-slot').innerHTML = siteCard(e, s);
    });
    sameSiteEntries(e.url, e.id)
      .then((list) => {
        if (!list.length) return;
        const sec = el.querySelector('.entry__same');
        sec.hidden = false;
        renderGrid(sec.querySelector('.grid'), list);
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

  return () => {
    document.removeEventListener('click', closeMenu);
    document.title = 'Abyss Archive';
  };
}
