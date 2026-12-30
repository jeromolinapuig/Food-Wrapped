-- A confirmed erasure temporarily closes races in shared-resource creation.
-- Nothing starts processing until a service-role invocation confirms it.
begin;
set local lock_timeout='5s';

alter table public.account_deletion_requests
  add column processing_started_at timestamptz,
  add column processing_by uuid references auth.users(id) on delete set null;
create index account_erasure_operator_idx on public.account_deletion_requests(processing_by) where processing_by is not null;

-- Holding the same auth row lock serializes resource creation against the
-- start of erasure. VOLATILE is intentional: after waiting for the lock, the
-- request-state check must see the latest committed change.
create function bw_private.account_accepts_resources(p_user uuid)
returns boolean language plpgsql volatile security definer set search_path='' as $$
begin
  if p_user is null then return false; end if;
  perform 1 from auth.users u where u.id=p_user for key share;
  if not found then return false; end if;
  return not exists(select from public.account_deletion_requests r
    where r.user_id=p_user and r.processing_started_at is not null);
end;
$$;
revoke all on function bw_private.account_accepts_resources(uuid) from public,anon,authenticated;
-- The client-facing helper only checks its own authenticated identity.
create function bw_private.current_account_accepts_resources()
returns boolean language sql volatile security definer set search_path='' as $$
  select bw_private.account_accepts_resources(auth.uid());
$$;
revoke all on function bw_private.current_account_accepts_resources() from public,anon,authenticated;
grant execute on function bw_private.current_account_accepts_resources() to authenticated;

create policy account_not_erasing_storage_insert on storage.objects as restrictive
  for insert to authenticated with check(bw_private.current_account_accepts_resources());
create policy account_not_erasing_storage_update on storage.objects as restrictive
  for update to authenticated using(bw_private.current_account_accepts_resources())
  with check(bw_private.current_account_accepts_resources());

create function bw_private.guard_group_owner_erasure()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if not bw_private.account_accepts_resources(new.owner_id) then
    raise exception 'Group owner unavailable for new resources' using errcode='42501';
  end if;
  return new;
end;
$$;
revoke all on function bw_private.guard_group_owner_erasure() from public,anon,authenticated;
create trigger guard_group_owner_erasure before insert or update of owner_id on public.groups
for each row execute function bw_private.guard_group_owner_erasure();

create function bw_private.guard_campaign_creator_erasure()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if not bw_private.account_accepts_resources(new.created_by) then
    raise exception 'Campaign creator unavailable for new resources' using errcode='42501';
  end if;
  return new;
end;
$$;
revoke all on function bw_private.guard_campaign_creator_erasure() from public,anon,authenticated;
create trigger guard_campaign_creator_erasure before insert or update of created_by on public.admin_notification_campaigns
for each row execute function bw_private.guard_campaign_creator_erasure();

create function bw_private.begin_erasure(p_user uuid,p_actor uuid)
returns boolean language plpgsql volatile security definer set search_path='' as $$
begin
  if p_user is null or p_actor is null or p_user=p_actor or
    not exists(select from public.profiles p where p.id=p_actor and p.is_admin is true) then
    return false;
  end if;
  -- Lock before checking resources; the resource-creation triggers and
  -- Storage policies hold KEY SHARE until their transactions finish.
  perform 1 from auth.users u where u.id=p_user for update;
  if not found then return false; end if;
  if not exists(select from public.account_deletion_requests r where r.user_id=p_user)
    or not exists(select from public.profiles p where p.id=p_user and p.is_admin is false)
    or exists(select from public.groups g where g.owner_id=p_user)
    or exists(select from public.admin_notification_campaigns c where c.created_by=p_user) then
    return false;
  end if;
  update public.account_deletion_requests
    set processing_started_at=coalesce(processing_started_at,now()),
        processing_by=coalesce(processing_by,p_actor)
    where user_id=p_user;
  return found;
end;
$$;
revoke all on function bw_private.begin_erasure(uuid,uuid) from public,anon,authenticated;
grant usage on schema bw_private to service_role;
grant execute on function bw_private.begin_erasure(uuid,uuid) to service_role;

-- The only public wrapper is a service-only invoker, not an elevated RPC.
create function public.begin_account_erasure(p_user uuid,p_actor uuid)
returns boolean language sql volatile security invoker set search_path='' as $$
  select bw_private.begin_erasure(p_user,p_actor);
$$;
revoke all on function public.begin_account_erasure(uuid,uuid) from public,anon,authenticated;
grant execute on function public.begin_account_erasure(uuid,uuid) to service_role;
commit;
