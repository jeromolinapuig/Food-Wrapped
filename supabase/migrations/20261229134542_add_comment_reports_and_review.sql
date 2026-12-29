-- Private reports of visible comments; moderation is atomic and attributable.
-- Keep the comment identifier (not a copy of the body) after withdrawal so a
-- deleted comment does not automatically close a pending safety report.
begin;
set local lock_timeout = '5s';

create table public.comment_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  comment_id uuid not null,
  reason text not null check (reason in ('harassment','spam','illegal','child_safety','other')),
  details text check (details is null or char_length(details) <= 500),
  status text not null default 'pending' check (status in ('pending','resolved','dismissed')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references auth.users(id) on delete set null
);
create unique index comment_reports_pending_reason
  on public.comment_reports(reporter_id,comment_id,reason) where status='pending';
create index comment_reports_pending_queue
  on public.comment_reports(reason,created_at,id) where status='pending';
create index comment_reports_reporter_idx on public.comment_reports(reporter_id);
create index comment_reports_resolver_idx on public.comment_reports(resolved_by) where resolved_by is not null;

alter table public.comment_reports enable row level security;
revoke all on public.comment_reports from public,anon,authenticated;
grant insert(comment_id,reason,details),select,update(status) on public.comment_reports to authenticated;
grant all on public.comment_reports to service_role;
create policy comment_reports_submit_visible on public.comment_reports for insert to authenticated
  with check (
    reporter_id=(select auth.uid()) and status='pending'
    and resolved_by is null and resolved_at is null
    and exists(select 1 from public.entry_comments c where c.id=comment_id and c.user_id<>(select auth.uid()))
  );
create policy comment_reports_admin_read on public.comment_reports for select to authenticated
  using ((select public.is_admin()));
create policy comment_reports_admin_review on public.comment_reports for update to authenticated
  using (status='pending' and (select public.is_admin()))
  with check (
    (select public.is_admin()) and (
      status='dismissed' or (
        status='resolved' and not exists(select 1 from public.entry_comments c where c.id=comment_id)
      )
    )
  );
create trigger stamp_comment_report_resolution
  before update of status on public.comment_reports for each row
  execute function public.stamp_user_report_resolution();

-- Invoker: existing comment DELETE and report RLS remain the authorization
-- boundary. No privileged function or caller-supplied actor/content id.
create function public.moderate_comment_report(p_report_id uuid,p_action text)
returns boolean language plpgsql security invoker set search_path='' as $$
declare target uuid;
begin
  if not coalesce(public.is_admin(),false) or auth.uid() is null then
    raise exception 'Administrator required' using errcode='42501';
  end if;
  if p_action not in ('remove','dismiss') or p_action is null then
    raise exception 'Invalid moderation action' using errcode='22023';
  end if;
  select r.comment_id into target from public.comment_reports r
    where r.id=p_report_id and r.status='pending' for update;
  if not found then return false; end if;
  if p_action='remove' then
    delete from public.entry_comments where id=target;
    if exists(select from public.entry_comments where id=target) then
      raise exception 'Comment removal not verified';
    end if;
  end if;
  update public.comment_reports set status=case when p_action='remove' then 'resolved' else 'dismissed' end
    where id=p_report_id and status='pending';
  return found;
end;
$$;
revoke all on function public.moderate_comment_report(uuid,text) from public,anon,authenticated;
grant execute on function public.moderate_comment_report(uuid,text) to authenticated;
commit;
