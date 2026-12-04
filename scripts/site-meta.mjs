// Visits an entry's link once (GET), and reads the page's preview tags, the same tags Discord
// uses for its embeds: title, description, image, site name, theme colour and the sharpest icon.
// Used by scripts/prerender.mjs for sites.json (preview cards, status strip, card images).

// Reading stops at </head>; some sites (YouTube) put their tags ~0.9 MB in, after big inline scripts.
const MAX_BYTES = 1.5 * 1024 * 1024;
const TIMEOUT_MS = 12000;
// Only clear-cut failures mean "down": the site is gone (DNS / refused / bad certificate) or the
// page is gone (404 / 410). Bot blocks (401/403/429) and server errors are "answered".
const DEAD_CODES = new Set(['ENOTFOUND', 'ECONNREFUSED', 'EAI_AGAIN', 'CERT_HAS_EXPIRED', 'ERR_TLS_CERT_ALTNAME_INVALID', 'DEPTH_ZERO_SELF_SIGNED_CERT', 'UNABLE_TO_VERIFY_LEAF_SIGNATURE']);

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'", hellip: '…', mdash: '—', ndash: '–', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“' };
const decode = (s = '') =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z0-9]+);/gi, (m, k) => {
    if (k[0] === '#') {
      const n = k[1].toLowerCase() === 'x' ? parseInt(k.slice(2), 16) : +k.slice(1);
      return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m;
    }
    return ENTITIES[k.toLowerCase()] ?? m;
  });
const clean = (s, n) => {
  const t = decode(String(s || '')).replace(/\s+/g, ' ').trim();
  return t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t;
};
const absUrl = (u, base) => {
  if (!String(u || '').trim()) return '';
  try {
    const x = new URL(decode(u).trim(), base);
    return /^https?:$/.test(x.protocol) && x.href.length <= 1000 ? x.href : '';
  } catch {
    return '';
  }
};
const COLOR = /^(#[0-9a-f]{3,8}|rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*(,\s*[\d.]+\s*)?\))$/i;

// attributes of one tag: name="value", name='value' or name=value
function attrs(tag) {
  const out = {};
  for (const m of tag.matchAll(/([a-zA-Z:-]+)\s*=\s*("([^"]*)"|'([^']*)'|([^\s"'>]+))/g)) out[m[1].toLowerCase()] = m[3] ?? m[4] ?? m[5] ?? '';
  return out;
}

/** Preview tags from the <head> HTML of a page at baseUrl. */
export function parseHead(html, baseUrl) {
  const head = html.split(/<\/head>/i)[0];
  const meta = {};
  for (const m of head.matchAll(/<meta\b[^>]*>/gi)) {
    const a = attrs(m[0]);
    const key = (a.property || a.name || a.itemprop || '').toLowerCase();
    if (key && a.content != null && !(key in meta)) meta[key] = a.content;
  }
  const icons = [];
  for (const m of head.matchAll(/<link\b[^>]*>/gi)) {
    const a = attrs(m[0]);
    const rel = (a.rel || '').toLowerCase();
    if (!a.href || !/(^|\s)(icon|apple-touch-icon|apple-touch-icon-precomposed)(\s|$)/.test(rel)) continue;
    const size = Math.max(0, ...String(a.sizes || '').split(/\s+/).map((s) => parseInt(s, 10) || 0));
    // apple-touch icons are 180px when no size is given; plain icons usually 16-32px; svg scales
    const score = size || (rel.includes('apple') ? 180 : /\.svg(\?|$)/i.test(a.href) ? 150 : 32);
    icons.push({ href: absUrl(a.href, baseUrl), score });
  }
  icons.sort((x, y) => y.score - x.score);
  const titleTag = head.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1];
  const theme = clean(meta['theme-color'], 40);
  return {
    title: clean(meta['og:title'] || meta['twitter:title'] || titleTag, 150),
    description: clean(meta['og:description'] || meta['twitter:description'] || meta.description, 300),
    image: absUrl(meta['og:image'] || meta['og:image:url'] || meta['og:image:secure_url'] || meta['twitter:image'] || meta['twitter:image:src'] || '', baseUrl),
    site_name: clean(meta['og:site_name'] || meta['application-name'], 80),
    theme: COLOR.test(theme) ? theme : '',
    icon: icons.find((i) => i.href)?.href || '',
  };
}

/**
 * Visit a link. Returns { state, code?, final_url, https, dead?, meta? }:
 *   state 'ok' (2xx), 'answered' (any other reply), 'down' (DNS / refused / bad certificate, or 404 / 410)
 *   dead: '404' | '410' | 'notfound' … for the "Link may be broken" flag (same rules as before)
 */
export async function visitSite(url, ua) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), TIMEOUT_MS);
  try {
    const r = await fetch(url, {
      redirect: 'follow',
      signal: ac.signal,
      headers: { 'User-Agent': ua, Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5', 'Accept-Language': 'en' },
    });
    const final_url = r.url || url;
    const out = { final_url, https: final_url.startsWith('https:'), code: r.status };
    out.state = r.ok ? 'ok' : r.status === 404 || r.status === 410 ? 'down' : 'answered';
    if (r.status === 404 || r.status === 410) out.dead = String(r.status);
    // read the start of the page (until </head>) for its preview tags
    if (/html/i.test(r.headers.get('content-type') || '') && r.body) {
      const reader = r.body.getReader();
      const dec = new TextDecoder();
      let html = '';
      let bytes = 0;
      while (bytes < MAX_BYTES) {
        const { value, done } = await reader.read();
        if (done) break;
        bytes += value.length;
        html += dec.decode(value, { stream: true });
        if (/<\/head>/i.test(html)) break;
      }
      reader.cancel().catch(() => {});
      if (r.ok) out.meta = parseHead(html, final_url);
    } else {
      r.body?.cancel().catch(() => {});
    }
    return out;
  } catch (e) {
    const code = e.cause?.code || e.code || '';
    if (DEAD_CODES.has(code)) return { state: 'down', dead: code.toLowerCase().replace(/^e/, ''), final_url: url, https: url.startsWith('https:') };
    // timeouts and other hiccups: unknown, not "down"
    return { state: 'unknown', final_url: url, https: url.startsWith('https:') };
  } finally {
    clearTimeout(timer);
  }
}
