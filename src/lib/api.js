// All database calls live here so pages stay about rendering.
import { sb } from './supabase.js';
import { auth } from './auth.js';
import { BASE } from './dom.js';

export const CATEGORIES = [
  { id: 'link', label: 'Website', icon: '🔗', hint: 'A useful website or page' },
  { id: 'file', label: 'File', icon: '📦', hint: 'A download hosted elsewhere (Drive, Mega, Nexus…)' },
  { id: 'repo', label: 'Repository', icon: '⌥', hint: 'A GitHub / GitLab repository' },
  { id: 'doc', label: 'Document', icon: '📄', hint: 'A document, PDF, notes or reference sheet' },
  { id: 'guide', label: 'Guide', icon: '📜', hint: 'A tutorial, walkthrough or write-up' },
  { id: 'tool', label: 'Tool', icon: '🛠', hint: 'An app, calculator, planner or utility' },
  { id: 'image', label: 'Images', icon: '🖼', hint: 'Screenshots, art or a gallery from image links' },
  { id: 'poll', label: 'Poll', icon: '🗳', hint: 'Ask the community a question and let people vote' },
  { id: 'feed', label: 'Feed', icon: '📡', hint: 'An RSS or Atom feed: its newest posts, updated every hour' },
  { id: 'other', label: 'Other', icon: '✦', hint: 'Anything else worth sharing' },
];
export const catById = (id) => CATEGORIES.find((c) => c.id === id) || CATEGORIES.at(-1);

/** Title to display; image entries may have none. */
export const entryTitle = (e) => e.title || ((e.images?.length || 0) > 1 ? 'Untitled gallery' : 'Untitled image');

// Two FKs link entries and profiles (author_id, profiles.pinned_entry), so name the one we embed.
const AUTHOR = 'author:profiles!entries_author_id_fkey(id, handle, display_name, avatar_url, accent)';
const ENTRY = `*, ${AUTHOR}`;
export const PAGE_SIZE = 18;

function check({ data, error, count }) {
  if (error) throw error;
  return count != null ? { data, count } : data;
}

// ---------- entries ----------

/** Search words: lowercase, "#tag" counts as "tag", punctuation that would break the filter is dropped. */
export function searchWords(q) {
  return [...new Set(
    String(q || '')
      .toLowerCase()
      .split(/\s+/)
      .map((w) => w.replace(/^#+/, '').replace(/[^\p{L}\p{N}._\-'@+&/:]/gu, ''))
      .filter(Boolean),
  )].slice(0, 8);
}
// ilike pattern that matches the word anywhere. searchWords() has already removed % \ and ",
// so the only wildcard a word can carry is _ (any one character), which only loosens a match.
const anywhere = (w) => `%${w}%`;

export const SORTS = [
  { id: 'new', label: 'Newest' },
  { id: 'popular', label: 'Most liked' },
  { id: 'discussed', label: 'Most discussed' },
  { id: 'updated', label: 'Recently updated' },
];

// True once we learn the database hasn't been upgraded yet (schema.sql not re-run):
// lists then fall back to the columns every version has.
let legacy = false;
const isMissingColumn = (err) => err && (err.code === '42703' || /column .* does not exist|search_text|sort_at/i.test(err.message || ''));

/**
 * List entries. opts: { cat, tag, q, sort, author, authors, featured, since, page, size }
 * sort: 'new' (newest, or most recently marked as updated), 'popular', 'discussed', 'updated'.
 * authors: only entries by these profile ids (the Following feed). featured: admin picks only.
 * Search matches parts of words, in the title, tags, description, link, type and author.
 * Entries containing every word come first; if there are none, entries containing any word
 * are returned instead, with loose: true.
 */
export async function listEntries({ cat, tag, q, sort = 'new', author, authors, featured, since, page = 0, size = PAGE_SIZE } = {}) {
  if (authors && !authors.length) return { data: [], count: 0 };
  const words = searchWords(q);
  const run = (mode) => {
    let query = sb.from('entries').select(ENTRY, { count: 'exact' });
    if (cat) query = cat.includes(',') ? query.in('category', cat.split(',')) : query.eq('category', cat);
    if (tag) query = query.contains('tags', [tag.toLowerCase()]);
    if (author) query = query.eq('author_id', author);
    if (authors) query = query.in('author_id', authors);
    if (since) query = query.gte('created_at', since);
    if (featured && !legacy) query = query.not('featured_at', 'is', null).order('featured_at', { ascending: false });
    if (mode === 'all') words.forEach((w) => (query = query.ilike('search_text', anywhere(w))));
    if (mode === 'any') query = query.or(words.map((w) => `search_text.ilike."${anywhere(w)}"`).join(','));
    if (mode === 'legacy-search') query = query.textSearch('search', q, { type: 'websearch', config: 'simple' });
    if (sort === 'popular') query = query.order('like_count', { ascending: false });
    if (sort === 'discussed') query = query.order('comment_count', { ascending: false });
    if (sort === 'updated') query = query.order('updated_at', { ascending: false });
    query = query.order(legacy ? 'created_at' : 'sort_at', { ascending: false });
    return query.range(page * size, page * size + size - 1);
  };
  if (featured && legacy) return { data: [], count: 0 };
  const searchMode = () => (!words.length ? 'none' : legacy ? 'legacy-search' : 'all');
  let first = await run(searchMode());
  if (!legacy && isMissingColumn(first.error)) {
    legacy = true;
    if (featured) return { data: [], count: 0 };
    first = await run(searchMode());
  }
  const res = check(first);
  if (!legacy && words.length > 1 && res.count === 0) return { ...check(await run('any')), loose: true };
  return res;
}

/** Was this entry marked as updated after it was first shared? */
export const wasUpdated = (e) => Boolean(e.bumped_at);

/** Mark a document/guide/file as updated, with an optional note for its version notes. */
export async function markUpdated(entryId, note = '') {
  check(await sb.rpc('mark_entry_updated', { entry: entryId, note }));
}

// ---------- admin ----------

export const isAdmin = () => Boolean(auth.profile?.is_admin);

export async function setEntryHidden(id, hidden) {
  check(await sb.from('entries').update({ hidden }).eq('id', id));
}

export async function setEntryFeatured(id, on) {
  check(await sb.from('entries').update({ featured_at: on ? new Date().toISOString() : null }).eq('id', id));
}

export async function setCommentHidden(id, hidden) {
  check(await sb.from('comments').update({ hidden }).eq('id', id));
}

/** Up to 6 other entries linking to the same domain (www. ignored), newest first. */
export async function sameSiteEntries(url, excludeId) {
  let host;
  try { host = new URL(url).hostname.toLowerCase().replace(/^www\./, ''); } catch { return []; }
  if (!/^[a-z0-9.-]+$/.test(host)) return [];
  const { data, error } = await sb.from('entries').select(ENTRY)
    .or(`url.ilike.*://${host}*,url.ilike.*://www.${host}*`)
    .neq('id', excludeId)
    .order('created_at', { ascending: false })
    .limit(12);
  if (error) throw error;
  // the filter also matches e.g. "example.com.evil.net": keep exact host matches only
  const hostOf = (u) => { try { return new URL(u).hostname.toLowerCase().replace(/^www\./, ''); } catch { return ''; } };
  return data.filter((e) => hostOf(e.url) === host).slice(0, 6);
}

export async function getEntry(id) {
  return check(await sb.from('entries').select(ENTRY).eq('id', id).maybeSingle());
}

export async function saveEntry(fields, id) {
  const row = {
    title: fields.title.trim(),
    url: fields.url.trim(),
    description: fields.description.trim(),
    category: fields.category,
    tags: fields.tags,
    images: fields.images || [],
  };
  // poll fields only for polls, so other types still save before the database has them
  if (fields.category === 'poll') {
    Object.assign(row, { poll_options: fields.poll_options, poll_multi: !!fields.poll_multi, poll_closes_at: fields.poll_closes_at || null });
  } else if (fields.wasPoll) {
    Object.assign(row, { poll_options: [], poll_multi: false, poll_closes_at: null });
  }
  // captions and the spoiler flag only when used (or being cleared), so entries still save
  // before the database has these columns
  const caps = (fields.captions || []).slice(0, row.images.length).map((c) => (c || '').replace(/\s+/g, ' ').trim().slice(0, 200));
  if (caps.some(Boolean) || fields.hadCaptions) row.image_captions = caps.some(Boolean) ? caps : [];
  if (fields.spoiler || fields.wasSpoiler) row.spoiler = !!fields.spoiler;
  // A feed's address is private: it goes to feed_sources (readable only by the author and
  // admins), never to the public entries table.
  const feedUrl = fields.category === 'feed' ? row.url : '';
  if (fields.category === 'feed') row.url = '';
  const saved = id
    ? check(await sb.from('entries').update(row).eq('id', id).select('id').single())
    : check(await sb.from('entries').insert({ ...row, author_id: auth.user.id }).select('id').single());
  if (feedUrl) {
    const { error } = await sb.from('feed_sources').upsert({ entry_id: saved.id, url: feedUrl, updated_at: new Date().toISOString() });
    if (error) {
      if (!id) await sb.from('entries').delete().eq('id', saved.id); // don't leave a feed without its address
      throw error;
    }
  }
  return saved;
}

/** A feed entry's private address: only its author and admins can read it ('' otherwise). */
export async function getFeedSource(entryId) {
  const { data } = await sb.from('feed_sources').select('url').eq('entry_id', entryId).maybeSingle();
  return data?.url || '';
}

// ---------- polls ----------

/** Has the poll closed? */
export const pollClosed = (e) => Boolean(e.poll_closes_at && new Date(e.poll_closes_at) <= new Date());

/** The current user's answers (numbers starting at 1) in this poll, or null if they haven't voted. */
export async function myPollVote(entryId) {
  if (!auth.user) return null;
  const row = check(await sb.from('poll_votes').select('choices').eq('entry_id', entryId).eq('user_id', auth.user.id).maybeSingle());
  return row?.choices || null;
}

/** Vote, or change an earlier vote (change=true). */
export async function castVote(entryId, choices, change = false) {
  if (change) check(await sb.from('poll_votes').update({ choices }).eq('entry_id', entryId).eq('user_id', auth.user.id));
  else check(await sb.from('poll_votes').insert({ entry_id: entryId, user_id: auth.user.id, choices }));
}

/** Take a vote back. */
export async function retractVote(entryId) {
  check(await sb.from('poll_votes').delete().eq('entry_id', entryId).eq('user_id', auth.user.id));
}

export async function deleteEntry(id) {
  check(await sb.from('entries').delete().eq('id', id));
}

export async function popularTags(max = 30) {
  return check(await sb.rpc('popular_tags', { max_tags: max }));
}

// ---------- likes & bookmarks ----------

/** Which of these entry ids has the current user liked / bookmarked? Returns { liked:Set, saved:Set } */
export async function myMarks(ids) {
  const out = { liked: new Set(), saved: new Set() };
  if (!auth.user || !ids.length) return out;
  const [l, b] = await Promise.all([
    sb.from('likes').select('entry_id').eq('user_id', auth.user.id).in('entry_id', ids),
    sb.from('bookmarks').select('entry_id').eq('user_id', auth.user.id).in('entry_id', ids),
  ]);
  check(l).forEach((r) => out.liked.add(r.entry_id));
  check(b).forEach((r) => out.saved.add(r.entry_id));
  return out;
}

export async function setLike(entryId, on) {
  const t = sb.from('likes');
  check(on ? await t.insert({ user_id: auth.user.id, entry_id: entryId }) : await t.delete().match({ user_id: auth.user.id, entry_id: entryId }));
}

export async function setBookmark(entryId, on) {
  const t = sb.from('bookmarks');
  check(on ? await t.insert({ user_id: auth.user.id, entry_id: entryId }) : await t.delete().match({ user_id: auth.user.id, entry_id: entryId }));
}

/** Entries a user liked (table 'likes') or bookmarked (table 'bookmarks', own only). */
export async function listMarked(table, userId, page = 0, size = PAGE_SIZE) {
  const res = await sb
    .from(table)
    .select(`created_at, entry:entries(${ENTRY})`, { count: 'exact' })
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .range(page * size, page * size + size - 1);
  const { data, count } = check(res);
  return { data: data.map((r) => r.entry).filter(Boolean), count };
}

// ---------- comments ----------

const COMMENT_AUTHOR = 'author:profiles(id, handle, display_name, avatar_url, accent)';

export async function listComments(entryId) {
  const cols = `id, body, created_at, parent_id, hidden, ${COMMENT_AUTHOR}`;
  let res = await sb.from('comments').select(cols).eq('entry_id', entryId).order('created_at', { ascending: true });
  // database not upgraded yet: no replies or hiding
  if (isMissingColumn(res.error)) {
    res = await sb.from('comments').select(`id, body, created_at, ${COMMENT_AUTHOR}`).eq('entry_id', entryId).order('created_at', { ascending: true });
  }
  return check(res);
}

export async function addComment(entryId, body, parentId = null) {
  const row = { entry_id: entryId, author_id: auth.user.id, body: body.trim() };
  if (parentId) row.parent_id = parentId;
  check(await sb.from('comments').insert(row));
}

export async function deleteComment(id) {
  check(await sb.from('comments').delete().eq('id', id));
}

// ---------- follows ----------

export async function followCounts(userId) {
  const [a, b] = await Promise.all([
    sb.from('follows').select('*', { count: 'exact', head: true }).eq('followee_id', userId),
    sb.from('follows').select('*', { count: 'exact', head: true }).eq('follower_id', userId),
  ]);
  return { followers: a.count ?? 0, following: b.count ?? 0 };
}

export async function isFollowing(userId) {
  if (!auth.user) return false;
  const { data } = await sb.from('follows').select('followee_id').match({ follower_id: auth.user.id, followee_id: userId }).maybeSingle();
  return Boolean(data);
}

export async function setFollow(userId, on) {
  const t = sb.from('follows');
  check(on ? await t.insert({ follower_id: auth.user.id, followee_id: userId }) : await t.delete().match({ follower_id: auth.user.id, followee_id: userId }));
}

/** Profile ids the signed-in user follows. */
export async function followingIds() {
  if (!auth.user) return [];
  return check(await sb.from('follows').select('followee_id').eq('follower_id', auth.user.id).limit(1000)).map((r) => r.followee_id);
}

// ---------- collections ----------

const COLLECTION = 'id, title, description, created_at, updated_at, owner_id, owner:profiles(id, handle, display_name, avatar_url, accent), items:collection_items(count)';
const withCount = (c) => ({ ...c, count: c.items?.[0]?.count ?? 0 });

export async function listCollections(ownerId) {
  return check(await sb.from('collections').select(COLLECTION).eq('owner_id', ownerId).order('updated_at', { ascending: false })).map(withCount);
}

export async function getCollection(id) {
  const c = check(await sb.from('collections').select(COLLECTION).eq('id', id).maybeSingle());
  return c && withCount(c);
}

/** Entries in a collection, most recently added first. */
export async function collectionEntries(id, page = 0, size = PAGE_SIZE) {
  const { data, count } = check(
    await sb.from('collection_items').select(`added_at, entry:entries(${ENTRY})`, { count: 'exact' })
      .eq('collection_id', id).order('added_at', { ascending: false }).range(page * size, page * size + size - 1),
  );
  return { data: data.map((r) => r.entry).filter(Boolean), count };
}

export async function saveCollection({ title, description = '' }, id) {
  const row = { title: title.trim(), description: description.trim() };
  if (id) return check(await sb.from('collections').update(row).eq('id', id).select('id').single());
  return check(await sb.from('collections').insert({ ...row, owner_id: auth.user.id }).select('id').single());
}

export async function deleteCollection(id) {
  check(await sb.from('collections').delete().eq('id', id));
}

/** The signed-in user's collections, each with has: whether it holds this entry. */
export async function myCollectionsFor(entryId) {
  const [cols, items] = await Promise.all([
    sb.from('collections').select('id, title, updated_at').eq('owner_id', auth.user.id).order('updated_at', { ascending: false }),
    sb.from('collection_items').select('collection_id, collections!inner(owner_id)').eq('entry_id', entryId).eq('collections.owner_id', auth.user.id),
  ]);
  const inSet = new Set(check(items).map((r) => r.collection_id));
  return check(cols).map((c) => ({ ...c, has: inSet.has(c.id) }));
}

export async function setInCollection(collectionId, entryId, on) {
  const t = sb.from('collection_items');
  check(on ? await t.insert({ collection_id: collectionId, entry_id: entryId }) : await t.delete().match({ collection_id: collectionId, entry_id: entryId }));
}

// ---------- notifications ----------

export async function listNotifications(limit = 30) {
  return check(
    await sb.from('notifications')
      .select('id, kind, read_at, created_at, entry_id, comment_id, actor:profiles!notifications_actor_id_fkey(handle, display_name, avatar_url, accent), entry:entries(id, title, images)')
      .eq('user_id', auth.user.id).order('created_at', { ascending: false }).limit(limit),
  );
}

export async function unreadCount() {
  const { count, error } = await sb.from('notifications').select('id', { count: 'exact', head: true }).eq('user_id', auth.user.id).is('read_at', null);
  if (error) return 0; // e.g. database not upgraded yet
  return count ?? 0;
}

export async function markAllRead() {
  check(await sb.from('notifications').update({ read_at: new Date().toISOString() }).eq('user_id', auth.user.id).is('read_at', null));
}

// ---------- profiles ----------

export async function getProfileByHandle(handle) {
  return check(await sb.from('profiles').select('*').eq('handle', handle.toLowerCase()).maybeSingle());
}

export async function updateProfile(fields) {
  return check(await sb.from('profiles').update(fields).eq('id', auth.user.id).select('*').single());
}

export async function handleTaken(handle) {
  const { data } = await sb.from('profiles').select('id').eq('handle', handle).maybeSingle();
  return Boolean(data && data.id !== auth.user?.id);
}

// ---------- GitHub metadata (public API, cached) ----------

export function parseGithub(url) {
  const m = String(url).match(/^https?:\/\/(?:www\.)?github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:[/?#].*)?$/i);
  return m ? { owner: m[1], repo: m[2] } : null;
}

// Repository info and releases normally come from gh/*.json, written by the hourly deploy job
// (scripts/github-snapshot.mjs), so visitors don't call GitHub at all. Only entries newer than
// the last run fall back to GitHub's public API, which allows 60 calls an hour per visitor:
// those answers are cached for 6 hours, and once GitHub says the limit is used up, this browser
// makes no more GitHub calls until it resets.
const GH_CACHE_MS = 6 * 3600e3;
const GH_BLOCK = 'aa-gh-blocked-until';
const ghKey = (gh) => `${gh.owner}/${gh.repo}`.toLowerCase();
const ghBlocked = () => Date.now() < +(localStorage.getItem(GH_BLOCK) || 0);
let ghIndexP = null;
const ghFileP = new Map();

/** Index of all snapshot repos: { "owner/repo": { fetched_at, stars, latest:{tag,published_at}|null, missing? } } */
export function githubIndex() {
  ghIndexP ??= fetch(`${BASE}gh/index.json`, { cache: 'no-cache' })
    .then((r) => (r.ok ? r.json() : {}))
    .catch(() => ({}));
  return ghIndexP;
}

async function ghApi(path) {
  if (ghBlocked()) return { blocked: true };
  const r = await fetch(`https://api.github.com${path}`, { headers: { Accept: 'application/vnd.github+json' } });
  if ((r.status === 403 || r.status === 429) && r.headers.get('x-ratelimit-remaining') === '0') {
    const reset = +(r.headers.get('x-ratelimit-reset') || 0) * 1000 || Date.now() + 3600e3;
    try { localStorage.setItem(GH_BLOCK, String(reset)); } catch {}
    return { blocked: true };
  }
  return r.ok ? { data: await r.json() } : { status: r.status };
}

const pickRepo = (j) => ({
  full_name: j.full_name, html_url: j.html_url, description: j.description || '', homepage: j.homepage || '',
  topics: j.topics || [], stars: j.stargazers_count, forks: j.forks_count, watchers: j.subscribers_count ?? j.watchers_count,
  open_issues: j.open_issues_count, language: j.language || '',
  license: j.license?.spdx_id && j.license.spdx_id !== 'NOASSERTION' ? j.license.spdx_id : j.license?.name || '',
  default_branch: j.default_branch, archived: !!j.archived, fork: !!j.fork, pushed_at: j.pushed_at, owner_avatar: j.owner?.avatar_url || '',
});
const pickReleases = (list) => (Array.isArray(list) ? list : []).filter((r) => !r.draft).slice(0, 5).map((r) => ({
  tag: r.tag_name, name: r.name || '', url: r.html_url, published_at: r.published_at || r.created_at, prerelease: !!r.prerelease,
  body: (r.body || '').slice(0, 6000),
  assets: (r.assets || []).slice(0, 30).map((a) => ({ name: a.name, size: a.size, downloads: a.download_count, url: a.browser_download_url })),
}));

/**
 * { fetched_at, repo, releases, live? } for a GitHub repository link, or null.
 * withReleases=false skips the releases call in the fallback (the submit form only needs repo info).
 */
export async function githubSnapshot(url, { withReleases = true } = {}) {
  const gh = parseGithub(url);
  if (!gh) return null;
  const key = ghKey(gh);
  const idx = await githubIndex();
  if (idx[key]?.missing) return null;
  if (idx[key]) {
    if (!ghFileP.has(key)) {
      ghFileP.set(key, fetch(`${BASE}gh/${key.replace('/', '__')}.json`, { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : null)).catch(() => null));
    }
    const snap = await ghFileP.get(key);
    if (snap) return snap;
  }
  // not in the hourly snapshot yet: ask GitHub, with a 6-hour cache in this browser
  const cacheKey = `aa-gh2:${key}`;
  try {
    const hit = JSON.parse(localStorage.getItem(cacheKey) || 'null');
    if (hit && Date.now() - hit.t < GH_CACHE_MS && (hit.d.releases || !withReleases)) return hit.d;
  } catch {}
  const repo = await ghApi(`/repos/${gh.owner}/${gh.repo}`);
  if (!repo.data) return null;
  let releases = null;
  if (withReleases) {
    const rel = await ghApi(`/repos/${gh.owner}/${gh.repo}/releases?per_page=8`);
    releases = rel.data ? pickReleases(rel.data) : null;
  }
  const d = { fetched_at: new Date().toISOString(), repo: pickRepo(repo.data), releases, live: true };
  try { localStorage.setItem(cacheKey, JSON.stringify({ t: Date.now(), d })); } catch {}
  return d;
}

/** Short repo info for the submit form's "Fill from GitHub" button. */
export async function githubRepo(url) {
  const s = await githubSnapshot(url, { withReleases: false });
  return s && { name: s.repo.full_name, description: s.repo.description, topics: s.repo.topics || [] };
}
