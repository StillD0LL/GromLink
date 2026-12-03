// Hash router: "#/path/:param?query=1". Works on GitHub Pages without server rewrites.

const routes = [];
let current = null; // { cleanup }
let onRoute = () => {};

/** route('/e/:id', handler). handler(el, { params, query }) may return a cleanup function. */
export function route(pattern, handler) {
  const keys = [];
  const re = new RegExp(
    '^' + pattern.replace(/\/:([a-zA-Z]+)/g, (_, k) => (keys.push(k), '/([^/]+)')) + '/?$',
  );
  routes.push({ re, keys, handler, pattern });
}

export function parseHash(hash = location.hash) {
  const raw = hash.replace(/^#/, '') || '/';
  const [path, qs = ''] = raw.split('?');
  return { path: path || '/', query: Object.fromEntries(new URLSearchParams(qs)) };
}

/** Build "#/path?query" from a path and a query object (empty values dropped). */
export function href(path, query = {}) {
  const q = new URLSearchParams(Object.entries(query).filter(([, v]) => v !== '' && v != null));
  const s = q.toString();
  return `#${path}${s ? `?${s}` : ''}`;
}

export const go = (path, query) => (location.hash = href(path, query));

async function render(root) {
  const { path, query } = parseHash();
  current?.cleanup?.();
  current = null;
  for (const r of routes) {
    const m = path.match(r.re);
    if (!m) continue;
    const params = Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
    root.innerHTML = '';
    root.scrollTop = 0;
    window.scrollTo(0, 0);
    onRoute({ path, pattern: r.pattern, params, query });
    const token = {};
    current = token;
    const cleanup = await r.handler(root, { params, query });
    if (current === token) token.cleanup = cleanup;
    else cleanup?.();
    return;
  }
  location.hash = '#/';
}

export function startRouter(root, { onChange } = {}) {
  if (onChange) onRoute = onChange;
  addEventListener('hashchange', () => render(root));
  return render(root);
}
