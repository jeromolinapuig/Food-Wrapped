-- Production-compatible smoke test; all fixture records and actions are rolled back.
begin;
set local statement_timeout='20s';
set local lock_timeout='5s';
do $test$
declare a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); m uuid:=gen_random_uuid();
  p uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); own uuid:=gen_random_uuid(); other uuid:=gen_random_uuid();
  safety uuid; spam uuid; dismissed uuid; affected int;
begin
  insert into auth.users(id,email,raw_user_meta_data,raw_app_meta_data)
  values(a,'bw-comment-test-'||a||'@example.invalid','{}','{}'),
        (b,'bw-comment-test-'||b||'@example.invalid','{}','{}'),
        (m,'bw-comment-test-'||m||'@example.invalid','{}','{}');
  update public.profiles set is_admin=true where id=m;
  insert into public.entries(id,user_id,datetime,visibility) values(p,b,now(),'public');
  insert into public.entry_comments(id,entry_id,user_id,body) values
    (c,p,b,'Synthetic comment'),(own,p,a,'Synthetic own comment'),(other,p,b,'Synthetic other comment');
  perform set_config('request.jwt.claim.sub',a::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
  execute 'set local role authenticated';
  insert into public.comment_reports(comment_id,reason) values(c,'spam'),(c,'child_safety'),(other,'other');
  begin
    insert into public.comment_reports(comment_id,reason) values(c,'child_safety');
    raise exception 'Duplicate accepted';
  exception when unique_violation then null; end;
  begin
    insert into public.comment_reports(comment_id,reason) values(own,'spam');
    raise exception 'Self report accepted';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.comment_reports(comment_id,reason) values(gen_random_uuid(),'spam');
    raise exception 'Unknown target accepted';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.comment_reports(comment_id,reason,reporter_id) values(c,'other',b);
    raise exception 'Forged reporter accepted';
  exception when insufficient_privilege then null; end;
  if exists(select from public.comment_reports) then raise exception 'Reports exposed to ordinary user'; end if;
  begin
    perform public.moderate_comment_report(gen_random_uuid(),'remove');
    raise exception 'Ordinary moderator call accepted';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',m::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',m,'role','authenticated')::text,true);
  select id into safety from public.comment_reports where comment_id=c and reason='child_safety' and reporter_id=a;
  select id into spam from public.comment_reports where comment_id=c and reason='spam' and reporter_id=a;
  select id into dismissed from public.comment_reports where comment_id=other and reporter_id=a;
  if safety is null or spam is null or dismissed is null then raise exception 'Admin cannot see reports'; end if;
  begin
    update public.comment_reports set status='resolved' where id=safety;
    raise exception 'Report resolved without withdrawing comment';
  exception when insufficient_privilege then null; end;
  if not public.moderate_comment_report(safety,'remove') then raise exception 'Comment moderation failed'; end if;
  if exists(select from public.entry_comments where id=c) then raise exception 'Comment still visible'; end if;
  if not exists(select from public.comment_reports where id=safety and status='resolved' and resolved_by=m and resolved_at is not null) then raise exception 'Audit missing'; end if;
  if public.moderate_comment_report(safety,'dismiss') then raise exception 'Resolved report overwritten'; end if;
  if not public.moderate_comment_report(spam,'remove') then raise exception 'Already removed report could not close'; end if;
  if not public.moderate_comment_report(dismissed,'dismiss') or not exists(select from public.entry_comments where id=other) then raise exception 'Dismissal removed content'; end if;
  execute 'reset role';
end $test$;
rollback;
