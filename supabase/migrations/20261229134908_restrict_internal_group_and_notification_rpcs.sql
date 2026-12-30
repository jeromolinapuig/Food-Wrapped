-- Remove direct access to private group lookup helpers and fix mutable search paths.
begin;
set local lock_timeout='5s';

create or replace function public.is_group_member(p_group_id uuid,p_user_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select p_user_id=(select auth.uid()) and p_user_id is not null and exists(
    select 1 from public.group_members gm where gm.group_id=p_group_id and gm.user_id=p_user_id);
$$;
create or replace function public.is_group_invited(p_group_id uuid,p_user_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select p_user_id=(select auth.uid()) and p_user_id is not null and exists(
    select 1 from public.group_invitations gi where gi.group_id=p_group_id and gi.invitee_id=p_user_id);
$$;
-- Both observed policy call sites already compare with auth.uid().
alter policy groups_select_members_only on public.groups to authenticated;
alter policy group_members_select_members_or_owner on public.group_members to authenticated;
revoke execute on function public.is_group_member(uuid,uuid),public.is_group_invited(uuid,uuid) from public,anon;
grant execute on function public.is_group_member(uuid,uuid),public.is_group_invited(uuid,uuid) to authenticated;

-- These are internal definer trigger functions: no user-facing RPC calls.
alter function public.handle_new_user() set search_path='';
alter function public.user_group_count(uuid) set search_path='';
alter function public.enforce_group_limit_on_groups() set search_path='';
alter function public.enforce_group_limit_on_invites() set search_path='';
alter function public.enforce_group_limit_on_members() set search_path='';
alter function public.is_admin(uuid) set search_path='';
revoke execute on function public.handle_new_user(),public.user_group_count(uuid),
  public.enforce_group_limit_on_groups(), public.enforce_group_limit_on_invites(),
  public.enforce_group_limit_on_members(), public.create_comment_notification(),
  public.create_follow_notification(),public.create_group_invite_notification(),
  public.create_like_notification(),public.queue_new_subscription_for_admin_campaigns()
  from public,anon,authenticated;

-- The four client campaign RPCs already validate admin privileges inside
-- the function or their internal validator. Anonymous callers have no use.
revoke execute on function public.admin_cancel_notification_campaign(uuid),
  public.admin_create_notification_campaign(text,text,text,timestamp without time zone),
  public.admin_list_notification_campaigns(),
  public.admin_update_notification_campaign(uuid,text,text,text,timestamp without time zone),
  public.register_push_subscription(text,text,text,text,text),
  public.register_push_subscription(text,text,text,text),
  public.unregister_push_subscription(text)
  from public,anon;
grant execute on function public.admin_cancel_notification_campaign(uuid),
  public.admin_create_notification_campaign(text,text,text,timestamp without time zone),
  public.admin_list_notification_campaigns(),
  public.admin_update_notification_campaign(uuid,text,text,text,timestamp without time zone),
  public.register_push_subscription(text,text,text,text,text),
  public.register_push_subscription(text,text,text,text),
  public.unregister_push_subscription(text)
  to authenticated;
commit;
