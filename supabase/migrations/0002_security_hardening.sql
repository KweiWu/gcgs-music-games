-- =========================================================
-- Campus Arcade Ranking
-- Security hardening patch for 0001_initial_schema.sql
-- Apply this AFTER the existing schema has been reviewed.
--
-- IMPORTANT:
-- 1. This patch assumes the tables, enums, policies, and
--    public.has_role() function from 0001 already exist.
-- 2. It intentionally keeps official-score writes server-only.
-- 3. It does NOT implement provider OAuth/token encryption,
--    score approval RPCs, or rating calculation.
-- =========================================================

-- ---------------------------------------------------------
-- 1. Restrict table privileges.
-- RLS policies alone do not replace SQL GRANT/REVOKE controls.
-- ---------------------------------------------------------

revoke all on table public.profiles from anon, authenticated;
revoke all on table public.user_roles from anon, authenticated;
revoke all on table public.student_verifications from anon, authenticated;
revoke all on table public.games from anon, authenticated;
revoke all on table public.songs from anon, authenticated;
revoke all on table public.charts from anon, authenticated;
revoke all on table public.game_accounts from anon, authenticated;
revoke all on table public.provider_connections from anon, authenticated;
revoke all on table public.score_records from anon, authenticated;
revoke all on table public.score_submissions from anon, authenticated;
revoke all on table public.sync_runs from anon, authenticated;
revoke all on table public.rating_snapshots from anon, authenticated;
revoke all on table public.ranking_snapshots from anon, authenticated;
revoke all on table public.ranking_entries from anon, authenticated;
revoke all on table public.admin_audit_logs from anon, authenticated;

-- Public, non-sensitive profile and game catalog reads.
grant select on table public.profiles to anon, authenticated;
grant select on table public.games, public.songs, public.charts to anon, authenticated;

-- A signed-in user may edit only ordinary profile fields.
-- They cannot change is_verified or status through the client.
grant update (username, display_name, avatar_url)
on table public.profiles to authenticated;

-- Linked game accounts: users may view and create their own links.
grant select, insert on table public.game_accounts to authenticated;

-- Verification requests: users may view and submit their own request.
-- Sensitive review fields and status are deliberately excluded.
grant select on table public.student_verifications to authenticated;
grant insert (user_id, school_email, document_path)
on table public.student_verifications to authenticated;

-- Score submissions: users may view and create their own submissions.
-- status, reviewed_by, reviewed_at and review_note are server/admin-only.
grant select on table public.score_submissions to authenticated;
grant insert (user_id, game_id, image_path, submitted_data)
on table public.score_submissions to authenticated;

-- Users may view their own sync history.
grant select on table public.sync_runs to authenticated;

-- Public leaderboard data: RLS policies determine which rows are visible.
grant select on table public.score_records to anon, authenticated;
grant select on table public.rating_snapshots to anon, authenticated;
grant select on table public.ranking_snapshots to anon, authenticated;
grant select on table public.ranking_entries to anon, authenticated;

-- No browser-client grants are given to user_roles, provider_connections,
-- admin_audit_logs, or write access to official scores/rating/rankings.
-- Trusted server-side code must perform those operations.

-- ---------------------------------------------------------
-- 2. Ensure the role helper is callable only by signed-in users.
-- ---------------------------------------------------------

revoke all on function public.has_role(public.app_role) from public;
grant execute on function public.has_role(public.app_role) to authenticated;

-- ---------------------------------------------------------
-- 3. Tighten profile updates.
-- The column-level GRANT above prevents client changes to
-- is_verified/status even if a broad UPDATE policy is added later.
-- ---------------------------------------------------------

drop policy if exists "Users update own profile" on public.profiles;
create policy "Users update own profile"
on public.profiles
for update
to authenticated
using ((select auth.uid()) = id)
with check ((select auth.uid()) = id);

-- ---------------------------------------------------------
-- 4. Tighten own-row inserts and allow unlinking a game account.
-- Column-level grants prevent users from setting protected review
-- fields on verification and score-submission rows.
-- ---------------------------------------------------------

drop policy if exists "Users delete own game accounts" on public.game_accounts;
create policy "Users delete own game accounts"
on public.game_accounts
for delete
to authenticated
using ((select auth.uid()) = user_id);

grant delete on table public.game_accounts to authenticated;

-- ---------------------------------------------------------
-- 5. Private evidence storage.
-- Both student verification documents and manual score screenshots
-- can be stored in this private bucket.
--
-- Required object path convention:
--   <authenticated-user-uuid>/<generated-filename>
--
-- Never use a public bucket for student identity documents.
-- ---------------------------------------------------------

insert into storage.buckets (id, name, public)
values ('private-submissions', 'private-submissions', false)
on conflict (id) do update
set public = false;

drop policy if exists "Users upload own private submissions"
on storage.objects;
create policy "Users upload own private submissions"
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'private-submissions'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

drop policy if exists "Users read own private submissions"
on storage.objects;
create policy "Users read own private submissions"
on storage.objects
for select
to authenticated
using (
  bucket_id = 'private-submissions'
  and (
    (storage.foldername(name))[1] = (select auth.uid())::text
    or (select public.has_role('admin'))
    or (select public.has_role('super_admin'))
  )
);

drop policy if exists "Users delete own private submissions"
on storage.objects;
create policy "Users delete own private submissions"
on storage.objects
for delete
to authenticated
using (
  bucket_id = 'private-submissions'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

-- ---------------------------------------------------------
-- 6. Operational notes
-- ---------------------------------------------------------
-- A. Do not put SUPABASE_SERVICE_ROLE_KEY in browser code or any
--    NEXT_PUBLIC_ variable. Use it only in trusted server runtime.
-- B. Provider OAuth tokens must be encrypted before storage.
--    The encryption key belongs only in server environment secrets.
-- C. Build server-side review operations that verify admin role,
--    update submission status, and insert official score rows in
--    one database transaction. Do not let the browser write
--    score_records directly.
-- D. Add provider-specific uniqueness constraints only after the
--    provider's record-ID semantics are confirmed. The initial
--    schema's index on (source_provider, source_record_id) assumes
--    record IDs are unique within each provider globally; if not,
--    include the account/user identifier in that key.
-- E. The current profiles table is publicly readable. Keep only
--    public fields in it; do not add student numbers, private email,
--    identity documents, or OAuth tokens to this table.
-- F. Review storage file size/type restrictions and add server-side
--    validation before accepting uploaded files.
--
-- END OF SECURITY HARDENING PATCH
