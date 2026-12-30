begin;
do $$
declare a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); r uuid; burger uuid;
begin
  insert into auth.users(id,email,aud,role,raw_user_meta_data)
  values(a,a::text||'@example.invalid','authenticated','authenticated',jsonb_build_object('username','qa_'||replace(a::text,'-',''))),
        (b,b::text||'@example.invalid','authenticated','authenticated',jsonb_build_object('username','qa_'||replace(b::text,'-','')));
  insert into public.profiles(id,username) values(a,'test_'||replace(a::text,'-','')),(b,'test_'||replace(b::text,'-','')) on conflict(id) do nothing;
  insert into public.restaurants(name,created_by) values('QA-'||a,a) returning id into r;
  insert into public.burgers(name,restaurant_id,created_by) values('QA-'||a,r,a) returning id into burger;
  insert into public.notifications(user_id,actor_id,type,source_id) values(b,a,'follow',a::text);
  insert into public.moderated_media(bucket_id,object_name,owner_user_id) values('avatars',a::text||'/qa.png',a);
  perform set_config('request.jwt.claim.sub',a::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
  execute 'set local role authenticated';
  insert into public.account_deletion_requests(user_id) values(a);
  begin
    insert into public.account_deletion_requests(user_id) values(b);
    raise exception 'Forged request accepted';
  exception when insufficient_privilege then null;
  end;
  if (select count(*) from public.account_deletion_requests)!=1 then raise exception 'Request visibility failure'; end if;
  if bw_private.media_upload_allowed('avatars',a::text||'/qa.png') then raise exception 'Moderated file upload permitted'; end if;
  begin
    perform public.account_owned_media(a);
    raise exception 'Private inventory exposed';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claim.sub',b::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated')::text,true);
  if exists(select from public.account_deletion_requests where user_id=a) then raise exception 'Foreign request visible'; end if;
  execute 'reset role';
  delete from auth.users where id=a and email=a::text||'@example.invalid';
  if exists(select from public.profiles where id=a) or exists(select from public.account_deletion_requests where user_id=a) or exists(select from public.notifications where actor_id=a) or exists(select from public.moderated_media where owner_user_id=a) then raise exception 'Personal data cascade incomplete'; end if;
  if not exists(select from public.restaurants where id=r and created_by is null) or not exists(select from public.burgers where id=burger and created_by is null) then raise exception 'Shared catalog not retained'; end if;
end $$;
rollback;
