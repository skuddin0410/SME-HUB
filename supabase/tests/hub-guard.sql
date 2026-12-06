-- No automated posting or bulk copying through the database API (migration 0100). Run by run-hub-guard.sh.
-- Each caller is played the way the Supabase API would set it up: role, JWT claims and request headers.
\set ON_ERROR_STOP on
\set QUIET on
\pset tuples_only on
\pset format unaligned
create schema t;
grant usage on schema t to anon, authenticated;
create function t.err(stmt text) returns text language plpgsql as $$
begin
  execute stmt;
  return 'ok';
exception when others then
  return sqlerrm;
end $$;
create function t.expect(label text, ok boolean) returns text language sql as $$
  select case when ok then 'PASS  ' else 'FAIL  ' end || label $$;
grant execute on all functions in schema t to anon, authenticated;

-- a member who has been here a while (no welcome-week limits), and a published business with contact details
insert into auth.users (id, email, created_at) values ('00000000-0000-0000-0000-0000000000a1', 'ann@x.ca', now() - interval '60 days'),
  ('00000000-0000-0000-0000-0000000000d1', 'dan@x.ca', now() - interval '60 days');
update profiles set created_at = now() - interval '60 days', full_name = 'Ann Member' where id = '00000000-0000-0000-0000-0000000000a1';
update profiles set role = 'admin' where id = '00000000-0000-0000-0000-0000000000d1';
alter table companies disable trigger user;
insert into companies (id, owner_id, slug, name, category, description, city, province, status, show_phone, show_email)
values ('00000000-0000-0000-0000-00000000c0a1', '00000000-0000-0000-0000-0000000000a1', 'ann-bakery', 'Ann Bakery', 'Food & Drink',
        'Small-batch bread and cakes for local cafes.', 'Toronto', 'ON', 'published', true, true);
alter table companies enable trigger user;
insert into business_private (company_id, phone, email) values ('00000000-0000-0000-0000-00000000c0a1', '416-555-0100', 'hello@annbakery.ca')
  on conflict (company_id) do update set phone = excluded.phone, email = excluded.email;
insert into posts (id, author_id, body) values ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000a1', 'An old post');

-- how each caller looks to the database
create function t.as_member(hdrs jsonb) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '{"role":"authenticated","sub":"00000000-0000-0000-0000-0000000000a1"}', false);
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);
  perform set_config('request.headers', hdrs::text, false);
end $$;
create function t.as_visitor(hdrs jsonb) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '{"role":"anon"}', false);
  perform set_config('request.jwt.claim.sub', '', false);
  perform set_config('request.headers', hdrs::text, false);
end $$;
create function t.as_inside() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '', false);
  perform set_config('request.jwt.claim.sub', '', false);
  perform set_config('request.headers', '', false);
end $$;

\set SERVER '{"x-hub-server":"k-test-1"}'
\set APP '{"x-client-info":"supabase-js/2.119.2; framework=react-native","user-agent":"SMEHub/1 CFNetwork"}'
\set OLDAPP '{"x-client-info":"supabase-js-react-native/2.81.0"}'
\set SCRIPT '{"x-client-info":"supabase-js/2.119.2; runtime=node; runtime-version=v22.1.0","user-agent":"n8n"}'
\set POST 'insert into posts (author_id, body) values (''00000000-0000-0000-0000-0000000000a1'', ''Posted by a script'')'

-- 0. before the server key is set, nothing is refused (the site keeps working during setup)
select t.as_member(:'SCRIPT'); set role authenticated;
select t.expect('before setup: a direct post is not refused', t.err(:'POST') = 'ok');
reset role; select t.as_inside();
select t.expect('the team sets the server key (its SHA-256 only)', hub_set_server_key(encode(sha256(convert_to('k-test-1', 'UTF8')), 'hex')) = 'SMB Circle server key set');
delete from hub_direct_writes;

-- 1. mode 'app' (the default): the website server and the SMB Circle app may post; a script may not
select t.as_member(:'SERVER'); set role authenticated;
select t.expect('the SMB Circle website server can post', t.err(:'POST') = 'ok');
select t.expect('the SMB Circle website server can edit a post', t.err($$update posts set body = 'Edited on the site' where id = '00000000-0000-0000-0000-0000000000f1'$$) = 'ok');
reset role; select t.as_member(:'APP'); set role authenticated;
select t.expect('the SMB Circle app can still post (until it posts through the server)', t.err(:'POST') = 'ok');
select t.as_member(:'OLDAPP'); set role authenticated;
select t.expect('an app build with the older Supabase library can post too', t.err(:'POST') = 'ok');
reset role; select t.as_member(:'SCRIPT'); set role authenticated;
select t.expect('a script (n8n, curl, an AI agent) cannot post', t.err(:'POST') like 'safety: Please post on the SMB Circle website or app%');
select t.expect('a script cannot comment', t.err($$insert into comments (post_id, author_id, body) values ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000a1', 'bot comment')$$) like 'safety:%');
select t.expect('a script cannot react', t.err($$insert into reactions (post_id, user_id, kind) values ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000a1', 'like')$$) like 'safety:%');
select t.expect('a script cannot rewrite an old post', t.err($$update posts set body = 'Now spam' where id = '00000000-0000-0000-0000-0000000000f1'$$) like 'safety:%');
select t.expect('a script cannot add a story', t.err($$select story_create('bot story', 'everyone', null, '[{"kind":"text","text":"hi","bg":"blue"}]'::jsonb)$$) not in ('ok') and t.err($$select story_create('bot story', 'everyone', null, '[{"kind":"text","text":"hi","bg":"blue"}]'::jsonb)$$) not like '%does not exist%');
reset role; select t.as_member('{"x-hub-server":"guess"}'); set role authenticated;
select t.expect('a script still can''t with a forged server header', t.err(:'POST') like 'safety:%');
reset role; select t.as_inside();
select t.expect('the app''s direct post is recorded for the team (member, table, app)',
  (select count(*) = 2 and bool_and(member_id = '00000000-0000-0000-0000-0000000000a1' and tbl = 'posts' and client = 'app') from hub_direct_writes));
select t.expect('nothing the website server did is recorded', not exists (select 1 from hub_direct_writes where client = 'server'));
select t.expect('none of the script''s posts, comments or reactions were saved',
  (select count(*) from posts where body = 'Posted by a script') = 4  -- before setup, the server's and the two app builds'
  and not exists (select 1 from comments where body = 'bot comment') and not exists (select 1 from reactions)
  and (select body from posts where id = '00000000-0000-0000-0000-0000000000f1') = 'Edited on the site');

-- 2. cron and the SQL Editor are never affected
select t.expect('scheduled posts and the SQL Editor are not affected', t.err($$insert into posts (author_id, body) values ('00000000-0000-0000-0000-0000000000a1', 'From inside the database')$$) = 'ok');

-- 3. mode 'enforce': only the website server (posts from the tests above cleared, so the hourly limit isn't hit)
delete from posts where body = 'Posted by a script';
select hub_guard_mode('enforce');
select t.as_member(:'APP'); set role authenticated;
select t.expect('enforce: the app''s direct post is refused', t.err(:'POST') like 'safety:%');
reset role; select t.as_member(:'SERVER'); set role authenticated;
select t.expect('enforce: the website server still posts', t.err(:'POST') = 'ok');
reset role; select t.as_inside(); select hub_guard_mode('app');

-- 4. phone, email and street: only through the website's business pages
select t.as_visitor('{}'); set role anon;
select t.expect('a visitor''s script gets no phone or email from business_contact',
  not exists (select 1 from business_contact('00000000-0000-0000-0000-00000000c0a1') where phone is not null or email is not null));
reset role; select t.as_member(:'SCRIPT'); set role authenticated;
select t.expect('a member''s script gets no phone or email either',
  not exists (select 1 from business_contact('00000000-0000-0000-0000-00000000c0a1') where phone is not null or email is not null));
reset role; select t.as_visitor(:'SERVER'); set role anon;
select t.expect('the business page (website server) shows the phone and email',
  (select phone = '416-555-0100' and email = 'hello@annbakery.ca' from business_contact('00000000-0000-0000-0000-00000000c0a1')));

-- 5. searches: at most 50 a page and the first 1,000 for anyone but the server
reset role; select t.as_inside();
insert into auth.users (id, email) select gen_random_uuid(), 'm' || g || '@x.ca' from generate_series(1, 120) g;
select set_config('app.ready', '1', false);
update profiles set status = 'active', ready_count = 5, ready_at = now();
select set_config('app.ready', '', false);
select t.as_visitor('{}'); set role anon;
select t.expect('a visitor''s script asking for 100,000 members gets at most 50', (select count(*) from search_members('', null, null, null, null, 100000, 0)) <= 50);
select t.expect('the search still works for a normal page', (select count(*) from search_members('', null, null, null, null, 24, 0)) between 1 and 24);
select t.expect('a business search asking for 100,000 gets at most 50', (select count(*) <= 50 from search_businesses('', '', '', '', '', false, 'rating', 100000, 0, '')));
reset role; select t.as_visitor(:'SERVER'); set role anon;
select t.expect('the website server (Maple) can ask for more than 50', (select count(*) from search_members('', null, null, null, null, 100, 0)) > 50);

-- 6. the lock itself is out of reach
reset role; select t.as_member(:'SCRIPT'); set role authenticated;
select t.expect('members cannot read the server key', t.err('select key_hash from private.hub_guard') like '%permission denied%');
select t.expect('members cannot change the server key', t.err($$select hub_set_server_key(repeat('a', 64))$$) like '%permission denied%');
select t.expect('members cannot turn the check off', t.err($$select hub_guard_mode('log')$$) like '%permission denied%');
select t.expect('members cannot read the record', (select count(*) from hub_direct_writes) = 0);
reset role; select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d1', false);
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"00000000-0000-0000-0000-0000000000d1"}', false);
set role authenticated;
select t.expect('the Hub team can read the record', (select count(*) from hub_direct_writes) = 2);
reset role;
