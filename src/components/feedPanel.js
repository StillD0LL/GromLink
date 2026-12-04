// Feed entries: the newest posts from the hourly feed reader (scripts/feeds.mjs).
// Pictures load straight from the address the feed gives (no proxy, nothing stored here), with
// no referrer so sites that block other sites' pages still show them.
import { esc } from '../lib/dom.js';
import { timeAgo, hostOf, fmtDate, toast } from '../lib/ui.js';
import { copyText } from '../lib/share.js';

const ext = 'target="_blank" rel="noopener nofollow ugc"';
const FIRST = 10;
const safeLink = (u) => (/^https?:\/\//i.test(u || '') ? u : '');

/** One picture, loaded from its own address; removed if its host refuses it. */
export const directImg = (src, cls = '') =>
  `<img ${cls ? `class="${cls}" ` : ''}src="${esc(src)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.remove()">`;

function post(p) {
  const link = safeLink(p.link);
  const open = (inner, cls) => (link ? `<a class="${cls}" href="${esc(link)}" ${ext}>${inner}</a>` : `<span class="${cls}">${inner}</span>`);
  const imgs = (p.images || []).filter((u) => /^https:\/\//i.test(u)).slice(0, 4);
  const when = p.date ? `<time title="${esc(fmtDate(p.date))}">${esc(timeAgo(p.date))}</time>` : '';
  const meta = [p.author ? esc(p.author) : '', when, link ? esc(hostOf(link)) : ''].filter(Boolean).join(' · ');
  return `<li class="fpost">
    ${imgs.length ? open(imgs.map((u) => directImg(u)).join(''), `fpost__pics fpost__pics--${imgs.length}`) : ''}
    <div class="fpost__body">
      ${open(esc(p.title || p.summary?.slice(0, 80) || 'Untitled post'), 'fpost__title')}
      ${meta ? `<div class="fpost__meta">${meta}</div>` : ''}
      ${p.summary && p.summary !== p.title ? `<p class="fpost__sum">${esc(p.summary)}</p>` : ''}
    </div>
  </li>`;
}

/** Status line: when the feed was last read, and whether that worked. */
function stateLine(d) {
  if (!d) return 'Not read yet';
  const checked = d.checked_at ? `checked ${timeAgo(d.checked_at)}` : '';
  const changed = d.changed_at ? `new posts ${timeAgo(d.changed_at)}` : '';
  if (d.state === 'error') {
    const why = d.error === 'not a feed' ? 'the link isn’t an RSS or Atom feed' : `the feed didn’t answer (${d.error})`;
    return `<span class="is-down">⚠ At the last read, ${esc(why)}</span>${d.items?.length ? ' · showing the posts from before' : ''}${checked ? ` · ${checked}` : ''}`;
  }
  return `<span class="is-ok">● Updated every hour</span> · ${[checked, changed].filter(Boolean).join(' · ')}`;
}

/** The feed section for an entry page. d: feeds/<id>.json, or null before the first read. */
export function feedPanel(e, d) {
  const items = d?.url === e.url ? d.items || [] : [];
  const data = d?.url === e.url ? d : null;
  const site = safeLink(data?.site_url);
  const el = document.createElement('section');
  el.className = `feed ${e.spoiler ? 'is-spoiler' : ''}`;
  el.innerHTML = `
    <header class="feed__head">
      <span class="feed__ico" aria-hidden="true">📡</span>
      <div class="feed__ttl">
        <b>${esc(data?.title || hostOf(e.url))}</b>
        <small>${stateLine(data)}</small>
      </div>
      <span class="feed__tools">
        ${e.spoiler && items.length ? '<button type="button" class="btn btn--ghost btn--sm" data-reveal>⚠ Spoiler · show pictures</button>' : ''}
        <button type="button" class="btn btn--ghost btn--sm" data-copy-feed title="Paste it into your own feed reader">⧉ Feed address</button>
        ${site ? `<a class="btn btn--ghost btn--sm" href="${esc(site)}" ${ext}>Visit site ↗</a>` : ''}
      </span>
    </header>
    ${items.length ? `<ol class="feed__list">${items.slice(0, FIRST).map(post).join('')}</ol>
      ${items.length > FIRST ? `<button type="button" class="btn btn--ghost feed__more" data-more>Show ${items.length - FIRST} older post${items.length - FIRST === 1 ? '' : 's'}</button>` : ''}`
      : `<p class="muted feed__empty">${data?.state === 'error' ? (data.error === 'not a feed' ? 'No posts to show: check that the link is the feed’s address.' : 'No posts to show yet: the feed couldn’t be read.') :data ? 'This feed has no posts right now.' :'The feed is read once an hour; its newest posts will show here after the next update.'}</p>`}`;
  el.querySelector('[data-more]')?.addEventListener('click', (ev) => {
    el.querySelector('.feed__list').insertAdjacentHTML('beforeend', items.slice(FIRST).map(post).join(''));
    ev.currentTarget.remove();
  });
  el.querySelector('[data-copy-feed]').addEventListener('click', async () => {
    toast((await copyText(data?.feed_url || e.url)) ? 'Feed address copied' : 'Could not copy the address', 'info');
  });
  el.querySelector('[data-reveal]')?.addEventListener('click', (ev) => {
    el.classList.remove('is-spoiler');
    ev.currentTarget.remove();
  });
  return el;
}
