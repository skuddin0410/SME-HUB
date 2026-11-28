-- Update 56 tests: "Businesses I run" (profile_ventures). Each check prints PASS or FAIL.
-- Run with supabase/tests/run-ventures.sh (all migrations, then this file, on a throwaway local Postgres).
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
 ('00000000-0000-0000-0000-0000000000a1', 'sk@x.ca', now()),
 ('00000000-0000-0000-0000-0000000000b1', 'other@x.ca', now());
insert into companies (id, owner_id, slug, name, status) values
 ('00000000-0000-0000-0000-00000000c0c1', '00000000-0000-0000-0000-0000000000a1', 'canadiansme', 'CanadianSME', 'published'),
 ('00000000-0000-0000-0000-00000000c0c2', '00000000-0000-0000-0000-0000000000b1', 'someone-else', 'Someone Else Inc', 'published');

set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
insert into profile_ventures (name, role, start_year, company_id, is_main) values ('CanadianSME Small Business Magazine', 'Founder', 2018, '00000000-0000-0000-0000-00000000c0c1', true);
insert into profile_ventures (name, role, website) values ('She & Success', 'Co-founder', 'https://sheandsuccess.ca');
select t.expect('member adds their own businesses', (select count(*) = 2 from profile_ventures where user_id = '00000000-0000-0000-0000-0000000000a1'));
select t.expect_denied('cannot link a business page they do not own or manage', $q$insert into profile_ventures (name, role, company_id) values ('Someone Else', 'Owner', '00000000-0000-0000-0000-00000000c0c2')$q$);
select t.expect_denied('only one main business', $q$insert into profile_ventures (name, role, is_main) values ('Third', 'Publisher', true)$q$);
select t.expect_denied('website must start with http(s)', $q$insert into profile_ventures (name, role, website) values ('X', 'Owner', 'javascript:alert(1)')$q$);
select t.expect_denied('end year cannot be before start year', $q$insert into profile_ventures (name, role, start_year, end_year) values ('X', 'Owner', 2020, 2019)$q$);
select t.expect_denied('cannot add a business for someone else', $q$insert into profile_ventures (user_id, name, role) values ('00000000-0000-0000-0000-0000000000b1', 'X', 'Owner')$q$);
insert into profile_ventures (name, role) select 'Venture ' || g, 'Owner' from generate_series(1, 10) g;
select t.expect_denied('at most 12 businesses', $q$insert into profile_ventures (name, role) values ('Thirteenth', 'Owner')$q$);

set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
update profile_ventures set role = 'Hacked' where user_id = '00000000-0000-0000-0000-0000000000a1';
delete from profile_ventures where user_id = '00000000-0000-0000-0000-0000000000a1';
select t.expect('another member cannot change or remove them', (select count(*) = 12 and bool_and(role <> 'Hacked') from profile_ventures where user_id = '00000000-0000-0000-0000-0000000000a1'));

set role anon;
select t.expect('visitors can see the businesses on a profile', (select count(*) = 12 from profile_ventures where user_id = '00000000-0000-0000-0000-0000000000a1'));
select t.expect_denied('visitors cannot add', $q$insert into profile_ventures (user_id, name, role) values ('00000000-0000-0000-0000-0000000000a1', 'X', 'Owner')$q$);
