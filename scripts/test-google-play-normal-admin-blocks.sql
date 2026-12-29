-- Test administrator social requests and retained moderation privileges.
-- All fixture records and actions are rolled back.
begin;
set local statement_timeout='20s';
set local lock_timeout='5s';
do $test$
declare a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); c uuid:=gen_random_uuid();
  ap uuid:=gen_random_uuid(); bp uuid:=gen_random_uuid(); cp uuid:=gen_random_uuid();
  affected int;
begin
  insert into auth.users(id,email,raw_user_meta_data,raw_app_meta_data)
    values(a,'bw-admin-block-test-'||a||'@example.invalid','{}','{}'),
    (b,'bw-admin-block-test-'||b||'@example.invalid','{}','{}'),
    (c,'bw-admin-block-test-'||c||'@example.invalid','{}','{}');
  update public.profiles set is_admin=true where id=a;
  insert into public.entries(id,user_id,datetime,visibility)
    values(ap,a,now(),'public'),(bp,b,now(),'public'),(cp,c,now(),'public');
  perform set_config('request.jwt.claim.sub',a::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
  perform set_config('request.headers','{"x-bw-social-view":"normal"}',true);
  execute 'set local role authenticated';
  if not exists(select 1 from public.entries where id=bp) then raise exception 'Unblocked entry unavailable'; end if;
  insert into public.user_blocks(blocked_user_id,label) values(b,'Synthetic');
  if exists(select 1 from public.profiles where id=b) or
    exists(select 1 from public.entries where id=bp) or
    not exists(select 1 from public.entries where id=ap) or
    not exists(select 1 from public.entries where id=cp) or
    not exists(select 1 from public.user_blocks where blocked_user_id=b)
    then raise exception 'Normal admin block not respected'; end if;
  perform set_config('request.headers','{"x-bw-social-view":"moderation"}',true);
  if not exists(select 1 from public.profiles where id=b) or not exists(select 1 from public.entries where id=bp)
    then raise exception 'Explicit moderation access lost'; end if;
  perform set_config('request.headers','{}',true);
  if not exists(select 1 from public.profiles where id=b) or not exists(select 1 from public.entries where id=bp)
    then raise exception 'Legacy moderation access lost'; end if;
  perform set_config('request.jwt.claim.sub',b::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated')::text,true);
  perform set_config('request.headers','{"x-bw-social-view":"moderation"}',true);
  if exists(select 1 from public.profiles where id=a) or
    exists(select 1 from public.entries where id=ap) or
    exists(select 1 from public.user_blocks where blocker_id=a)
    then raise exception 'Nonadmin bypassed block or its confidentiality'; end if;
  perform set_config('request.jwt.claim.sub',a::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
  perform set_config('request.headers','{"x-bw-social-view":"normal"}',true);
  delete from public.user_blocks where blocked_user_id=b;
  get diagnostics affected=row_count;
  if affected<>1 or not exists(select 1 from public.entries where id=bp)
    then raise exception 'Unblock did not restore visibility'; end if;
  execute 'reset role';
end $test$;
rollback;
