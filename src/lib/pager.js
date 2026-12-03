// Full-page, one-section-at-a-time pager with hash routing.
// Wheel, touch swipe, keyboard and hash links all move between sections.
import { $$ } from './dom.js';

const LOCK_MS = 1100;

export function createPager(root) {
  const pages = $$('.page', root);
  const routes = pages.map((p) => p.dataset.route);
  const listeners = new Set();
  let index = -1;
  let lockedUntil = 0;
  let suspended = 0; // >0 while an overlay owns scrolling

  function go(i, { force = false } = {}) {
    i = Math.max(0, Math.min(pages.length - 1, i));
    if (i === index && !force) return;
    const prev = index;
    index = i;
    lockedUntil = Date.now() + LOCK_MS;
    pages.forEach((p, k) => {
      p.classList.toggle('is-active', k === i);
      p.classList.toggle('is-above', k < i);
      p.classList.toggle('is-below', k > i);
    });
    const hash = `#/${routes[i]}`;
    if (location.hash !== hash) history.replaceState(null, '', hash);
    document.body.dataset.theme = pages[i].dataset.theme;
    document.body.dataset.page = routes[i];
    listeners.forEach((fn) => fn(i, prev, pages[i]));
  }

  const step = (d) => {
    if (suspended || Date.now() < lockedUntil) return;
    go(index + d);
  };

  // Wheel — let scrollable inner elements scroll first.
  window.addEventListener(
    'wheel',
    (e) => {
      if (suspended) return;
      const scroller = e.target.closest?.('[data-scroll]');
      if (scroller) {
        const atTop = scroller.scrollTop <= 0;
        const atBottom = scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2;
        if ((e.deltaY < 0 && !atTop) || (e.deltaY > 0 && !atBottom)) return;
      }
      if (Math.abs(e.deltaY) < 8) return;
      step(e.deltaY > 0 ? 1 : -1);
    },
    { passive: true },
  );

  // Touch
  let ty = 0;
  window.addEventListener('touchstart', (e) => (ty = e.touches[0].clientY), { passive: true });
  window.addEventListener(
    'touchend',
    (e) => {
      if (e.target.closest?.('[data-scroll], [data-swipe]')) return;
      const d = ty - e.changedTouches[0].clientY;
      if (Math.abs(d) > 60) step(d > 0 ? 1 : -1);
    },
    { passive: true },
  );

  // Keyboard
  window.addEventListener('keydown', (e) => {
    if (suspended || /INPUT|TEXTAREA/.test(document.activeElement?.tagName)) return;
    if (['ArrowDown', 'PageDown', ' '].includes(e.key)) { e.preventDefault(); step(1); }
    if (['ArrowUp', 'PageUp'].includes(e.key)) { e.preventDefault(); step(-1); }
    if (e.key === 'Home') go(0);
    if (e.key === 'End') go(pages.length - 1);
  });

  const fromHash = () => {
    const r = location.hash.replace(/^#\/?/, '');
    const i = routes.indexOf(r);
    return i < 0 ? 0 : i;
  };
  window.addEventListener('hashchange', () => go(fromHash()));

  return {
    pages,
    routes,
    get index() { return index; },
    go,
    goRoute: (r) => go(routes.indexOf(r)),
    start: () => go(fromHash(), { force: true }),
    onChange: (fn) => (listeners.add(fn), () => listeners.delete(fn)),
    suspend: () => suspended++,
    resume: () => (suspended = Math.max(0, suspended - 1)),
  };
}
