// Comments thread for an entry: replies (one level), @mentions, admin hide/delete.
import { html, esc } from '../lib/dom.js';
import { listComments, addComment, deleteComment, setCommentHidden, isAdmin } from '../lib/api.js';
import { auth } from '../lib/auth.js';
import { markdown } from '../lib/markdown.js';
import { timeAgo, toast, errMsg, confirmDialog, loading, errorState } from '../lib/ui.js';
import { avatar } from './avatar.js';

/** Markdown, with @handles turned into profile links (only in text, never inside link URLs). */
const withMentions = (htmlStr) =>
  htmlStr.replace(/(^|[\s>(])@([A-Za-z0-9_]{3,24})\b/g, (_, pre, h) => `${pre}<a class="mention" href="#/u/${h.toLowerCase()}">@${h}</a>`);

const formHtml = (placeholder, btn) => `
  ${avatar(auth.profile || {}, 34)}
  <div class="cform__main">
    <textarea name="body" rows="3" maxlength="2000" placeholder="${esc(placeholder)}" required></textarea>
    <div class="cform__row"><small class="muted"><span class="cform__len">0</span>/2000 · @name mentions someone</small>
      <span class="cform__btns"><button type="button" class="btn btn--ghost btn--sm" data-cancel hidden>Cancel</button><button class="btn btn--gold btn--sm">${btn}</button></span></div>
  </div>`;

export function commentList(entryId, { onCount } = {}) {
  const el = html(`<section class="comments" id="comments">
    <h2 class="sec-title">Comments <span class="comments__n"></span></h2>
    <div class="comments__form"></div>
    <ol class="comments__list">${loading()}</ol>
  </section>`);
  const list = el.querySelector('.comments__list');
  const formWrap = el.querySelector('.comments__form');
  const admin = isAdmin();

  /** Wire a comment form; parentId makes it a reply. */
  function wireForm(form, parentId = null) {
    const ta = form.body;
    ta.addEventListener('input', () => (form.querySelector('.cform__len').textContent = ta.value.length));
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!ta.value.trim()) return;
      const btn = form.querySelector('button:not([data-cancel])');
      btn.disabled = true;
      try {
        await addComment(entryId, ta.value, parentId);
        ta.value = '';
        form.querySelector('.cform__len').textContent = '0';
        await load();
      } catch (err) {
        toast(errMsg(err), 'error');
      } finally {
        btn.disabled = false;
      }
    });
  }

  if (auth.user) {
    formWrap.innerHTML = `<form class="cform">${formHtml('Add a comment… (Markdown supported)', 'Post comment')}</form>`;
    wireForm(formWrap.querySelector('form'));
  } else {
    formWrap.innerHTML = `<p class="muted"><a class="link" href="#/login">Sign in</a> to join the discussion.</p>`;
  }

  const one = (c, isReply) => {
    const own = auth.user?.id === c.author?.id;
    return `<li class="comment ${isReply ? 'comment--reply' : ''} ${c.hidden ? 'comment--hidden' : ''}" data-cid="${c.id}" data-handle="${esc(c.author?.handle || '')}">
      <a href="#/u/${esc(c.author?.handle)}">${avatar(c.author, isReply ? 28 : 34)}</a>
      <div class="comment__main">
        <div class="comment__meta"><a href="#/u/${esc(c.author?.handle)}"><b>${esc(c.author?.display_name || c.author?.handle)}</b></a>
          <span class="muted">@${esc(c.author?.handle)} · ${timeAgo(c.created_at)}</span>
          ${c.hidden ? '<span class="flag flag--hidden">Hidden</span>' : ''}
          <span class="comment__tools">
            ${auth.user ? '<button class="link comment__reply">Reply</button>' : ''}
            ${admin ? `<button class="link comment__hide">${c.hidden ? 'Unhide' : 'Hide'}</button>` : ''}
            ${own || admin ? '<button class="link link--danger comment__del">Delete</button>' : ''}
          </span></div>
        <div class="md">${withMentions(markdown(c.body))}</div>
      </div>
    </li>`;
  };

  async function load() {
    try {
      const rows = await listComments(entryId);
      el.querySelector('.comments__n').textContent = rows.length ? `(${rows.length})` : '';
      onCount?.(rows.length);
      // Group replies under their thread; replies whose parent is gone show at the top level.
      const ids = new Set(rows.map((c) => c.id));
      const top = rows.filter((c) => !c.parent_id || !ids.has(c.parent_id));
      const replies = (id) => rows.filter((c) => c.parent_id === id);
      list.innerHTML = top.length
        ? top.map((c) => {
            const r = replies(c.id);
            return one(c, false).replace(/<\/li>$/, r.length ? `<ol class="comments__replies">${r.map((x) => one(x, true)).join('')}</ol></li>` : '</li>');
          }).join('')
        : `<li class="muted comments__empty">No comments yet. Be the first!</li>`;
    } catch (e) {
      list.innerHTML = errorState(e);
    }
  }

  list.addEventListener('click', async (e) => {
    const li = e.target.closest('[data-cid]');
    if (!li) return;
    const id = li.dataset.cid;

    if (e.target.closest('.comment__reply')) {
      // one reply box at a time, under the thread's top comment
      list.querySelectorAll('.cform--reply').forEach((f) => f.remove());
      const threadLi = li.closest('.comment:not(.comment--reply)') || li;
      const form = html(`<form class="cform cform--reply">${formHtml(`Reply to @${li.dataset.handle}…`, 'Reply')}</form>`);
      threadLi.querySelector(':scope > .comment__main').append(form);
      form.querySelector('[data-cancel]').hidden = false;
      form.querySelector('[data-cancel]').addEventListener('click', () => form.remove());
      wireForm(form, id);
      const ta = form.body;
      if (li !== threadLi || li.dataset.handle) ta.value = `@${li.dataset.handle} `;
      ta.focus();
      ta.setSelectionRange(ta.value.length, ta.value.length);
      return;
    }

    if (e.target.closest('.comment__hide')) {
      const hide = !li.classList.contains('comment--hidden');
      try {
        await setCommentHidden(id, hide);
        toast(hide ? 'Comment hidden' : 'Comment visible again');
        await load();
      } catch (err) {
        toast(errMsg(err), 'error');
      }
      return;
    }

    if (e.target.closest('.comment__del')) {
      const n = li.querySelectorAll('.comment--reply').length;
      if (!(await confirmDialog(`Delete this comment${n ? ` and its ${n} repl${n === 1 ? 'y' : 'ies'}` : ''}?`, { ok: 'Delete', danger: true }))) return;
      try {
        await deleteComment(id);
        await load();
      } catch (err) {
        toast(errMsg(err), 'error');
      }
    }
  });

  load();
  return el;
}
