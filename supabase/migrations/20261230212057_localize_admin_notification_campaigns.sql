-- Additive campaign language metadata. Old clients and existing campaigns retain their original text.
alter table public.admin_notification_campaigns
  add column default_language text,
  add column translations jsonb not null default '{}'::jsonb,
  add column fallback_to_default boolean not null default true;

create function public.valid_admin_notification_languages(p_language text, p_translations jsonb, p_fallback boolean)
returns boolean language plpgsql immutable set search_path = '' as $$
declare item record;
begin
  if p_fallback is null or p_translations is null or jsonb_typeof(p_translations) <> 'object' then return false; end if;
  if p_language is null then return p_fallback and p_translations = '{}'::jsonb; end if;
  if p_language not in ('es','en','de','fr','it','ja','th') then return false; end if;
  for item in select key, value from jsonb_each(p_translations) loop
    if item.key = p_language or item.key not in ('es','en','de','fr','it','ja','th') or jsonb_typeof(item.value) <> 'object' then return false; end if;
    if jsonb_typeof(item.value->'title') is distinct from 'string' or jsonb_typeof(item.value->'body') is distinct from 'string' then return false; end if;
    if char_length(trim(item.value->>'title')) not between 1 and 80 or char_length(trim(item.value->>'body')) not between 1 and 240 then return false; end if;
    if (item.value - 'title' - 'body') <> '{}'::jsonb then return false; end if;
  end loop;
  return true;
end;
$$;
revoke all on function public.valid_admin_notification_languages(text,jsonb,boolean) from public, anon, authenticated;
grant execute on function public.valid_admin_notification_languages(text,jsonb,boolean) to service_role;
alter table public.admin_notification_campaigns add constraint admin_notification_valid_languages
  check (public.valid_admin_notification_languages(default_language,translations,fallback_to_default));

-- Wrap rather than change existing RPC signatures; old apps keep working.
create function public.admin_create_notification_campaign_localized(
  p_title text, p_body text, p_target_url text, p_scheduled_for_local timestamp,
  p_default_language text, p_translations jsonb, p_fallback_to_default boolean)
returns uuid language plpgsql security definer set search_path = '' as $$
declare new_id uuid;
begin
  if not public.current_user_is_admin() then raise exception 'Administrator access required'; end if;
  if p_default_language is null or not public.valid_admin_notification_languages(p_default_language,p_translations,p_fallback_to_default) then raise exception 'Invalid notification languages'; end if;
  new_id := public.admin_create_notification_campaign(p_title,p_body,p_target_url,p_scheduled_for_local);
  update public.admin_notification_campaigns set default_language=p_default_language, translations=p_translations, fallback_to_default=p_fallback_to_default where id=new_id;
  return new_id;
end;
$$;
create function public.admin_update_notification_campaign_localized(
  p_campaign_id uuid, p_title text, p_body text, p_target_url text, p_scheduled_for_local timestamp,
  p_default_language text, p_translations jsonb, p_fallback_to_default boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.current_user_is_admin() then raise exception 'Administrator access required'; end if;
  if p_default_language is null or not public.valid_admin_notification_languages(p_default_language,p_translations,p_fallback_to_default) then raise exception 'Invalid notification languages'; end if;
  perform public.admin_update_notification_campaign(p_campaign_id,p_title,p_body,p_target_url,p_scheduled_for_local);
  update public.admin_notification_campaigns set default_language=p_default_language, translations=p_translations, fallback_to_default=p_fallback_to_default where id=p_campaign_id;
end;
$$;
create function public.create_immediate_admin_notification_campaign_localized(
  p_created_by uuid, p_title text, p_body text, p_target_url text, p_default_language text, p_translations jsonb, p_fallback_to_default boolean)
returns uuid language plpgsql security definer set search_path = '' as $$
declare new_id uuid;
begin
  if p_default_language is null or not public.valid_admin_notification_languages(p_default_language,p_translations,p_fallback_to_default) then raise exception 'Invalid notification languages'; end if;
  new_id := public.create_immediate_admin_notification_campaign(p_created_by,p_title,p_body,p_target_url);
  update public.admin_notification_campaigns set default_language=p_default_language, translations=p_translations, fallback_to_default=p_fallback_to_default where id=new_id;
  return new_id;
end;
$$;
create function public.admin_list_notification_campaigns_localized()
returns table(id uuid,title text,body text,target_url text,scheduled_for_local timestamp,delivery_mode text,status text,created_at timestamptz,queued_count bigint,sent_count bigint,failed_count bigint,skipped_count bigint,can_edit boolean,default_language text,translations jsonb,fallback_to_default boolean)
language sql security definer set search_path = '' as $$
  select listed.*, campaign.default_language, campaign.translations, campaign.fallback_to_default
  from public.admin_list_notification_campaigns() listed
  join public.admin_notification_campaigns campaign on campaign.id=listed.id
  order by listed.created_at desc;
$$;

revoke all on function public.admin_create_notification_campaign_localized(text,text,text,timestamp,text,jsonb,boolean),
  public.admin_update_notification_campaign_localized(uuid,text,text,text,timestamp,text,jsonb,boolean),
  public.admin_list_notification_campaigns_localized(),
  public.create_immediate_admin_notification_campaign_localized(uuid,text,text,text,text,jsonb,boolean) from public, anon, authenticated;
grant execute on function public.admin_create_notification_campaign_localized(text,text,text,timestamp,text,jsonb,boolean),
  public.admin_update_notification_campaign_localized(uuid,text,text,text,timestamp,text,jsonb,boolean),
  public.admin_list_notification_campaigns_localized() to authenticated, service_role;
grant execute on function public.create_immediate_admin_notification_campaign_localized(uuid,text,text,text,text,jsonb,boolean) to service_role;

-- Resolve the language at delivery time (also for retries); keep existing result shape,
-- locks, batching and preferences for both the scheduler and immediate worker.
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
    coalesce(campaign.translations->recipient.language->>'title', campaign.title),
    coalesce(campaign.translations->recipient.language->>'body', campaign.body),
    campaign.target_url,
    campaign.id,
    coalesce(preferences.push_enabled, true)
      and coalesce(preferences.admin_announcements_enabled, true)
      and (campaign.fallback_to_default or campaign.default_language = recipient.language
        or campaign.translations ? recipient.language),
    claimed.attempt_count
  from claimed
  join public.push_subscriptions as subscription
    on subscription.id = claimed.subscription_id
  join public.admin_notification_campaigns as campaign
    on campaign.id = claimed.campaign_id
  left join public.profiles as profile on profile.id = subscription.user_id
  cross join lateral (select case when profile.preferred_language in ('es','en','de','fr','it','ja','th')
                                  then profile.preferred_language else 'en' end as language) recipient
  left join public.notification_preferences as preferences
    on preferences.user_id = subscription.user_id;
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
    coalesce(campaign.translations->recipient.language->>'title', campaign.title),
    coalesce(campaign.translations->recipient.language->>'body', campaign.body),
    campaign.target_url,
    campaign.id,
    coalesce(preferences.push_enabled, true)
      and coalesce(preferences.admin_announcements_enabled, true)
      and (campaign.fallback_to_default or campaign.default_language = recipient.language
        or campaign.translations ? recipient.language),
    claimed.attempt_count
  from claimed
  join public.push_subscriptions as subscription
    on subscription.id = claimed.subscription_id
  join public.admin_notification_campaigns as campaign
    on campaign.id = claimed.campaign_id
  left join public.profiles as profile on profile.id = subscription.user_id
  cross join lateral (select case when profile.preferred_language in ('es','en','de','fr','it','ja','th')
                                  then profile.preferred_language else 'en' end as language) recipient
  left join public.notification_preferences as preferences
    on preferences.user_id = subscription.user_id;
end;
$function$
;
