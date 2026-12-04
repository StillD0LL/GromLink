// Website entries: a Discord-style preview card from the site's own preview tags, and a status
// strip (online, HTTPS, where the link ends up). Data: siteInfo() from the hourly job.
import { esc } from '../lib/dom.js';
import { parseGithub } from '../lib/api.js';
import { webp } from '../lib/images.js';
import { hostOf, favicon, timeAgo } from '../lib/ui.js';

/** Entries whose link is a site (not GitHub repos, which have their own panel, nor image sources). */
// (not feeds either: their link is an RSS/Atom file, read by the hourly feed reader)
export const isSiteEntry = (e) => Boolean(e?.url) && e.category !== 'image' && e.category !== 'feed' && !parseGithub(e.url);

const COLOR = /^(#[0-9a-f]{3,8}|rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*(,\s*[\d.]+\s*)?\))$/i;
// The site's theme colour, unless it's invalid or would vanish against the dark page (near-black)
// or glare (near-white): those use the default tint.
function safeColor(c) {
  if (!COLOR.test(c || '')) return '';
  let r, g, b;
  if (c[0] === '#') {
    let h = c.slice(1);
    if (h.length <= 4) h = [...h].map((x) => x + x).join('');
    [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  } else {
    [r, g, b] = c.match(/\d{1,3}/g).map(Number);
  }
  const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  return lum < 0.12 || lum > 0.9 ? '' : c;
}
const ext = 'target="_blank" rel="noopener nofollow ugc"';

// "example.com/path" for showing where a link ends up
const short = (u) => {
  try {
    const x = new URL(u);
    const path = (x.pathname + x.search).replace(/\/$/, '');
    return x.hostname.replace(/^www\./, '') + (path.length > 40 ? path.slice(0, 39) + '…' : path);
  } catch {
    return u;
  }
};
// Same place, ignoring http/https, www. and a trailing slash
const same = (a, b) => {
  const n = (u) => String(u || '').replace(/^https?:\/\/(www\.)?/i, '').replace(/\/+$/, '').toLowerCase();
  return n(a) === n(b);
};

/** Preview card, or '' when the site has no preview tags. */
export function siteCard(e, s) {
  const m = s?.meta;
  if (!m || !(m.title || m.description || m.image)) return '';
  const theme = safeColor(m.theme);
  const href = s.final_url || e.url;
  return `<a class="sitecard" href="${esc(href)}" ${ext} ${theme ? `style="--site:${esc(theme)}"` : ''}>
    <div class="sitecard__text">
      <span class="sitecard__site">
        <img src="${esc(m.icon || favicon(e.url))}" data-fallback="${esc(favicon(e.url))}" alt="" referrerpolicy="no-referrer" loading="lazy"
          onerror="if(this.dataset.fallback&&this.src!==this.dataset.fallback){this.src=this.dataset.fallback}else{this.remove()}">
        ${esc(m.site_name || hostOf(href))}
      </span>
      ${m.title ? `<b class="sitecard__title">${esc(m.title)}</b>` : ''}
      ${m.description ? `<span class="sitecard__desc">${esc(m.description)}</span>` : ''}
    </div>
    ${m.image ? `<div class="sitecard__img"><img src="${esc(webp(m.image, 900))}" data-src="${esc(m.image)}" alt="" referrerpolicy="no-referrer" loading="lazy" decoding="async"></div>` : ''}
  </a>`;
}

/** Status strip: state, domain, HTTPS, redirect target. Works (minus the state) before the first check. */
export function siteStrip(e, s, { state = true } = {}) {
  const https = /^https:/i.test(e.url);
  const parts = [];
  if (state && s?.checked_at) {
    const when = `<span class="muted">· checked ${timeAgo(s.checked_at)}</span>`;
    if (s.state === 'ok') parts.push(`<span class="sitestrip__state is-ok">● Online</span> ${when}`);
    else if (s.state === 'down') parts.push(`<span class="sitestrip__state is-down">⚠ ${s.code === 404 || s.code === 410 ? 'Page not found' : 'Couldn’t reach the site'}</span> ${when}`);
    else if (s.state === 'answered') parts.push(`<span class="sitestrip__state is-meh" title="The site replied, but not with the page itself. Often this is bot protection, and it works in a browser.">● Site answered (HTTP ${esc(String(s.code))})</span> ${when}`);
  }
  parts.push(`<a class="sitestrip__host" href="${esc(e.url)}" ${ext} title="${esc(e.url)}">${https ? '<span title="Secure connection (HTTPS)">🔒</span>' : ''}<img src="${esc(favicon(e.url))}" alt="" onerror="this.remove()">${esc(short(e.url))}</a>`);
  if (!https) parts.push('<span class="sitestrip__warn" title="The connection to this site is not encrypted. Don’t enter passwords or personal details there.">⚠ Not HTTPS</span>');
  if (s?.final_url && !same(s.final_url, e.url)) {
    parts.push(`<span class="sitestrip__redirect" title="${esc(s.final_url)}">→ ends up at <a href="${esc(s.final_url)}" ${ext}>${esc(short(s.final_url))}</a></span>`);
  }
  return `<div class="sitestrip">${parts.join('')}</div>`;
}
