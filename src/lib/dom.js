// Tiny DOM helpers.
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

/** Create an element from an HTML string (first element child). */
export function html(str) {
  const t = document.createElement('template');
  t.innerHTML = str.trim();
  return t.content.firstElementChild;
}

export const BASE = import.meta.env.BASE_URL; // "/" in dev, "/MyPageAbyss/" on Pages
export const A = (p) => `${BASE}assets/${p}`; // asset path shortcut

/** Prefix root-relative "/assets/..." URLs (in data and article HTML) with the base path. */
export function withBase(v) {
  if (BASE === '/') return v;
  if (typeof v === 'string') return v.replace(/(^|["'(=\s])\/assets\//g, `$1${BASE}assets/`);
  if (Array.isArray(v)) return v.map(withBase);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, withBase(x)]));
  return v;
}

export const esc = (s = '') =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** Strip HTML tags (for short previews). */
export const plain = (s = '') => String(s).replace(/<[^>]+>/g, ' ').replace(/&nbsp;?/g, ' ').replace(/\s+/g, ' ').trim();

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Check whether a local asset exists (used for optional videos). */
const existsCache = new Map();
export function assetExists(url) {
  if (!url) return Promise.resolve(false);
  if (!existsCache.has(url)) {
    existsCache.set(
      url,
      fetch(url, { method: 'HEAD' })
        .then((r) => r.ok && !(r.headers.get('content-type') || '').includes('text/html'))
        .catch(() => false),
    );
  }
  return existsCache.get(url);
}

/** Swipe/drag helper: calls onSwipe(dir) with -1 (left/up) or 1 (right/down). */
export function onSwipe(el, onSwipeCb, { axis = 'x', threshold = 50 } = {}) {
  let sx = 0, sy = 0, active = false;
  el.addEventListener('pointerdown', (e) => { active = true; sx = e.clientX; sy = e.clientY; });
  el.addEventListener('pointerup', (e) => {
    if (!active) return;
    active = false;
    const d = axis === 'x' ? e.clientX - sx : e.clientY - sy;
    if (Math.abs(d) > threshold) onSwipeCb(d < 0 ? 1 : -1);
  });
  el.addEventListener('pointercancel', () => (active = false));
}
