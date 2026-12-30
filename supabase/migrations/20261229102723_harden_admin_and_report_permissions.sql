-- Restrict administrator privileges and existing moderation writes.
-- Based on the audited Food-Wrapped production schema. No rows are removed.
begin;
set local lock_timeout = '5s';

revoke all on table public.profiles from public, anon, authenticated;
revoke insert (is_admin), update (is_admin) on public.profiles from public, anon, authenticated;
grant select on public.profiles to anon, authenticated;
grant insert (id, username, display_name, avatar_url, bio, is_private, preferred_language, preferred_currency, equipped_frame, favorite_burger_type, favorite_sauce, favorite_doneness, favorite_bread) on public.profiles to authenticated;
grant update (username, display_name, avatar_url, bio, is_private, preferred_language, preferred_currency, equipped_frame, favorite_burger_type, favorite_sauce, favorite_doneness, favorite_bread) on public.profiles to authenticated;

-- These RPCs are only called by service-role Edge Functions, internal
-- SECURITY DEFINER functions or scheduled database jobs. They must not be
-- callable from a public client, especially RPCs returning push credentials.
revoke execute on function public.create_immediate_admin_notification_campaign(uuid, text, text, text),
  public.claim_admin_notification_campaign_deliveries(uuid, integer),
  public.claim_due_admin_notification_deliveries(integer),
  public.queue_admin_notification_deliveries(uuid),
  public.finalize_admin_notification_campaigns(),
  public.finalize_monthly_frames(date, boolean)
  from public, anon, authenticated;
grant execute on function public.create_immediate_admin_notification_campaign(uuid, text, text, text),
  public.claim_admin_notification_campaign_deliveries(uuid, integer),
  public.claim_due_admin_notification_deliveries(integer),
  public.queue_admin_notification_deliveries(uuid),
  public.finalize_admin_notification_campaigns(),
  public.finalize_monthly_frames(date, boolean)
  to service_role;

-- Preserve the existing feed's upsert (entry_id, reporter_id, reason, status)
-- while disallowing forged resolution metadata and reopening closed reports.
revoke all on table public.entry_reports from public, anon, authenticated;
grant select on public.entry_reports to authenticated;
grant insert (entry_id, reporter_id, reason, status) on public.entry_reports to authenticated;
grant update (entry_id, reporter_id, reason, status, resolved_at, resolved_by) on public.entry_reports to authenticated;
alter policy entry_reports_reporter_insert on public.entry_reports
  with check (reporter_id = (select auth.uid()) and status = 'pending'
    and resolved_at is null and resolved_by is null
    and exists (select 1 from public.entries e where e.id = entry_id and e.user_id <> (select auth.uid())));
alter policy entry_reports_reporter_update_own_pending on public.entry_reports
  using (reporter_id = (select auth.uid()) and status = 'pending')
  with check (reporter_id = (select auth.uid()) and status = 'pending'
    and resolved_at is null and resolved_by is null);
alter policy entry_reports_admin_update_all on public.entry_reports
  using (status = 'pending' and public.is_admin())
  with check (status in ('resolved', 'dismissed') and public.is_admin());

create function public.guard_entry_report_update()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.entry_id is distinct from old.entry_id or new.reporter_id is distinct from old.reporter_id
     or new.id is distinct from old.id or new.created_at is distinct from old.created_at then
    raise exception 'Report identity cannot be changed' using errcode = '42501';
  end if;
  if old.status <> 'pending' then
    raise exception 'Report already closed' using errcode = '42501';
  end if;
  if new.status in ('resolved', 'dismissed') then
    if not public.is_admin() or new.reason is distinct from old.reason then
      raise exception 'Administrator access required' using errcode = '42501';
    end if;
    new.resolved_at := now();
    new.resolved_by := auth.uid();
  elsif new.resolved_at is not null or new.resolved_by is not null then
    raise exception 'Invalid report resolution' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function public.guard_entry_report_update() from public, anon, authenticated;
create trigger guard_entry_report_update before update on public.entry_reports
  for each row execute function public.guard_entry_report_update();

do $$
begin
  if has_column_privilege('authenticated','public.profiles','is_admin','UPDATE')
     or has_column_privilege('authenticated','public.profiles','is_admin','INSERT')
     or has_column_privilege('anon','public.profiles','is_admin','UPDATE')
     or has_column_privilege('anon','public.profiles','is_admin','INSERT') then
    raise exception 'Admin column remains writable';
  end if;
  if not has_column_privilege('authenticated','public.profiles','username','UPDATE')
     or not has_table_privilege('authenticated','public.profiles','SELECT') then
    raise exception 'Profile permissions regression';
  end if;
  if has_function_privilege('authenticated','public.claim_due_admin_notification_deliveries(integer)','EXECUTE')
     or has_function_privilege('anon','public.claim_due_admin_notification_deliveries(integer)','EXECUTE')
     or not has_function_privilege('service_role','public.claim_due_admin_notification_deliveries(integer)','EXECUTE') then
    raise exception 'Push worker permission regression';
  end if;
end $$;
commit;
