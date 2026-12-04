// Download links (File entries): which site hosts the file, a short tip for that site, whether
// the link worked at the last hourly check, and for GitHub release files the file's name, size
// and download count from the hourly GitHub snapshot (no extra calls).
import { esc } from '../lib/dom.js';
import { favicon, hostOf, timeAgo } from '../lib/ui.js';
import { size, num, latestOf } from './repoPanel.js';

const ext = 'target="_blank" rel="noopener nofollow ugc"';

// host rules: match on the hostname (and path for GitHub)
const HOSTS = [
  {
    id: 'drive', name: 'Google Drive', test: (h, u) => h === 'drive.google.com' || (h === 'docs.google.com' && /\/(uc|file)\b/.test(u.pathname)),
    tip: () => 'Large files: Drive may say it can’t scan the file for viruses. That’s normal; choose “Download anyway”.',
  },
  {
    id: 'mega', name: 'Mega', test: (h) => /(^|\.)mega\.(nz|co\.nz|io)$/.test(h),
    tip: (u) => (u.hash.length > 1
      ? 'Mega links need the part after #, so copy the whole link.'
      : '⚠ This Mega link has no key (the part after #), so Mega may ask for one or refuse to open it.'),
    // Mega's pages are built in the browser, so the check only sees that Mega answered
    soft: 'The check sees that Mega answered, but can’t tell whether the file itself was removed.',
  },
  {
    id: 'mediafire', name: 'MediaFire', test: (h) => /(^|\.)mediafire\.com$/.test(h),
    tip: () => 'MediaFire shows ads and pop-ups: use the big blue “Download” button only.',
    // removed files redirect to an error page
    dead: (final) => /mediafire\.com\/error\.php/i.test(final || ''),
  },
  {
    id: 'dropbox', name: 'Dropbox', test: (h) => /(^|\.)dropbox(usercontent)?\.com$/.test(h),
    tip: (u) => (u.searchParams.get('dl') === '0' ? 'Tip: change “dl=0” at the end of the link to “dl=1” to download straight away.' : ''),
  },
  {
    id: 'onedrive', name: 'OneDrive', test: (h) => h === 'onedrive.live.com' || h === '1drv.ms' || /(^|\.)sharepoint\.com$/.test(h),
    tip: () => 'OneDrive opens a preview first: use “Download” at the top.',
  },
  {
    id: 'nexus', name: 'Nexus Mods', test: (h) => /(^|\.)nexusmods\.com$/.test(h),
    tip: () => 'Nexus Mods needs a free account to download; free downloads are speed-limited.',
  },
  {
    id: 'itch', name: 'itch.io', test: (h) => /(^|\.)itch\.io$/.test(h),
    tip: () => 'itch.io may suggest paying first. If it’s optional, “No thanks, just take me to the downloads” skips it.',
  },
  {
    id: 'github', name: 'GitHub', test: (h, u) => h === 'github.com' && /^\/[^/]+\/[^/]+\/releases(\/|$)/.test(u.pathname),
    tip: () => '',
  },
];

/** { id, name, tip, soft?, dead? } for a known download host, else null. */
export function downloadHost(url) {
  let u;
  try { u = new URL(url); } catch { return null; }
  const h = u.hostname.toLowerCase().replace(/^www\./, '');
  const host = HOSTS.find((x) => x.test(h, u));
  return host ? { ...host, tip: host.tip(u) } : null;
}

/**
 * Which GitHub release (and file) a release link points to:
 *   …/releases/download/<tag>/<file>, …/releases/latest/download/<file>,
 *   …/releases/tag/<tag>, …/releases/latest, …/releases
 */
export function parseReleaseLink(url) {
  const m = String(url).match(/^https?:\/\/(?:www\.)?github\.com\/[^/]+\/[^/]+\/releases(?:\/(latest|tag\/([^/?#]+)|download\/([^/?#]+))(?:\/([^?#]+))?)?\/?(?:[?#].*)?$/i);
  if (!m) return null;
  const dec = (s) => { try { return decodeURIComponent(s); } catch { return s; } };
  if (m[3]) return { tag: dec(m[3]), file: m[4] ? dec(m[4]) : '' };
  if (m[1]?.toLowerCase() === 'latest') return { latest: true, file: m[4] && /^download\//.test(m[4]) ? dec(m[4].slice(9)) : '' };
  if (m[2]) return { tag: dec(m[2]), file: '' };
  return { all: true, file: '' };
}

/** The download button: "⇣ Download from Mega" with the host's icon, or the generic label. */
export function downloadButton(e, label) {
  const host = downloadHost(e.url);
  const insecure = /^http:/i.test(e.url) ? '⚠ not secure · ' : '';
  const rel = host?.id === 'github' ? parseReleaseLink(e.url) : null;
  return `<a class="btn-gold btn-visit btn-dl" href="${esc(e.url)}" ${ext} title="${esc(e.url)}">
    <span>${host ? `<img class="btn-dl__ico" src="${esc(favicon(e.url))}" alt="" onerror="this.remove()">⇣ Download from ${esc(host.name)}` : `${label} ↗`}</span>
    <small>${insecure}${esc(rel?.file || hostOf(e.url))}</small></a>`;
}

/**
 * State of the link at the last check, from sites.json (s) or, for links the site reader skips
 * (GitHub), from link-status.json. Returns { state: 'ok'|'down'|'answered'|'', at, code }.
 */
export function linkState(e, s, status) {
  const host = downloadHost(e.url);
  const broken = status?.broken?.[e.id]?.link;
  if (s?.checked_at) {
    const dead = s.state === 'down' || host?.dead?.(s.final_url);
    return { state: dead ? 'down' : s.state === 'unknown' ? '' : s.state, at: s.checked_at, code: s.code };
  }
  const at = status?.checked?.[e.id];
  if (broken) return { state: 'down', at, code: +broken || null };
  return at ? { state: 'ok', at } : { state: '', at: null };
}

/** Status line, host tip and (later) GitHub file details, shown right under the button. */
export function downloadInfo(e, st) {
  const host = downloadHost(e.url);
  const when = st?.at ? ` · checked ${timeAgo(st.at)}` : '';
  // st undefined: results not loaded yet; null: never checked
  let line = st === undefined ? '' : '<span class="dlinfo__state muted">Not checked yet: links are checked about once a day.</span>';
  if (st?.state === 'ok') {
    line = host?.soft
      ? `<span class="dlinfo__state is-ok" title="${esc(host.soft)}">✓ ${esc(host.name)} answered${when}</span>`
      : `<span class="dlinfo__state is-ok">✓ Link working${when}</span>`;
  } else if (st?.state === 'down') {
    line = `<span class="dlinfo__state is-down">⚠ Link may be dead${st.code === 404 || st.code === 410 ? ' (not found)' : ''}${when}</span>`;
  } else if (st?.state === 'answered') {
    line = `<span class="dlinfo__state is-meh" title="The site replied with HTTP ${esc(String(st.code || ''))}, often bot protection. It usually still works in a browser.">● Couldn’t confirm: the site blocks checks${when}</span>`;
  }
  const tip = host?.tip ? `<p class="dlinfo__tip ${host.tip.startsWith('⚠') ? 'is-warn' : ''}">${esc(host.tip)}</p>` : '';
  return `${line}${tip}<div class="dlinfo__gh"></div>`;
}

/** File details for a GitHub release link, from the snapshot; '' when the release isn't in it. */
export function releaseFileInfo(url, snap) {
  const ref = parseReleaseLink(url);
  const rels = snap?.releases || [];
  if (!ref || !rels.length) return '';
  const rel = ref.latest || ref.all ? latestOf(rels) || rels[0] : rels.find((r) => r.tag === ref.tag);
  if (!rel) return '';
  const assets = rel.assets || [];
  const when = `released ${timeAgo(rel.published_at)}`;
  const tag = `<a href="${esc(rel.url)}" ${ext}>${esc(rel.tag)}</a>`;
  if (ref.file) {
    const a = assets.find((x) => x.name === ref.file);
    if (!a) return `<p class="dlinfo__file">${tag} · ${when}</p>`;
    return `<p class="dlinfo__file"><b>📦 ${esc(a.name)}</b><span>${size(a.size)} · ${num(a.downloads)} download${a.downloads === 1 ? '' : 's'} · ${tag} · ${when}</span></p>`;
  }
  const total = assets.reduce((n, a) => n + (a.downloads || 0), 0);
  const latestNote = ref.all ? ' (latest)' : '';
  return `<p class="dlinfo__file"><b>📦 ${tag}${latestNote}</b><span>${assets.length} file${assets.length === 1 ? '' : 's'}${assets.length ? ` · ${num(total)} download${total === 1 ? '' : 's'} in all` : ''} · ${when}</span></p>`;
}
