-- Additive migration. Validate against a staging clone and audit existing profiles/RLS first.
-- No existing content or policies are removed or modified.
begin;

create table public.user_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  reported_user_id uuid not null references auth.users(id) on delete cascade,
  reason text not null check (reason in ('harassment', 'spam', 'illegal', 'child_safety', 'other')),
  details text check (details is null or char_length(details) <= 500),
  status text not null default 'pending' check (status in ('pending', 'resolved', 'dismissed')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references auth.users(id) on delete set null,
  constraint user_reports_not_self check (reporter_id <> reported_user_id)
);

create unique index user_reports_one_pending_per_pair
  on public.user_reports (reporter_id, reported_user_id) where status = 'pending';
create index user_reports_pending_created_at
  on public.user_reports (created_at desc) where status = 'pending';

alter table public.user_reports enable row level security;
revoke all on table public.user_reports from public, anon, authenticated;
grant insert (reported_user_id, reason, details) on table public.user_reports to authenticated;
grant select on table public.user_reports to authenticated;
grant update (status) on table public.user_reports to authenticated;

create policy "Users can submit their own reports" on public.user_reports
  for insert to authenticated
  with check (
    reporter_id = (select auth.uid())
    and reported_user_id <> (select auth.uid())
    and status = 'pending'
    and resolved_at is null and resolved_by is null
  );

-- Existing admin role is used, not a caller-supplied claim. Verify profiles.is_admin
-- cannot be assigned by ordinary users before applying this migration.
create policy "Admins can read user reports" on public.user_reports
  for select to authenticated
  using (exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.is_admin is true));

create policy "Admins can resolve user reports" on public.user_reports
  for update to authenticated
  using (
    status = 'pending' and
    exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.is_admin is true)
  )
  with check (
    status in ('resolved', 'dismissed') and
    exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.is_admin is true)
  );

-- Column grants prevent callers from forging actor, timestamps, reason or target.
create function public.stamp_user_report_resolution()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.resolved_at := now();
  new.resolved_by := auth.uid();
  return new;
end;
$$;
revoke all on function public.stamp_user_report_resolution() from public, anon, authenticated;
create trigger stamp_user_report_resolution
  before update of status on public.user_reports
  for each row execute function public.stamp_user_report_resolution();
commit;
