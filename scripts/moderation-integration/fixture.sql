-- Minimal disposable baseline for the real local Supabase APIs.
-- Not a production migration and intentionally not a complete schema clone.
create schema bw_private;
revoke all on schema bw_private from public,anon,authenticated;
grant usage on schema bw_private to anon,authenticated;
create table public.profiles(id uuid primary key references auth.users(id) on delete cascade,
  is_admin boolean not null default false,avatar_url text,username text unique,is_private boolean not null default false);
create function public.is_admin() returns boolean language sql stable security definer set search_path='' as $$
  select exists(select from public.profiles where id=auth.uid() and is_admin);
$$;
create function public.stamp_user_report_resolution() returns trigger language plpgsql set search_path='' as $$
begin new.resolved_at:=now(); new.resolved_by:=auth.uid(); return new; end;
$$;
create table public.entries(id uuid primary key default gen_random_uuid(),user_id uuid not null references auth.users(id) on delete cascade,
  visibility text not null default 'public',photo_url text,extra_photo_paths text[] not null default '{}',deleted_at timestamptz,deleted_by uuid references public.profiles(id) on delete set null);
create table public.entry_comments(id uuid primary key default gen_random_uuid(),entry_id uuid not null references public.entries(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,body text not null,created_at timestamptz not null default now());
create table public.restaurants(id uuid primary key default gen_random_uuid(),name text,created_by uuid references auth.users(id));
create table public.burgers(id uuid primary key default gen_random_uuid(),name text,restaurant_id uuid references public.restaurants(id),created_by uuid references auth.users(id));
create table public.notifications(id uuid primary key default gen_random_uuid(),user_id uuid references auth.users(id) on delete cascade,actor_id uuid,type text,source_id text,entry_id text,group_id text,invitation_id text,created_at timestamptz default now(),read_at timestamptz,push_sent_at timestamptz,
  constraint notifications_type_check check(type in ('like','comment','follow','group_invite')),unique(user_id,type,source_id));
create table public.notification_preferences(user_id uuid primary key references auth.users(id) on delete cascade,
  push_enabled boolean default true,likes_enabled boolean default true,comments_enabled boolean default true,follows_enabled boolean default true,group_invites_enabled boolean default true,admin_announcements_enabled boolean default true);
create table public.follows(follower_id uuid not null references auth.users(id) on delete cascade,following_id uuid not null references auth.users(id) on delete cascade,primary key(follower_id,following_id));
create table public.user_blocks(blocker_id uuid not null references auth.users(id) on delete cascade,blocked_user_id uuid not null references auth.users(id) on delete cascade,primary key(blocker_id,blocked_user_id));
grant all on public.notification_preferences,public.follows,public.user_blocks to service_role;
alter table public.notifications enable row level security;
grant select,update(read_at) on public.notifications to authenticated;
create policy fixture_notifications_own_read on public.notifications for select to authenticated using(user_id=auth.uid());
create policy fixture_notifications_own_update on public.notifications for update to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());

create table public.groups(id uuid primary key default gen_random_uuid(),name text,owner_id uuid not null references public.profiles(id) on delete cascade);
create table public.admin_notification_campaigns(id uuid primary key default gen_random_uuid(),created_by uuid not null references auth.users(id));
grant all on public.profiles,public.entries,public.entry_comments,public.restaurants,public.burgers,public.notifications,public.groups,public.admin_notification_campaigns to service_role;
grant select on public.profiles,public.entries,public.restaurants,public.burgers to anon,authenticated;
grant insert,update on public.entries to authenticated;
grant select,insert,delete on public.entry_comments to authenticated;
grant select,insert on public.groups to authenticated;
alter table public.profiles enable row level security;
alter table public.entries enable row level security;
alter table public.entry_comments enable row level security;
alter table public.groups enable row level security;
create policy fixture_profiles on public.profiles for select using(true);
create policy fixture_entries_read on public.entries for select using(deleted_at is null or public.is_admin());
create policy fixture_entries_insert on public.entries for insert to authenticated with check(user_id=auth.uid());
create policy fixture_entries_edit on public.entries for update to authenticated using(user_id=auth.uid() and deleted_at is null) with check(user_id=auth.uid() and deleted_at is null);
create function bw_private.fixture_visible(viewer uuid,actor uuid,post uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.entries e join public.profiles p on e.user_id=p.id
 where e.id=post and e.deleted_at is null and (e.visibility='public' or e.user_id=viewer)
 and (e.user_id=viewer or not p.is_private or (exists(select from public.follows where follower_id=viewer and following_id=e.user_id) and exists(select from public.follows where follower_id=e.user_id and following_id=viewer)))
 and not exists(select from public.user_blocks where (blocker_id=viewer and blocked_user_id in(actor,e.user_id)) or (blocked_user_id=viewer and blocker_id in(actor,e.user_id))));
$$;
create policy fixture_comment_read on public.entry_comments for select to authenticated using(public.is_admin() or bw_private.fixture_visible(auth.uid(),user_id,entry_id));
create policy fixture_comment_insert on public.entry_comments for insert to authenticated with check(user_id=auth.uid());
create policy fixture_comment_delete on public.entry_comments for delete to authenticated using(public.is_admin() or user_id=auth.uid());
create policy fixture_group_read on public.groups for select to authenticated using(owner_id=auth.uid());
create policy fixture_group_insert on public.groups for insert to authenticated with check(owner_id=auth.uid());
insert into storage.buckets(id,name,public) values ('avatars','avatars',true),('food-photos','food-photos',true),('entry-extra-photos','entry-extra-photos',false);
create policy fixture_storage_owner_read on storage.objects for select to authenticated using(owner_id=auth.uid()::text);
create policy fixture_storage_owner_insert on storage.objects for insert to authenticated with check(split_part(name,'/',1)=auth.uid()::text);
create policy fixture_storage_owner_update on storage.objects for update to authenticated using(owner_id=auth.uid()::text) with check(owner_id=auth.uid()::text);
create policy fixture_storage_owner_delete on storage.objects for delete to authenticated using(owner_id=auth.uid()::text);

-- Minimal private subscription table used by the same device queue in production.
create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique, p256dh text not null, auth text not null, user_agent text,
  timezone text not null default 'UTC', created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
alter table public.push_subscriptions enable row level security;
grant all on public.push_subscriptions to service_role;
