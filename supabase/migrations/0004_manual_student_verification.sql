-- Manual student identity verification, isolated from score review.
-- Apply after 0001_initial_schema.sql, 0002_security_hardening.sql,
-- and 0003_profile_class_name.sql.

-- Class is private unless the student opts in. Older rows are made private
-- only when the value is missing; an existing explicit opt-in is preserved.
alter table public.profiles
  add column if not exists class_public boolean not null default false;

update public.profiles
set class_public = false
where class_public is null;

alter table public.profiles
  alter column class_public set default false,
  alter column class_public set not null;

alter table public.student_verifications
  add column if not exists real_name text,
  add column if not exists class_name text;

create index if not exists student_verifications_user_created_idx
  on public.student_verifications (user_id, created_at desc);

-- Direct inserts could set arbitrary student data and bypass the upload/RPC
-- checks. All new requests must pass through submit_student_verification().
drop policy if exists "Users submit own verification"
  on public.student_verifications;
revoke insert on table public.student_verifications from anon, authenticated;
revoke insert (user_id, school_email, document_path)
  on table public.student_verifications from authenticated;

-- Keep personal identity documents in their own private bucket so the
-- existing private-submissions bucket and score workflow remain unchanged.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'student-verification-documents',
  'student-verification-documents',
  false,
  8388608,
  array['image/jpeg', 'image/png', 'image/webp']::text[]
)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Students upload own verification image"
  on storage.objects;
create policy "Students upload own verification image"
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'student-verification-documents'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and owner_id = (select auth.uid())::text
);

drop policy if exists "Students and admins read verification image"
  on storage.objects;
create policy "Students and admins read verification image"
on storage.objects
for select
to authenticated
using (
  bucket_id = 'student-verification-documents'
  and (
    owner_id = (select auth.uid())::text
    or (select public.has_role('admin'::public.app_role))
    or (select public.has_role('super_admin'::public.app_role))
  )
);

-- Let students clean up only uploads that are not attached to an application.
drop policy if exists "Students delete unused verification image"
  on storage.objects;
create policy "Students delete unused verification image"
on storage.objects
for delete
to authenticated
using (
  bucket_id = 'student-verification-documents'
  and owner_id = (select auth.uid())::text
  and not exists (
    select 1
    from public.student_verifications v
    where v.document_path = storage.objects.name
  )
);

-- Profiles themselves are private. Rankings read only a safe projection that
-- omits class_name unless the student explicitly opts in.
create schema if not exists campus_private;

grant usage on schema campus_private to anon, authenticated;

create or replace function campus_private.is_eligible_student(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from public.profiles p
    where p.id = p_user_id
      and p.is_verified = true
      and p.status = 'active'
  );
$function$;

revoke all on function campus_private.is_eligible_student(uuid) from public;
grant execute on function campus_private.is_eligible_student(uuid) to anon, authenticated;

drop policy if exists "Profiles are publicly readable" on public.profiles;
drop policy if exists "Verified profiles are publicly readable" on public.profiles;
drop policy if exists "Users read own profile" on public.profiles;
drop policy if exists "Profiles own row readable" on public.profiles;
drop policy if exists "Profiles admins readable" on public.profiles;

create policy "Profiles own row readable"
on public.profiles
for select
to authenticated
using ((select auth.uid()) = id);

create policy "Profiles admins readable"
on public.profiles
for select
to authenticated
using (
  (select public.has_role('admin'::public.app_role))
  or (select public.has_role('super_admin'::public.app_role))
);

revoke all on table public.profiles from anon, authenticated;
grant select on table public.profiles to authenticated;
grant update (username, display_name, avatar_url, class_public)
  on table public.profiles to authenticated;

create or replace view public.verified_profiles
with (security_barrier = true)
as
select
  p.id,
  p.username,
  p.display_name,
  p.avatar_url,
  case when p.class_public then p.class_name else null end as class_name
from public.profiles p
where p.is_verified = true
  and p.status = 'active';

revoke all on table public.verified_profiles from public, anon, authenticated;
grant select on table public.verified_profiles to anon, authenticated;

-- A verified class is set by approval, never by the student's profile editor.
revoke update (class_name) on table public.profiles from authenticated;

-- Keep score, rating, and snapshot rank rows on the same eligibility rule.
drop policy if exists "Verified student scores are readable" on public.score_records;
create policy "Verified student scores are readable"
on public.score_records
for select
to anon, authenticated
using (campus_private.is_eligible_student(user_id));

drop policy if exists "Verified student ratings are readable" on public.rating_snapshots;
create policy "Verified student ratings are readable"
on public.rating_snapshots
for select
to anon, authenticated
using (campus_private.is_eligible_student(user_id));

drop policy if exists "Ranking entries are readable" on public.ranking_entries;
create policy "Ranking entries are readable"
on public.ranking_entries
for select
to anon, authenticated
using (campus_private.is_eligible_student(user_id));

create or replace function public.submit_student_verification(
  p_real_name text,
  p_class_name text,
  p_document_path text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := (select auth.uid());
  v_request_id uuid;
  v_real_name text := btrim(coalesce(p_real_name, ''));
  v_class_name text := btrim(coalesce(p_class_name, ''));
begin
  if v_user_id is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;

  if char_length(v_real_name) < 2 or char_length(v_real_name) > 80 then
    raise exception 'real name must be 2 to 80 characters';
  end if;

  if char_length(v_class_name) < 1 or char_length(v_class_name) > 50 then
    raise exception 'class name is required and must be at most 50 characters';
  end if;

  if coalesce(p_document_path, '') !~
    ('^' || v_user_id::text || '/[0-9a-fA-F-]{36}\.(jpg|jpeg|png|webp)$') then
    raise exception 'invalid document path';
  end if;

  -- Serialize this user's submissions, preventing duplicate pending requests.
  perform pg_advisory_xact_lock(hashtextextended(v_user_id::text, 0));

  if exists (
    select 1 from public.profiles p
    where p.id = v_user_id and p.is_verified = true
  ) then
    raise exception 'student is already verified';
  end if;

  if exists (
    select 1 from public.student_verifications v
    where v.user_id = v_user_id and v.status = 'pending'
  ) then
    raise exception 'a verification request is already pending';
  end if;

  if not exists (
    select 1
    from storage.objects o
    where o.bucket_id = 'student-verification-documents'
      and o.name = p_document_path
      and o.owner_id = v_user_id::text
  ) then
    raise exception 'verification image is missing or not owned by the student';
  end if;

  insert into public.student_verifications (
    user_id,
    real_name,
    class_name,
    document_path,
    status
  )
  values (
    v_user_id,
    v_real_name,
    v_class_name,
    p_document_path,
    'pending'
  )
  returning id into v_request_id;

  return jsonb_build_object('success', true, 'verification_id', v_request_id);
end;
$function$;

revoke all on function public.submit_student_verification(text, text, text)
  from public, anon;
grant execute on function public.submit_student_verification(text, text, text)
  to authenticated;

create or replace function public.review_student_verification(
  p_verification_id uuid,
  p_decision text,
  p_review_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_admin_id uuid := (select auth.uid());
  v_request public.student_verifications%rowtype;
  v_note text := nullif(btrim(coalesce(p_review_note, '')), '');
begin
  if v_admin_id is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;

  if not (
    public.has_role('admin'::public.app_role)
    or public.has_role('super_admin'::public.app_role)
  ) then
    raise exception 'administrator role required' using errcode = '42501';
  end if;

  if p_decision is null or p_decision not in ('approve', 'reject') then
    raise exception 'decision must be approve or reject';
  end if;

  if p_decision = 'reject' and v_note is null then
    raise exception 'a reason is required when rejecting a request';
  end if;

  if v_note is not null and char_length(v_note) > 1000 then
    raise exception 'review note must be at most 1000 characters';
  end if;

  select *
  into v_request
  from public.student_verifications
  where id = p_verification_id
  for update;

  if not found then
    raise exception 'verification request not found';
  end if;

  if v_request.status <> 'pending' then
    raise exception 'verification request has already been reviewed';
  end if;

  update public.student_verifications
  set status = case when p_decision = 'approve' then 'approved'::public.verification_status else 'rejected'::public.verification_status end,
      reviewed_by = v_admin_id,
      reviewed_at = now(),
      rejection_reason = case when p_decision = 'reject' then v_note else null end
  where id = p_verification_id;

  if p_decision = 'approve' then
    update public.profiles
    set class_name = v_request.class_name,
        is_verified = true
    where id = v_request.user_id;
  end if;

  insert into public.admin_audit_logs (
    admin_user_id,
    action,
    target_type,
    target_id,
    details
  )
  values (
    v_admin_id,
    case when p_decision = 'approve'
      then 'approve_student_verification'
      else 'reject_student_verification'
    end,
    'student_verification',
    p_verification_id::text,
    jsonb_build_object('review_note', v_note)
  );

  return jsonb_build_object('success', true, 'status', p_decision);
end;
$function$;

revoke all on function public.review_student_verification(uuid, text, text)
  from public, anon;
grant execute on function public.review_student_verification(uuid, text, text)
  to authenticated;