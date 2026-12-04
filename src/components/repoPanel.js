// Repository layout for GitHub entries: repo header and stats, latest-release card for the
// side column, and the latest releases with notes and downloads. Data: githubSnapshot().
import { esc } from '../lib/dom.js';
import { markdown } from '../lib/markdown.js';
import { fmtDate, timeAgo } from '../lib/ui.js';

export const num = (n) => (n == null ? '–' : n >= 10000 ? `${(n / 1000).toFixed(n >= 100000 ? 0 : 1)}k` : n.toLocaleString());
export const size = (b) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : b >= 1024 ? `${Math.round(b / 1024)} KB` : `${b} B`);
const safeUrl = (u) => (/^https?:\/\//i.test(u || '') ? u : '');
const ext = 'target="_blank" rel="noopener nofollow ugc"';

/** GitHub's "Latest" release: the newest one that isn't a pre-release. */
export const latestOf = (rels) => rels.find((r) => !r.prerelease) || null;

export function repoHeader(s) {
  const r = s.repo;
  const home = safeUrl(r.homepage);
  return `<div class="repo">
    <div class="repo__top">
      ${r.owner_avatar ? `<img class="repo__avatar" src="${esc(r.owner_avatar)}&s=64" alt="" loading="lazy">` : ''}
      <a class="repo__name" href="${esc(r.html_url)}" ${ext}>${esc(r.full_name.replace('/', ' / '))}</a>
      ${r.archived ? '<span class="flag flag--hidden" title="Read-only on GitHub">Archived</span>' : ''}
      ${r.fork ? '<span class="flag">Fork</span>' : ''}
    </div>
    ${r.description ? `<p class="repo__desc">${esc(r.description)}</p>` : ''}
    ${home ? `<a class="repo__home" href="${esc(home)}" ${ext}>🔗 ${esc(home.replace(/^https?:\/\//, '').replace(/\/$/, ''))}</a>` : ''}
    ${r.topics?.length ? `<div class="repo__topics">${r.topics.slice(0, 12).map((t) => `<span class="repo__topic">${esc(t)}</span>`).join('')}</div>` : ''}
    <ul class="repo__stats">
      <li title="Stars"><b>★ ${num(r.stars)}</b> stars</li>
      <li title="Forks"><b>⑂ ${num(r.forks)}</b> forks</li>
      ${r.watchers != null ? `<li title="Watching"><b>👁 ${num(r.watchers)}</b> watching</li>` : ''}
      <li><a href="${esc(r.html_url)}/issues" ${ext}><b>◎ ${num(r.open_issues)}</b> open issues</a></li>
      ${r.language ? `<li><span class="repo__lang"></span>${esc(r.language)}</li>` : ''}
      ${r.license ? `<li>⚖ ${esc(r.license)}</li>` : ''}
      ${r.default_branch ? `<li>⎇ ${esc(r.default_branch)}</li>` : ''}
      ${r.pushed_at ? `<li title="${esc(fmtDate(r.pushed_at))}">updated ${timeAgo(r.pushed_at)}</li>` : ''}
    </ul>
  </div>`;
}

/** Side-column card for the latest release, or '' if there are no releases. */
export function latestReleaseCard(s) {
  const rels = s.releases || [];
  const rel = latestOf(rels) || rels[0];
  if (!rel) return '';
  const one = rel.assets?.length === 1 ? rel.assets[0] : null;
  return `<section class="panel relcard">
    <h2 class="side__title">${latestOf(rels) ? 'Latest release' : 'Newest pre-release'}</h2>
    <a class="relcard__tag" href="${esc(rel.url)}" ${ext}>${esc(rel.tag)}</a>
    ${rel.name && rel.name !== rel.tag ? `<span class="relcard__name">${esc(rel.name)}</span>` : ''}
    <time class="muted" title="${esc(rel.published_at)}">${fmtDate(rel.published_at)} · ${timeAgo(rel.published_at)}</time>
    ${one
      ? `<a class="btn-gold relcard__btn" href="${esc(one.url)}" ${ext}>⇣ Download <small>${esc(one.name)} · ${size(one.size)}</small></a>`
      : `<a class="btn btn--ghost relcard__btn" href="${esc(rel.url)}" ${ext}>${rel.assets?.length ? `View ${rel.assets.length} files` : 'View release'} ↗</a>`}
  </section>`;
}

// Download files: the first few, the rest folded away (some projects ship 20+ builds per release).
const SHOWN_ASSETS = 6;
const assetRow = (a) => `<li><a href="${esc(a.url)}" ${ext}>⇣ ${esc(a.name)}</a>
  <span class="muted">${size(a.size)} · ${num(a.downloads)} download${a.downloads === 1 ? '' : 's'}</span></li>`;
function assetList(assets) {
  if (!assets.length) return '';
  const rest = assets.slice(SHOWN_ASSETS);
  return `<ul class="rel__assets">${assets.slice(0, SHOWN_ASSETS).map(assetRow).join('')}</ul>${
    rest.length ? `<details class="rel__more"><summary class="link">Show ${rest.length} more file${rest.length === 1 ? '' : 's'}</summary>
      <ul class="rel__assets">${rest.map(assetRow).join('')}</ul></details>` : ''}`;
}

/** The latest releases with notes and files. */
export function releasesSection(s) {
  const rels = s.releases || [];
  const latest = latestOf(rels);
  const all = `${s.repo.html_url}/releases`;
  return `<section class="releases">
    <div class="sec-head"><h2 class="sec-title">Releases</h2><a class="link" href="${esc(all)}" ${ext}>All releases on GitHub →</a></div>
    ${rels.length
      ? `<ol class="releases__list">${rels.map((r, i) => `
        <li class="rel">
          <details ${i === 0 ? 'open' : ''}>
            <summary>
              <span class="rel__tag">${esc(r.tag)}</span>
              ${r.name && r.name !== r.tag ? `<span class="rel__name">${esc(r.name)}</span>` : ''}
              ${r === latest ? '<span class="flag flag--updated">Latest</span>' : ''}
              ${r.prerelease ? '<span class="flag flag--broken">Pre-release</span>' : ''}
              <time class="muted rel__time" title="${esc(fmtDate(r.published_at))}">${timeAgo(r.published_at)}</time>
            </summary>
            <div class="rel__body">
              ${r.body?.trim() ? `<div class="md rel__notes">${markdown(r.body)}</div>` : '<p class="muted">No release notes.</p>'}
              ${assetList(r.assets || [])}
              <a class="link rel__link" href="${esc(r.url)}" ${ext}>View on GitHub ↗</a>
            </div>
          </details>
        </li>`).join('')}</ol>`
      : `<p class="muted">${s.releases ? 'This repository has no releases yet.' : 'Releases could not be loaded right now.'}</p>`}
    <p class="muted releases__src">From GitHub${s.fetched_at ? `, updated ${timeAgo(s.fetched_at)}` : ''}.</p>
  </section>`;
}
