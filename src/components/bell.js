// Notifications bell in the nav: unread count, a dropdown of recent notices, mark all read.
import { html, esc } from '../lib/dom.js';
import { listNotifications, unreadCount, markAllRead, entryTitle } from '../lib/api.js';
import { auth } from '../lib/auth.js';
import { timeAgo, errMsg } from '../lib/ui.js';
import { avatar } from './avatar.js';

const TEXT = {
  like: 'liked',
  comment: 'commented on',
  reply: 'replied to you on',
  mention: 'mentioned you on',
  follow: 'started following you',
};

const link = (n) => (n.kind === 'follow' ? `#/u/${n.actor?.handle}` : n.entry ? `#/e/${n.entry.id}${n.comment_id ? '?c=1' : ''}` : '#/');

export function bell() {
  const el = html(`<div class="bell">
    <button class="bell__btn" aria-haspopup="true" aria-label="Notifications"><span aria-hidden="true">🔔</span><span class="bell__n" hidden></span></button>
    <div class="menu bell__menu" role="menu">
      <div class="bell__head"><b>Notifications</b><button class="link" data-read>Mark all read</button></div>
      <ol class="bell__list"></ol>
    </div>
  </div>`);
  const badge = el.querySelector('.bell__n');
  const listEl = el.querySelector('.bell__list');

  const setCount = (n) => {
    badge.hidden = !n;
    badge.textContent = n > 99 ? '99+' : n;
  };
  const refresh = () => auth.user && unreadCount().then(setCount).catch(() => {});

  async function open() {
    listEl.innerHTML = '<li class="muted bell__empty">Loading…</li>';
    try {
      const rows = await listNotifications(30);
      listEl.innerHTML = rows.length
        ? rows.map((n) => `<li class="${n.read_at ? '' : 'is-unread'}"><a href="${esc(link(n))}">
            ${avatar(n.actor || {}, 28)}
            <span><b>${esc(n.actor?.display_name || n.actor?.handle || 'Someone')}</b> ${TEXT[n.kind] || ''}${n.entry ? ` <i>${esc(entryTitle(n.entry))}</i>` : ''}
            <small class="muted">${timeAgo(n.created_at)}</small></span></a></li>`).join('')
        : '<li class="muted bell__empty">Nothing yet. Replies, mentions, likes and new followers show up here.</li>';
      // seeing the list counts as reading it: clear the badge (new ones stay highlighted until next open)
      if (rows.some((n) => !n.read_at)) {
        setCount(0);
        markAllRead().catch(refresh);
      }
    } catch (e) {
      listEl.innerHTML = `<li class="muted bell__empty">${esc(errMsg(e))}</li>`;
    }
  }

  el.querySelector('.bell__btn').addEventListener('click', (e) => {
    e.stopPropagation();
    const on = !el.classList.contains('is-open');
    el.classList.toggle('is-open', on);
    if (on) open();
  });
  el.querySelector('[data-read]').addEventListener('click', async (e) => {
    e.stopPropagation();
    try {
      await markAllRead();
      setCount(0);
      listEl.querySelectorAll('.is-unread').forEach((li) => li.classList.remove('is-unread'));
    } catch {}
  });
  listEl.addEventListener('click', (e) => e.target.closest('a') && el.classList.remove('is-open'));
  document.addEventListener('click', (e) => !el.contains(e.target) && el.classList.remove('is-open'));

  refresh();
  // check again now and then, and whenever the page changes or the tab comes back
  const timer = setInterval(refresh, 90e3);
  addEventListener('hashchange', () => (el.classList.remove('is-open'), refresh()));
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && refresh());
  el.stop = () => clearInterval(timer);
  return el;
}
