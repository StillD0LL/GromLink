// GitHub info + latest releases for repository entries, fetched by the hourly deploy job so
// visitors never use up GitHub's limit (60 API calls per hour per visitor without a token).
//
// Writes, under dist/gh/:
//   <owner>__<repo>.json  { fetched_at, repo: {…}, releases: [ up to 5 ] }   (the entry page reads this)
//   index.json            { "<owner/repo>": { fetched_at, etag_repo, etag_rel, stars, latest, missing? } }
//
// Gentle on GitHub: each repo is refreshed at most every 2 hours, at most 150 per run (20 without a
// token), with conditional requests (If-None-Match; a "304 Not Modified" doesn't count against the
// limit), and the run stops early when the remaining allowance gets low. Everything not refreshed
// is carried over from the live site.
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const REFRESH_MS = 2 * 3600e3;
const RELEASES = 5;
const NOTES_MAX = 6000;
const GH = 'https://api.github.com';

/** { owner, repo } for a github.com repository link, else null. Same rule as parseGithub() in src/lib/api.js. */
export function parseGithub(url) {
  const m = String(url || '').match(/^https?:\/\/(?:www\.)?github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:[/?#].*)?$/i);
  return m ? { owner: m[1], repo: m[2] } : null;
}
export const ghKey = (g) => `${g.owner}/${g.repo}`.toLowerCase();
export const ghFile = (key) => key.replace('/', '__') + '.json';

const pickRepo = (j) => ({
  full_name: j.full_name,
  html_url: j.html_url,
  description: j.description || '',
  homepage: j.homepage || '',
  topics: j.topics || [],
  stars: j.stargazers_count,
  forks: j.forks_count,
  watchers: j.subscribers_count ?? j.watchers_count,
  open_issues: j.open_issues_count,
  language: j.language || '',
  license: j.license?.spdx_id && j.license.spdx_id !== 'NOASSERTION' ? j.license.spdx_id : j.license?.name || '',
  default_branch: j.default_branch,
  archived: !!j.archived,
  fork: !!j.fork,
  pushed_at: j.pushed_at,
  owner_avatar: j.owner?.avatar_url || '',
});
const pickReleases = (list) =>
  (Array.isArray(list) ? list : [])
    .filter((r) => !r.draft)
    .slice(0, RELEASES)
    .map((r) => ({
      tag: r.tag_name,
      name: r.name || '',
      url: r.html_url,
      published_at: r.published_at || r.created_at,
      prerelease: !!r.prerelease,
      body: (r.body || '').length > NOTES_MAX ? r.body.slice(0, NOTES_MAX) + '\n\n…' : r.body || '',
      assets: (r.assets || []).slice(0, 30).map((a) => ({ name: a.name, size: a.size, downloads: a.download_count, url: a.browser_download_url })),
    }));

export async function githubSnapshot({ entries, dist, site }) {
  const token = process.env.GITHUB_TOKEN || '';
  const maxRefresh = token ? 150 : 20;
  const repos = new Map(); // key → { owner, repo }
  for (const e of entries) {
    const g = parseGithub(e.url);
    if (g) repos.set(ghKey(g), g);
  }
  const dir = join(dist, 'gh');
  await mkdir(dir, { recursive: true });

  // what the live site has now
  let prev = {};
  try {
    const r = await fetch(`${site}gh/index.json`, { cache: 'no-store' });
    if (r.ok) prev = await r.json();
  } catch {}
  const prevFile = async (key) => {
    try {
      const r = await fetch(`${site}gh/${ghFile(key)}`, { cache: 'no-store' });
      return r.ok ? await r.json() : null;
    } catch {
      return null;
    }
  };

  const index = {};
  let remaining = Infinity;
  let calls = 0;
  let notModified = 0;
  const get = async (path, etag) => {
    const r = await fetch(GH + path, {
      headers: {
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'AbyssArchive-snapshot',
        ...(token && { Authorization: `Bearer ${token}` }),
        ...(etag && { 'If-None-Match': etag }),
      },
    });
    calls++;
    const left = r.headers.get('x-ratelimit-remaining');
    if (left != null) remaining = Math.min(remaining, +left);
    if (r.status === 304) notModified++;
    return r;
  };

  const now = Date.now();
  const keys = [...repos.keys()].sort((a, b) => Date.parse(prev[a]?.fetched_at || 0) - Date.parse(prev[b]?.fetched_at || 0));
  let refreshed = 0;
  for (const key of keys) {
    const { owner, repo } = repos.get(key);
    const p = prev[key];
    const fresh = p && now - Date.parse(p.fetched_at) < REFRESH_MS;
    const old = p ? await prevFile(key) : null;
    const canRefresh = refreshed < maxRefresh && remaining > 50;
    if ((fresh || !canRefresh) && (old || p?.missing)) {
      // keep what the live site has
      index[key] = p;
      if (old) await writeFile(join(dir, ghFile(key)), JSON.stringify(old));
      continue;
    }
    if (!canRefresh) continue; // nothing to carry over and no allowance left: the page falls back
    refreshed++;
    try {
      // only use ETags when we still have the data they refer to
      const rr = await get(`/repos/${owner}/${repo}`, old && p?.etag_repo);
      if (rr.status === 404 || rr.status === 451) {
        index[key] = { fetched_at: new Date().toISOString(), missing: true };
        continue;
      }
      if (rr.status !== 200 && rr.status !== 304) throw new Error(`repo ${rr.status}`);
      const repoData = rr.status === 304 ? old.repo : pickRepo(await rr.json());
      const rl = await get(`/repos/${owner}/${repo}/releases?per_page=${RELEASES + 3}`, old && p?.etag_rel);
      if (rl.status !== 200 && rl.status !== 304) throw new Error(`releases ${rl.status}`);
      const releases = rl.status === 304 ? old.releases : pickReleases(await rl.json());
      const snap = { fetched_at: new Date().toISOString(), repo: repoData, releases };
      await writeFile(join(dir, ghFile(key)), JSON.stringify(snap));
      const latest = releases.find((r) => !r.prerelease) || releases[0];
      index[key] = {
        fetched_at: snap.fetched_at,
        etag_repo: rr.headers.get('etag') || p?.etag_repo || '',
        etag_rel: rl.headers.get('etag') || p?.etag_rel || '',
        stars: repoData.stars,
        latest: latest ? { tag: latest.tag, published_at: latest.published_at } : null,
      };
    } catch (err) {
      console.log(`github: ${key} failed (${err.message}); keeping earlier data`);
      if (old) {
        index[key] = p;
        await writeFile(join(dir, ghFile(key)), JSON.stringify(old));
      }
    }
  }
  await writeFile(join(dir, 'index.json'), JSON.stringify(index));
  console.log(`github: ${repos.size} repos, ${refreshed} refreshed, ${calls} API calls (${notModified} not modified), ${remaining === Infinity ? '?' : remaining} left this hour${token ? '' : ' (no token)'}`);
}
