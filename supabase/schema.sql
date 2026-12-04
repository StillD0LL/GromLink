-- =====================================================================
-- Abyss Archive: database schema for Supabase (free plan).
-- Paste this whole file into Supabase Dashboard > SQL Editor > New query, and Run.
-- It is safe to run again: everything is created "if not exists" / "or replace".
-- =====================================================================

-- ---------------------------------------------------------------------
-- profiles: one row per auth user, created automatically on sign-up.
-- ---------------------------------------------------------------------
create table if not exists public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  handle       text not null unique
               check (handle ~ '^[a-z0-9_]{3,24}$'),
  display_name text not null default '' check (char_length(display_name) <= 40),
  bio          text not null default '' check (char_length(bio) <= 600),
  avatar_url   text not null default '' check (char_length(avatar_url) <= 500),
  banner_url   text not null default '' check (char_length(banner_url) <= 500),
  accent       text not null default '#d8b678' check (accent ~ '^#[0-9a-fA-F]{6}$'),
  theme        text not null default 'dark' check (theme in ('dark', 'light')),
  links        jsonb not null default '[]'::jsonb
               check (jsonb_typeof(links) = 'array' and jsonb_array_length(links) <= 8),
  pinned_entry uuid,
  created_at   timestamptz not null default now()
);

-- Create a profile with a unique handle when someone signs up.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  base text;
  candidate text;
  n int := 0;
begin
  base := lower(regexp_replace(split_part(coalesce(new.email, 'user'), '@', 1), '[^a-zA-Z0-9_]', '', 'g'));
  if char_length(base) < 3 then base := base || 'user'; end if;
  base := left(base, 18);
  candidate := base;
  while exists (select 1 from public.profiles where handle = candidate) loop
    n := n + 1;
    candidate := base || n::text;
  end loop;
  insert into public.profiles (id, handle, display_name, avatar_url)
  values (
    new.id,
    candidate,
    left(coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', candidate), 40),
    case when coalesce(new.raw_user_meta_data ->> 'avatar_url', '') ~* '^https?://[^\s]+$'
              and char_length(new.raw_user_meta_data ->> 'avatar_url') <= 500
         then new.raw_user_meta_data ->> 'avatar_url' else '' end
  );
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------
-- entries: the things people share.
-- ---------------------------------------------------------------------
create table if not exists public.entries (
  id            uuid primary key default gen_random_uuid(),
  author_id     uuid not null references public.profiles (id) on delete cascade,
  title         text not null default '',  -- check added below: optional for image entries
  url           text not null default '',  -- checks for url, category and images are added below
  description   text not null default '' check (char_length(description) <= 8000),
  category      text not null,
  tags          text[] not null default '{}' check (cardinality(tags) <= 8),
  images        text[] not null default '{}',  -- image URLs shown as a gallery
  like_count    int not null default 0,
  comment_count int not null default 0,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  search        tsvector -- kept up to date by the entries_guard trigger below
);

create index if not exists entries_created_idx on public.entries (created_at desc);
create index if not exists entries_likes_idx   on public.entries (like_count desc, created_at desc);
create index if not exists entries_author_idx  on public.entries (author_id, created_at desc);
create index if not exists entries_tags_idx    on public.entries using gin (tags);
create index if not exists entries_search_idx  on public.entries using gin (search);

-- Upgrade older installs: image gallery column.
alter table public.entries add column if not exists images text[] not null default '{}';
-- Lowercase text the site's search looks through (partial words match). Kept up to date by triggers below.
alter table public.entries add column if not exists search_text text not null default '';

-- True when every element is an http(s) URL of sensible length.
create or replace function public.all_http_urls(urls text[])
returns boolean language sql immutable as $$
  select coalesce(bool_and(u ~* '^https?://[^\s]+$' and char_length(u) <= 1000), true) from unnest(urls) as u;
$$;

-- (Re)create the entry checks so re-running this file upgrades existing projects.
alter table public.entries drop constraint if exists entries_title_check;
alter table public.entries drop constraint if exists entries_url_check;
alter table public.entries drop constraint if exists entries_category_check;
alter table public.entries drop constraint if exists entries_images_check;
alter table public.entries drop constraint if exists entries_link_or_images;
alter table public.entries alter column url set default '';
alter table public.entries alter column title set default '';
-- Titles: 3-120 characters, except image entries, where the title is optional.
alter table public.entries add constraint entries_title_check
  check (char_length(title) <= 120 and (char_length(title) >= 3 or (category = 'image' and title = '')));
alter table public.entries add constraint entries_url_check
  check (url = '' or (url ~* '^https?://[^\s]+$' and char_length(url) <= 1000));
alter table public.entries add constraint entries_category_check
  check (category in ('link', 'file', 'repo', 'doc', 'guide', 'tool', 'image', 'other'));
alter table public.entries add constraint entries_images_check
  check (cardinality(images) <= 20 and public.all_http_urls(images));
-- Every entry needs a link or images, except documents and guides, which can be
-- written entirely in the description (it must then not be empty).
alter table public.entries add constraint entries_link_or_images
  check (url <> '' or cardinality(images) > 0
         or (category in ('doc', 'guide') and char_length(btrim(description)) > 0));

-- Avatars and banners are image links (or the bundled game art for banners), never uploads.
-- "not valid" keeps any older rows as they are and checks every new change.
alter table public.profiles drop constraint if exists profiles_avatar_url_link;
alter table public.profiles drop constraint if exists profiles_banner_url_link;
alter table public.profiles add constraint profiles_avatar_url_link
  check (avatar_url = '' or avatar_url ~* '^https?://[^\s]+$') not valid;
alter table public.profiles add constraint profiles_banner_url_link
  check (banner_url = '' or banner_url ~* '^https?://[^\s]+$' or banner_url ~ '^preset:imgs/[a-z0-9/_.-]+$') not valid;

-- pinned_entry must point at an entry (added after entries exists).
do $$ begin
  alter table public.profiles
    add constraint profiles_pinned_fk foreign key (pinned_entry) references public.entries (id) on delete set null;
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------
-- likes, bookmarks, comments
-- ---------------------------------------------------------------------
create table if not exists public.likes (
  user_id    uuid not null references public.profiles (id) on delete cascade,
  entry_id   uuid not null references public.entries (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, entry_id)
);
create index if not exists likes_entry_idx on public.likes (entry_id);

create table if not exists public.bookmarks (
  user_id    uuid not null references public.profiles (id) on delete cascade,
  entry_id   uuid not null references public.entries (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, entry_id)
);

create table if not exists public.comments (
  id         uuid primary key default gen_random_uuid(),
  entry_id   uuid not null references public.entries (id) on delete cascade,
  author_id  uuid not null references public.profiles (id) on delete cascade,
  body       text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index if not exists comments_entry_idx on public.comments (entry_id, created_at);

-- Counter triggers (security definer so they can update entries regardless of RLS).
create or replace function public.bump_like_count()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    update public.entries set like_count = like_count + 1 where id = new.entry_id;
  else
    update public.entries set like_count = greatest(like_count - 1, 0) where id = old.entry_id;
  end if;
  return null;
end $$;

create or replace function public.bump_comment_count()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    update public.entries set comment_count = comment_count + 1 where id = new.entry_id;
  else
    update public.entries set comment_count = greatest(comment_count - 1, 0) where id = old.entry_id;
  end if;
  return null;
end $$;

-- Everything search should find for an entry: title, tags, description, link, words for its
-- type, and the author's handle and display name. Lowercase, so matching ignores case.
create or replace function public.entry_search_text(e public.entries)
returns text language sql stable security definer set search_path = public as $$
  select lower(concat_ws(' ',
    e.title, array_to_string(e.tags, ' '), e.description, e.url,
    case e.category
      when 'link'  then 'website link site page'
      when 'file'  then 'file download'
      when 'repo'  then 'repository repo github gitlab code'
      when 'doc'   then 'document documents doc docs pdf notes reference'
      when 'guide' then 'guide tutorial walkthrough'
      when 'tool'  then 'tool app utility'
      when 'image' then 'image images picture gallery art'
      else 'other' end,
    (select concat_ws(' ', p.handle, p.display_name) from public.profiles p where p.id = e.author_id)
  ));
$$;

-- Keep counters, author and timestamps out of the client's hands. Updates made by
-- the counter triggers above (trigger depth > 1) keep their new counter values.
create or replace function public.entries_guard()
returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    new.like_count := 0;
    new.comment_count := 0;
    new.created_at := now();
    new.updated_at := now();
  elsif pg_trigger_depth() > 1 then
    -- counter update from bump_* triggers: leave counters as set, keep updated_at
    new.updated_at := old.updated_at;
    return new;
  else
    new.author_id := old.author_id;
    new.like_count := old.like_count;
    new.comment_count := old.comment_count;
    new.created_at := old.created_at;
    new.updated_at := now();
  end if;
  new.tags := coalesce((
    select array_agg(distinct t) from (
      select left(lower(trim(x)), 24) as t from unnest(new.tags) as x
    ) s where t <> ''
  ), '{}');
  -- images: trimmed, no blanks, no duplicates, original order kept
  new.url := trim(coalesce(new.url, ''));
  new.title := trim(coalesce(new.title, ''));
  new.images := coalesce((
    select array_agg(u order by first_pos) from (
      select trim(x) as u, min(pos) as first_pos
      from unnest(new.images) with ordinality as a(x, pos)
      where trim(x) <> ''
      group by trim(x)
    ) s
  ), '{}');
  new.search_text := public.entry_search_text(new);
  new.search :=
    setweight(to_tsvector('simple', coalesce(new.title, '')), 'A') ||
    setweight(to_tsvector('simple', array_to_string(new.tags, ' ')), 'B') ||
    setweight(to_tsvector('simple', coalesce(new.description, '')), 'C');
  return new;
end $$;

drop trigger if exists entries_guard on public.entries;
create trigger entries_guard before insert or update on public.entries
  for each row execute function public.entries_guard();

-- When someone renames themselves, refresh the search text of their entries.
create or replace function public.profile_names_changed()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.handle is distinct from old.handle or new.display_name is distinct from old.display_name then
    update public.entries e set search_text = public.entry_search_text(e) where e.author_id = new.id;
  end if;
  return new;
end $$;
drop trigger if exists profiles_names_changed on public.profiles;
create trigger profiles_names_changed after update on public.profiles
  for each row execute function public.profile_names_changed();

-- Fill in search text for entries made before it existed (without touching their edit dates).
alter table public.entries disable trigger entries_guard;
update public.entries e set search_text = public.entry_search_text(e)
  where e.search_text is distinct from public.entry_search_text(e);
alter table public.entries enable trigger entries_guard;

drop trigger if exists likes_count on public.likes;
create trigger likes_count after insert or delete on public.likes
  for each row execute function public.bump_like_count();

drop trigger if exists comments_count on public.comments;
create trigger comments_count after insert or delete on public.comments
  for each row execute function public.bump_comment_count();

-- ---------------------------------------------------------------------
-- Popular tags helper (used by the Browse sidebar).
-- ---------------------------------------------------------------------
create or replace function public.popular_tags(max_tags int default 30)
returns table (tag text, uses bigint)
language sql stable as $$
  select t as tag, count(*) as uses
  from public.entries, unnest(tags) as t
  group by t
  order by uses desc, t
  limit least(max_tags, 100);
$$;

-- ---------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------
alter table public.profiles  enable row level security;
alter table public.entries   enable row level security;
alter table public.likes     enable row level security;
alter table public.bookmarks enable row level security;
alter table public.comments  enable row level security;

drop policy if exists "profiles readable"     on public.profiles;
drop policy if exists "profiles self update"  on public.profiles;
create policy "profiles readable"    on public.profiles for select using (true);
create policy "profiles self update" on public.profiles for update
  using (auth.uid() = id) with check (auth.uid() = id);

drop policy if exists "entries readable"    on public.entries;
drop policy if exists "entries self insert" on public.entries;
drop policy if exists "entries self update" on public.entries;
drop policy if exists "entries self delete" on public.entries;
create policy "entries readable"    on public.entries for select using (true);
create policy "entries self insert" on public.entries for insert with check (auth.uid() = author_id);
create policy "entries self update" on public.entries for update
  using (auth.uid() = author_id) with check (auth.uid() = author_id);
create policy "entries self delete" on public.entries for delete using (auth.uid() = author_id);

drop policy if exists "likes readable"    on public.likes;
drop policy if exists "likes self insert" on public.likes;
drop policy if exists "likes self delete" on public.likes;
create policy "likes readable"    on public.likes for select using (true);
create policy "likes self insert" on public.likes for insert with check (auth.uid() = user_id);
create policy "likes self delete" on public.likes for delete using (auth.uid() = user_id);

drop policy if exists "bookmarks self read"   on public.bookmarks;
drop policy if exists "bookmarks self insert" on public.bookmarks;
drop policy if exists "bookmarks self delete" on public.bookmarks;
create policy "bookmarks self read"   on public.bookmarks for select using (auth.uid() = user_id);
create policy "bookmarks self insert" on public.bookmarks for insert with check (auth.uid() = user_id);
create policy "bookmarks self delete" on public.bookmarks for delete using (auth.uid() = user_id);

drop policy if exists "comments readable"    on public.comments;
drop policy if exists "comments self insert" on public.comments;
drop policy if exists "comments self delete" on public.comments;
create policy "comments readable"    on public.comments for select using (true);
create policy "comments self insert" on public.comments for insert with check (auth.uid() = author_id);
create policy "comments self delete" on public.comments for delete using (auth.uid() = author_id);

-- ---------------------------------------------------------------------
-- Table access for the website's API keys. Newer Supabase projects don't grant
-- this automatically, so grant exactly what the site needs; the RLS policies
-- above still decide which rows each user may touch.
-- ---------------------------------------------------------------------
grant usage on schema public to anon, authenticated;

revoke all on public.profiles, public.entries, public.likes, public.bookmarks, public.comments from anon, authenticated;
grant select on public.profiles, public.entries, public.likes, public.comments to anon, authenticated;
grant insert, update, delete on public.entries to authenticated;
grant insert, delete on public.likes, public.comments to authenticated;
grant select, insert, delete on public.bookmarks to authenticated;
grant execute on function public.popular_tags(int) to anon, authenticated;

-- Profiles: only these columns can be edited (not id or created_at).
grant update (handle, display_name, bio, avatar_url, banner_url, accent, theme, links, pinned_entry)
  on public.profiles to authenticated;

-- ---------------------------------------------------------------------
-- Storage: not used. Avatars and banners are image links, so nobody can upload
-- files and the free storage quota stays empty. Older projects had an "avatars"
-- bucket: its upload rules are removed here, and files already in it stay viewable.
-- ---------------------------------------------------------------------
drop policy if exists "avatars own insert" on storage.objects;
drop policy if exists "avatars own update" on storage.objects;
drop policy if exists "avatars own delete" on storage.objects;
drop policy if exists "avatars public read" on storage.objects;
create policy "avatars public read" on storage.objects for select using (bucket_id = 'avatars');

-- ---------------------------------------------------------------------
-- Tell Supabase's API to reload the table layout right away, so new columns
-- (like entries.images) work without waiting for its cache to refresh.
-- ---------------------------------------------------------------------
notify pgrst, 'reload schema';
