-- No persistent group, user, invitation, or notification fixtures.
begin;
set local statement_timeout='20s';
do $test$
declare a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); c uuid:=gen_random_uuid();
  g uuid:=gen_random_uuid(); h uuid:=gen_random_uuid();
begin
  insert into auth.users(id,email,raw_user_meta_data,raw_app_meta_data)
  values(a,'bw-group-test-'||a||'@example.invalid','{}','{}'),
        (b,'bw-group-test-'||b||'@example.invalid','{}','{}'),
        (c,'bw-group-test-'||c||'@example.invalid','{}','{}');
  insert into public.groups(id,name,owner_id) values(g,'Synthetic member group',a),(h,'Synthetic invite group',a);
  insert into public.group_members(group_id,user_id) values(g,b);
  insert into public.group_invitations(group_id,inviter_id,invitee_id) values(h,a,b);
  perform set_config('request.jwt.claim.sub',b::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated')::text,true);
  execute 'set local role authenticated';
  if not public.is_group_member(g,b) or not public.is_group_invited(h,b)
     or (select count(*) from public.groups where id in (g,h))<>2 then
    raise exception 'Legitimate group access regression';
  end if;
  perform set_config('request.jwt.claim.sub',c::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',c,'role','authenticated')::text,true);
  if public.is_group_member(g,b) or public.is_group_invited(h,b)
    or exists(select from public.groups where id in (g,h)) then raise exception 'Foreign group exposed'; end if;
  begin
    perform public.user_group_count(b);
    raise exception 'Private group count exposed';
  exception when insufficient_privilege then null; end;
  insert into public.groups(name,owner_id) values('Synthetic new group',c);
  if has_function_privilege('anon','public.admin_list_notification_campaigns()','EXECUTE')
    or has_function_privilege('anon','public.is_group_member(uuid,uuid)','EXECUTE') then
    raise exception 'Anonymous grants remain';
  end if;
  execute 'reset role';
end $test$;
rollback;
