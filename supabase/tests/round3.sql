-- Update 77: feedback round 3 (migration 0113). Run by run-round3.sh after every migration. Prints PASS or FAIL.
\set ON_ERROR_STOP on
\set QUIET on
\pset tuples_only on
\pset format unaligned
create schema t;
create function t.expect_denied(label text, stmt text) returns text language plpgsql as $$
begin execute stmt; return 'FAIL  ' || label || ' (was allowed)'; exception when others then return 'PASS  ' || label; end $$;
create function t.expect(label text, ok boolean) returns text language sql as $$ select case when ok then 'PASS  ' else 'FAIL  ' end || label $$;
grant usage on schema t to anon, authenticated;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1','ann@x.ca'), ('00000000-0000-0000-0000-0000000000b1','ben@x.ca');
insert into team_roles (user_id, role) values ('00000000-0000-0000-0000-0000000000b1', 'admin');

-- 1. Maple: "completed" is counted
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
insert into public.maple_nudges (user_id, kind, nudge_key, act) values
 ('00000000-0000-0000-0000-0000000000a1', 'role', 'role:owner:80', 'shown'),
 ('00000000-0000-0000-0000-0000000000a1', 'role', 'role:owner:80', 'opened'),
 ('00000000-0000-0000-0000-0000000000a1', 'role', 'role:owner:80', 'completed');
select t.expect('a member can log that they completed a suggestion', (select count(*) = 1 from public.maple_nudges where act = 'completed'));
select t.expect_denied('an unknown action is still refused', $$insert into public.maple_nudges (user_id, kind, act) values ('00000000-0000-0000-0000-0000000000a1', 'role', 'hacked')$$);
select t.expect('a member sees no CMS numbers', (select count(*) = 0 from public.maple_nudge_stats(30)));
reset role;
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
select t.expect('the team sees completed next to shown and opened', (select shown = 1 and opened = 1 and completed = 1 and members = 1 from public.maple_nudge_stats(30) where kind = 'role'));
reset role;

-- 3. Help: New-member limits (only when the Help Centre is loaded)
select t.expect('the New-member limits article is added when the Help Centre exists',
  not exists (select 1 from help_topics where id = 'start') or exists (select 1 from help_articles where id = 'new-member-limits'));

-- the daily cap still works (and no longer breaks every insert)
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
reset role;
insert into public.maple_nudges (user_id, kind, act) select '00000000-0000-0000-0000-0000000000a1', 'role', 'shown' from generate_series(1, 297);
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select t.expect_denied('the 301st row in a day is refused', $$insert into public.maple_nudges (user_id, kind, act) values ('00000000-0000-0000-0000-0000000000a1', 'role', 'shown')$$);
select t.expect_denied('a member can''t log rows for someone else', $$insert into public.maple_nudges (user_id, kind, act) values ('00000000-0000-0000-0000-0000000000b1', 'role', 'shown')$$);
reset role;

-- Update 78: the team's verified addresses may use "CanadianSME" in a business name; nobody else can
reset role;
insert into auth.users (id, email, email_confirmed_at) values
 ('00000000-0000-0000-0000-0000000000d1', 'rubeena@canadiansme.ca', now()),
 ('00000000-0000-0000-0000-0000000000d2', 'fake@canadiansme.ca', null),
 ('00000000-0000-0000-0000-0000000000d3', 'someone@gmail.com', now());
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000d1';
insert into companies (id, owner_id, slug, name, status) values ('00000000-0000-0000-0000-00000000c0d1', '00000000-0000-0000-0000-0000000000d1', 'canadiansme-team', 'CanadianSME Media', 'draft');
select t.expect('a verified @canadiansme.ca member can name a business CanadianSME', exists (select 1 from companies where id = '00000000-0000-0000-0000-00000000c0d1'));
reset role;
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000d2';
select t.expect_denied('an unverified @canadiansme.ca address still can''t', $$insert into companies (owner_id, slug, name, status) values ('00000000-0000-0000-0000-0000000000d2', 'csme-2', 'CanadianSME Partners', 'draft')$$);
reset role;
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000d3';
select t.expect_denied('anyone else still can''t', $$insert into companies (owner_id, slug, name, status) values ('00000000-0000-0000-0000-0000000000d3', 'csme-3', 'CanadianSME Deals', 'draft')$$);
reset role;
select t.expect('a verified team account has no Welcome week', welcome_days_left('00000000-0000-0000-0000-0000000000d1') = 0);
select t.expect('a new member elsewhere still has Welcome week', welcome_days_left('00000000-0000-0000-0000-0000000000d3') > 0);
