-- Verify staged compatibility and enforcement using disposable users only.
-- Enabling the flag within this uncommitted transaction has no production effect.
begin;
set local statement_timeout='20s';
do $test$
declare a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); p uuid:=gen_random_uuid(); d timestamptz;
begin
  insert into auth.users(id,email,raw_user_meta_data,raw_app_meta_data)
  values(a,'bw-terms-test-'||a||'@example.invalid','{}','{}'),
        (b,'bw-terms-test-'||b||'@example.invalid','{"community_terms_version":"1","community_terms_accepted_at":"2026-12-29"}','{}');
  perform set_config('request.jwt.claim.sub',a::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
  execute 'set local role authenticated';
  if public.has_accepted_community_terms() then raise exception 'Unexpected acceptance'; end if;
  insert into public.entries(id,user_id,datetime,visibility) values(p,a,now(),'public');
  execute 'reset role';
  update bw_private.community_terms_config set enforce_content=true where singleton;
  execute 'set local role authenticated';
  begin
    insert into public.entries(user_id,datetime,visibility) values(a,now(),'public');
    raise exception 'Posting without terms allowed';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.entry_comments(entry_id,user_id,body) values(p,a,'Synthetic denied');
    raise exception 'Commenting without terms allowed';
  exception when insufficient_privilege then null; end;
  if public.accept_community_terms('stale') then raise exception 'Invalid version accepted'; end if;
  if not public.accept_community_terms('1') then raise exception 'Acceptance write failed'; end if;
  if not public.has_accepted_community_terms() then raise exception 'Acceptance read failed'; end if;
  insert into public.entries(user_id,datetime,visibility) values(a,now(),'public');
  insert into public.entry_comments(entry_id,user_id,body) values(p,a,'Synthetic accepted');
  execute 'reset role';
  select accepted_at into d from bw_private.community_terms_acceptances where user_id=a and version='1';
  execute 'set local role authenticated';
  if not public.accept_community_terms('1') then raise exception 'Idempotent acceptance failed'; end if;
  perform set_config('request.jwt.claim.sub',b::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated','user_metadata',jsonb_build_object('community_terms_version','1','community_terms_accepted_at','2026-12-29'))::text,true);
  if public.has_accepted_community_terms() then raise exception 'Editable metadata accepted'; end if;
  begin
    select accepted_at into d from bw_private.community_terms_acceptances where user_id=a;
    raise exception 'Acceptance table exposed';
  exception when insufficient_privilege then null; end;
  -- Data rights must remain available before acceptance.
  insert into public.account_deletion_requests(user_id) values(b);
  execute 'reset role';
  if not exists(select from bw_private.community_terms_acceptances where user_id=a and accepted_at=d) then
    raise exception 'Acceptance timestamp changed';
  end if;
end $test$;
rollback;
