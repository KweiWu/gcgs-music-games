-- Read-only security assertions for 0004_manual_student_verification.sql.
-- Run in Supabase SQL Editor after the migration. Raises an error on failure.

do $check$
declare
  v_public_bucket boolean;
  v_file_size_limit bigint;
  v_allowed_types text[];
  v_view_definition text;
  v_policy_count integer;
  v_rls_enabled boolean;
begin
  if has_table_privilege('anon', 'public.profiles', 'select') then
    raise exception 'anon can read the private profiles table';
  end if;

  if not has_table_privilege('authenticated', 'public.student_verifications', 'select') then
    raise exception 'authenticated users cannot read their own verification history';
  end if;

  if has_table_privilege('authenticated', 'public.student_verifications', 'insert')
     or has_any_column_privilege('authenticated', 'public.student_verifications', 'insert') then
    raise exception 'authenticated users can bypass the submission RPC';
  end if;

  if has_column_privilege('authenticated', 'public.profiles', 'class_name', 'update') then
    raise exception 'students can change the reviewed class directly';
  end if;

  if has_column_privilege('authenticated', 'public.profiles', 'is_verified', 'update') then
    raise exception 'students can change is_verified directly';
  end if;

  if has_column_privilege('authenticated', 'public.profiles', 'class_public', 'update') is false then
    raise exception 'students cannot control class visibility';
  end if;

  if not has_function_privilege(
    'authenticated',
    'public.submit_student_verification(text,text,text)',
    'execute'
  ) then
    raise exception 'authenticated users cannot submit through the checked RPC';
  end if;

  if has_function_privilege(
    'anon',
    'public.submit_student_verification(text,text,text)',
    'execute'
  ) then
    raise exception 'anonymous users can call the submission RPC';
  end if;

  if not has_function_privilege(
    'authenticated',
    'public.review_student_verification(uuid,text,text)',
    'execute'
  ) then
    raise exception 'authenticated callers cannot reach the role-checked review RPC';
  end if;

  if has_function_privilege(
    'anon',
    'public.review_student_verification(uuid,text,text)',
    'execute'
  ) then
    raise exception 'anonymous users can call the review RPC';
  end if;

  select b.public, b.file_size_limit, b.allowed_mime_types
  into v_public_bucket, v_file_size_limit, v_allowed_types
  from storage.buckets b
  where b.id = 'student-verification-documents';

  if not found then
    raise exception 'student verification bucket is missing';
  end if;

  if v_public_bucket is distinct from false then
    raise exception 'student verification bucket must be private';
  end if;

  if not exists (
    select 1
    from pg_attrdef d
    join pg_attribute a on a.attrelid = d.adrelid and a.attnum = d.adnum
    where d.adrelid = 'public.profiles'::regclass
      and a.attname = 'class_public'
      and pg_get_expr(d.adbin, d.adrelid) = 'false'
  ) then
    raise exception 'class_public must default to false';
  end if;

  if v_file_size_limit <> 8388608 then
    raise exception 'student verification bucket has an unexpected file size limit';
  end if;

  if v_allowed_types is distinct from array['image/jpeg', 'image/png', 'image/webp']::text[] then
    raise exception 'student verification bucket has unexpected content types';
  end if;

  if not has_table_privilege('anon', 'public.verified_profiles', 'select') then
    raise exception 'public ranking profile view is not readable';
  end if;

  select pg_get_viewdef('public.verified_profiles'::regclass, true)
  into v_view_definition;

  if v_view_definition not like '%is_verified%' or
     v_view_definition not like '%active%' or
     v_view_definition not like '%class_public%' then
    raise exception 'ranking profile view is missing eligibility or class privacy filters';
  end if;

  select count(*)
  into v_policy_count
  from pg_policies
  where schemaname = 'public'
    and tablename in ('score_records', 'rating_snapshots', 'ranking_entries')
    and policyname in (
      'Verified student scores are readable',
      'Verified student ratings are readable',
      'Ranking entries are readable'
    )
    and qual like '%is_eligible_student%';

  if v_policy_count <> 3 then
    raise exception 'score, rating, and ranking rows are not all filtered by student eligibility';
  end if;

  select count(*)
  into v_policy_count
  from pg_policies
  where schemaname = 'storage'
    and tablename = 'objects'
    and policyname in (
      'Students upload own verification image',
      'Students and admins read verification image',
      'Students delete unused verification image'
    );

  if v_policy_count <> 3 then
    raise exception 'student document storage policies are incomplete';
  end if;

  foreach v_rls_enabled in array array[
    (select c.relrowsecurity from pg_class c where c.oid = 'public.profiles'::regclass),
    (select c.relrowsecurity from pg_class c where c.oid = 'public.student_verifications'::regclass),
    (select c.relrowsecurity from pg_class c where c.oid = 'public.score_records'::regclass),
    (select c.relrowsecurity from pg_class c where c.oid = 'public.rating_snapshots'::regclass),
    (select c.relrowsecurity from pg_class c where c.oid = 'public.ranking_entries'::regclass),
    (select c.relrowsecurity from pg_class c where c.oid = 'storage.objects'::regclass)
  ]
  loop
    if v_rls_enabled is distinct from true then
      raise exception 'a protected table has RLS disabled';
    end if;
  end loop;

  raise notice 'Student verification database security checks passed.';
end;
$check$;