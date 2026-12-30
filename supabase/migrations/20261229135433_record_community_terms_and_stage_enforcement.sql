-- Server-recorded, versioned user consent. Staged enforcement is deliberately
-- OFF until the new Android/web clients have been validated and rolled out.
begin;
set local lock_timeout='5s';
create table bw_private.community_terms_config(
  singleton boolean primary key default true check(singleton),
  version text not null,
  enforce_content boolean not null default false
);
insert into bw_private.community_terms_config(singleton,version,enforce_content) values(true,'1',false);
create table bw_private.community_terms_acceptances(
  user_id uuid not null references auth.users(id) on delete cascade,
  version text not null,
  accepted_at timestamptz not null default now(),
  primary key(user_id,version)
);
alter table bw_private.community_terms_config enable row level security;
alter table bw_private.community_terms_acceptances enable row level security;
revoke all on bw_private.community_terms_config,bw_private.community_terms_acceptances from public,anon,authenticated;

create function bw_private.record_current_terms(p_version text)
returns boolean language plpgsql volatile security definer set search_path='' as $$
declare v_user uuid:=auth.uid();
begin
  if v_user is null or not exists(select from auth.users u where u.id=v_user)
    or not exists(select from bw_private.community_terms_config c where c.version=p_version) then return false; end if;
  insert into bw_private.community_terms_acceptances(user_id,version) values(v_user,p_version)
    on conflict(user_id,version) do nothing;
  return true;
end;
$$;
create function bw_private.has_current_terms()
returns boolean language sql stable security definer set search_path='' as $$
  select exists(
    select 1 from bw_private.community_terms_acceptances a
    join bw_private.community_terms_config c on c.version=a.version
    where a.user_id=auth.uid()
  );
$$;
create function bw_private.can_publish_community_content()
returns boolean language sql stable security definer set search_path='' as $$
  select exists(select from bw_private.community_terms_config c where not c.enforce_content)
    or bw_private.has_current_terms();
$$;
revoke all on function bw_private.record_current_terms(text),bw_private.has_current_terms(),bw_private.can_publish_community_content() from public,anon,authenticated;
grant execute on function bw_private.record_current_terms(text),bw_private.has_current_terms(),bw_private.can_publish_community_content() to authenticated;

create function public.accept_community_terms(p_version text)
returns boolean language sql volatile security invoker set search_path='' as $$
  select bw_private.record_current_terms(p_version);
$$;
create function public.has_accepted_community_terms()
returns boolean language sql stable security invoker set search_path='' as $$
  select bw_private.has_current_terms();
$$;
revoke all on function public.accept_community_terms(text),public.has_accepted_community_terms() from public,anon,authenticated;
grant execute on function public.accept_community_terms(text),public.has_accepted_community_terms() to authenticated;

-- Restrictive policies augment existing ownership and visibility rules.
-- Do not gate DELETE, privacy controls, reads or data-rights requests.
create policy terms_before_entries_insert on public.entries as restrictive for insert to authenticated
  with check((select bw_private.can_publish_community_content()));
create policy terms_before_comments_insert on public.entry_comments as restrictive for insert to authenticated
  with check((select bw_private.can_publish_community_content()));
create policy terms_before_restaurants_insert on public.restaurants as restrictive for insert to authenticated
  with check((select bw_private.can_publish_community_content()));
create policy terms_before_burgers_insert on public.burgers as restrictive for insert to authenticated
  with check((select bw_private.can_publish_community_content()));
create policy terms_before_groups_insert on public.groups as restrictive for insert to authenticated
  with check((select bw_private.can_publish_community_content()));
create policy terms_before_storage_insert on storage.objects as restrictive for insert to authenticated
  with check((select bw_private.can_publish_community_content()));
create policy terms_before_storage_update on storage.objects as restrictive for update to authenticated
  using((select bw_private.can_publish_community_content()))
  with check((select bw_private.can_publish_community_content()));
commit;
