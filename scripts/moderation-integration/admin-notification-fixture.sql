-- Disposable baseline of the existing admin campaign schema and RPCs.
alter table public.profiles add column preferred_language text;
alter table public.admin_notification_campaigns
  add column title text not null default 'Fixture',
  add column body text not null default 'Fixture',
  add column target_url text not null default '/',
  add column scheduled_for_local timestamp not null default now(),
  add column delivery_mode text not null default 'scheduled',
  add column status text not null default 'scheduled',
  add column created_at timestamptz not null default now(),
  add column updated_at timestamptz not null default now();
create table public.admin_notification_deliveries (
 id uuid primary key default gen_random_uuid(), campaign_id uuid not null references public.admin_notification_campaigns(id) on delete cascade,
 subscription_id uuid not null references public.push_subscriptions(id) on delete cascade,
 scheduled_for timestamptz not null, status text not null default 'queued', attempt_count int not null default 0,
 last_attempt_at timestamptz, updated_at timestamptz not null default now());
alter table public.admin_notification_deliveries enable row level security;
grant all on public.admin_notification_deliveries to service_role;
CREATE OR REPLACE FUNCTION public.admin_create_notification_campaign(p_title text, p_body text, p_target_url text, p_scheduled_for_local timestamp without time zone)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  campaign_id uuid;
begin
  perform public.validate_admin_notification_campaign(
    p_title,
    p_body,
    p_target_url,
    p_scheduled_for_local
  );

  insert into public.admin_notification_campaigns (
    title,
    body,
    target_url,
    scheduled_for_local,
    created_by
  )
  values (
    trim(p_title),
    trim(p_body),
    p_target_url,
    p_scheduled_for_local,
    auth.uid()
  )
  returning id into campaign_id;

  perform public.queue_admin_notification_deliveries(campaign_id);
  return campaign_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.admin_list_notification_campaigns()
 RETURNS TABLE(id uuid, title text, body text, target_url text, scheduled_for_local timestamp without time zone, delivery_mode text, status text, created_at timestamp with time zone, queued_count bigint, sent_count bigint, failed_count bigint, skipped_count bigint, can_edit boolean)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not public.current_user_is_admin() then
    raise exception 'Administrator access required';
  end if;

  return query
  select
    campaign.id,
    campaign.title,
    campaign.body,
    campaign.target_url,
    campaign.scheduled_for_local,
    campaign.delivery_mode,
    campaign.status,
    campaign.created_at,
    count(delivery.id) filter (where delivery.status in ('queued', 'processing')),
    count(delivery.id) filter (where delivery.status = 'sent'),
    count(delivery.id) filter (where delivery.status = 'failed'),
    count(delivery.id) filter (where delivery.status = 'skipped'),
    campaign.delivery_mode = 'scheduled'
      and campaign.status = 'scheduled'
      and not coalesce(bool_or(
        delivery.scheduled_for <= now()
        or delivery.status not in ('queued', 'failed')
      ), false)
  from public.admin_notification_campaigns as campaign
  left join public.admin_notification_deliveries as delivery
    on delivery.campaign_id = campaign.id
  group by campaign.id
  order by campaign.created_at desc;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.admin_update_notification_campaign(p_campaign_id uuid, p_title text, p_body text, p_target_url text, p_scheduled_for_local timestamp without time zone)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  perform public.validate_admin_notification_campaign(
    p_title,
    p_body,
    p_target_url,
    p_scheduled_for_local
  );

  if not exists (
    select 1
    from public.admin_notification_campaigns
    where id = p_campaign_id
      and status = 'scheduled'
      and delivery_mode = 'scheduled'
  ) then
    raise exception 'Only future scheduled campaigns can be edited';
  end if;

  if exists (
    select 1
    from public.admin_notification_deliveries
    where campaign_id = p_campaign_id
      and (scheduled_for <= now() or status not in ('queued', 'failed'))
  ) then
    raise exception 'This campaign has already started and can no longer be edited';
  end if;

  update public.admin_notification_campaigns
  set title = trim(p_title),
      body = trim(p_body),
      target_url = p_target_url,
      scheduled_for_local = p_scheduled_for_local,
      updated_at = now()
  where id = p_campaign_id;

  perform public.queue_admin_notification_deliveries(p_campaign_id);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.claim_admin_notification_campaign_deliveries(p_campaign_id uuid, p_limit integer DEFAULT 100)
 RETURNS TABLE(delivery_id uuid, subscription_id uuid, endpoint text, p256dh text, auth text, title text, body text, target_url text, campaign_id uuid, push_enabled boolean, attempt_count integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  return query
  with due as (
    select delivery.id
    from public.admin_notification_deliveries as delivery
    join public.admin_notification_campaigns as campaign
      on campaign.id = delivery.campaign_id
    where campaign.id = p_campaign_id
      and campaign.status = 'scheduled'
      and delivery.scheduled_for <= now()
      and delivery.attempt_count < 3
      and (
        delivery.status = 'queued'
        or (
          delivery.status = 'failed'
          and delivery.last_attempt_at < now() - interval '1 minute'
        )
        or (
          delivery.status = 'processing'
          and delivery.last_attempt_at < now() - interval '10 minutes'
        )
      )
    order by delivery.scheduled_for
    for update of delivery skip locked
    limit greatest(1, least(coalesce(p_limit, 100), 500))
  ), claimed as (
    update public.admin_notification_deliveries as delivery
    set status = 'processing',
        attempt_count = delivery.attempt_count + 1,
        last_attempt_at = now(),
        updated_at = now()
    from due
    where delivery.id = due.id
    returning delivery.*
  )
  select
    claimed.id,
    subscription.id,
    subscription.endpoint,
    subscription.p256dh,
    subscription.auth,
    campaign.title,
    campaign.body,
    campaign.target_url,
    campaign.id,
    coalesce(preferences.push_enabled, true)
      and coalesce(preferences.admin_announcements_enabled, true),
    claimed.attempt_count
  from claimed
  join public.push_subscriptions as subscription
    on subscription.id = claimed.subscription_id
  join public.admin_notification_campaigns as campaign
    on campaign.id = claimed.campaign_id
  left join public.notification_preferences as preferences
    on preferences.user_id = subscription.user_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.create_immediate_admin_notification_campaign(p_created_by uuid, p_title text, p_body text, p_target_url text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  created_campaign_id uuid;
begin
  if not exists (
    select 1
    from public.profiles
    where id = p_created_by
      and is_admin is true
  ) then
    raise exception 'Administrator access required';
  end if;

  if char_length(trim(coalesce(p_title, ''))) not between 1 and 80 then
    raise exception 'Title must contain between 1 and 80 characters';
  end if;

  if char_length(trim(coalesce(p_body, ''))) not between 1 and 240 then
    raise exception 'Message must contain between 1 and 240 characters';
  end if;

  if coalesce(p_target_url, '') !~ '^/[^/]*'
    or char_length(p_target_url) > 500 then
    raise exception 'Target URL must be a relative application path';
  end if;

  insert into public.admin_notification_campaigns (
    title,
    body,
    target_url,
    scheduled_for_local,
    delivery_mode,
    created_by
  )
  values (
    trim(p_title),
    trim(p_body),
    p_target_url,
    now() at time zone 'UTC',
    'immediate',
    p_created_by
  )
  returning id into created_campaign_id;

  insert into public.admin_notification_deliveries (
    campaign_id,
    subscription_id,
    scheduled_for
  )
  select
    created_campaign_id,
    subscription.id,
    now()
  from public.push_subscriptions as subscription;

  return created_campaign_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.validate_admin_notification_campaign(p_title text, p_body text, p_target_url text, p_scheduled_for_local timestamp without time zone)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not public.current_user_is_admin() then
    raise exception 'Administrator access required';
  end if;

  if char_length(trim(coalesce(p_title, ''))) not between 1 and 80 then
    raise exception 'Title must contain between 1 and 80 characters';
  end if;

  if char_length(trim(coalesce(p_body, ''))) not between 1 and 240 then
    raise exception 'Message must contain between 1 and 240 characters';
  end if;

  if coalesce(p_target_url, '') !~ '^/[^/]*' then
    raise exception 'Target URL must be a relative application path';
  end if;

  if char_length(p_target_url) > 500 then
    raise exception 'Target URL cannot contain more than 500 characters';
  end if;

  if p_scheduled_for_local is null then
    raise exception 'A local delivery date and time is required';
  end if;

  if exists (
    select 1
    from public.push_subscriptions as subscription
    where p_scheduled_for_local at time zone subscription.timezone <= now()
  ) then
    raise exception 'The selected local time has already passed in at least one registered timezone';
  end if;

  if not exists (select 1 from public.push_subscriptions)
    and p_scheduled_for_local at time zone 'UTC' <= now() then
    raise exception 'The selected local time must be in the future';
  end if;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.claim_due_admin_notification_deliveries(p_limit integer DEFAULT 100)
 RETURNS TABLE(delivery_id uuid, subscription_id uuid, endpoint text, p256dh text, auth text, title text, body text, target_url text, campaign_id uuid, push_enabled boolean, attempt_count integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  return query
  with due as (
    select delivery.id
    from public.admin_notification_deliveries as delivery
    join public.admin_notification_campaigns as campaign
      on campaign.id = delivery.campaign_id
    where campaign.status = 'scheduled'
      and delivery.scheduled_for <= now()
      and delivery.attempt_count < 3
      and (
        delivery.status = 'queued'
        or (
          delivery.status = 'failed'
          and delivery.last_attempt_at < now() - interval '1 minute'
        )
        or (
          delivery.status = 'processing'
          and delivery.last_attempt_at < now() - interval '10 minutes'
        )
      )
    order by delivery.scheduled_for
    for update of delivery skip locked
    limit greatest(1, least(coalesce(p_limit, 100), 500))
  ), claimed as (
    update public.admin_notification_deliveries as delivery
    set status = 'processing',
        attempt_count = delivery.attempt_count + 1,
        last_attempt_at = now(),
        updated_at = now()
    from due
    where delivery.id = due.id
    returning delivery.*
  )
  select
    claimed.id,
    subscription.id,
    subscription.endpoint,
    subscription.p256dh,
    subscription.auth,
    campaign.title,
    campaign.body,
    campaign.target_url,
    campaign.id,
    coalesce(preferences.push_enabled, true)
      and coalesce(preferences.admin_announcements_enabled, true),
    claimed.attempt_count
  from claimed
  join public.push_subscriptions as subscription
    on subscription.id = claimed.subscription_id
  join public.admin_notification_campaigns as campaign
    on campaign.id = claimed.campaign_id
  left join public.notification_preferences as preferences
    on preferences.user_id = subscription.user_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.current_user_is_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and is_admin is true
  );
$function$
;

CREATE OR REPLACE FUNCTION public.queue_admin_notification_deliveries(p_campaign_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  delete from public.admin_notification_deliveries
  where campaign_id = p_campaign_id;

  insert into public.admin_notification_deliveries (
    campaign_id,
    subscription_id,
    scheduled_for
  )
  select
    campaign.id,
    subscription.id,
    campaign.scheduled_for_local at time zone subscription.timezone
  from public.admin_notification_campaigns as campaign
  cross join public.push_subscriptions as subscription
  where campaign.id = p_campaign_id
    and campaign.status = 'scheduled'
    and campaign.delivery_mode = 'scheduled'
    and campaign.scheduled_for_local at time zone subscription.timezone > now();
end;
$function$
;
revoke all on function public.create_immediate_admin_notification_campaign(uuid,text,text,text),
  public.claim_admin_notification_campaign_deliveries(uuid,int),
  public.claim_due_admin_notification_deliveries(int),
  public.queue_admin_notification_deliveries(uuid) from public, anon, authenticated;
grant execute on function public.create_immediate_admin_notification_campaign(uuid,text,text,text),
  public.claim_admin_notification_campaign_deliveries(uuid,int),
  public.claim_due_admin_notification_deliveries(int),
  public.queue_admin_notification_deliveries(uuid) to service_role;
