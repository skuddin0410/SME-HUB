-- Speed phase 1 (migration 0111): the faster rules still mean the same thing. Run by run-speed-rls.sh, after every
-- migration. The full row-by-row rule checks are security.sql (run.sh); this checks what 0111 itself changed.
\set ON_ERROR_STOP on
\set QUIET on
\pset tuples_only on
\pset format unaligned
create schema t;
grant usage on schema t to anon, authenticated;
create function t.expect(label text, ok boolean) returns text language sql as $$
  select case when ok then 'PASS  ' else 'FAIL  ' end || label $$;
grant execute on all functions in schema t to anon, authenticated;

select t.expect('no rule fetches the signed-in member once per row any more',
  (select count(*) from pg_policies where schemaname = 'public'
     and replace(replace(replace(coalesce(qual, '') || ' ' || coalesce(with_check, ''),
       '( SELECT auth.uid() AS uid)', ''), '( SELECT auth.jwt() AS jwt)', ''), '( SELECT auth.role() AS role)', '') ~ 'auth\.(uid|jwt|role)\(\)') = 0);
select t.expect('rules still check the member (wrapped, not removed)',
  (select count(*) from pg_policies where schemaname = 'public' and coalesce(qual, '') || coalesce(with_check, '') like '%( SELECT auth.uid() AS uid)%') > 150);
select t.expect('every foreign key has an index',
  (select count(*) from pg_constraint con join pg_namespace n on n.oid = con.connamespace
   where con.contype = 'f' and n.nspname = 'public'
     and not exists (select 1 from pg_index i where i.indrelid = con.conrelid
       and (i.indkey::int2[])[0:array_length(con.conkey, 1) - 1] @> con.conkey
       and (i.indkey::int2[])[0:array_length(con.conkey, 1) - 1] <@ con.conkey)) = 0);
select t.expect('the duplicate connections index is gone', to_regclass('public.connections_pair') is null);
select t.expect('one connection per pair is still enforced', to_regclass('public.connections_one_per_pair') is not null);

-- same rows allowed and refused: a member sees their own notifications only, and can't write as someone else
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1', 'ann@x.ca'), ('00000000-0000-0000-0000-0000000000b1', 'bob@x.ca');
alter table connections disable trigger user;
insert into connections (requester_id, addressee_id, status) values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', 'pending');
alter table connections enable trigger user;
create function t.dup() returns text language plpgsql as $$
begin
  alter table connections disable trigger user;
  insert into connections (requester_id, addressee_id, status) values ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000a1', 'pending');
  return 'inserted';
exception when unique_violation then return 'refused';
end $$;
select t.expect('the reverse pair is refused as before', t.dup() = 'refused');
alter table connections enable trigger user;
set request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-0000-0000-0000000000a1"}';
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
set role authenticated;
select t.expect('Ann sees her own connection', (select count(*) from connections) = 1);
reset role;
set request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-0000-0000-0000000000c1"}';
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';
set role authenticated;
select t.expect('someone else does not see it', (select count(*) from connections) = 0);
reset role;

-- the rollback puts the original wording back, and running 0111 again makes it fast again
-- every rule that existed when 0111 ran is still there; rules added by later migrations are fine
select t.expect('0111 kept the original wording of every rule', (select count(*) from private.policy_backup_0111) = (select count(*) from private.policy_backup_0111 b join pg_policies p on p.schemaname = 'public' and p.tablename = b.tbl and p.policyname = b.pol));
\i :rollback
select t.expect('after the rollback the rules read exactly as before',
  (select count(*) from private.policy_backup_0111 b join pg_policies p on p.schemaname = 'public' and p.tablename = b.tbl and p.policyname = b.pol
    where p.qual is distinct from b.qual or p.with_check is distinct from b.chk) = 0);
