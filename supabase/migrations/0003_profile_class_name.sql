-- Add an optional class name to student profiles.
alter table public.profiles
  add column if not exists class_name text;

-- Users may update this field only on their own profile row.
-- Keep the update grant column-scoped so protected profile fields remain unavailable.
grant update (class_name)
on table public.profiles to authenticated;

drop policy if exists "Users update own profile" on public.profiles;
create policy "Users update own profile"
on public.profiles
for update
to authenticated
using ((select auth.uid()) = id)
with check ((select auth.uid()) = id);