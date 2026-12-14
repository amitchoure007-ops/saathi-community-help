-- Run this SQL in Supabase SQL Editor.
-- Enable phone authentication in Authentication > Providers > Phone.

create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  phone text,
  bio text,
  avatar_url text,
  is_admin boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.listings (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references auth.users(id) on delete cascade,
  category text not null,
  title text not null,
  description text not null,
  price text,
  location text,
  image_url text,
  contact_phone text,
  status text not null default 'active',
  created_at timestamptz not null default now()
);

create table if not exists public.posts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references auth.users(id) on delete cascade,
  title text not null,
  body text not null,
  topic text not null,
  image_url text,
  status text not null default 'active',
  created_at timestamptz not null default now()
);

create table if not exists public.follows (
  follower_id uuid references auth.users(id) on delete cascade,
  following_id uuid references auth.users(id) on delete cascade,
  primary key (follower_id, following_id)
);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid references auth.users(id) on delete cascade,
  recipient_id uuid references auth.users(id) on delete cascade,
  body text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  kind text not null,
  body text not null,
  read boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
alter table public.listings enable row level security;
alter table public.posts enable row level security;
alter table public.follows enable row level security;
alter table public.messages enable row level security;
alter table public.notifications enable row level security;

create policy "profiles are public" on public.profiles for select using (true);
create policy "users update own profile" on public.profiles for update using (auth.uid() = id);
create policy "users insert own profile" on public.profiles for insert with check (auth.uid() = id);

create policy "listings are public" on public.listings for select using (status = 'active');
create policy "users insert listings" on public.listings for insert with check (auth.uid() is not null);
create policy "owners update listings" on public.listings for update using (auth.uid() = owner_id);
create policy "owners delete listings" on public.listings for delete using (auth.uid() = owner_id);

create policy "posts are public" on public.posts for select using (status = 'active');
create policy "users insert posts" on public.posts for insert with check (auth.uid() is not null);
create policy "owners update posts" on public.posts for update using (auth.uid() = owner_id);
create policy "owners delete posts" on public.posts for delete using (auth.uid() = owner_id);

create policy "follows are public" on public.follows for select using (true);
create policy "users manage own follows" on public.follows for insert with check (auth.uid() = follower_id);
create policy "users remove own follows" on public.follows for delete using (auth.uid() = follower_id);

create policy "users read their messages" on public.messages for select using (auth.uid() = sender_id or auth.uid() = recipient_id);
create policy "users send messages" on public.messages for insert with check (auth.uid() = sender_id);

create policy "users read own notifications" on public.notifications for select using (auth.uid() = user_id);
create policy "users update own notifications" on public.notifications for update using (auth.uid() = user_id);
