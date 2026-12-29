-- Restrict removed entries at the database layer, not just in React.
-- Soft-deleted posts remain visible to moderators and to the owner only when
-- that owner performed the deletion. Moderation-removed posts cannot be
-- restored by ordinary clients. Public Storage objects require separate handling.
begin;
set local lock_timeout = '5s';

create policy entries_hide_removed_from_viewers
on public.entries as restrictive for select to anon, authenticated
using (
  deleted_at is null or (select public.is_admin())
  or (user_id = (select auth.uid()) and deleted_by = (select auth.uid()))
);

create policy entries_protect_moderation_removals
on public.entries as restrictive for update to authenticated
using (
  deleted_at is null or (select public.is_admin())
  or (user_id = (select auth.uid()) and deleted_by = (select auth.uid()))
)
with check (
  deleted_at is null or (select public.is_admin())
  or (user_id = (select auth.uid()) and deleted_by = (select auth.uid()))
);

-- Atomic compatibility checks; synthetic fixtures always roll back via the
-- custom SQLSTATE. Any other error rolls the entire migration back.
do $test$
declare
  author_id uuid := gen_random_uuid();
  moderator_id uuid := gen_random_uuid();
  viewer_id uuid := gen_random_uuid();
  own_post uuid := gen_random_uuid();
  moderated_post uuid := gen_random_uuid();
  affected integer;
begin
  begin
    insert into auth.users(id,email,raw_user_meta_data,raw_app_meta_data)
    values(author_id,'bw-test-'||author_id||'@example.invalid','{}','{}'),
          (moderator_id,'bw-test-'||moderator_id||'@example.invalid','{}','{}'),
          (viewer_id,'bw-test-'||viewer_id||'@example.invalid','{}','{}');
    update public.profiles set is_admin=true where id=moderator_id;
    insert into public.entries(id,user_id,datetime,visibility)
    values(own_post,author_id,now(),'public'),(moderated_post,author_id,now(),'public');
    perform set_config('request.jwt.claim.sub',author_id::text,true);
    perform set_config('request.jwt.claims',jsonb_build_object('sub',author_id,'role','authenticated')::text,true);
    execute 'set local role authenticated';
    if not exists(select 1 from public.entries where id=own_post) then raise exception 'Active post missing for author'; end if;
    update public.entries set deleted_at=now(),deleted_by=author_id where id=own_post;
    get diagnostics affected=row_count;
    if affected<>1 then raise exception 'Existing owner soft-delete is broken'; end if;
    perform set_config('request.jwt.claim.sub',moderator_id::text,true);
    perform set_config('request.jwt.claims',jsonb_build_object('sub',moderator_id,'role','authenticated')::text,true);
    update public.entries set deleted_at=now(),deleted_by=moderator_id where id=moderated_post;
    get diagnostics affected=row_count;
    if affected<>1 then raise exception 'Existing moderator soft-delete is broken'; end if;
    if not exists(select 1 from public.entries where id=moderated_post and deleted_at is not null) then
      raise exception 'Moderator cannot verify removal'; end if;
    perform set_config('request.jwt.claim.sub',author_id::text,true);
    perform set_config('request.jwt.claims',jsonb_build_object('sub',author_id,'role','authenticated')::text,true);
    if exists(select 1 from public.entries where id=moderated_post) then raise exception 'Author can read moderator-removed post'; end if;
    update public.entries set deleted_at=null,deleted_by=null where id=moderated_post;
    get diagnostics affected=row_count;
    if affected<>0 then raise exception 'Author can restore moderator-removed post'; end if;
    perform set_config('request.jwt.claim.sub',viewer_id::text,true);
    perform set_config('request.jwt.claims',jsonb_build_object('sub',viewer_id,'role','authenticated')::text,true);
    if exists(select 1 from public.entries where id in (own_post,moderated_post)) then raise exception 'Another user can see removed posts'; end if;
    execute 'reset role';
    perform set_config('request.jwt.claim.sub','',true);
    perform set_config('request.jwt.claims','{}',true);
    execute 'set local role anon';
    if exists(select 1 from public.entries where id in (own_post,moderated_post)) then raise exception 'Anonymous user can see removed posts'; end if;
    execute 'reset role';
    raise exception 'Discard successful test fixtures' using errcode='BW001';
  exception when sqlstate 'BW001' then
    null;
  end;
end $test$;
commit;
