-- Read-only schema inventory for moderation and account deletion design.
-- Run in Supabase SQL Editor. No user rows, credentials, or function bodies.
-- Inspect policy expressions/column defaults for confidential literals before sharing.
begin transaction read only;
select jsonb_build_object(
  'tables', (select jsonb_agg(jsonb_build_object('schema', n.nspname, 'name', c.relname, 'kind', c.relkind, 'rls', c.relrowsecurity, 'force_rls', c.relforcerowsecurity) order by n.nspname, c.relname)
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname in ('public', 'storage', 'auth') and c.relkind in ('r', 'p', 'v', 'm')),
  'columns', (select jsonb_agg(jsonb_build_object('schema', table_schema, 'table', table_name, 'column', column_name, 'type', data_type, 'nullable', is_nullable, 'default', column_default) order by table_schema, table_name, ordinal_position)
    from information_schema.columns where table_schema in ('public', 'storage', 'auth')),
  'constraints', (select jsonb_agg(jsonb_build_object('schema', n.nspname, 'table', c.relname, 'name', k.conname, 'definition', pg_get_constraintdef(k.oid)) order by n.nspname, c.relname, k.conname)
    from pg_constraint k join pg_class c on c.oid = k.conrelid join pg_namespace n on n.oid = c.relnamespace
    where n.nspname in ('public', 'storage', 'auth') and k.contype in ('f', 'p', 'u', 'c')),
  'policies', (select jsonb_agg(to_jsonb(p) order by schemaname, tablename, policyname)
    from pg_policies p where schemaname in ('public', 'storage', 'auth')),
  'grants', (select jsonb_agg(to_jsonb(g) order by table_schema, table_name, grantee, privilege_type)
    from information_schema.table_privileges g where table_schema in ('public', 'storage', 'auth') and grantee in ('anon', 'authenticated', 'PUBLIC')),
  'profile_column_grants', (select jsonb_agg(to_jsonb(g) order by column_name, grantee, privilege_type)
    from information_schema.column_privileges g where table_schema = 'public' and table_name = 'profiles' and grantee in ('anon', 'authenticated', 'PUBLIC')),
  'rpc_signatures', (select jsonb_agg(jsonb_build_object('name', p.proname, 'args', pg_get_function_identity_arguments(p.oid), 'security_definer', p.prosecdef, 'anon_execute', has_function_privilege('anon', p.oid, 'EXECUTE'), 'authenticated_execute', has_function_privilege('authenticated', p.oid, 'EXECUTE')) order by p.proname, p.oid)
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.prokind = 'f'),
  'triggers', (select jsonb_agg(jsonb_build_object('schema', n.nspname, 'table', c.relname, 'name', t.tgname, 'function', p.proname, 'enabled', t.tgenabled) order by n.nspname, c.relname, t.tgname)
    from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace join pg_proc p on p.oid = t.tgfoid
    where n.nspname in ('public', 'storage', 'auth') and not t.tgisinternal),
  'buckets', (select jsonb_agg(jsonb_build_object('id', id, 'public', public, 'file_size_limit', file_size_limit, 'allowed_mime_types', allowed_mime_types) order by id) from storage.buckets)
) as audit;
commit;
