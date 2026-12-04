// Results of the scheduled link check (scripts/prerender.mjs, run by the deploy workflow).
// link-status.json lists entries whose website or images failed to load when last checked:
//   { checked_at, broken: { "<entry id>": { link?: "404", images?: ["https://…", …] } } }
import { BASE } from './dom.js';

let pending = null;

/** Map of entry id → problems. Empty when the file is missing (local dev) or unreadable. */
export function linkStatus() {
  pending ??= fetch(`${BASE}link-status.json`, { cache: 'no-cache' })
    .then((r) => (r.ok ? r.json() : {}))
    .then((j) => ({ checkedAt: j.checked_at || null, broken: j.broken || {} }))
    .catch(() => ({ checkedAt: null, broken: {} }));
  return pending;
}

/** Short reason for a card or entry page, or '' when the entry looked fine. */
export function brokenNote(problem) {
  if (!problem) return '';
  const parts = [];
  if (problem.link) parts.push('the link');
  if (problem.images?.length) parts.push(problem.images.length === 1 ? 'an image' : `${problem.images.length} images`);
  return parts.length ? `${parts.join(' and ')} may be broken` : '';
}
