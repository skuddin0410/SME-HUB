-- Update 83: product feedback round 4 (migration 0118). Run by run-round4.sh. Prints PASS or FAIL.
\set ON_ERROR_STOP on
\set QUIET on
\pset tuples_only on
\pset format unaligned
create schema t;
create function t.expect_denied(label text, stmt text) returns text language plpgsql as $$
begin execute stmt; return 'FAIL  ' || label || ' (was allowed)'; exception when others then return 'PASS  ' || label; end $$;
create function t.expect(label text, ok boolean) returns text language sql as $$ select case when ok then 'PASS  ' else 'FAIL  ' end || label $$;
grant usage on schema t to anon, authenticated;
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000004a1','asker@x.ca'), ('00000000-0000-0000-0000-0000000004b1','helper@x.ca'),
  ('00000000-0000-0000-0000-0000000004c1','c@x.ca'), ('00000000-0000-0000-0000-0000000004c2','d@x.ca'), ('00000000-0000-0000-0000-0000000004c3','e@x.ca'),
  ('00000000-0000-0000-0000-0000000004c4','f@x.ca'), ('00000000-0000-0000-0000-0000000004c5','g@x.ca'), ('00000000-0000-0000-0000-0000000004c6','h@x.ca');
update profiles set full_name = 'Helper', headline = 'Bookkeeper for bakeries', profile_type = 'advisor' where id = '00000000-0000-0000-0000-0000000004b1';
insert into profile_details (user_id, helps_with) values ('00000000-0000-0000-0000-0000000004b1', '{Bookkeeping}')
  on conflict (user_id) do update set helps_with = '{Bookkeeping}';

-- 1. matchmaking: one search across what members made visible, each field reported
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000004a1';
select t.expect('Maple finds a member by what they help with and says which field matched',
  (select hit_helps and hit_headline from maple_match_pool(array['bookkeep'], 10) where id = '00000000-0000-0000-0000-0000000004b1'));
select t.expect('Maple never suggests the member who is asking', (select count(*) = 0 from maple_match_pool(array['bookkeep'], 10) where id = '00000000-0000-0000-0000-0000000004a1'));
insert into maple_match_feedback (user_id, person_id, query, good) values ('00000000-0000-0000-0000-0000000004a1', '00000000-0000-0000-0000-0000000004b1', 'bookkeeper', false);
select t.expect_denied('match feedback cannot be filed for someone else', $$insert into maple_match_feedback (user_id, person_id, query, good) values ('00000000-0000-0000-0000-0000000004b1', '00000000-0000-0000-0000-0000000004a1', 'x', true)$$);

-- 3. Get human help: at most 5 new people a day
select t.expect('the first five new people are allowed', (select bool_and(help_contact_take(x)) from unnest(array['00000000-0000-0000-0000-0000000004b1','00000000-0000-0000-0000-0000000004c1','00000000-0000-0000-0000-0000000004c2','00000000-0000-0000-0000-0000000004c3','00000000-0000-0000-0000-0000000004c4']::uuid[]) x));
select t.expect('the sixth new person that day is not', not help_contact_take('00000000-0000-0000-0000-0000000004c5'));
select t.expect('writing again to someone already contacted still works', help_contact_take('00000000-0000-0000-0000-0000000004b1'));
reset role;

-- 2. Ask the community: a structured request on the member's own post
insert into posts (id, author_id, body) values ('00000000-0000-0000-0000-00000000d4a1', '00000000-0000-0000-0000-0000000004a1', 'Looking for a bookkeeper'),
  ('00000000-0000-0000-0000-00000000d4b1', '00000000-0000-0000-0000-0000000004b1', 'Someone else''s post');
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000004a1';
insert into help_requests (id, user_id, post_id, question, topic, place, timing) values
  ('00000000-0000-0000-0000-00000000e4a1', '00000000-0000-0000-0000-0000000004a1', '00000000-0000-0000-0000-00000000d4a1', 'Who can help with bookkeeping?', 'tax', 'Toronto', 'week');
select t.expect_denied('a help request cannot be attached to someone else''s post', $$insert into help_requests (user_id, post_id) values ('00000000-0000-0000-0000-0000000004a1', '00000000-0000-0000-0000-00000000d4b1')$$);
select t.expect_denied('a request cannot have an unknown status', $$update help_requests set status = 'closed' where id = '00000000-0000-0000-0000-00000000e4a1'$$);
update help_requests set status = 'discussion' where id = '00000000-0000-0000-0000-00000000e4a1';
select t.expect('the asker moves the request to In discussion', (select status = 'discussion' from help_requests where id = '00000000-0000-0000-0000-00000000e4a1'));
select t.expect('matched members get one note each, at most five', help_request_notify('00000000-0000-0000-0000-00000000e4a1', array['00000000-0000-0000-0000-0000000004b1','00000000-0000-0000-0000-0000000004b1']::uuid[]) = 1);
reset role;
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000004b1';
update help_requests set status = 'resolved' where id = '00000000-0000-0000-0000-00000000e4a1';
select t.expect('another member cannot change the status', (select status = 'discussion' from help_requests where id = '00000000-0000-0000-0000-00000000e4a1'));
select t.expect_denied('another member cannot send the notes', $$select help_request_notify('00000000-0000-0000-0000-00000000e4a1', array['00000000-0000-0000-0000-0000000004c1']::uuid[])$$);
reset role;

-- 4. Grant Finder: the new stages, Not relevant and alerts
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000004a1';
insert into grant_saves (user_id, program_id, stage) select '00000000-0000-0000-0000-0000000004a1', id, 'Decision pending' from grant_programs order by id limit 1;
select t.expect('a saved program can be Decision pending', (select count(*) = 1 from grant_saves where user_id = '00000000-0000-0000-0000-0000000004a1' and stage = 'Decision pending'));
select t.expect_denied('Approved is no longer a stage (it became Completed)', $$update grant_saves set stage = 'Approved' where user_id = '00000000-0000-0000-0000-0000000004a1'$$);
insert into grant_hidden (user_id, program_id) select '00000000-0000-0000-0000-0000000004a1', id from grant_programs order by id limit 1;
insert into grant_alerts (user_id, new_matches, closing_soon) values ('00000000-0000-0000-0000-0000000004a1', true, false);
reset role;
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000004b1';
select t.expect('members only see their own Not relevant list and alerts', (select count(*) = 0 from grant_hidden) and (select count(*) = 0 from grant_alerts));
reset role;

-- 6. the cover fade
insert into companies (id, owner_id, slug, name, status) values ('00000000-0000-0000-0000-00000000c4a1', '00000000-0000-0000-0000-0000000004a1', 'round4-co', 'Round 4 Co', 'published');
select t.expect('a page starts with a medium fade', (select cover_fade = 'medium' from companies where id = '00000000-0000-0000-0000-00000000c4a1'));
select t.expect_denied('only light, medium or strong', $$update companies set cover_fade = 'extreme' where id = '00000000-0000-0000-0000-00000000c4a1'$$);

-- 10. one featured photo per page
insert into business_photos (company_id, url, featured) values
  ('00000000-0000-0000-0000-00000000c4a1', 'https://picsum.photos/seed/r4a/800/600', true),
  ('00000000-0000-0000-0000-00000000c4a1', 'https://picsum.photos/seed/r4b/800/600', false);
select t.expect_denied('a page cannot have two featured photos', $$update business_photos set featured = true where company_id = '00000000-0000-0000-0000-00000000c4a1'$$);

-- 9. Ask an Advisor topics: only the asker files the topic
select t.expect_denied('only the member who asked can set a question''s topic', $$select set_reply_topic(gen_random_uuid(), 'tax')$$);
