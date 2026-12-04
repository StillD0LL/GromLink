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

export const errMsg = (e) => {
  const m = e?.message || e?.error_description || String(e);
  // a table, column or function from a newer supabase/schema.sql that the database doesn't have yet
  if (/schema cache|does not exist|PGRST20[02]/i.test(m + (e?.code || ''))) return 'This feature needs the latest database update: re-run supabase/schema.sql in the Supabase SQL Editor.';
  return m;
};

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

/**
 * Promise<string|null> dialog asking for a line or paragraph of text (null when cancelled).
 * opts: { label, value, placeholder, max, ok, multiline, required }
 */
export function promptDialog(text, { label = '', value = '', placeholder = '', max = 300, ok = 'Save', multiline = false, required = false } = {}) {
  return new Promise((resolve) => {
    let answered = false;
    const field = multiline
      ? `<textarea class="input" rows="4" maxlength="${max}" placeholder="${esc(placeholder)}">${esc(value)}</textarea>`
      : `<input class="input" maxlength="${max}" placeholder="${esc(placeholder)}" value="${esc(value)}">`;
    const box = html(`<form class="dialog">
      <p>${esc(text)}</p>
      <label class="field">${label ? `<span class="field__label">${esc(label)}</span>` : ''}${field}</label>
      <div class="dialog__actions">
        <button type="button" class="btn btn--ghost" data-a="no">Cancel</button>
        <button class="btn btn--gold">${esc(ok)}</button>
      </div></form>`);
    const input = box.querySelector('input, textarea');
    const m = openModal({ content: box, onClose: () => !answered && resolve(null) });
    setTimeout(() => input.focus(), 60);
    box.addEventListener('click', (e) => e.target.closest('[data-a="no"]') && m.close());
    box.addEventListener('submit', (e) => {
      e.preventDefault();
      const v = input.value.trim();
      if (required && !v) return input.focus();
      answered = true;
      resolve(v);
      m.close();
    });
  });
}

export const loading = (text = 'Loading…') => `<div class="state state--loading"><span class="spinner"></span>${esc(text)}</div>`;
export const emptyState = (text, extra = '') => `<div class="state">${esc(text)}${extra}</div>`;
export const errorState = (e) => `<div class="state state--error">Something went wrong: ${esc(errMsg(e))}</div>`;
