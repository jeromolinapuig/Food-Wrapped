-- Server-maintained tombstones stop moderated objects being uploaded again.
-- Auth account deletion retains shared catalog records without attribution.
begin;
set local lock_timeout='5s';
create table public.moderated_media (
  bucket_id text not null check(bucket_id in ('avatars','food-photos','entry-extra-photos')),
  object_name text not null,
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  moderated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key(bucket_id,object_name),
  check(split_part(object_name,'/',1)=owner_user_id::text)
);
alter table public.moderated_media enable row level security;
revoke all on public.moderated_media from public,anon,authenticated;
grant all on public.moderated_media to service_role;
create function bw_private.media_upload_allowed(bucket text, object_path text)
returns boolean language sql stable security definer set search_path='' as $$
  select case when bucket in ('avatars','food-photos','entry-extra-photos') then
    not exists(select 1 from public.moderated_media m where m.bucket_id=bucket and m.object_name=object_path)
    else true end;
$$;
revoke all on function bw_private.media_upload_allowed(text,text) from public,anon,authenticated;
grant execute on function bw_private.media_upload_allowed(text,text) to authenticated;
create policy moderated_objects_cannot_be_uploaded on storage.objects as restrictive for insert to authenticated
  with check(bw_private.media_upload_allowed(bucket_id,name));
create policy moderated_objects_cannot_be_replaced on storage.objects as restrictive for update to authenticated
  using(bw_private.media_upload_allowed(bucket_id,name))
  with check(bw_private.media_upload_allowed(bucket_id,name));

-- Service-only inventory returns metadata, never file contents.
create function public.account_owned_media(p_user_id uuid)
returns table(bucket_id text,object_name text)
language sql stable security definer set search_path='' as $$
  select o.bucket_id,o.name from storage.objects o where o.owner_id=p_user_id::text
    order by o.bucket_id,o.name;
$$;
revoke all on function public.account_owned_media(uuid) from public,anon,authenticated;
grant execute on function public.account_owned_media(uuid) to service_role;

-- A user can request deletion without allowing a client to delete another
-- account. Requests are private and the responsible operator verifies identity.
create table public.account_deletion_requests (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  requested_at timestamptz not null default now()
);
alter table public.account_deletion_requests enable row level security;
revoke all on public.account_deletion_requests from public,anon,authenticated;
grant select on public.account_deletion_requests to authenticated;
grant insert(user_id) on public.account_deletion_requests to authenticated;
grant all on public.account_deletion_requests to service_role;
create policy account_deletion_own_request on public.account_deletion_requests for insert to authenticated
  with check(user_id=(select auth.uid()));
create policy account_deletion_own_read on public.account_deletion_requests for select to authenticated
  using(user_id=(select auth.uid()) or (select public.is_admin()));

-- Actual audited FKs: preserve communal catalog data, clear attribution.
alter table public.restaurants drop constraint restaurants_created_by_fkey,
  add constraint restaurants_created_by_fkey foreign key(created_by) references auth.users(id) on delete set null;
alter table public.burgers drop constraint burgers_created_by_fkey,
  add constraint burgers_created_by_fkey foreign key(created_by) references auth.users(id) on delete set null;

-- Notifications contain the personal actor identifier even if addressed to another user.
-- Do not modify current historical records during migration; future erasures cascade.
alter table public.notifications add constraint notifications_actor_auth_fkey
  foreign key(actor_id) references auth.users(id) on delete cascade not valid;

do $$
begin
  if has_function_privilege('authenticated','public.account_owned_media(uuid)','EXECUTE') or
     has_function_privilege('anon','public.account_owned_media(uuid)','EXECUTE') or
     not has_function_privilege('service_role','public.account_owned_media(uuid)','EXECUTE') then
    raise exception 'Media inventory permissions invalid';
  end if;
end $$;
commit;
