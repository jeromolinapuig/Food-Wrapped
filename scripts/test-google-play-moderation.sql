-- Integration checks against the audited database. Uses synthetic fixtures only.
-- Run as postgres in SQL Editor. Never commit: data is rolled back on success,
-- and any assertion failure aborts the transaction.
begin;
set local statement_timeout = '20s';
set local lock_timeout = '5s';

do $test$
declare
  reporter uuid := gen_random_uuid();
  target uuid := gen_random_uuid();
  moderator uuid := gen_random_uuid();
  post_id uuid := gen_random_uuid();
  affected integer;
  report_id uuid;
begin
  insert into auth.users (id, email, raw_user_meta_data, raw_app_meta_data)
  values (reporter, 'bw-test-' || reporter || '@example.invalid', '{}'::jsonb, '{}'::jsonb),
         (target, 'bw-test-' || target || '@example.invalid', '{}'::jsonb, '{}'::jsonb),
         (moderator, 'bw-test-' || moderator || '@example.invalid', '{}'::jsonb, '{}'::jsonb);
  update public.profiles set is_admin = true where id = moderator;
  if (select count(*) from public.profiles where id in (reporter, target, moderator)) <> 3 then
    raise exception 'Profile provisioning failed';
  end if;
  insert into public.entries (id, user_id, datetime, visibility)
  values (post_id, target, now(), 'public');

  -- Simulate JWT + PostgREST DB role without creating real sessions or emails.
  perform set_config('request.jwt.claim.sub', reporter::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', reporter, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  if current_user <> 'authenticated' or auth.uid() <> reporter or public.is_admin() then
    raise exception 'Invalid ordinary-user test context';
  end if;

  update public.profiles set bio = 'Synthetic test profile' where id = reporter;
  get diagnostics affected = row_count;
  if affected <> 1 then raise exception 'Legitimate profile update failed'; end if;

  begin
    update public.profiles set is_admin = true where id = reporter;
    raise exception 'Ordinary user could promote self';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.profiles (id, is_admin) values (reporter, true);
    raise exception 'Ordinary user could insert admin';
  exception when insufficient_privilege then null;
  end;
  if public.is_admin() then raise exception 'Admin promotion succeeded'; end if;

  -- Two different reasons on same person, plus duplicate and malicious insert.
  insert into public.user_reports (reported_user_id, reason, details)
  values (target, 'spam', 'Synthetic test'), (target, 'child_safety', 'Synthetic test');
  begin
    insert into public.user_reports (reported_user_id, reason) values (target, 'child_safety');
    raise exception 'Duplicate pending safety report accepted';
  exception when unique_violation then null;
  end;
  begin
    insert into public.user_reports (reported_user_id, reason) values (reporter, 'spam');
    raise exception 'Self-report accepted';
  exception when insufficient_privilege or check_violation then null;
  end;
  begin
    insert into public.user_reports (reporter_id, reported_user_id, reason) values (target, moderator, 'spam');
    raise exception 'Forged reporter accepted';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.user_reports (reported_user_id, reason, status) values (target, 'other', 'resolved');
    raise exception 'Forged report status accepted';
  exception when insufficient_privilege then null;
  end;
  if exists (select 1 from public.user_reports where reporter_id = reporter) then
    raise exception 'Reporter can read private moderation reports';
  end if;
  update public.user_reports set status = 'resolved' where reporter_id = reporter;
  get diagnostics affected = row_count;
  if affected <> 0 then raise exception 'Reporter can resolve reports'; end if;

  -- Existing published Android/web feed's exact upsert remains supported.
  insert into public.entry_reports (entry_id, reporter_id, reason, status)
  values (post_id, reporter, 'reportado desde feed', 'pending')
  on conflict (entry_id, reporter_id) do update
  set entry_id = excluded.entry_id, reporter_id = excluded.reporter_id,
      reason = excluded.reason, status = excluded.status;
  insert into public.entry_reports (entry_id, reporter_id, reason, status)
  values (post_id, reporter, 'reportado desde feed', 'pending')
  on conflict (entry_id, reporter_id) do update
  set entry_id = excluded.entry_id, reporter_id = excluded.reporter_id,
      reason = excluded.reason, status = excluded.status;
  begin
    update public.entry_reports set status = 'resolved' where entry_id = post_id and reporter_id = reporter;
    get diagnostics affected = row_count;
    if affected <> 0 then raise exception 'Reporter resolved own post report'; end if;
  exception when insufficient_privilege then null;
  end;
  begin
    update public.entry_reports set resolved_by = moderator where entry_id = post_id and reporter_id = reporter;
    get diagnostics affected = row_count;
    if affected <> 0 then raise exception 'Reporter forged moderator'; end if;
  exception when insufficient_privilege then null;
  end;

  -- A different ordinary user cannot read or resolve the report either.
  perform set_config('request.jwt.claim.sub', target::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', target, 'role', 'authenticated')::text, true);
  if exists (select 1 from public.user_reports where reported_user_id = target)
     or exists (select 1 from public.entry_reports where entry_id = post_id) then
    raise exception 'Third party can read moderation reports';
  end if;

  -- Admin reads both queues and database stamps resolution with actual JWT actor.
  perform set_config('request.jwt.claim.sub', moderator::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', moderator, 'role', 'authenticated')::text, true);
  if not public.is_admin() then raise exception 'Admin access regression'; end if;
  if (select count(*) from public.user_reports where reporter_id = reporter and reported_user_id = target and status = 'pending') <> 2 then
    raise exception 'Admin cannot see both pending reports';
  end if;
  select id into report_id from public.user_reports
  where reporter_id = reporter and reported_user_id = target and reason = 'child_safety' and status = 'pending';
  update public.user_reports set status = 'resolved' where id = report_id;
  get diagnostics affected = row_count;
  if affected <> 1 or not exists (
    select 1 from public.user_reports where id = report_id and status = 'resolved'
      and resolved_at is not null and resolved_by = moderator
  ) then raise exception 'Admin resolution or audit stamp failed'; end if;
  update public.user_reports set status = 'dismissed' where id = report_id;
  get diagnostics affected = row_count;
  if affected <> 0 then raise exception 'Closed report could be overwritten'; end if;
  update public.entry_reports set status = 'dismissed', resolved_at = now(), resolved_by = reporter
  where entry_id = post_id and reporter_id = reporter;
  get diagnostics affected = row_count;
  if affected <> 1 or not exists (
    select 1 from public.entry_reports where entry_id = post_id and reporter_id = reporter
      and status = 'dismissed' and resolved_by = moderator and resolved_at is not null
  ) then raise exception 'Post report resolution or audit stamp failed'; end if;

  execute 'reset role';
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '{}', true);
  if not (select is_admin from public.profiles where id = moderator)
     or (select is_admin from public.profiles where id = reporter) then
    raise exception 'Unexpected profile privileges';
  end if;
end
$test$;

rollback;
