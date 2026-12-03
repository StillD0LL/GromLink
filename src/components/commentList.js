// Comments thread for an entry.
import { html, esc } from '../lib/dom.js';
import { listComments, addComment, deleteComment } from '../lib/api.js';
import { auth } from '../lib/auth.js';
import { markdown } from '../lib/markdown.js';
import { timeAgo, toast, errMsg, confirmDialog, loading, errorState } from '../lib/ui.js';
import { avatar } from './avatar.js';

export function commentList(entryId, { onCount } = {}) {
  const el = html(`<section class="comments" id="comments">
    <h2 class="sec-title">Comments <span class="comments__n"></span></h2>
    <div class="comments__form"></div>
    <ol class="comments__list">${loading()}</ol>
  </section>`);
  const list = el.querySelector('.comments__list');
  const formWrap = el.querySelector('.comments__form');

  if (auth.user) {
    formWrap.innerHTML = `<form class="cform">
      ${avatar(auth.profile || {}, 34)}
      <div class="cform__main">
        <textarea name="body" rows="3" maxlength="2000" placeholder="Add a comment… (Markdown supported)" required></textarea>
        <div class="cform__row"><small class="muted"><span class="cform__len">0</span>/2000</small><button class="btn btn--gold btn--sm">Post comment</button></div>
      </div></form>`;
    const form = formWrap.querySelector('form');
    const ta = form.body;
    ta.addEventListener('input', () => (form.querySelector('.cform__len').textContent = ta.value.length));
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!ta.value.trim()) return;
      const btn = form.querySelector('button');
      btn.disabled = true;
      try {
        await addComment(entryId, ta.value);
        ta.value = '';
        form.querySelector('.cform__len').textContent = '0';
        await load();
      } catch (err) {
        toast(errMsg(err), 'error');
      } finally {
        btn.disabled = false;
      }
    });
  } else {
    formWrap.innerHTML = `<p class="muted"><a class="link" href="#/login">Sign in</a> to join the discussion.</p>`;
  }

  async function load() {
    try {
      const rows = await listComments(entryId);
      el.querySelector('.comments__n').textContent = rows.length ? `(${rows.length})` : '';
      onCount?.(rows.length);
      list.innerHTML = rows.length
        ? rows.map((c) => `
          <li class="comment" data-cid="${c.id}">
            <a href="#/u/${esc(c.author?.handle)}">${avatar(c.author, 34)}</a>
            <div class="comment__main">
              <div class="comment__meta"><a href="#/u/${esc(c.author?.handle)}"><b>${esc(c.author?.display_name || c.author?.handle)}</b></a>
                <span class="muted">@${esc(c.author?.handle)} · ${timeAgo(c.created_at)}</span>
                ${auth.user?.id === c.author?.id ? `<button class="link link--danger comment__del">Delete</button>` : ''}</div>
              <div class="md">${markdown(c.body)}</div>
            </div>
          </li>`).join('')
        : `<li class="muted comments__empty">No comments yet. Be the first!</li>`;
    } catch (e) {
      list.innerHTML = errorState(e);
    }
  }

  list.addEventListener('click', async (e) => {
    const b = e.target.closest('.comment__del');
    if (!b) return;
    if (!(await confirmDialog('Delete this comment?', { ok: 'Delete', danger: true }))) return;
    try {
      await deleteComment(b.closest('[data-cid]').dataset.cid);
      await load();
    } catch (err) {
      toast(errMsg(err), 'error');
    }
  });

  load();
  return el;
}
