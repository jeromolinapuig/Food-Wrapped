-- The new client explicitly marks ordinary social requests. Preserve existing
-- moderator access and legacy clients; the header can only narrow an already
-- authenticated administrator's privileges, never grant them to a non-admin.
create or replace function bw_private.can_moderate_social_read()
returns boolean language sql stable security invoker set search_path='' as $$
  select (select public.is_admin()) and
    coalesce(nullif(current_setting('request.headers',true),'')::jsonb->>'x-bw-social-view','') <> 'normal';
$$;
revoke all on function bw_private.can_moderate_social_read() from public,anon,authenticated;
grant execute on function bw_private.can_moderate_social_read() to anon,authenticated;

create or replace function bw_private.can_view_entry_owner(target_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select target_id=(select auth.uid()) or (select bw_private.can_moderate_social_read()) or (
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

alter policy profiles_respect_blocks on public.profiles
  using ((select bw_private.can_moderate_social_read()) or not bw_private.has_block_with(id));
alter policy comments_respect_blocks_read on public.entry_comments
  using ((select bw_private.can_moderate_social_read()) or (not bw_private.has_block_with(user_id) and
    exists(select 1 from public.entries e where e.id=entry_id and e.deleted_at is null)));
alter policy likes_respect_blocks_read on public.entry_likes
  using ((select bw_private.can_moderate_social_read()) or (not bw_private.has_block_with(user_id) and
    exists(select 1 from public.entries e where e.id=entry_id and e.deleted_at is null)));
