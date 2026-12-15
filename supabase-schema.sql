-- Saathi database setup for a new Supabase project.
-- Safe to re-run. Enable Phone auth and configure an SMS provider in Supabase first.
-- Never put a service_role key in the browser or this repository.

create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  username text not null unique,
  bio text not null default '',
  city text not null default '',
  avatar_url text,
  avatar_path text,
  created_at timestamptz not null default now()
);

alter table public.profiles add column if not exists username text;
alter table public.profiles add column if not exists bio text not null default '';
alter table public.profiles add column if not exists city text not null default '';
alter table public.profiles add column if not exists avatar_path text;
alter table public.profiles drop column if exists is_admin;
update public.profiles
set username = 'member_' || replace(id::text, '-', '')
where username is null or btrim(username) = '';
alter table public.profiles alter column username set not null;
create unique index if not exists profiles_username_idx on public.profiles (username);

create table if not exists public.admin_roles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.suspended_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  reason text not null default '',
  suspended_by uuid not null references auth.users(id),
  suspended_at timestamptz not null default now()
);

create table if not exists public.ai_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  usage_date date not null default current_date,
  request_count integer not null default 0,
  primary key (user_id, usage_date)
);

create or replace function public.is_saathi_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.admin_roles
    where user_id = auth.uid()
  );
$$;

revoke all on function public.is_saathi_admin() from public;
grant execute on function public.is_saathi_admin() to authenticated;
grant execute on function public.is_saathi_admin() to anon;

create or replace function public.is_saathi_suspended()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.suspended_users where user_id = auth.uid());
$$;

revoke all on function public.is_saathi_suspended() from public;
grant execute on function public.is_saathi_suspended() to authenticated;

create or replace function public.consume_saathi_ai_quota()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  allowed boolean := false;
begin
  if auth.uid() is null or public.is_saathi_suspended() then return false; end if;
  insert into public.ai_usage(user_id, usage_date, request_count)
  values (auth.uid(), current_date, 1)
  on conflict (user_id, usage_date) do update
    set request_count = public.ai_usage.request_count + 1
    where public.ai_usage.request_count < 40
  returning true into allowed;
  return coalesce(allowed, false);
end;
$$;

revoke all on function public.consume_saathi_ai_quota() from public;
grant execute on function public.consume_saathi_ai_quota() to authenticated;

create table if not exists public.posts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  body text not null,
  topic text not null default 'Other',
  media_url text,
  media_path text,
  media_type text,
  like_count integer not null default 0,
  comment_count integer not null default 0,
  status text not null default 'active' check (status in ('active', 'hidden', 'removed')),
  created_at timestamptz not null default now()
);

alter table public.posts add column if not exists media_url text;
alter table public.posts add column if not exists media_path text;
alter table public.posts add column if not exists media_type text;
alter table public.posts add column if not exists like_count integer not null default 0;
alter table public.posts add column if not exists comment_count integer not null default 0;
alter table public.posts add column if not exists status text not null default 'active';

create table if not exists public.comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 1000),
  status text not null default 'active' check (status in ('active', 'hidden', 'removed')),
  created_at timestamptz not null default now()
);

create table if not exists public.post_likes (
  post_id uuid not null references public.posts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

create table if not exists public.saved_posts (
  post_id uuid not null references public.posts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

create table if not exists public.follows (
  follower_id uuid not null references public.profiles(id) on delete cascade,
  following_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower_id, following_id),
  check (follower_id <> following_id)
);

create table if not exists public.stories (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  media_path text not null,
  media_url text not null,
  media_type text not null,
  expires_at timestamptz not null default (now() + interval '24 hours'),
  created_at timestamptz not null default now()
);

create table if not exists public.listings (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  category text not null check (category in ('marketplace', 'jobs', 'property', 'contractors', 'services', 'career')),
  title text not null,
  description text not null,
  price text,
  location text not null default '',
  image_urls text[] not null default '{}',
  image_paths text[] not null default '{}',
  contact_phone text,
  status text not null default 'active' check (status in ('active', 'hidden', 'removed', 'sold', 'closed')),
  created_at timestamptz not null default now()
);

alter table public.listings add column if not exists image_urls text[] not null default '{}';
alter table public.listings add column if not exists image_paths text[] not null default '{}';
alter table public.listings add column if not exists status text not null default 'active';

create table if not exists public.job_profiles (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  headline text not null default '',
  experience_years integer not null default 0 check (experience_years between 0 and 60),
  skills text[] not null default '{}',
  updated_at timestamptz not null default now()
);

create table if not exists public.resume_documents (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  storage_path text not null,
  updated_at timestamptz not null default now()
);

create or replace function public.mark_saathi_thread_read(other_user_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.messages
  set read_at = now()
  where recipient_id = auth.uid() and sender_id = other_user_id and read_at is null;
$$;
revoke all on function public.mark_saathi_thread_read(uuid) from public;
grant execute on function public.mark_saathi_thread_read(uuid) to authenticated;

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles(id) on delete cascade,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  listing_id uuid references public.listings(id) on delete set null,
  body text not null check (char_length(body) between 1 and 4000),
  read_at timestamptz,
  created_at timestamptz not null default now(),
  check (sender_id <> recipient_id)
);

alter table public.messages add column if not exists listing_id uuid references public.listings(id) on delete set null;
alter table public.messages add column if not exists read_at timestamptz;

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  actor_id uuid references public.profiles(id) on delete set null,
  kind text not null,
  body text not null,
  target_type text,
  target_id uuid,
  read boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.notifications add column if not exists actor_id uuid references public.profiles(id) on delete set null;
alter table public.notifications add column if not exists target_type text;
alter table public.notifications add column if not exists target_id uuid;

create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  target_type text not null check (target_type in ('post', 'listing', 'profile', 'comment')),
  target_id uuid not null,
  reason text not null check (char_length(reason) between 1 and 500),
  status text not null default 'open' check (status in ('open', 'reviewed', 'dismissed')),
  created_at timestamptz not null default now()
);

create index if not exists posts_feed_idx on public.posts (topic, status, created_at desc);
create index if not exists listings_feed_idx on public.listings (category, status, created_at desc);
create index if not exists comments_post_idx on public.comments (post_id, created_at);
create index if not exists stories_expiry_idx on public.stories (expires_at);
create index if not exists messages_thread_idx on public.messages (sender_id, recipient_id, created_at);
create index if not exists notifications_user_idx on public.notifications (user_id, created_at desc);
create index if not exists reports_status_idx on public.reports (status, created_at desc);

create or replace function public.create_profile_for_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name, username)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    'member_' || replace(new.id::text, '-', '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_saathi on auth.users;
create trigger on_auth_user_created_saathi
  after insert on auth.users
  for each row execute function public.create_profile_for_new_user();

create or replace function public.refresh_post_counts()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  affected_post uuid;
begin
  if tg_op = 'DELETE' then
    affected_post := old.post_id;
  else
    affected_post := new.post_id;
  end if;
  update public.posts p
  set like_count = (select count(*) from public.post_likes l where l.post_id = affected_post),
      comment_count = (select count(*) from public.comments c where c.post_id = affected_post and c.status = 'active')
  where p.id = affected_post;
  return null;
end;
$$;

drop trigger if exists refresh_post_counts_after_like on public.post_likes;
create trigger refresh_post_counts_after_like
  after insert or delete on public.post_likes
  for each row execute function public.refresh_post_counts();
drop trigger if exists refresh_post_counts_after_comment on public.comments;
create trigger refresh_post_counts_after_comment
  after insert or delete or update of status on public.comments
  for each row execute function public.refresh_post_counts();

update public.posts p
set like_count = (select count(*) from public.post_likes l where l.post_id = p.id),
    comment_count = (select count(*) from public.comments c where c.post_id = p.id and c.status = 'active');

create or replace function public.notify_post_interaction()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  post_owner uuid;
  actor_name text;
  interaction_kind text;
  interaction_body text;
begin
  select p.owner_id into post_owner from public.posts p where p.id = new.post_id;
  if post_owner is null or post_owner = new.user_id then return new; end if;
  select p.full_name into actor_name from public.profiles p where p.id = new.user_id;
  interaction_kind := 'like';
  interaction_body := coalesce(actor_name, 'A member') || ' liked your post.';
  insert into public.notifications(user_id, actor_id, kind, body, target_type, target_id)
  values (post_owner, new.user_id, interaction_kind, interaction_body, 'post', new.post_id);
  return new;
end;
$$;

drop trigger if exists notify_post_like on public.post_likes;
create trigger notify_post_like after insert on public.post_likes
for each row execute function public.notify_post_interaction();

create or replace function public.notify_new_comment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  post_owner uuid;
  actor_name text;
begin
  select p.owner_id into post_owner from public.posts p where p.id = new.post_id;
  if post_owner is null or post_owner = new.author_id then return new; end if;
  select p.full_name into actor_name from public.profiles p where p.id = new.author_id;
  insert into public.notifications(user_id, actor_id, kind, body, target_type, target_id)
  values (post_owner, new.author_id, 'comment', coalesce(actor_name, 'A member') || ' commented on your post.', 'post', new.post_id);
  return new;
end;
$$;

drop trigger if exists notify_new_post_comment on public.comments;
create trigger notify_new_post_comment after insert on public.comments
for each row execute function public.notify_new_comment();

create or replace function public.notify_new_follow()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_name text;
begin
  select p.full_name into actor_name from public.profiles p where p.id = new.follower_id;
  insert into public.notifications(user_id, actor_id, kind, body, target_type, target_id)
  values (new.following_id, new.follower_id, 'follow', coalesce(actor_name, 'A member') || ' started following you.', 'profile', new.follower_id);
  return new;
end;
$$;

drop trigger if exists notify_new_profile_follow on public.follows;
create trigger notify_new_profile_follow after insert on public.follows
for each row execute function public.notify_new_follow();

create or replace function public.notify_new_message()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_name text;
  notice_kind text;
  notice_body text;
begin
  select p.full_name into actor_name from public.profiles p where p.id = new.sender_id;
  notice_kind := case when new.listing_id is null then 'message' else 'listing_inquiry' end;
  notice_body := case when new.listing_id is null then 'New message from ' else 'New listing inquiry from ' end || coalesce(actor_name, 'a member') || '.';
  insert into public.notifications(user_id, actor_id, kind, body, target_type, target_id)
  values (new.recipient_id, new.sender_id, notice_kind, notice_body, 'message', new.id);
  return new;
end;
$$;

drop trigger if exists notify_new_direct_message on public.messages;
create trigger notify_new_direct_message after insert on public.messages
for each row execute function public.notify_new_message();

alter table public.profiles enable row level security;
alter table public.admin_roles enable row level security;
alter table public.suspended_users enable row level security;
alter table public.ai_usage enable row level security;
alter table public.posts enable row level security;
alter table public.comments enable row level security;
alter table public.post_likes enable row level security;
alter table public.saved_posts enable row level security;
alter table public.follows enable row level security;
alter table public.stories enable row level security;
alter table public.listings enable row level security;
alter table public.job_profiles enable row level security;
alter table public.resume_documents enable row level security;
alter table public.messages enable row level security;
alter table public.notifications enable row level security;
alter table public.reports enable row level security;

drop policy if exists "profiles are public" on public.profiles;
drop policy if exists "users insert own profile" on public.profiles;
drop policy if exists "users update own profile" on public.profiles;
drop policy if exists "admins manage profiles" on public.profiles;
drop policy if exists "users manage own admin role" on public.admin_roles;
drop policy if exists "admins read admin roles" on public.admin_roles;
drop policy if exists "admins manage suspensions" on public.suspended_users;
drop policy if exists "posts are public" on public.posts;
drop policy if exists "users insert posts" on public.posts;
drop policy if exists "owners update posts" on public.posts;
drop policy if exists "owners delete posts" on public.posts;
drop policy if exists "read visible posts" on public.posts;
drop policy if exists "authenticated users create posts" on public.posts;
drop policy if exists "owners and admins update posts" on public.posts;
drop policy if exists "owners and admins delete posts" on public.posts;
drop policy if exists "read visible comments" on public.comments;
drop policy if exists "authenticated users create comments" on public.comments;
drop policy if exists "authors and admins moderate comments" on public.comments;
drop policy if exists "authors and admins delete comments" on public.comments;
drop policy if exists "read likes" on public.post_likes;
drop policy if exists "users like as themselves" on public.post_likes;
drop policy if exists "users unlike as themselves" on public.post_likes;
drop policy if exists "users read own saved posts" on public.saved_posts;
drop policy if exists "users save own posts" on public.saved_posts;
drop policy if exists "users unsave own posts" on public.saved_posts;
drop policy if exists "follows are public" on public.follows;
drop policy if exists "users manage own follows" on public.follows;
drop policy if exists "users remove own follows" on public.follows;
drop policy if exists "read follows" on public.follows;
drop policy if exists "users follow as themselves" on public.follows;
drop policy if exists "users unfollow as themselves" on public.follows;
drop policy if exists "read active stories" on public.stories;
drop policy if exists "users create own stories" on public.stories;
drop policy if exists "owners and admins delete stories" on public.stories;
drop policy if exists "listings are public" on public.listings;
drop policy if exists "users insert listings" on public.listings;
drop policy if exists "owners update listings" on public.listings;
drop policy if exists "owners delete listings" on public.listings;
drop policy if exists "read active listings" on public.listings;
drop policy if exists "users create own listings" on public.listings;
drop policy if exists "owners and admins update listings" on public.listings;
drop policy if exists "owners and admins delete listings" on public.listings;
drop policy if exists "read public job profiles" on public.job_profiles;
drop policy if exists "users manage own job profile" on public.job_profiles;
drop policy if exists "users read own resume record" on public.resume_documents;
drop policy if exists "users manage own resume record" on public.resume_documents;
drop policy if exists "users read their messages" on public.messages;
drop policy if exists "users send messages" on public.messages;
drop policy if exists "participants read messages" on public.messages;
drop policy if exists "users send messages as themselves" on public.messages;
drop policy if exists "recipients mark messages read" on public.messages;
drop policy if exists "users read own notifications" on public.notifications;
drop policy if exists "users update own notifications" on public.notifications;
drop policy if exists "users submit reports" on public.reports;
drop policy if exists "admins review reports" on public.reports;
drop policy if exists "admins update reports" on public.reports;
drop policy if exists "public media is readable" on storage.objects;
drop policy if exists "members upload public media" on storage.objects;
drop policy if exists "members update their public media" on storage.objects;
drop policy if exists "members delete their public media" on storage.objects;
drop policy if exists "users access own private documents" on storage.objects;

drop policy if exists "profiles are public" on public.profiles;
drop policy if exists "users update own profile" on public.profiles;
drop policy if exists "users insert own profile" on public.profiles;
drop policy if exists "admins manage profiles" on public.profiles;
create policy "profiles are public" on public.profiles for select using (true);
create policy "users insert own profile" on public.profiles for insert to authenticated with check (auth.uid() = id and not public.is_saathi_suspended());
create policy "users update own profile" on public.profiles for update to authenticated using (auth.uid() = id and not public.is_saathi_suspended()) with check (auth.uid() = id and not public.is_saathi_suspended());
create policy "admins manage profiles" on public.profiles for update to authenticated using (public.is_saathi_admin()) with check (public.is_saathi_admin());

drop policy if exists "admins read admin roles" on public.admin_roles;
create policy "admins read admin roles" on public.admin_roles for select to authenticated using (public.is_saathi_admin());
drop policy if exists "admins manage suspensions" on public.suspended_users;
create policy "admins manage suspensions" on public.suspended_users for all to authenticated using (public.is_saathi_admin()) with check (public.is_saathi_admin());

drop policy if exists "posts are public" on public.posts;
drop policy if exists "users insert posts" on public.posts;
drop policy if exists "owners update posts" on public.posts;
drop policy if exists "owners delete posts" on public.posts;
drop policy if exists "read visible posts" on public.posts;
drop policy if exists "authenticated users create posts" on public.posts;
drop policy if exists "owners and admins update posts" on public.posts;
drop policy if exists "owners and admins delete posts" on public.posts;
drop policy if exists "owners and admins delete posts" on public.posts;
create policy "read visible posts" on public.posts for select using (status = 'active' or owner_id = auth.uid() or public.is_saathi_admin());
create policy "authenticated users create posts" on public.posts for insert to authenticated with check (owner_id = auth.uid() and not public.is_saathi_suspended());
create policy "owners and admins update posts" on public.posts for update to authenticated using ((owner_id = auth.uid() and not public.is_saathi_suspended()) or public.is_saathi_admin()) with check ((owner_id = auth.uid() and not public.is_saathi_suspended()) or public.is_saathi_admin());
create policy "owners and admins delete posts" on public.posts for delete to authenticated using (owner_id = auth.uid() or public.is_saathi_admin());

drop policy if exists "read visible comments" on public.comments;
drop policy if exists "authenticated users create comments" on public.comments;
drop policy if exists "authors and admins moderate comments" on public.comments;
drop policy if exists "authors and admins delete comments" on public.comments;
drop policy if exists "authors and admins delete comments" on public.comments;
create policy "read visible comments" on public.comments for select using (status = 'active' or author_id = auth.uid() or public.is_saathi_admin());
create policy "authenticated users create comments" on public.comments for insert to authenticated with check (author_id = auth.uid() and not public.is_saathi_suspended());
create policy "authors and admins moderate comments" on public.comments for update to authenticated using ((author_id = auth.uid() and not public.is_saathi_suspended()) or public.is_saathi_admin()) with check ((author_id = auth.uid() and not public.is_saathi_suspended()) or public.is_saathi_admin());
create policy "authors and admins delete comments" on public.comments for delete to authenticated using (author_id = auth.uid() or public.is_saathi_admin());

drop policy if exists "read likes" on public.post_likes;
drop policy if exists "users like as themselves" on public.post_likes;
drop policy if exists "users unlike as themselves" on public.post_likes;
drop policy if exists "read likes" on public.post_likes;
drop policy if exists "users like as themselves" on public.post_likes;
drop policy if exists "users unlike as themselves" on public.post_likes;
create policy "read likes" on public.post_likes for select using (true);
create policy "users like as themselves" on public.post_likes for insert to authenticated with check (user_id = auth.uid() and not public.is_saathi_suspended());
create policy "users unlike as themselves" on public.post_likes for delete to authenticated using (user_id = auth.uid() or public.is_saathi_admin());

drop policy if exists "users read own saved posts" on public.saved_posts;
drop policy if exists "users save own posts" on public.saved_posts;
drop policy if exists "users unsave own posts" on public.saved_posts;
create policy "users read own saved posts" on public.saved_posts for select to authenticated using (user_id = auth.uid());
create policy "users save own posts" on public.saved_posts for insert to authenticated with check (user_id = auth.uid() and not public.is_saathi_suspended());
create policy "users unsave own posts" on public.saved_posts for delete to authenticated using (user_id = auth.uid());

drop policy if exists "follows are public" on public.follows;
drop policy if exists "users manage own follows" on public.follows;
drop policy if exists "users remove own follows" on public.follows;
create policy "read follows" on public.follows for select using (true);
drop policy if exists "read follows" on public.follows;
drop policy if exists "users follow as themselves" on public.follows;
drop policy if exists "users unfollow as themselves" on public.follows;
create policy "read follows" on public.follows for select using (true);
create policy "users follow as themselves" on public.follows for insert to authenticated with check (follower_id = auth.uid() and follower_id <> following_id and not public.is_saathi_suspended());
create policy "users unfollow as themselves" on public.follows for delete to authenticated using (follower_id = auth.uid());

drop policy if exists "read active stories" on public.stories;
drop policy if exists "users create own stories" on public.stories;
drop policy if exists "owners and admins delete stories" on public.stories;
create policy "read active stories" on public.stories for select using (expires_at > now() or owner_id = auth.uid() or public.is_saathi_admin());
create policy "users create own stories" on public.stories for insert to authenticated with check (owner_id = auth.uid() and not public.is_saathi_suspended() and expires_at <= now() + interval '24 hours' and expires_at > now());
create policy "owners and admins delete stories" on public.stories for delete to authenticated using (owner_id = auth.uid() or public.is_saathi_admin());

drop policy if exists "listings are public" on public.listings;
drop policy if exists "users insert listings" on public.listings;
drop policy if exists "owners update listings" on public.listings;
drop policy if exists "owners delete listings" on public.listings;
drop policy if exists "read active listings" on public.listings;
drop policy if exists "users create own listings" on public.listings;
drop policy if exists "owners and admins update listings" on public.listings;
drop policy if exists "owners and admins delete listings" on public.listings;
create policy "read active listings" on public.listings for select using (status = 'active' or owner_id = auth.uid() or public.is_saathi_admin());
create policy "users create own listings" on public.listings for insert to authenticated with check (owner_id = auth.uid() and not public.is_saathi_suspended());
create policy "owners and admins update listings" on public.listings for update to authenticated using ((owner_id = auth.uid() and not public.is_saathi_suspended()) or public.is_saathi_admin()) with check ((owner_id = auth.uid() and not public.is_saathi_suspended()) or public.is_saathi_admin());
create policy "owners and admins delete listings" on public.listings for delete to authenticated using (owner_id = auth.uid() or public.is_saathi_admin());

drop policy if exists "read public job profiles" on public.job_profiles;
drop policy if exists "users manage own job profile" on public.job_profiles;
create policy "read public job profiles" on public.job_profiles for select using (true);
create policy "users manage own job profile" on public.job_profiles for all to authenticated using (user_id = auth.uid() and not public.is_saathi_suspended()) with check (user_id = auth.uid() and not public.is_saathi_suspended());
drop policy if exists "users read own resume record" on public.resume_documents;
drop policy if exists "users manage own resume record" on public.resume_documents;
create policy "users read own resume record" on public.resume_documents for select to authenticated using (user_id = auth.uid() or public.is_saathi_admin());
create policy "users manage own resume record" on public.resume_documents for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "users read their messages" on public.messages;
drop policy if exists "users send messages" on public.messages;
drop policy if exists "participants read messages" on public.messages;
drop policy if exists "users send messages as themselves" on public.messages;
drop policy if exists "recipients mark messages read" on public.messages;
create policy "participants read messages" on public.messages for select to authenticated using (auth.uid() = sender_id or auth.uid() = recipient_id or public.is_saathi_admin());
create policy "users send messages as themselves" on public.messages for insert to authenticated with check (sender_id = auth.uid() and sender_id <> recipient_id and not public.is_saathi_suspended());

drop policy if exists "users read own notifications" on public.notifications;
drop policy if exists "users update own notifications" on public.notifications;
create policy "users read own notifications" on public.notifications for select to authenticated using (user_id = auth.uid());
create policy "users update own notifications" on public.notifications for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "users submit reports" on public.reports;
drop policy if exists "admins review reports" on public.reports;
drop policy if exists "admins update reports" on public.reports;
create policy "users submit reports" on public.reports for insert to authenticated with check (reporter_id = auth.uid());
create policy "admins review reports" on public.reports for select to authenticated using (public.is_saathi_admin());
create policy "admins update reports" on public.reports for update to authenticated using (public.is_saathi_admin()) with check (public.is_saathi_admin());

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('public-media', 'public-media', true, 15728640, array['image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm'])
on conflict (id) do update set public = true, file_size_limit = 15728640;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('private-documents', 'private-documents', false, 10485760, array['application/pdf'])
on conflict (id) do update set public = false, file_size_limit = 10485760;

drop policy if exists "public media is readable" on storage.objects;
drop policy if exists "members upload public media" on storage.objects;
drop policy if exists "members update their public media" on storage.objects;
drop policy if exists "members delete their public media" on storage.objects;
create policy "public media is readable" on storage.objects for select using (bucket_id = 'public-media');
create policy "members upload public media" on storage.objects for insert to authenticated with check (bucket_id = 'public-media' and (storage.foldername(name))[1] = auth.uid()::text and not public.is_saathi_suspended());
create policy "members update their public media" on storage.objects for update to authenticated using (bucket_id = 'public-media' and (storage.foldername(name))[1] = auth.uid()::text and not public.is_saathi_suspended()) with check (bucket_id = 'public-media' and (storage.foldername(name))[1] = auth.uid()::text and not public.is_saathi_suspended());
create policy "members delete their public media" on storage.objects for delete to authenticated using (bucket_id = 'public-media' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_saathi_admin()));

drop policy if exists "users access own private documents" on storage.objects;
create policy "users access own private documents" on storage.objects for all to authenticated using (bucket_id = 'private-documents' and (storage.foldername(name))[1] = auth.uid()::text and not public.is_saathi_suspended()) with check (bucket_id = 'private-documents' and (storage.foldername(name))[1] = auth.uid()::text and not public.is_saathi_suspended());

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'messages'
  ) then
    alter publication supabase_realtime add table public.messages;
  end if;
end;
$$;

-- After your first account is registered, grant its phone/user account administrator
-- access from the Supabase SQL editor:
-- insert into public.admin_roles (user_id)
-- select id from auth.users where phone = '+91YOUR_MOBILE_NUMBER'
-- on conflict do nothing;
