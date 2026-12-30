-- Additive, backwards-compatible with installed clients that only send body.
begin;
set local lock_timeout = '5s';

alter table public.entry_comments
  add column reply_to_comment_id uuid references public.entry_comments(id) on delete set null,
  add column mentions jsonb not null default '[]'::jsonb;
create index entry_comments_reply_idx on public.entry_comments(reply_to_comment_id) where reply_to_comment_id is not null;
alter table public.notifications
  add column comment_id uuid references public.entry_comments(id) on delete cascade;
create index notifications_comment_idx on public.notifications(comment_id) where comment_id is not null;
alter table public.notifications drop constraint notifications_type_check;
alter table public.notifications add constraint notifications_type_check
  check (type in ('like','comment','follow','group_invite','mention','reply'));
alter table public.notification_preferences add column mentions_enabled boolean not null default true;

-- Non-exposed, trigger-only access check for the *recipient*, not the actor's
-- current JWT. Mirror ordinary entry visibility, mutual following for private
-- profiles and bilateral blocking. Moderator privileges cannot override it.
create function bw_private.comment_event_visible(recipient uuid, actor uuid, post_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select exists (
    select 1 from public.entries e
    join public.profiles owner on owner.id=e.user_id
    where e.id=post_id and e.deleted_at is null
      and (e.visibility='public' or e.user_id=recipient)
      and (e.user_id=recipient or owner.is_private is false or (
        exists(select 1 from public.follows f where f.follower_id=recipient and f.following_id=e.user_id)
        and exists(select 1 from public.follows f where f.follower_id=e.user_id and f.following_id=recipient)
      ))
      and exists(select 1 from public.profiles p where p.id=recipient)
      and not exists(select 1 from public.user_blocks b where
        (b.blocker_id=recipient and b.blocked_user_id in (actor,e.user_id))
        or (b.blocked_user_id=recipient and b.blocker_id in (actor,e.user_id))
      )
  );
$$;
revoke all on function bw_private.comment_event_visible(uuid,uuid,uuid) from public,anon,authenticated;

-- Resolve only exact, complete usernames mentioned in the actual body.
-- @[username with spaces] covers names with spaces or punctuation.
-- Persist stable user IDs, so renaming a profile cannot redirect an old mention.
create function bw_private.prepare_comment_mentions()
returns trigger language plpgsql security definer set search_path='' as $$
declare
  parent_actor uuid;
begin
  if not bw_private.comment_event_visible(new.user_id,new.user_id,new.entry_id) then
    raise exception 'Comment entry is not accessible' using errcode='42501';
  end if;
  if new.reply_to_comment_id is not null then
    select c.user_id into parent_actor from public.entry_comments c
      where c.id=new.reply_to_comment_id and c.entry_id=new.entry_id and c.id<>new.id;
    if parent_actor is null or not bw_private.comment_event_visible(new.user_id,parent_actor,new.entry_id) then
      raise exception 'Reply target unavailable' using errcode='42501';
    end if;
  end if;

  -- Client-supplied mentions are never trusted.
  select coalesce(jsonb_agg(jsonb_build_object('userId',m.id,'username',m.username,'token',m.token)), '[]'::jsonb)
  into new.mentions
  from (
    select distinct p.id,p.username,match.parts[1] as token
    from regexp_matches(new.body,
      '(?<![[:alnum:]_@])(@\[([^][\r\n]{1,100})\]|@([[:alnum:]_.-]{1,100}))(?![[:alnum:]_.-])','g') as match(parts)
    join public.profiles p on p.username=coalesce(match.parts[2],match.parts[3])
    where p.id<>new.user_id
      and bw_private.comment_event_visible(p.id,new.user_id,new.entry_id)
    order by p.id,match.parts[1]
    limit 10
  ) m;
  return new;
end;
$$;
revoke all on function bw_private.prepare_comment_mentions() from public,anon,authenticated;
create trigger prepare_comment_mentions_before_insert before insert on public.entry_comments
  for each row execute function bw_private.prepare_comment_mentions();

create function bw_private.create_comment_events()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  -- Priority: reply > mention > ordinary comment. One event per recipient,
  -- even when the recipient is the post owner and is mentioned multiple times.
  insert into public.notifications(user_id,actor_id,type,source_id,entry_id,comment_id,created_at)
  select distinct on (recipient) recipient,new.user_id,event_type,new.id::text,new.entry_id::text,new.id,coalesce(new.created_at,now())
  from (
    select e.user_id as recipient,'comment'::text as event_type,3 as priority
      from public.entries e where e.id=new.entry_id
    union all
    select (m->>'userId')::uuid,'mention',2 from jsonb_array_elements(new.mentions) m
    union all
    select c.user_id,'reply',1 from public.entry_comments c where c.id=new.reply_to_comment_id and c.entry_id=new.entry_id
  ) recipients
  where recipient<>new.user_id and bw_private.comment_event_visible(recipient,new.user_id,new.entry_id)
  order by recipient,priority
  on conflict (user_id,type,source_id) do nothing;
  return new;
end;
$$;
revoke all on function bw_private.create_comment_events() from public,anon,authenticated;
drop trigger if exists create_notification_after_entry_comment on public.entry_comments;
create trigger create_notification_after_entry_comment after insert on public.entry_comments
  for each row execute function bw_private.create_comment_events();

-- If a post subsequently becomes private/deleted or users block each other,
-- linked notifications disappear from the inbox under the existing RLS.
create policy notifications_respect_comment_visibility on public.notifications as restrictive
  for select to authenticated using (
    comment_id is null or exists(select 1 from public.entry_comments c where c.id=notifications.comment_id)
  );

-- Service-only, invoker RPC used by the webhook before sending a linked
-- comment event. The private helper cannot be called by ordinary clients.
grant usage on schema bw_private to service_role;
grant execute on function bw_private.comment_event_visible(uuid,uuid,uuid) to service_role;
create function public.can_deliver_comment_notification(p_notification_id uuid)
returns boolean language sql stable security invoker set search_path='' as $$
  select coalesce((
    select n.comment_id is null or exists(
      select 1 from public.entry_comments c where c.id=n.comment_id
        and bw_private.comment_event_visible(n.user_id,n.actor_id,c.entry_id)
    ) from public.notifications n where n.id=p_notification_id
  ),false);
$$;
revoke all on function public.can_deliver_comment_notification(uuid) from public,anon,authenticated;
grant execute on function public.can_deliver_comment_notification(uuid) to service_role;
commit;
