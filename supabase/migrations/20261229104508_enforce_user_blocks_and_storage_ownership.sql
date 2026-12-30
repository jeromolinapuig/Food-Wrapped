-- Restrict Storage mutations and enforce mutual blocking at the data layer.
-- Keep existing public URLs usable by installed clients; physical removal is
-- handled separately by the moderator's authenticated Storage endpoint.
begin;
set local lock_timeout='5s';

alter policy "Auth upload food-photos" on storage.objects to authenticated
  with check (bucket_id='food-photos' and split_part(name,'/',1)=(select auth.uid())::text);
alter policy "Auth update food-photos" on storage.objects to authenticated
  using (bucket_id='food-photos' and split_part(name,'/',1)=(select auth.uid())::text and owner_id=(select auth.uid())::text)
  with check (bucket_id='food-photos' and split_part(name,'/',1)=(select auth.uid())::text and owner_id=(select auth.uid())::text);
alter policy "Auth delete food-photos" on storage.objects to authenticated
  using (bucket_id='food-photos' and split_part(name,'/',1)=(select auth.uid())::text and owner_id=(select auth.uid())::text);

create table public.user_blocks (
  blocker_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  blocked_user_id uuid not null references auth.users(id) on delete cascade,
  label text check (label is null or char_length(label)<=80),
  created_at timestamptz not null default now(),
  primary key (blocker_id,blocked_user_id),
  check (blocker_id<>blocked_user_id)
);
create index user_blocks_reverse_idx on public.user_blocks(blocked_user_id,blocker_id);
alter table public.user_blocks enable row level security;
revoke all on public.user_blocks from public,anon,authenticated;
grant select,delete on public.user_blocks to authenticated;
grant insert (blocked_user_id,label) on public.user_blocks to authenticated;
grant all on public.user_blocks to service_role;
create policy blocks_read_own on public.user_blocks for select to authenticated using(blocker_id=(select auth.uid()));
create policy blocks_insert_own on public.user_blocks for insert to authenticated with check(blocker_id=(select auth.uid()) and blocked_user_id<>(select auth.uid()));
create policy blocks_delete_own on public.user_blocks for delete to authenticated using(blocker_id=(select auth.uid()));

create schema if not exists bw_private;
revoke all on schema bw_private from public,anon,authenticated;
grant usage on schema bw_private to anon,authenticated;
-- Non-exposed helper: queries only the current authenticated viewer's pair;
-- never accepts a caller-selected viewer, never returns other users' rows.
create function bw_private.has_block_with(target_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select (select auth.uid()) is not null and exists(
    select 1 from public.user_blocks b where
      (b.blocker_id=(select auth.uid()) and b.blocked_user_id=target_id)
      or (b.blocked_user_id=(select auth.uid()) and b.blocker_id=target_id)
  );
$$;
revoke all on function bw_private.has_block_with(uuid) from public,anon,authenticated;
grant execute on function bw_private.has_block_with(uuid) to anon,authenticated;

create function bw_private.can_view_entry_owner(target_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select target_id=(select auth.uid()) or (select public.is_admin()) or (
    not bw_private.has_block_with(target_id) and exists(
      select 1 from public.profiles p where p.id=target_id and (
        p.is_private is false or (
          (select auth.uid()) is not null and
          exists(select 1 from public.follows f where f.follower_id=(select auth.uid()) and f.following_id=target_id)
          and exists(select 1 from public.follows f where f.follower_id=target_id and f.following_id=(select auth.uid()))
        )
      )
    )
  );
$$;
revoke all on function bw_private.can_view_entry_owner(uuid) from public,anon,authenticated;
grant execute on function bw_private.can_view_entry_owner(uuid) to anon,authenticated;

-- Existing permissive ownership/visibility policies remain in force.
create policy profiles_respect_blocks on public.profiles as restrictive for select to authenticated
  using ((select public.is_admin()) or not bw_private.has_block_with(id));
create policy entries_respect_privacy_and_blocks on public.entries as restrictive for select to anon,authenticated
  using (bw_private.can_view_entry_owner(user_id));

create policy follows_respect_blocks_read on public.follows as restrictive for select to authenticated
  using (not bw_private.has_block_with(follower_id) and not bw_private.has_block_with(following_id));
create policy follows_respect_blocks_insert on public.follows as restrictive for insert to authenticated
  with check (not bw_private.has_block_with(follower_id) and not bw_private.has_block_with(following_id));
create policy friendships_respect_blocks_read on public.friendships as restrictive for select to authenticated
  using (not bw_private.has_block_with(user_id) and not bw_private.has_block_with(friend_id));
create policy friendships_respect_blocks_insert on public.friendships as restrictive for insert to authenticated
  with check (not bw_private.has_block_with(user_id) and not bw_private.has_block_with(friend_id));
create policy friendships_respect_blocks_update on public.friendships as restrictive for update to authenticated
  using (not bw_private.has_block_with(user_id) and not bw_private.has_block_with(friend_id))
  with check (not bw_private.has_block_with(user_id) and not bw_private.has_block_with(friend_id));

create policy comments_respect_blocks_read on public.entry_comments as restrictive for select to authenticated
  using ((select public.is_admin()) or (not bw_private.has_block_with(user_id) and
    exists(select 1 from public.entries e where e.id=entry_id and e.deleted_at is null)));
create policy comments_require_visible_entry on public.entry_comments as restrictive for insert to authenticated
  with check (exists(select 1 from public.entries e where e.id=entry_id and e.deleted_at is null and not bw_private.has_block_with(e.user_id)));

create policy likes_respect_blocks_read on public.entry_likes as restrictive for select to anon,authenticated
  using ((select public.is_admin()) or (not bw_private.has_block_with(user_id) and
    exists(select 1 from public.entries e where e.id=entry_id and e.deleted_at is null)));
create policy likes_require_visible_entry on public.entry_likes as restrictive for insert to authenticated
  with check (exists(select 1 from public.entries e where e.id=entry_id and e.deleted_at is null and not bw_private.has_block_with(e.user_id)));
create policy bookmarks_require_visible_entry_read on public.entry_bookmarks as restrictive for select to authenticated
  using (exists(select 1 from public.entries e where e.id=entry_id and e.deleted_at is null));
create policy bookmarks_require_visible_entry_insert on public.entry_bookmarks as restrictive for insert to authenticated
  with check (exists(select 1 from public.entries e where e.id=entry_id and e.deleted_at is null and not bw_private.has_block_with(e.user_id)));

create policy groups_respect_blocks_read on public.groups as restrictive for select to authenticated
  using (not bw_private.has_block_with(owner_id));
create policy members_respect_blocks_read on public.group_members as restrictive for select to authenticated
  using (not bw_private.has_block_with(user_id));
create policy members_respect_blocks_insert on public.group_members as restrictive for insert to authenticated
  with check (not bw_private.has_block_with(user_id) and exists(select 1 from public.groups g where g.id=group_id));
create policy invitations_respect_blocks_read on public.group_invitations as restrictive for select to authenticated
  using (not bw_private.has_block_with(inviter_id) and not bw_private.has_block_with(invitee_id));
create policy invitations_respect_blocks_insert on public.group_invitations as restrictive for insert to authenticated
  with check (not bw_private.has_block_with(inviter_id) and not bw_private.has_block_with(invitee_id));
create policy notifications_respect_blocks_read on public.notifications as restrictive for select to authenticated
  using (not bw_private.has_block_with(actor_id));

-- Relationships are retained but inaccessible while blocked. Unblocking is reversible.
-- No follows, friendships, invitations or notifications are deleted.
-- Compatibility/authorization smoke test, entirely rolled back.
do $test$
declare a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); c uuid:=gen_random_uuid();
  ap uuid:=gen_random_uuid(); bp uuid:=gen_random_uuid(); cp uuid:=gen_random_uuid();
  affected int;
begin
  begin
    insert into auth.users(id,email,raw_user_meta_data,raw_app_meta_data)
      values(a,'bw-block-test-'||a||'@example.invalid','{}','{}'),
      (b,'bw-block-test-'||b||'@example.invalid','{}','{}'),
      (c,'bw-block-test-'||c||'@example.invalid','{}','{}');
    insert into public.entries(id,user_id,datetime,visibility) values(ap,a,now(),'public'),(bp,b,now(),'public'),(cp,c,now(),'public');
    perform set_config('request.jwt.claim.sub',a::text,true);
    perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
    execute 'set local role authenticated';
    if not exists(select 1 from public.entries where id=bp) then raise exception 'Normal public entry inaccessible'; end if;
    insert into public.follows(follower_id,following_id) values(a,b);
    insert into public.user_blocks(blocked_user_id,label) values(b,'Synthetic');
    if not exists(select 1 from public.user_blocks where blocked_user_id=b) or
      exists(select 1 from public.profiles where id=b) or exists(select 1 from public.entries where id=bp) or
      exists(select 1 from public.follows where following_id=b) then raise exception 'Block did not hide account and content'; end if;
    if not exists(select 1 from public.entries where id=ap) or not exists(select 1 from public.entries where id=cp) then
      raise exception 'Block affected own/third party posts'; end if;
    begin
      insert into public.follows(follower_id,following_id) values(a,b);
      raise exception 'Blocked follow accepted';
    exception when insufficient_privilege then null; end;
    begin
      insert into public.entry_comments(entry_id,user_id,body) values(bp,a,'synthetic');
      raise exception 'Blocked comment accepted';
    exception when insufficient_privilege then null; end;
    begin
      insert into public.entry_likes(entry_id,user_id) values(bp,a);
      raise exception 'Blocked like accepted';
    exception when insufficient_privilege then null; end;
    perform set_config('request.jwt.claim.sub',b::text,true);
    perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated')::text,true);
    if exists(select 1 from public.profiles where id=a) or exists(select 1 from public.entries where id=ap) or
      exists(select 1 from public.user_blocks where blocker_id=a) then raise exception 'Reverse block or confidentiality failed'; end if;
    perform set_config('request.jwt.claim.sub',a::text,true);
    perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
    delete from public.user_blocks where blocked_user_id=b;
    get diagnostics affected=row_count;
    if affected<>1 or not exists(select 1 from public.entries where id=bp) or not exists(select 1 from public.follows where follower_id=a and following_id=b) then raise exception 'Unblock failed'; end if;
    execute 'reset role';
    update public.profiles set is_private=true where id=b;
    perform set_config('request.jwt.claim.sub',a::text,true);
    perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
    execute 'set local role authenticated';
    if exists(select 1 from public.entries where id=bp) then raise exception 'Private entry visible to unrelated user'; end if;
    execute 'reset role';
    raise exception 'Discard successful test fixtures' using errcode='BW001';
  exception when sqlstate 'BW001' then null;
  end;
end $test$;
commit;
