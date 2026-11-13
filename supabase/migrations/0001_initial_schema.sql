
-- =========================================================
-- Campus Arcade Ranking
-- Initial database schema
-- Games: maimai DX / CHUNITHM
-- =========================================================

create extension if not exists pgcrypto;

-- 1. Enums
create type public.game_type as enum ('maimai', 'chunithm');

create type public.app_role as enum (
  'student',
  'admin',
  'super_admin'
);

create type public.verification_status as enum (
  'pending',
  'approved',
  'rejected'
);

create type public.score_source as enum (
  'api',
  'manual'
);

create type public.score_status as enum (
  'pending',
  'verified',
  'rejected'
);

create type public.user_status as enum (
  'active',
  'suspended',
  'deleted'
);

-- 2. Updated-at trigger
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- 3. Student profiles
-- Only non-sensitive public profile information is stored here.
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique,
  display_name text not null default 'New Player',
  avatar_url text,
  is_verified boolean not null default false,
  status public.user_status not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger profiles_updated_at
before update on public.profiles
for each row execute function public.set_updated_at();

-- Create a profile automatically when a user registers.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'display_name', 'New Player')
  );
  return new;
end;
$$;

create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

-- 4. User roles
create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  role public.app_role not null default 'student',
  created_at timestamptz not null default now(),
  unique (user_id, role)
);

-- Helper for admin-only policies.
create or replace function public.has_role(required_role public.app_role)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.user_roles
    where user_id = (select auth.uid())
      and role = required_role
  );
$$;

-- 5. School verification
create table public.student_verifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  status public.verification_status not null default 'pending',
  school_email text,
  document_path text,
  reviewed_by uuid references public.profiles(id),
  reviewed_at timestamptz,
  rejection_reason text,
  created_at timestamptz not null default now()
);

-- 6. Game catalog
create table public.games (
  id public.game_type primary key,
  display_name text not null,
  is_active boolean not null default true
);

insert into public.games (id, display_name)
values
  ('maimai', 'maimai DX'),
  ('chunithm', 'CHUNITHM');

create table public.songs (
  id uuid primary key default gen_random_uuid(),
  game_id public.game_type not null references public.games(id),
  provider_song_id text,
  title text not null,
  artist text,
  created_at timestamptz not null default now(),
  unique (game_id, provider_song_id)
);

create table public.charts (
  id uuid primary key default gen_random_uuid(),
  song_id uuid not null references public.songs(id) on delete cascade,
  difficulty text not null,
  level text,
  chart_constant numeric(5,2),
  created_at timestamptz not null default now(),
  unique (song_id, difficulty)
);

-- 7. Linked game accounts
create table public.game_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  game_id public.game_type not null references public.games(id),
  provider text not null,
  provider_user_id text,
  display_name text,
  status text not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, game_id, provider)
);

create trigger game_accounts_updated_at
before update on public.game_accounts
for each row execute function public.set_updated_at();

-- 8. Provider connections
-- Tokens must be encrypted by trusted server-side code.
-- Never expose this table to browser clients.
create table public.provider_connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  provider text not null,
  encrypted_access_token text,
  encrypted_refresh_token text,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, provider)
);

-- 9. Score records
-- Only trusted server-side processes should write official scores.
create table public.score_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  game_id public.game_type not null references public.games(id),
  chart_id uuid references public.charts(id),
  source public.score_source not null,
  source_provider text,
  source_record_id text,
  score_value numeric(12,3),
  achievement numeric(10,4),
  rating_value numeric(8,4),
  played_at timestamptz,
  created_at timestamptz not null default now()
);

create unique index score_records_provider_unique
on public.score_records (
  source_provider,
  source_record_id
)
where source_provider is not null
  and source_record_id is not null;

create index score_records_user_game_idx
on public.score_records (user_id, game_id);

-- 10. Manual score submissions
create table public.score_submissions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  game_id public.game_type not null references public.games(id),
  image_path text,
  submitted_data jsonb not null default '{}'::jsonb,
  status public.score_status not null default 'pending',
  reviewed_by uuid references public.profiles(id),
  reviewed_at timestamptz,
  review_note text,
  created_at timestamptz not null default now()
);

-- 11. Synchronization history
create table public.sync_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  provider text not null,
  game_id public.game_type not null references public.games(id),
  status text not null default 'pending',
  records_imported integer not null default 0,
  error_message text,
  started_at timestamptz not null default now(),
  finished_at timestamptz
);

-- 12. Rating history
create table public.rating_snapshots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  game_id public.game_type not null references public.games(id),
  rating numeric(10,4) not null,
  algorithm_version text not null,
  calculated_at timestamptz not null default now()
);

create index rating_snapshots_user_game_idx
on public.rating_snapshots (user_id, game_id, calculated_at desc);

-- 13. Ranking snapshots
create table public.ranking_snapshots (
  id uuid primary key default gen_random_uuid(),
  game_id public.game_type not null references public.games(id),
  generated_at timestamptz not null default now(),
  algorithm_version text not null
);

create table public.ranking_entries (
  id uuid primary key default gen_random_uuid(),
  snapshot_id uuid not null references public.ranking_snapshots(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  rank integer not null,
  rating numeric(10,4) not null,
  created_at timestamptz not null default now(),
  unique (snapshot_id, user_id)
);

-- Tied ranks are allowed: do not make rank unique.

-- 14. Admin audit log
create table public.admin_audit_logs (
  id uuid primary key default gen_random_uuid(),
  admin_user_id uuid references public.profiles(id),
  action text not null,
  target_type text,
  target_id text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- =========================================================
-- ROW LEVEL SECURITY
-- =========================================================

alter table public.profiles enable row level security;
alter table public.user_roles enable row level security;
alter table public.student_verifications enable row level security;
alter table public.games enable row level security;
alter table public.songs enable row level security;
alter table public.charts enable row level security;
alter table public.game_accounts enable row level security;
alter table public.provider_connections enable row level security;
alter table public.score_records enable row level security;
alter table public.score_submissions enable row level security;
alter table public.sync_runs enable row level security;
alter table public.rating_snapshots enable row level security;
alter table public.ranking_snapshots enable row level security;
alter table public.ranking_entries enable row level security;
alter table public.admin_audit_logs enable row level security;

-- Public profile fields only.
create policy "Profiles are publicly readable"
on public.profiles for select
using (true);

-- Game catalog is publicly readable.
create policy "Games are publicly readable"
on public.games for select
using (true);

create policy "Songs are publicly readable"
on public.songs for select
using (true);

create policy "Charts are publicly readable"
on public.charts for select
using (true);

-- Users can read their own game accounts.
create policy "Users read own game accounts"
on public.game_accounts for select
to authenticated
using ((select auth.uid()) = user_id);

create policy "Users create own game accounts"
on public.game_accounts for insert
to authenticated
with check ((select auth.uid()) = user_id);

-- Users can read and create their own verification requests.
create policy "Users read own verifications"
on public.student_verifications for select
to authenticated
using ((select auth.uid()) = user_id);

create policy "Users submit own verification"
on public.student_verifications for insert
to authenticated
with check ((select auth.uid()) = user_id);

-- Users can read their own submissions.
create policy "Users read own submissions"
on public.score_submissions for select
to authenticated
using ((select auth.uid()) = user_id);

create policy "Users create own submissions"
on public.score_submissions for insert
to authenticated
with check ((select auth.uid()) = user_id);

-- Admins can review submissions and verifications.
create policy "Admins read all submissions"
on public.score_submissions for select
to authenticated
using (
  (select public.has_role('admin'))
  or (select public.has_role('super_admin'))
);

create policy "Admins read all verifications"
on public.student_verifications for select
to authenticated
using (
  (select public.has_role('admin'))
  or (select public.has_role('super_admin'))
);

-- Users can read their own sync history.
create policy "Users read own sync history"
on public.sync_runs for select
to authenticated
using ((select auth.uid()) = user_id);

-- Verified students' official records can be read publicly.
create policy "Verified student scores are readable"
on public.score_records for select
using (
  exists (
    select 1
    from public.profiles p
    where p.id = score_records.user_id
      and p.is_verified = true
      and p.status = 'active'
  )
);

create policy "Verified student ratings are readable"
on public.rating_snapshots for select
using (
  exists (
    select 1
    from public.profiles p
    where p.id = rating_snapshots.user_id
      and p.is_verified = true
      and p.status = 'active'
  )
);

-- Published ranking data is publicly readable.
create policy "Ranking snapshots are readable"
on public.ranking_snapshots for select
using (true);

create policy "Ranking entries are readable"
on public.ranking_entries for select
using (true);

-- No browser-client write policies are provided for:
-- user_roles, provider_connections, score_records,
-- rating_snapshots, ranking_snapshots, ranking_entries,
-- admin_audit_logs.
-- Trusted server-side code must handle those operations.

-- =========================================================
-- END
-- =========================================================
