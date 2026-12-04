// Polls: the voting box on the entry page and a small results preview for cards.
import { html, esc } from '../lib/dom.js';
import { getEntry, myPollVote, castVote, retractVote, pollClosed } from '../lib/api.js';
import { auth, requireAuth } from '../lib/auth.js';
import { fmtDate, timeAgo, toast, errMsg } from '../lib/ui.js';

const pct = (n, total) => (total ? Math.round((n / total) * 100) : 0);
const plural = (n, one, many = one + 's') => `${n.toLocaleString()} ${n === 1 ? one : many}`;

/** Results bars. picks: the viewer's own answers (1-based), marked with ✓. */
function bars(e, picks = [], max = Infinity) {
  const counts = e.poll_counts || [];
  // multi-answer polls: share of voters who picked each answer; single: share of all votes
  const total = e.poll_multi ? e.poll_voters : counts.reduce((s, n) => s + n, 0);
  const top = Math.max(0, ...counts);
  let rows = e.poll_options.map((label, i) => ({ label, n: counts[i] || 0, i: i + 1 }));
  if (rows.length > max) rows = [...rows].sort((a, b) => b.n - a.n).slice(0, max);
  return rows
    .map(({ label, n, i }) => {
      const p = pct(n, total);
      const lead = top > 0 && n === top;
      return `<li class="pbar ${lead ? 'is-lead' : ''} ${picks.includes(i) ? 'is-mine' : ''}" style="--p:${p}%">
        <span class="pbar__label">${picks.includes(i) ? '<b aria-label="Your vote">✓</b> ' : ''}${esc(label)}</span>
        <span class="pbar__pct">${p}%</span></li>`;
    })
    .join('');
}

const status = (e) => {
  const closed = pollClosed(e);
  return `${plural(e.poll_voters || 0, 'vote')}${e.poll_multi ? ' · several answers allowed' : ''}${
    e.poll_closes_at ? ` · ${closed ? 'closed' : 'closes'} <span title="${esc(fmtDate(e.poll_closes_at))}">${closed ? timeAgo(e.poll_closes_at) : 'on ' + fmtDate(e.poll_closes_at)}</span>` : ''
  }`;
};

/** Compact read-only results for entry cards (top 3 answers). */
export const pollMini = (e) =>
  e.category === 'poll' && e.poll_options?.length
    ? `<div class="poll poll--mini"><ol class="poll__bars">${bars(e, [], 3)}</ol>
        <small class="muted">${plural(e.poll_voters || 0, 'vote')}${e.poll_options.length > 3 ? ` · ${e.poll_options.length} answers` : ''}${pollClosed(e) ? ' · closed' : ''}</small></div>`
    : '';

/** Voting box for the entry page. */
export function pollBox(entry) {
  let e = entry;
  let picks = null; // the viewer's answers, or null
  let showResults = false;
  const el = html(`<section class="poll poll--full" aria-label="Poll"></section>`);

  const draw = () => {
    const closed = pollClosed(e);
    const voting = !closed && !showResults && !picks && Boolean(auth.user);
    if (voting || (showResults === 'change')) {
      const type = e.poll_multi ? 'checkbox' : 'radio';
      el.innerHTML = `<form class="poll__form">
        <ol class="poll__opts">${e.poll_options.map((o, i) => `
          <li><label class="poll__opt"><input type="${type}" name="choice" value="${i + 1}" ${picks?.includes(i + 1) ? 'checked' : ''}><span>${esc(o)}</span></label></li>`).join('')}</ol>
        <div class="poll__foot">
          <button class="btn-gold btn--sm" type="submit">${picks ? 'Save vote' : 'Vote'}</button>
          ${picks ? '<button class="link" type="button" data-cancel>Cancel</button>' : '<button class="link" type="button" data-peek>See results</button>'}
          <small class="muted">${status(e)}</small>
        </div></form>`;
      return;
    }
    el.innerHTML = `<ol class="poll__bars">${bars(e, picks || [])}</ol>
      <div class="poll__foot">
        <small class="muted">${status(e)}</small>
        ${!closed && !auth.user ? '<button class="link" data-signin>Sign in to vote</button>' : ''}
        ${!closed && auth.user && !picks ? '<button class="link" data-back>Vote</button>' : ''}
        ${!closed && picks ? '<button class="link" data-change>Change vote</button><button class="link link--danger" data-retract>Remove my vote</button>' : ''}
      </div>`;
  };

  // reload the totals after voting
  const reload = async () => {
    const fresh = await getEntry(e.id).catch(() => null);
    if (fresh) e = fresh;
    draw();
  };

  el.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const choices = [...ev.target.querySelectorAll('input:checked')].map((i) => +i.value);
    if (!choices.length) return toast('Pick an answer first.', 'error');
    const btn = ev.target.querySelector('[type="submit"]');
    btn.disabled = true;
    try {
      await castVote(e.id, choices, Boolean(picks));
      picks = choices;
      showResults = false;
      toast('Vote saved');
      await reload();
    } catch (err) {
      toast(errMsg(err), 'error');
      btn.disabled = false;
    }
  });
  el.addEventListener('click', async (ev) => {
    const b = ev.target.closest('button');
    if (!b || b.type === 'submit') return;
    if (b.dataset.signin !== undefined) return requireAuth();
    if (b.dataset.peek !== undefined) (showResults = true), draw();
    if (b.dataset.back !== undefined) (showResults = false), draw();
    if (b.dataset.change !== undefined) (showResults = 'change'), draw();
    if (b.dataset.cancel !== undefined) (showResults = false), draw();
    if (b.dataset.retract !== undefined) {
      b.disabled = true;
      try {
        await retractVote(e.id);
        picks = null;
        showResults = false;
        toast('Vote removed');
        await reload();
      } catch (err) {
        toast(errMsg(err), 'error');
        b.disabled = false;
      }
    }
  });

  draw();
  myPollVote(e.id)
    .then((v) => {
      picks = v;
      draw();
    })
    .catch(() => {});
  return el;
}
