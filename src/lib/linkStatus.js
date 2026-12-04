// Results of the scheduled link check (scripts/prerender.mjs, run by the deploy workflow).
// link-status.json lists entries whose website or images failed to load when last checked:
//   { checked_at, broken: { "<entry id>": { link?: "404", images?: ["https://…", …] } } }
import { BASE } from './dom.js';

let pending = null;

/** Map of entry id → problems. Empty when the file is missing (local dev) or unreadable. */
export function linkStatus() {
  pending ??= fetch(`${BASE}link-status.json`, { cache: 'no-cache' })
    .then((r) => (r.ok ? r.json() : {}))
    .then((j) => ({ checkedAt: j.checked_at || null, broken: j.broken || {}, checked: j.checked || {} }))
    .catch(() => ({ checkedAt: null, broken: {}, checked: {} }));
  return pending;
}

let sitesP = null;

/**
 * Site previews and status from the hourly job (sites.json):
 *   { "<entry id>": { url, checked_at, state: 'ok'|'answered'|'down'|'unknown', code?, final_url, https,
 *                     meta: { title, description, image, site_name, theme, icon } | null } }
 * Empty when the file is missing (local dev, or before the first run).
 */
export function siteInfo() {
  sitesP ??= fetch(`${BASE}sites.json`, { cache: 'no-cache' })
    .then((r) => (r.ok ? r.json() : {}))
    .catch(() => ({}));
  return sitesP;
}

/** siteInfo(), but give up after ms so a slow file never holds up a page. */
export const siteInfoQuick = (ms = 1500) => Promise.race([siteInfo(), new Promise((res) => setTimeout(() => res({}), ms))]);

/** Short reason for a card or entry page, or '' when the entry looked fine. */
export function brokenNote(problem) {
  if (!problem) return '';
  const parts = [];
  if (problem.link) parts.push('the link');
  if (problem.images?.length) parts.push(problem.images.length === 1 ? 'an image' : `${problem.images.length} images`);
  return parts.length ? `${parts.join(' and ')} may be broken` : '';
}
