-- 0108: Entrepreneur of the Day is only for owners, founders and CEOs. Prints PASS or FAIL.
\set ON_ERROR_STOP on
\set QUIET on
\pset tuples_only on
\pset format unaligned
create schema t;
create function t.expect(label text, ok boolean) returns text language sql as $$ select case when ok then 'PASS  ' else 'FAIL  ' end || label $$;
create function t.expect_denied(label text, stmt text) returns text language plpgsql as $$
begin execute stmt; return 'FAIL  ' || label || ' (was allowed)'; exception when others then return 'PASS  ' || label; end $$;
select t.expect('Owner counts', motd_is_leader('Owner, Cedarline Office Solutions'));
select t.expect('Co-founder counts', motd_is_leader('Co-Founder & CEO, Acme'));
select t.expect('a founder role among others counts', motd_is_leader('Sr. Media Relations, CANADIAN SME | Founder, She & Success'));
select t.expect('President counts', motd_is_leader('President, Northside Coffee'));
select t.expect('Manager does not', not motd_is_leader('Manager, CanadianSME Small Business Magazine'));
select t.expect('Sr. Media Manager does not', not motd_is_leader('Sr. Media Manager, CanadianSME'));
select t.expect('Senior Developer does not', not motd_is_leader('Senior Developer, CanadianSME'));
select t.expect('Vice President does not', not motd_is_leader('Vice President, Sales, Acme'));
select t.expect('an empty headline does not', not motd_is_leader(''));
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1','ann@x.ca'), ('00000000-0000-0000-0000-0000000000b1','ben@x.ca');
alter table profiles disable trigger user;
update profiles set headline = 'Manager, Acme', ready_count = 5 where id = '00000000-0000-0000-0000-0000000000a1';
update profiles set headline = 'Owner, Ben''s Bakery', ready_count = 5 where id = '00000000-0000-0000-0000-0000000000b1';
alter table profiles enable trigger user;
select t.expect('the automatic pick is the owner, never the manager', (member_of_the_day() ->> 'id') = '00000000-0000-0000-0000-0000000000b1');
select t.expect_denied('the team can''t pick a manager', $$insert into member_of_day (day, member_id) values (motd_today() + 1, '00000000-0000-0000-0000-0000000000a1')$$);
