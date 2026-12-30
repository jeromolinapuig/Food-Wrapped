begin;
set local lock_timeout = '5s';
-- Native Android subscriptions share the existing per-device campaign queue.
-- A reserved endpoint namespace is disjoint from browser Web Push subscriptions.
alter table public.push_subscriptions
  add column native_installation_id uuid;
alter table public.push_subscriptions
  add constraint push_subscription_transport_check check (
    (native_installation_id is null and endpoint not like 'fcm:%')
    or (native_installation_id is not null and endpoint ~ '^fcm:[A-Za-z0-9_:-]+$'
      and length(endpoint) between 24 and 4100
      and p256dh = '' and auth = '')
  );
create unique index push_subscriptions_native_installation_key
  on public.push_subscriptions(user_id, native_installation_id)
  where native_installation_id is not null;

-- The existing web registration RPC validates nonempty encryption keys. It therefore
-- cannot insert or overwrite a native row under the transport constraint.
create function public.register_android_push_subscription(
  p_installation_id uuid, p_token text, p_timezone text, p_user_id uuid
) returns void language plpgsql security definer set search_path = '' as $$
declare
  requesting_user uuid := auth.uid();
  tz text := coalesce(nullif(trim(p_timezone), ''), 'UTC');
begin
  if requesting_user is null or requesting_user is distinct from p_user_id or p_installation_id is null
    or p_token is null or length(p_token) not between 20 and 4096 or p_token !~ '^[A-Za-z0-9_:-]+$' then
    raise exception 'Invalid push registration';
  end if;
  -- Match the account-erasure guard: no new subscription once deletion is claimed.
  if not bw_private.account_accepts_resources(requesting_user) then
    raise exception 'Account deletion in progress';
  end if;
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = tz) then tz := 'UTC'; end if;
  insert into public.push_subscriptions(user_id, endpoint, p256dh, auth, user_agent, timezone, native_installation_id)
  values (requesting_user, 'fcm:' || p_token, '', '', 'Burger Wrapped Android', tz, p_installation_id)
  on conflict (user_id, native_installation_id) where native_installation_id is not null
  do update set endpoint = excluded.endpoint, timezone = excluded.timezone, updated_at = now();
  -- Unique endpoint: a token already registered to another account is never reassigned here.
end;
$$;

create function public.get_android_push_subscription(p_installation_id uuid)
returns text language sql stable security definer set search_path = '' as $$
  select endpoint from public.push_subscriptions
  where user_id = auth.uid() and native_installation_id = p_installation_id
$$;

create function public.unregister_android_push_subscription(p_installation_id uuid, p_user_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or auth.uid() is distinct from p_user_id then raise exception 'Authentication required'; end if;
  delete from public.push_subscriptions
  where user_id = auth.uid() and native_installation_id = p_installation_id;
end;
$$;

revoke all on function public.register_android_push_subscription(uuid,text,text,uuid) from public, anon, authenticated;
revoke all on function public.get_android_push_subscription(uuid) from public, anon, authenticated;
revoke all on function public.unregister_android_push_subscription(uuid,uuid) from public, anon, authenticated;
grant execute on function public.register_android_push_subscription(uuid,text,text,uuid) to authenticated;
grant execute on function public.get_android_push_subscription(uuid) to authenticated;
grant execute on function public.unregister_android_push_subscription(uuid,uuid) to authenticated;

commit;
