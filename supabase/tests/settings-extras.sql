-- Update 61 tests: People you unfollowed and Verifications. Each check prints PASS or FAIL.
-- Run with supabase/tests/run-settings-extras.sh (all migrations, then this file, on a throwaway local Postgres).
\set ON_ERROR_STOP on
\set QUIET on
\pset tuples_only on
\pset format unaligned

create schema t;
create function t.expect_denied(label text, stmt text) returns text language plpgsql as $$
begin execute stmt; return 'FAIL  ' || label || ' (was allowed)';
exception when others then return 'PASS  ' || label; end $$;
create function t.expect(label text, ok boolean) returns text language sql as $$
  select case when coalesce(ok, false) then 'PASS  ' else 'FAIL  ' end || label $$;
grant usage on schema t to anon, authenticated;
grant execute on all functions in schema t to anon, authenticated;

insert into auth.users (id, email, created_at) values
 ('00000000-0000-0000-0000-0000000000a1', 'sk@canadiansme.ca', now()),
 ('00000000-0000-0000-0000-0000000000b1', 'other@x.ca', now()),
 ('00000000-0000-0000-0000-0000000000c1', 'third@x.ca', now());
-- the server (service role) gives SK the badge
insert into work_verifications (member_id, domain) values ('00000000-0000-0000-0000-0000000000a1', 'canadiansme.ca');

set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
insert into unfollows (follower_id, followee_id) values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1');
select t.expect('member records who they unfollowed', (select count(*) = 1 from unfollows));
select t.expect_denied('cannot add to someone else''s list', $q$insert into unfollows (follower_id, followee_id) values ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000c1')$q$);
select t.expect_denied('cannot give themselves a badge', $q$insert into work_verifications (member_id, domain) values ('00000000-0000-0000-0000-0000000000a1', 'bigbank.com') on conflict (member_id) do update set domain = 'bigbank.com'$q$);
update work_verifications set domain = 'bigbank.com';
select t.expect('cannot change their badge', (select domain = 'canadiansme.ca' from work_verifications where member_id = '00000000-0000-0000-0000-0000000000a1'));
select t.expect_denied('cannot read the emailed codes', $q$select * from work_email_codes$q$);

set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
select t.expect('another member cannot see the list', (select count(*) = 0 from unfollows));
delete from unfollows;
select t.expect('everyone can see the badge', (select count(*) = 1 from work_verifications));

reset role;
select t.expect('the list was not removed by someone else', (select count(*) = 1 from unfollows));
set role anon;
select t.expect('visitors can see the badge (domain only)', (select domain = 'canadiansme.ca' from work_verifications));
reset role;
