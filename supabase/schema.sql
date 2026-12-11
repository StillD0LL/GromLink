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

-- Admins can hide, delete and feature anything. Nobody can make themselves admin from the
-- site (this column is not in the editable list at the bottom); set it in the SQL editor:
--   update public.profiles set is_admin = true where handle = 'your_handle';
alter table public.profiles add column if not exists is_admin boolean not null default false;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select is_admin from public.profiles where id = auth.uid()), false);
$$;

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
  -- the provider's username when there is one, else the part of the email before @.
  -- (Discord sign-ups carry custom_claims.global_name, and their username in full_name.)
  base := lower(regexp_replace(coalesce(
    case when new.raw_user_meta_data -> 'custom_claims' ? 'global_name' then nullif(new.raw_user_meta_data ->> 'full_name', '') end,
    nullif(new.raw_user_meta_data ->> 'preferred_username', ''),
    nullif(new.raw_user_meta_data ->> 'user_name', ''),
    split_part(coalesce(new.email, ''), '@', 1)), '[^a-zA-Z0-9_]', '', 'g'));
  if base = '' then base := 'member';
  elsif char_length(base) < 3 then base := base || '_member';
  end if;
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
    -- Discord keeps the display name in custom_claims.global_name
    left(coalesce(nullif(new.raw_user_meta_data #>> '{custom_claims,global_name}', ''), new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', candidate), 40),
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
-- Moderation and "featured" picks (only admins can change these).
alter table public.entries add column if not exists hidden boolean not null default false;
alter table public.entries add column if not exists featured_at timestamptz;
-- "Mark as updated": when it was last marked, the version notes (newest first), and the
-- time used for newest-first lists (creation, or the last time it was marked as updated).
alter table public.entries add column if not exists bumped_at timestamptz;
alter table public.entries add column if not exists changelog jsonb not null default '[]'::jsonb;
alter table public.entries add column if not exists sort_at timestamptz not null default now();
-- Polls: the answers, how many picked each answer and how many people voted (both kept up to
-- date by the poll_votes triggers), whether several answers may be picked, and an optional end.
alter table public.entries add column if not exists poll_options text[] not null default '{}';
alter table public.entries add column if not exists poll_counts int[] not null default '{}';
alter table public.entries add column if not exists poll_voters int not null default 0;
alter table public.entries add column if not exists poll_multi boolean not null default false;
alter table public.entries add column if not exists poll_closes_at timestamptz;
-- Images: an optional short caption per image (same order as images; empty when none), and a
-- spoiler / sensitive flag that blurs the pictures until someone clicks them.
alter table public.entries add column if not exists image_captions text[] not null default '{}';
alter table public.entries add column if not exists spoiler boolean not null default false;

create index if not exists entries_sort_idx      on public.entries (sort_at desc);
create index if not exists entries_comments_idx  on public.entries (comment_count desc, sort_at desc);
create index if not exists entries_updated_idx   on public.entries (updated_at desc);
create index if not exists entries_featured_idx  on public.entries (featured_at desc) where featured_at is not null;

-- True when every element is an http(s) URL of sensible length.
create or replace function public.all_http_urls(urls text[])
returns boolean language sql immutable as $$
  select coalesce(bool_and(u ~* '^https?://[^\s]+$' and char_length(u) <= 1000), true) from unnest(urls) as u;
$$;

-- Poll answers: 1-100 characters each, no two the same (ignoring case).
create or replace function public.poll_options_ok(opts text[])
returns boolean language sql immutable as $$
  select coalesce((select bool_and(char_length(o) between 1 and 100) from unnest(opts) as o), true)
     and (select count(distinct lower(o)) from unnest(opts) as o) = cardinality(opts);
$$;

-- (Re)create the entry checks so re-running this file upgrades existing projects.
alter table public.entries drop constraint if exists entries_poll_check;
alter table public.entries drop constraint if exists entries_title_check;
alter table public.entries drop constraint if exists entries_url_check;
alter table public.entries drop constraint if exists entries_category_check;
alter table public.entries drop constraint if exists entries_images_check;
alter table public.entries drop constraint if exists entries_captions_check;
alter table public.entries drop constraint if exists entries_link_or_images;
alter table public.entries alter column url set default '';
alter table public.entries alter column title set default '';

-- Feed entries' addresses are private: a feed's link can carry a password or token
-- (https://user:pass@…, ?key=…), so it lives here, readable only by the entry's author and
-- admins (policies below), never in the public entries table. The hourly job reads it with the
-- service role key. Feed entries keep entries.url empty.
create table if not exists public.feed_sources (
  entry_id   uuid primary key references public.entries (id) on delete cascade,
  url        text not null check (url ~* '^https?://[^\s]+$' and char_length(url) <= 1000),
  updated_at timestamptz not null default now()
);
-- Move the addresses of feeds made before this table existed (without touching edit dates).
do $$
declare guarded boolean := exists (select 1 from pg_trigger where tgname = 'entries_guard' and tgrelid = 'public.entries'::regclass);
begin
  insert into public.feed_sources (entry_id, url)
    select id, url from public.entries where category = 'feed' and url <> ''
    on conflict (entry_id) do nothing;
  if guarded then execute 'alter table public.entries disable trigger entries_guard'; end if;
  update public.entries set url = '' where category = 'feed' and url <> '';
  if guarded then execute 'alter table public.entries enable trigger entries_guard'; end if;
end $$;
-- Titles: 3-120 characters, except image entries, where the title is optional.
alter table public.entries add constraint entries_title_check
  check (char_length(title) <= 120 and (char_length(title) >= 3 or (category = 'image' and title = '')));
alter table public.entries add constraint entries_url_check
  check (url = '' or (url ~* '^https?://[^\s]+$' and char_length(url) <= 1000));
alter table public.entries add constraint entries_category_check
  check (category in ('link', 'file', 'repo', 'doc', 'guide', 'tool', 'image', 'poll', 'feed', 'other'));
alter table public.entries add constraint entries_images_check
  check (cardinality(images) <= 20 and public.all_http_urls(images));
alter table public.entries add constraint entries_captions_check
  check (cardinality(image_captions) <= cardinality(images));
-- Every entry needs a link or images, except documents and guides, which can be
-- written entirely in the description (it must then not be empty), and polls.
-- Feeds keep their address in feed_sources (private), so their url here is always empty.
alter table public.entries add constraint entries_link_or_images
  check ((url <> '' or cardinality(images) > 0 or category in ('poll', 'feed')
          or (category in ('doc', 'guide') and char_length(btrim(description)) > 0))
         and (category <> 'feed' or url = ''));
-- Polls have 2-10 answers; other entries have none.
alter table public.entries add constraint entries_poll_check
  check (case when category = 'poll' then cardinality(poll_options) between 2 and 10 and public.poll_options_ok(poll_options)
              else cardinality(poll_options) = 0 end);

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
-- Replies (one level deep) and admin hiding.
alter table public.comments add column if not exists parent_id uuid references public.comments (id) on delete cascade;
alter table public.comments add column if not exists hidden boolean not null default false;
create index if not exists comments_author_idx on public.comments (author_id, created_at desc);

-- Replies attach to a comment on the same entry; a reply to a reply joins the same thread.
create or replace function public.comments_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  p public.comments;
  h boolean;
begin
  if tg_op = 'INSERT' then
    new.created_at := now();
    new.hidden := false;
    if new.parent_id is not null then
      select * into p from public.comments where id = new.parent_id;
      if p.id is null or p.entry_id <> new.entry_id then
        raise exception 'That comment no longer exists.';
      end if;
      new.parent_id := coalesce(p.parent_id, p.id);
    end if;
  else
    -- only "hidden" may change, and only by an admin (see the grants below)
    h := new.hidden;
    new := old;
    new.hidden := h;
  end if;
  return new;
end $$;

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
    e.title, array_to_string(e.tags, ' '), e.description,
    case when e.category <> 'feed' then e.url end, -- feed addresses are private
    array_to_string(e.poll_options, ' '),
    case e.category
      when 'link'  then 'website link site page'
      when 'file'  then 'file download'
      when 'repo'  then 'repository repo github gitlab code'
      when 'doc'   then 'document documents doc docs pdf notes reference'
      when 'guide' then 'guide tutorial walkthrough'
      when 'tool'  then 'tool app utility'
      when 'image' then 'image images picture gallery art'
      when 'feed'  then 'feed feeds rss atom news updates'
      when 'poll'  then 'poll polls vote survey question'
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
    new.sort_at := now();
    new.hidden := false;
    new.featured_at := null;
    new.bumped_at := null;
    new.changelog := '[]'::jsonb;
    new.poll_voters := 0;
  elsif pg_trigger_depth() > 1 then
    -- counter update from bump_* triggers: leave counters as set, keep updated_at
    new.updated_at := old.updated_at;
    return new;
  else
    new.author_id := old.author_id;
    new.like_count := old.like_count;
    new.comment_count := old.comment_count;
    new.created_at := old.created_at;
    new.poll_counts := old.poll_counts;
    new.poll_voters := old.poll_voters;
    -- only admins hide or feature
    if not public.is_admin() then
      new.hidden := old.hidden;
      new.featured_at := old.featured_at;
    end if;
    -- "mark as updated" fields change only through mark_entry_updated()
    if coalesce(current_setting('app.bump', true), '') <> 'on' then
      new.bumped_at := old.bumped_at;
      new.sort_at := old.sort_at;
      new.changelog := old.changelog;
    end if;
  end if;
  new.tags := coalesce((
    select array_agg(distinct t) from (
      select left(lower(trim(x)), 24) as t from unnest(new.tags) as x
    ) s where t <> ''
  ), '{}');
  -- images: trimmed, no blanks, no duplicates, original order kept. Each caption stays with
  -- its image: one line, at most 200 characters; no captions at all when every one is empty.
  new.url := trim(coalesce(new.url, ''));
  -- a feed's address is private (feed_sources), never stored in this public table
  if new.category = 'feed' then
    new.url := '';
  end if;
  -- no longer a feed: forget its address
  if tg_op = 'UPDATE' and old.category = 'feed' and new.category <> 'feed' then
    delete from public.feed_sources where entry_id = new.id;
  end if;
  new.title := trim(coalesce(new.title, ''));
  select coalesce(array_agg(u order by p), '{}'), coalesce(array_agg(c order by p), '{}')
    into new.images, new.image_captions
  from (
    select distinct on (trim(x)) trim(x) as u, p,
           left(btrim(regexp_replace(coalesce(cap, ''), '[[:space:]]+', ' ', 'g')), 200) as c
    from unnest(new.images, coalesce(new.image_captions, '{}')) with ordinality as a(x, cap, p)
    where trim(coalesce(x, '')) <> ''
    order by trim(x), p
  ) s;
  if not exists (select 1 from unnest(new.image_captions) as c where c <> '') then
    new.image_captions := '{}';
  end if;
  new.spoiler := coalesce(new.spoiler, false);
  -- polls: trimmed answers; other types carry no poll fields
  if new.category = 'poll' then
    new.poll_options := array(select trim(x) from unnest(new.poll_options) with ordinality as a(x, pos) order by pos);
  else
    new.poll_options := '{}';
    new.poll_multi := false;
    new.poll_closes_at := null;
  end if;
  if tg_op = 'UPDATE' and old.poll_voters > 0
     and (new.category, new.poll_options, new.poll_multi) is distinct from (old.category, old.poll_options, old.poll_multi) then
    raise exception 'People have already voted, so the answers can''t be changed.' using errcode = 'check_violation';
  end if;
  if tg_op = 'INSERT' or new.poll_options is distinct from old.poll_options then
    new.poll_counts := array_fill(0, array[cardinality(new.poll_options)]);
  end if;
  new.search_text := public.entry_search_text(new);
  new.search :=
    setweight(to_tsvector('simple', coalesce(new.title, '')), 'A') ||
    setweight(to_tsvector('simple', array_to_string(new.tags, ' ')), 'B') ||
    setweight(to_tsvector('simple', coalesce(new.description, '')), 'C');
  -- The edit date moves only when the content itself changes (or it is marked as updated),
  -- not when an admin hides or features it.
  if tg_op = 'UPDATE' then
    if (new.title, new.url, new.description, new.category, new.tags, new.images, new.poll_options, new.image_captions, new.spoiler)
       is distinct from (old.title, old.url, old.description, old.category, old.tags, old.images, old.poll_options, old.image_captions, old.spoiler)
       or new.bumped_at is distinct from old.bumped_at then
      new.updated_at := now();
    else
      new.updated_at := old.updated_at;
    end if;
  end if;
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

drop trigger if exists comments_guard on public.comments;
create trigger comments_guard before insert or update on public.comments
  for each row execute function public.comments_guard();

-- Newest-first order uses sort_at: set it for entries made before it existed.
alter table public.entries disable trigger entries_guard;
update public.entries set sort_at = coalesce(bumped_at, created_at)
  where sort_at is distinct from coalesce(bumped_at, created_at);
alter table public.entries enable trigger entries_guard;

-- ---------------------------------------------------------------------
-- Mark an entry as updated (documents, guides and files): it moves back to the top of
-- newest-first lists, shows an "Updated" label, and the note is added to its version notes.
-- ---------------------------------------------------------------------
create or replace function public.mark_entry_updated(entry uuid, note text default '')
returns void language plpgsql security definer set search_path = public as $$
declare e public.entries;
begin
  select * into e from public.entries where id = entry;
  if e.id is null or not (e.author_id = auth.uid() or public.is_admin()) then
    raise exception 'Only the author can mark this entry as updated.';
  end if;
  if e.category not in ('doc', 'guide', 'file') then
    raise exception 'Only documents, guides and files can be marked as updated.';
  end if;
  if char_length(btrim(coalesce(note, ''))) > 300 then
    raise exception 'Keep the update note under 300 characters.';
  end if;
  if e.bumped_at > now() - interval '1 hour' and not public.is_admin() then
    raise exception 'This entry was marked as updated less than an hour ago. Try again later.';
  end if;
  perform set_config('app.bump', 'on', true);
  update public.entries
     set bumped_at = now(),
         sort_at = now(),
         changelog = (
           select coalesce(jsonb_agg(x), '[]'::jsonb) from (
             select x from jsonb_array_elements(
               jsonb_build_array(jsonb_build_object('at', now(), 'note', btrim(coalesce(note, '')))) || e.changelog
             ) with ordinality as t(x, n) order by n limit 50
           ) s)
   where id = entry;
  perform set_config('app.bump', 'off', true);
end $$;

-- ---------------------------------------------------------------------
-- Rate limits: stop spam floods and protect the free quota. Admins are exempt.
-- Arguments: the column holding the poster, the most allowed per 24 hours, and a name for the message.
-- ---------------------------------------------------------------------
create or replace function public.rate_limit()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  who uuid := (to_jsonb(new) ->> tg_argv[0])::uuid;
  lim int := tg_argv[1]::int;
  n int;
begin
  if public.is_admin() then return new; end if;
  execute format('select count(*) from %I.%I where %I = $1 and created_at > now() - interval ''1 day''',
                 tg_table_schema, tg_table_name, tg_argv[0])
    into n using who;
  if n >= lim then
    raise exception 'Daily limit reached: you can add up to % % per day. Please try again tomorrow.', lim, tg_argv[2];
  end if;
  return new;
end $$;

drop trigger if exists entries_rate_limit on public.entries;
create trigger entries_rate_limit before insert on public.entries
  for each row execute function public.rate_limit('author_id', '20', 'entries');
drop trigger if exists comments_rate_limit on public.comments;
create trigger comments_rate_limit before insert on public.comments
  for each row execute function public.rate_limit('author_id', '50', 'comments');

-- ---------------------------------------------------------------------
-- Follows
-- ---------------------------------------------------------------------
create table if not exists public.follows (
  follower_id uuid not null references public.profiles (id) on delete cascade,
  followee_id uuid not null references public.profiles (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (follower_id, followee_id),
  check (follower_id <> followee_id)
);
create index if not exists follows_followee_idx on public.follows (followee_id);

drop trigger if exists follows_rate_limit on public.follows;
create trigger follows_rate_limit before insert on public.follows
  for each row execute function public.rate_limit('follower_id', '200', 'follows');

-- ---------------------------------------------------------------------
-- Collections: named public lists of entries.
-- ---------------------------------------------------------------------
create table if not exists public.collections (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null references public.profiles (id) on delete cascade,
  title       text not null check (char_length(btrim(title)) between 1 and 80),
  description text not null default '' check (char_length(description) <= 600),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists collections_owner_idx on public.collections (owner_id, updated_at desc);

create table if not exists public.collection_items (
  collection_id uuid not null references public.collections (id) on delete cascade,
  entry_id      uuid not null references public.entries (id) on delete cascade,
  added_at      timestamptz not null default now(),
  primary key (collection_id, entry_id)
);
create index if not exists collection_items_entry_idx on public.collection_items (entry_id);

create or replace function public.collections_guard()
returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    new.created_at := now();
  else
    new.owner_id := old.owner_id;
    new.created_at := old.created_at;
  end if;
  new.title := btrim(new.title);
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists collections_guard on public.collections;
create trigger collections_guard before insert or update on public.collections
  for each row execute function public.collections_guard();
drop trigger if exists collections_rate_limit on public.collections;
create trigger collections_rate_limit before insert on public.collections
  for each row execute function public.rate_limit('owner_id', '20', 'collections');

-- At most 200 entries per collection; adding one counts as an update of the collection.
create or replace function public.collection_items_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if (select count(*) from public.collection_items where collection_id = new.collection_id) >= 200 then
      raise exception 'A collection can hold up to 200 entries.';
    end if;
    new.added_at := now();
  end if;
  update public.collections set updated_at = now() where id = coalesce(new.collection_id, old.collection_id);
  return coalesce(new, old);
end $$;
drop trigger if exists collection_items_guard on public.collection_items;
create trigger collection_items_guard before insert or delete on public.collection_items
  for each row execute function public.collection_items_guard();

-- ---------------------------------------------------------------------
-- Notifications: replies, @mentions, likes, comments on your entries, new followers.
-- Written only by the triggers below; each user reads and clears their own.
-- ---------------------------------------------------------------------
create table if not exists public.notifications (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  actor_id   uuid references public.profiles (id) on delete cascade,
  kind       text not null check (kind in ('like', 'comment', 'reply', 'mention', 'follow')),
  entry_id   uuid references public.entries (id) on delete cascade,
  comment_id uuid references public.comments (id) on delete cascade,
  read_at    timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists notifications_user_idx on public.notifications (user_id, created_at desc);

create or replace function public.notify(target uuid, actor uuid, k text, e uuid, c uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if target is null or target = actor then return; end if;
  -- one unread notice per person, kind and entry (liking and unliking again doesn't pile up)
  delete from public.notifications
   where user_id = target and actor_id = actor and kind = k
     and entry_id is not distinct from e and read_at is null and k in ('like', 'follow');
  insert into public.notifications (user_id, actor_id, kind, entry_id, comment_id) values (target, actor, k, e, c);
  -- keep the table small on the free plan
  delete from public.notifications where user_id = target and created_at < now() - interval '60 days';
end $$;

create or replace function public.notify_like()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.notify((select author_id from public.entries where id = new.entry_id), new.user_id, 'like', new.entry_id, null);
  return null;
end $$;
drop trigger if exists likes_notify on public.likes;
create trigger likes_notify after insert on public.likes
  for each row execute function public.notify_like();

create or replace function public.notify_follow()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.notify(new.followee_id, new.follower_id, 'follow', null, null);
  return null;
end $$;
drop trigger if exists follows_notify on public.follows;
create trigger follows_notify after insert on public.follows
  for each row execute function public.notify_follow();

-- A comment notifies the person replied to, the entry's author, and anyone @mentioned (once each).
create or replace function public.notify_comment()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  done uuid[] := array[new.author_id];
  parent_author uuid;
  entry_author uuid;
  m record;
begin
  if new.parent_id is not null then
    select author_id into parent_author from public.comments where id = new.parent_id;
    if not parent_author = any(done) then
      perform public.notify(parent_author, new.author_id, 'reply', new.entry_id, new.id);
      done := done || parent_author;
    end if;
  end if;
  select author_id into entry_author from public.entries where id = new.entry_id;
  if not entry_author = any(done) then
    perform public.notify(entry_author, new.author_id, 'comment', new.entry_id, new.id);
    done := done || entry_author;
  end if;
  for m in
    select distinct p.id from public.profiles p
     where p.handle in (select lower(x[1]) from regexp_matches(new.body, '@([A-Za-z0-9_]{3,24})', 'g') as x)
     limit 10
  loop
    if not m.id = any(done) then
      perform public.notify(m.id, new.author_id, 'mention', new.entry_id, new.id);
      done := done || m.id;
    end if;
  end loop;
  return null;
end $$;
drop trigger if exists comments_notify on public.comments;
create trigger comments_notify after insert on public.comments
  for each row execute function public.notify_comment();

-- ---------------------------------------------------------------------
-- Poll votes: one row per person per poll; choices are answer numbers starting at 1.
-- Who voted for what is private; everyone sees the totals on the entry.
-- ---------------------------------------------------------------------
create table if not exists public.poll_votes (
  entry_id   uuid not null references public.entries (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  choices    smallint[] not null,
  created_at timestamptz not null default now(),
  primary key (entry_id, user_id)
);
create index if not exists poll_votes_user_idx on public.poll_votes (user_id);

-- Votes go only to open, visible polls, with valid answers (one, unless the poll allows several).
-- A vote can be changed or taken back until the poll closes.
create or replace function public.poll_votes_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  e public.entries;
begin
  if tg_op = 'UPDATE' then
    new.entry_id := old.entry_id;
    new.user_id := old.user_id;
  end if;
  select * into e from public.entries where id = coalesce(new.entry_id, old.entry_id);
  if tg_op = 'DELETE' then
    if e.poll_closes_at is not null and e.poll_closes_at <= now() then
      raise exception 'This poll has closed.' using errcode = 'check_violation';
    end if;
    return old;
  end if;
  if e.id is null or e.category <> 'poll' or (e.hidden and not public.is_admin()) then
    raise exception 'This poll does not exist.' using errcode = 'check_violation';
  end if;
  if e.poll_closes_at is not null and e.poll_closes_at <= now() then
    raise exception 'This poll has closed.' using errcode = 'check_violation';
  end if;
  new.choices := array(select distinct c from unnest(new.choices) as c order by c);
  if cardinality(new.choices) = 0
     or exists (select 1 from unnest(new.choices) as c where c < 1 or c > cardinality(e.poll_options)) then
    raise exception 'Pick one of the answers.' using errcode = 'check_violation';
  end if;
  if not e.poll_multi and cardinality(new.choices) > 1 then
    raise exception 'This poll allows only one answer.' using errcode = 'check_violation';
  end if;
  new.created_at := now();
  return new;
end $$;

drop trigger if exists poll_votes_guard on public.poll_votes;
create trigger poll_votes_guard before insert or update or delete on public.poll_votes
  for each row execute function public.poll_votes_guard();

-- Recount a poll's totals after any vote changes.
create or replace function public.poll_recount()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  eid uuid := case when tg_op = 'DELETE' then old.entry_id else new.entry_id end;
begin
  update public.entries e set
    poll_counts = (
      select coalesce(array_agg(coalesce(v.n, 0)::int order by i), '{}')
      from generate_series(1, cardinality(e.poll_options)) as i
      left join (
        select c, count(*) as n from public.poll_votes pv, unnest(pv.choices) as c
        where pv.entry_id = eid group by c
      ) v on v.c = i),
    poll_voters = (select count(*) from public.poll_votes where entry_id = eid)
  where e.id = eid;
  return null;
end $$;

drop trigger if exists poll_votes_count on public.poll_votes;
create trigger poll_votes_count after insert or update or delete on public.poll_votes
  for each row execute function public.poll_recount();

-- ---------------------------------------------------------------------
-- Popular tags helper (used by the Browse sidebar).
-- ---------------------------------------------------------------------
create or replace function public.popular_tags(max_tags int default 30)
returns table (tag text, uses bigint)
language sql stable as $$
  select t as tag, count(*) as uses
  from public.entries, unnest(tags) as t
  where not hidden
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
-- Hidden entries are visible only to their author and admins. Admins can edit and delete anything.
create policy "entries readable"    on public.entries for select
  using (not hidden or auth.uid() = author_id or public.is_admin());
create policy "entries self insert" on public.entries for insert with check (auth.uid() = author_id);
create policy "entries self update" on public.entries for update
  using (auth.uid() = author_id or public.is_admin()) with check (auth.uid() = author_id or public.is_admin());
create policy "entries self delete" on public.entries for delete using (auth.uid() = author_id or public.is_admin());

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
drop policy if exists "comments admin hide"  on public.comments;
create policy "comments readable"    on public.comments for select
  using (not hidden or auth.uid() = author_id or public.is_admin());
create policy "comments self insert" on public.comments for insert with check (auth.uid() = author_id);
create policy "comments self delete" on public.comments for delete using (auth.uid() = author_id or public.is_admin());
create policy "comments admin hide"  on public.comments for update using (public.is_admin()) with check (public.is_admin());

-- Feed addresses: only the entry's author and admins can read or change them.
alter table public.feed_sources enable row level security;
drop policy if exists "feed sources owner read"   on public.feed_sources;
drop policy if exists "feed sources owner insert" on public.feed_sources;
drop policy if exists "feed sources owner update" on public.feed_sources;
drop policy if exists "feed sources owner delete" on public.feed_sources;
create policy "feed sources owner read" on public.feed_sources for select
  using (public.is_admin() or exists (select 1 from public.entries e where e.id = entry_id and e.author_id = auth.uid()));
create policy "feed sources owner insert" on public.feed_sources for insert
  with check (public.is_admin() or exists (select 1 from public.entries e where e.id = entry_id and e.author_id = auth.uid()));
create policy "feed sources owner update" on public.feed_sources for update
  using (public.is_admin() or exists (select 1 from public.entries e where e.id = entry_id and e.author_id = auth.uid()))
  with check (public.is_admin() or exists (select 1 from public.entries e where e.id = entry_id and e.author_id = auth.uid()));
create policy "feed sources owner delete" on public.feed_sources for delete
  using (public.is_admin() or exists (select 1 from public.entries e where e.id = entry_id and e.author_id = auth.uid()));

alter table public.follows          enable row level security;
alter table public.collections      enable row level security;
alter table public.collection_items enable row level security;
alter table public.notifications    enable row level security;
alter table public.poll_votes       enable row level security;

drop policy if exists "poll votes own read"   on public.poll_votes;
drop policy if exists "poll votes own insert" on public.poll_votes;
drop policy if exists "poll votes own update" on public.poll_votes;
drop policy if exists "poll votes own delete" on public.poll_votes;
create policy "poll votes own read"   on public.poll_votes for select using (auth.uid() = user_id);
create policy "poll votes own insert" on public.poll_votes for insert with check (auth.uid() = user_id);
create policy "poll votes own update" on public.poll_votes for update
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "poll votes own delete" on public.poll_votes for delete using (auth.uid() = user_id);

drop policy if exists "follows readable"    on public.follows;
drop policy if exists "follows self insert" on public.follows;
drop policy if exists "follows self delete" on public.follows;
create policy "follows readable"    on public.follows for select using (true);
create policy "follows self insert" on public.follows for insert with check (auth.uid() = follower_id);
create policy "follows self delete" on public.follows for delete using (auth.uid() = follower_id);

drop policy if exists "collections readable"     on public.collections;
drop policy if exists "collections owner insert" on public.collections;
drop policy if exists "collections owner update" on public.collections;
drop policy if exists "collections owner delete" on public.collections;
create policy "collections readable"     on public.collections for select using (true);
create policy "collections owner insert" on public.collections for insert with check (auth.uid() = owner_id);
create policy "collections owner update" on public.collections for update
  using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
create policy "collections owner delete" on public.collections for delete using (auth.uid() = owner_id or public.is_admin());

drop policy if exists "collection items readable"     on public.collection_items;
drop policy if exists "collection items owner insert" on public.collection_items;
drop policy if exists "collection items owner delete" on public.collection_items;
create policy "collection items readable" on public.collection_items for select using (true);
create policy "collection items owner insert" on public.collection_items for insert
  with check (exists (select 1 from public.collections c where c.id = collection_id and c.owner_id = auth.uid()));
create policy "collection items owner delete" on public.collection_items for delete
  using (exists (select 1 from public.collections c where c.id = collection_id and c.owner_id = auth.uid()));

drop policy if exists "notifications own read"   on public.notifications;
drop policy if exists "notifications own update" on public.notifications;
drop policy if exists "notifications own delete" on public.notifications;
create policy "notifications own read"   on public.notifications for select using (auth.uid() = user_id);
create policy "notifications own update" on public.notifications for update
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "notifications own delete" on public.notifications for delete using (auth.uid() = user_id);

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
grant update (hidden) on public.comments to authenticated;  -- admins only, by the policy above

revoke all on public.follows, public.collections, public.collection_items, public.notifications from anon, authenticated;
grant select on public.follows, public.collections, public.collection_items to anon, authenticated;
grant insert, delete on public.follows, public.collection_items to authenticated;
grant insert, update, delete on public.collections to authenticated;
grant select, delete on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;
grant select, insert, delete on public.poll_votes to authenticated;
-- feed addresses: never to anon; signed-in authors and admins only (policies above)
revoke all on public.feed_sources from anon, authenticated;
grant select, insert, update, delete on public.feed_sources to authenticated;
-- the hourly feed job reads every address with the secret (service role) key
grant select on public.feed_sources to service_role;
grant update (choices) on public.poll_votes to authenticated;

-- Functions the site may call directly; the trigger helpers are not callable from outside.
revoke execute on function public.mark_entry_updated(uuid, text) from public, anon;
grant execute on function public.mark_entry_updated(uuid, text) to authenticated;
revoke execute on function public.notify(uuid, uuid, text, uuid, uuid) from public, anon, authenticated;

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
