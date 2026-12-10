// Feed entries' posts, read every hour by the deploy job (scripts/feeds.mjs):
//   feeds/index.json   { "<entry id>": { src, checked_at, changed_at, state, count, newest: { title, date, image } } }
//   feeds/<id>.json    { src, checked_at, changed_at, state, error?, items: [ … ] }
// Neither holds the feed's address, name or site: those are private (supabase feed_sources).
// Both are empty / null when missing (local dev, or before the first run after the entry was added).
import { BASE } from './dom.js';

let indexP = null;
const files = new Map();

export function feedIndex() {
  indexP ??= fetch(`${BASE}feeds/index.json`, { cache: 'no-cache' })
    .then((r) => (r.ok ? r.json() : {}))
    .catch(() => ({}));
  return indexP;
}

/** feedIndex(), but give up after ms so a slow file never holds up the cards. */
export const feedIndexQuick = (ms = 1500) => Promise.race([feedIndex(), new Promise((res) => setTimeout(() => res({}), ms))]);

export function feedData(id) {
  if (!files.has(id)) {
    files.set(id, fetch(`${BASE}feeds/${encodeURIComponent(id)}.json`, { cache: 'no-cache' })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null));
  }
  return files.get(id);
}
