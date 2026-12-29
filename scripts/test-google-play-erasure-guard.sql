-- Only synthetic fixtures; verify an ordinary request is not a lock, and that
-- a verified operation blocks new storage/group resources. Never commit.
begin;
set local statement_timeout='20s';
set local lock_timeout='5s';
do $test$
declare a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); m uuid:=gen_random_uuid();
begin
  insert into auth.users(id,email,raw_user_meta_data,raw_app_meta_data)
  values(a,'bw-erasure-test-'||a||'@example.invalid','{}','{}'),
        (b,'bw-erasure-test-'||b||'@example.invalid','{}','{}'),
        (m,'bw-erasure-test-'||m||'@example.invalid','{}','{}');
  update public.profiles set is_admin=true where id=m;
  insert into public.groups(name,owner_id) values('Synthetic group',b);
  perform set_config('request.jwt.claim.sub',a::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
  execute 'set local role authenticated';
  insert into public.account_deletion_requests(user_id) values(a);
  if not bw_private.current_account_accepts_resources() then raise exception 'Request prematurely denied resources'; end if;
  begin
    perform public.begin_account_erasure(a,m);
    raise exception 'Ordinary role can begin erasure';
  exception when insufficient_privilege then null; end;
  begin
    update public.account_deletion_requests set processing_started_at=now() where user_id=a;
    raise exception 'Client can lock account';
  exception when insufficient_privilege then null; end;
  execute 'reset role';
  insert into public.account_deletion_requests(user_id) values(b);
  execute 'set local role service_role';
  if public.begin_account_erasure(b,m) then raise exception 'Group owner accepted'; end if;
  if public.begin_account_erasure(a,b) then raise exception 'Ordinary actor accepted'; end if;
  if public.begin_account_erasure(m,m) then raise exception 'Admin self operation accepted'; end if;
  if not public.begin_account_erasure(a,m) or not public.begin_account_erasure(a,m) then
    raise exception 'Verified erasure or retry failed';
  end if;
  execute 'reset role';
  if not exists(select from public.account_deletion_requests where user_id=a and processing_started_at is not null and processing_by=m)
    or exists(select from public.account_deletion_requests where user_id=b and processing_started_at is not null) then
    raise exception 'Unexpected request state';
  end if;
  execute 'set local role authenticated';
  if bw_private.current_account_accepts_resources() then raise exception 'Locked user can acquire new Storage resources'; end if;
  begin
    insert into public.groups(name,owner_id) values('Synthetic race',a);
    raise exception 'Locked user can create group';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',b::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated')::text,true);
  if not bw_private.current_account_accepts_resources() then raise exception 'Unrelated user affected'; end if;
  execute 'reset role';
end $test$;
rollback;
