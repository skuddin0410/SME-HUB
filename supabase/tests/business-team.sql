-- Update 79: the team on business pages (migration 0114). Run by run-business-team.sh. Prints PASS or FAIL.
\set ON_ERROR_STOP on
\set QUIET on
\pset tuples_only on
\pset format unaligned
create schema t;
create function t.expect_denied(label text, stmt text) returns text language plpgsql as $$
begin execute stmt; return 'FAIL  ' || label || ' (was allowed)'; exception when others then return 'PASS  ' || label; end $$;
create function t.expect(label text, ok boolean) returns text language sql as $$ select case when ok then 'PASS  ' else 'FAIL  ' end || label $$;
grant usage on schema t to anon, authenticated;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1','owner@x.ca'), ('00000000-0000-0000-0000-0000000000b1','mgr@x.ca'), ('00000000-0000-0000-0000-0000000000c1','out@x.ca');
insert into companies (id, owner_id, slug, name, status) values ('00000000-0000-0000-0000-00000000c0a1', '00000000-0000-0000-0000-0000000000a1', 'ann-co', 'Ann Co', 'published'),
  ('00000000-0000-0000-0000-00000000c0a2', '00000000-0000-0000-0000-0000000000a1', 'ann-draft', 'Ann Draft', 'draft');
insert into business_team (company_id, user_id, role) values ('00000000-0000-0000-0000-00000000c0a1', '00000000-0000-0000-0000-0000000000a1', 'owner')
  on conflict do nothing;
insert into business_team (company_id, user_id, role) values ('00000000-0000-0000-0000-00000000c0a2', '00000000-0000-0000-0000-0000000000a1', 'owner')
  on conflict do nothing;

set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
insert into business_team (company_id, user_id, role, title) values ('00000000-0000-0000-0000-00000000c0a1', '00000000-0000-0000-0000-0000000000b1', 'manager', 'Marketing Manager');
select t.expect('the owner adds a member with a job title', (select title = 'Marketing Manager' from business_team where user_id = '00000000-0000-0000-0000-0000000000b1'));
select business_team_profile('00000000-0000-0000-0000-00000000c0a1', '00000000-0000-0000-0000-0000000000a1', 'Owner and head baker', true);
select t.expect('the owner sets their own title', (select title = 'Owner and head baker' from business_team where user_id = '00000000-0000-0000-0000-0000000000a1' and company_id = '00000000-0000-0000-0000-00000000c0a1'));
select t.expect_denied('a 61-character title is refused', $$select business_team_profile('00000000-0000-0000-0000-00000000c0a1', '00000000-0000-0000-0000-0000000000b1', repeat('x', 61), true)$$);
reset role;

set role anon; set request.jwt.claim.sub = '';
select t.expect('visitors see the team of a published page, owner first', (select array_agg(role) = '{owner,manager}' from business_team_public('00000000-0000-0000-0000-00000000c0a1')));
select t.expect('visitors see nothing for a draft page', (select count(*) = 0 from business_team_public('00000000-0000-0000-0000-00000000c0a2')));
reset role;
-- a member who paused their account is hidden here too, as everywhere else on the Hub
insert into member_settings (member_id, paused_at) values ('00000000-0000-0000-0000-0000000000b1', now())
  on conflict (member_id) do update set paused_at = now();
set role anon; set request.jwt.claim.sub = '';
select t.expect('a member who paused their account is not shown on business pages', (select array_agg(role) = '{owner}' from business_team_public('00000000-0000-0000-0000-00000000c0a1')));
reset role;
update member_settings set paused_at = null where member_id = '00000000-0000-0000-0000-0000000000b1';

set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
select business_team_profile('00000000-0000-0000-0000-00000000c0a1', '00000000-0000-0000-0000-0000000000b1', 'Marketing Manager', false);
select t.expect('a member can hide themselves from the page', (select count(*) = 1 from business_team_public('00000000-0000-0000-0000-00000000c0a1')));
select t.expect_denied('a manager can''t change someone else''s title', $$select business_team_profile('00000000-0000-0000-0000-00000000c0a1', '00000000-0000-0000-0000-0000000000a1', 'Hacked', true)$$);
reset role;

set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';
select t.expect_denied('an outsider can''t change the team', $$select business_team_profile('00000000-0000-0000-0000-00000000c0a1', '00000000-0000-0000-0000-0000000000b1', 'x', true)$$);
reset role;
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select t.expect_denied('the owner''s row still can''t be removed', $$delete from business_team where company_id = '00000000-0000-0000-0000-00000000c0a1' and user_id = '00000000-0000-0000-0000-0000000000a1'$$);
reset role;
