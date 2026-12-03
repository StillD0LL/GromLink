// All database calls live here so pages stay about rendering.
import { sb } from './supabase.js';
import { auth } from './auth.js';

export const CATEGORIES = [
  { id: 'link', label: 'Website', icon: '🔗', hint: 'A useful website or page' },
  { id: 'file', label: 'File', icon: '📦', hint: 'A download hosted elsewhere (Drive, Mega, Nexus…)' },
  { id: 'repo', label: 'Repository', icon: '⌥', hint: 'A GitHub / GitLab repository' },
  { id: 'guide', label: 'Guide', icon: '📜', hint: 'A tutorial, walkthrough or write-up' },
  { id: 'tool', label: 'Tool', icon: '🛠', hint: 'An app, calculator, planner or utility' },
  { id: 'image', label: 'Images', icon: '🖼', hint: 'Screenshots, art or a gallery from image links' },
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

/** List entries. opts: { cat, tag, q, sort: 'new'|'popular', author, since, page } */
export async function listEntries({ cat, tag, q, sort = 'new', author, since, page = 0, size = PAGE_SIZE } = {}) {
  let query = sb.from('entries').select(ENTRY, { count: 'exact' });
  if (cat) query = query.eq('category', cat);
  if (tag) query = query.contains('tags', [tag.toLowerCase()]);
  if (author) query = query.eq('author_id', author);
  if (since) query = query.gte('created_at', since);
  if (q) query = query.textSearch('search', q, { type: 'websearch', config: 'simple' });
  if (sort === 'popular') query = query.order('like_count', { ascending: false });
  query = query.order('created_at', { ascending: false }).range(page * size, page * size + size - 1);
  return check(await query);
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
  if (id) return check(await sb.from('entries').update(row).eq('id', id).select('id').single());
  return check(await sb.from('entries').insert({ ...row, author_id: auth.user.id }).select('id').single());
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

export async function listComments(entryId) {
  return check(
    await sb
      .from('comments')
      .select('id, body, created_at, author:profiles(id, handle, display_name, avatar_url, accent)')
      .eq('entry_id', entryId)
      .order('created_at', { ascending: true }),
  );
}

export async function addComment(entryId, body) {
  check(await sb.from('comments').insert({ entry_id: entryId, author_id: auth.user.id, body: body.trim() }));
}

export async function deleteComment(id) {
  check(await sb.from('comments').delete().eq('id', id));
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

/** Upload an avatar/banner image (≤2 MB) and return its public URL. */
export async function uploadImage(file, kind) {
  const ext = (file.name.split('.').pop() || 'png').toLowerCase().replace(/[^a-z0-9]/g, '');
  const path = `${auth.user.id}/${kind}-${Date.now()}.${ext}`;
  check(await sb.storage.from('avatars').upload(path, file, { upsert: true, contentType: file.type }));
  return sb.storage.from('avatars').getPublicUrl(path).data.publicUrl;
}

// ---------- GitHub metadata (public API, cached) ----------

export function parseGithub(url) {
  const m = String(url).match(/^https?:\/\/(?:www\.)?github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:[/?#].*)?$/i);
  return m ? { owner: m[1], repo: m[2] } : null;
}

export async function githubRepo(url) {
  const gh = parseGithub(url);
  if (!gh) return null;
  const key = `aa-gh:${gh.owner}/${gh.repo}`.toLowerCase();
  try {
    const hit = JSON.parse(localStorage.getItem(key) || 'null');
    if (hit && Date.now() - hit.t < 6 * 3600e3) return hit.d;
  } catch {}
  const r = await fetch(`https://api.github.com/repos/${gh.owner}/${gh.repo}`, { headers: { Accept: 'application/vnd.github+json' } });
  if (!r.ok) return null;
  const j = await r.json();
  const d = {
    name: j.full_name,
    description: j.description || '',
    stars: j.stargazers_count,
    forks: j.forks_count,
    language: j.language || '',
    topics: j.topics || [],
    updated: j.pushed_at,
    license: j.license?.spdx_id || '',
  };
  try { localStorage.setItem(key, JSON.stringify({ t: Date.now(), d })); } catch {}
  return d;
}
