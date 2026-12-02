-- Speed plan, phase 1: the database answers faster. Nothing about who can see or change what is altered.
--
-- 1. Row-level security rules that call auth.uid() / auth.jwt() / auth.role() directly run that call once for EVERY
--    row Postgres looks at (Supabase check "auth_rls_initplan": 200 rules). Wrapping it as (select auth.uid()) makes
--    Postgres work it out once per query. The rule's meaning is identical; only how often the same value is fetched
--    changes. Each rule is rewritten in place (ALTER POLICY), with its own expression, so names, roles and commands
--    stay as they are.
-- 2. Every foreign key without an index gets one (Supabase check "unindexed_foreign_keys"), so joins, "my items"
--    lists and deletes don't scan whole tables. The tables are still small, so each index takes moments.
-- 3. connections has the same unique rule twice (connections_pair and connections_one_per_pair): one is removed.
--    The other stays, so a pair of members still can't be connected twice.

-- 0. keep each rule's original wording, so supabase/rollback/0111_restore_rules.sql can put it back exactly
create schema if not exists private;
create table if not exists private.policy_backup_0111 (
  tbl text not null, pol text not null, qual text, chk text, saved_at timestamptz not null default now(),
  primary key (tbl, pol)
);
revoke all on private.policy_backup_0111 from public, anon, authenticated;
insert into private.policy_backup_0111 (tbl, pol, qual, chk)
select cls.relname, pol.polname, pg_get_expr(pol.polqual, pol.polrelid), pg_get_expr(pol.polwithcheck, pol.polrelid)
from pg_policy pol join pg_class cls on cls.oid = pol.polrelid join pg_namespace nsp on nsp.oid = cls.relnamespace
where nsp.nspname = 'public'
on conflict (tbl, pol) do nothing;

-- 1. one fetch of the signed-in member per query, not per row
do $$
declare
  p record;
  q text; c text; sql text;
  n int := 0;
begin
  for p in
    select pol.polname, cls.relname, nsp.nspname,
           pg_get_expr(pol.polqual, pol.polrelid) as qual,
           pg_get_expr(pol.polwithcheck, pol.polrelid) as chk
    from pg_policy pol
    join pg_class cls on cls.oid = pol.polrelid
    join pg_namespace nsp on nsp.oid = cls.relnamespace
    where nsp.nspname = 'public'
  loop
    q := p.qual; c := p.chk;
    -- keep the calls that are already wrapped, wrap the rest
    q := replace(replace(replace(q, '( SELECT auth.uid() AS uid)', '§U§'), '( SELECT auth.jwt() AS jwt)', '§J§'), '( SELECT auth.role() AS role)', '§R§');
    c := replace(replace(replace(c, '( SELECT auth.uid() AS uid)', '§U§'), '( SELECT auth.jwt() AS jwt)', '§J§'), '( SELECT auth.role() AS role)', '§R§');
    q := regexp_replace(q, 'auth\.(uid|jwt|role)\(\)', '(select auth.\1())', 'g');
    c := regexp_replace(c, 'auth\.(uid|jwt|role)\(\)', '(select auth.\1())', 'g');
    q := replace(replace(replace(q, '§U§', '(select auth.uid())'), '§J§', '(select auth.jwt())'), '§R§', '(select auth.role())');
    c := replace(replace(replace(c, '§U§', '(select auth.uid())'), '§J§', '(select auth.jwt())'), '§R§', '(select auth.role())');
    if q is not distinct from p.qual and c is not distinct from p.chk then continue; end if;
    if q is distinct from p.qual and c is distinct from p.chk then
      sql := format('alter policy %I on %I.%I using (%s) with check (%s)', p.polname, p.nspname, p.relname, q, c);
    elsif q is distinct from p.qual then
      sql := format('alter policy %I on %I.%I using (%s)', p.polname, p.nspname, p.relname, q);
    else
      sql := format('alter policy %I on %I.%I with check (%s)', p.polname, p.nspname, p.relname, c);
    end if;
    execute sql;
    n := n + 1;
  end loop;
  raise notice 'speed phase 1: % row-level security rules now fetch the member once per query', n;
end $$;

-- 2. an index for every foreign key that has none (public schema)
do $$
declare
  f record;
  cols text; name text;
  n int := 0;
begin
  for f in
    select con.conrelid, cls.relname, con.conkey,
           (select string_agg(quote_ident(att.attname), ', ' order by k.ord)
              from unnest(con.conkey) with ordinality k(attnum, ord)
              join pg_attribute att on att.attrelid = con.conrelid and att.attnum = k.attnum) as collist,
           (select string_agg(att.attname, '_' order by k.ord)
              from unnest(con.conkey) with ordinality k(attnum, ord)
              join pg_attribute att on att.attrelid = con.conrelid and att.attnum = k.attnum) as colname
    from pg_constraint con
    join pg_class cls on cls.oid = con.conrelid
    join pg_namespace nsp on nsp.oid = cls.relnamespace
    where con.contype = 'f' and nsp.nspname = 'public' and cls.relkind = 'r'
      -- no index starts with these columns already
      and not exists (
        select 1 from pg_index i
        where i.indrelid = con.conrelid
          and (i.indkey::int2[])[0:array_length(con.conkey, 1) - 1] @> con.conkey
          and (i.indkey::int2[])[0:array_length(con.conkey, 1) - 1] <@ con.conkey
      )
  loop
    name := left('fk_' || f.relname || '_' || f.colname, 63);
    execute format('create index if not exists %I on public.%I (%s)', name, f.relname, f.collist);
    n := n + 1;
  end loop;
  raise notice 'speed phase 1: % foreign keys got an index', n;
end $$;

-- 3. the same unique rule twice: keep connections_one_per_pair
drop index if exists public.connections_pair;

notify pgrst, 'reload schema';
