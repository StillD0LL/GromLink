// Small UI helpers shared by pages.
import { html, esc } from './dom.js';
import { openModal } from './modal.js';

export function timeAgo(iso) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  const units = [
    [60, 'second'], [60, 'minute'], [24, 'hour'], [7, 'day'], [4.345, 'week'], [12, 'month'], [Infinity, 'year'],
  ];
  let v = s;
  for (const [n, u] of units) {
    if (Math.abs(v) < n) {
      const r = Math.max(1, Math.floor(v));
      return u === 'second' ? 'just now' : `${r} ${u}${r === 1 ? '' : 's'} ago`;
    }
    v /= n;
  }
  return '';
}

export const fmtDate = (iso) => new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });

export const hostOf = (u) => {
  try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; }
};

export const favicon = (u) => {
  const h = hostOf(u);
  return h ? `https://icons.duckduckgo.com/ip3/${h}.ico` : '';
};

let toastRoot;
export function toast(msg, kind = 'info') {
  toastRoot ??= document.body.appendChild(html('<div class="toasts" aria-live="polite"></div>'));
  const el = html(`<div class="toast toast--${kind}">${esc(msg)}</div>`);
  toastRoot.append(el);
  requestAnimationFrame(() => el.classList.add('is-in'));
  setTimeout(() => { el.classList.remove('is-in'); setTimeout(() => el.remove(), 400); }, 3200);
}

export const errMsg = (e) => e?.message || e?.error_description || String(e);

/** Promise<boolean> confirm dialog using the shared modal. */
export function confirmDialog(text, { ok = 'Confirm', danger = false } = {}) {
  return new Promise((resolve) => {
    let answered = false;
    const box = html(`<div class="dialog">
      <p>${esc(text)}</p>
      <div class="dialog__actions">
        <button class="btn btn--ghost" data-a="no">Cancel</button>
        <button class="btn ${danger ? 'btn--danger' : 'btn--gold'}" data-a="yes">${esc(ok)}</button>
      </div></div>`);
    const m = openModal({ content: box, onClose: () => !answered && resolve(false) });
    box.addEventListener('click', (e) => {
      const a = e.target.closest('[data-a]')?.dataset.a;
      if (!a) return;
      answered = true;
      resolve(a === 'yes');
      m.close();
    });
  });
}

export const loading = (text = 'Loading…') => `<div class="state state--loading"><span class="spinner"></span>${esc(text)}</div>`;
export const emptyState = (text, extra = '') => `<div class="state">${esc(text)}${extra}</div>`;
export const errorState = (e) => `<div class="state state--error">Something went wrong: ${esc(errMsg(e))}</div>`;
