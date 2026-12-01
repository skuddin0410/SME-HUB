-- Update 77: Get unstuck (migration 0106). Run by run-unstuck.sh after every migration. Prints PASS or FAIL.
\set ON_ERROR_STOP on
\set QUIET on
\pset tuples_only on
\pset format unaligned
create schema t;
create function t.expect_denied(label text, stmt text) returns text language plpgsql as $$
begin execute stmt; return 'FAIL  ' || label || ' (was allowed)'; exception when others then return 'PASS  ' || label; end $$;
create function t.expect(label text, ok boolean) returns text language sql as $$ select case when ok then 'PASS  ' else 'FAIL  ' end || label $$;
grant usage on schema t to anon, authenticated;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1','ann@x.ca'), ('00000000-0000-0000-0000-0000000000b1','ben@x.ca'), ('00000000-0000-0000-0000-0000000000c1','cat@x.ca');
insert into posts (id, author_id, body, kind) values
 ('00000000-0000-0000-0000-00000000e001', '00000000-0000-0000-0000-0000000000a1', 'How do I price catering?', 'question'),
 ('00000000-0000-0000-0000-00000000e002', '00000000-0000-0000-0000-0000000000a1', 'Just an update', 'update');
insert into comments (id, post_id, author_id, body) values
 ('00000000-0000-0000-0000-00000000c001', '00000000-0000-0000-0000-00000000e001', '00000000-0000-0000-0000-0000000000b1', 'Price per person.'),
 ('00000000-0000-0000-0000-00000000c002', '00000000-0000-0000-0000-00000000e002', '00000000-0000-0000-0000-0000000000b1', 'Nice.');

-- 1. forum: topic and accepted answer
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select question_topic('00000000-0000-0000-0000-00000000e001', 'financing');
select t.expect('the asker sets the topic', (select topic = 'financing' from posts where id = '00000000-0000-0000-0000-00000000e001'));
select t.expect_denied('a topic outside the list is refused', $$select question_topic('00000000-0000-0000-0000-00000000e001', 'crypto')$$);
select t.expect_denied('an update post can''t have a topic', $$select question_topic('00000000-0000-0000-0000-00000000e002', 'tax')$$);
select t.expect_denied('an answer from another post is refused', $$select accept_answer('00000000-0000-0000-0000-00000000e001', '00000000-0000-0000-0000-00000000c002')$$);
select accept_answer('00000000-0000-0000-0000-00000000e001', '00000000-0000-0000-0000-00000000c001');
select t.expect('the asker marks the answer that helped', (select answer_id = '00000000-0000-0000-0000-00000000c001' from posts where id = '00000000-0000-0000-0000-00000000e001'));
select t.expect_denied('the asker can''t point the answer at another post''s comment directly', $$update posts set answer_id = '00000000-0000-0000-0000-00000000c002' where id = '00000000-0000-0000-0000-00000000e001'$$);
reset role;
select t.expect('the person who answered is told', exists (select 1 from notifications where user_id = '00000000-0000-0000-0000-0000000000b1' and note like 'Your answer was marked%'));
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
select t.expect_denied('only the asker chooses the answer', $$select accept_answer('00000000-0000-0000-0000-00000000e001', null)$$);
select t.expect_denied('only the asker changes the topic', $$select question_topic('00000000-0000-0000-0000-00000000e001', 'tax')$$);

-- 2. owner calls: the offer
select t.expect_denied('an offer can''t go live without a meeting link', $$insert into peer_offers (user_id, active, topics) values ('00000000-0000-0000-0000-0000000000b1', true, '{financing}')$$);
select t.expect_denied('a meeting link must be https', $$insert into peer_offers (user_id, active, topics, link) values ('00000000-0000-0000-0000-0000000000b1', true, '{financing}', 'javascript:alert(1)')$$);
select t.expect_denied('nobody can make an offer for someone else', $$insert into peer_offers (user_id, active, topics, link) values ('00000000-0000-0000-0000-0000000000c1', true, '{financing}', 'https://meet.example.com/x')$$);
insert into peer_offers (user_id, active, topics, link, per_week, hours) values ('00000000-0000-0000-0000-0000000000b1', true, '{financing,hr}', 'https://meet.example.com/ben', 5,
  '{"mon":{"am":true,"pm":true},"tue":{"am":true,"pm":true},"wed":{"am":true,"pm":true},"thu":{"am":true,"pm":true},"fri":{"am":true,"pm":true},"sat":{"am":true,"pm":true},"sun":{"am":true,"pm":true}}');
select t.expect_denied('an owner can''t book themself', $$select peer_book('00000000-0000-0000-0000-0000000000b1', ((current_date + 3)::timestamp + interval '9 hours') at time zone 'America/Toronto', 'hi')$$);

-- 3. owner calls: booking
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select t.expect('the directory lists the owner', (select jsonb_array_length(peer_directory('financing')) = 1));
select t.expect('the directory never shows the meeting link', (select peer_directory(null)::text not like '%meet.example.com%'));
select t.expect('the directory filters by topic', (select jsonb_array_length(peer_directory('esg')) = 0));
select t.expect_denied('a time off the grid is refused', $$select peer_book('00000000-0000-0000-0000-0000000000b1', ((current_date + 3)::timestamp + interval '9 hours 5 minutes') at time zone 'America/Toronto', 'pricing')$$);
select t.expect_denied('a time too soon is refused', $$select peer_book('00000000-0000-0000-0000-0000000000b1', now() + interval '1 hour', 'pricing')$$);
select t.expect_denied('a topic is needed', $$select peer_book('00000000-0000-0000-0000-0000000000b1', ((current_date + 3)::timestamp + interval '9 hours') at time zone 'America/Toronto', '  ')$$);
select t.expect('a valid time books', peer_book('00000000-0000-0000-0000-0000000000b1', ((current_date + 3)::timestamp + interval '9 hours') at time zone 'America/Toronto', 'Pricing small catering', '00000000-0000-0000-0000-00000000e001') is not null);
select t.expect('the booker sees the meeting link', (select my_peer_calls() -> 0 ->> 'link' = 'https://meet.example.com/ben'));
select t.expect_denied('one upcoming call per owner', $$select peer_book('00000000-0000-0000-0000-0000000000b1', ((current_date + 4)::timestamp + interval '9 hours') at time zone 'America/Toronto', 'again')$$);
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';
select t.expect_denied('a booked time can''t be taken twice', $$select peer_book('00000000-0000-0000-0000-0000000000b1', ((current_date + 3)::timestamp + interval '9 hours') at time zone 'America/Toronto', 'me too')$$);
select t.expect('nobody else sees the call', (select count(*) = 0 from peer_calls));
reset role;
insert into hub_settings (key, value) values ('unstuck', '{"freeCalls": 0}') on conflict (key) do update set value = excluded.value;
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';
select t.expect_denied('the monthly free-call limit from the CMS applies', $$select peer_book('00000000-0000-0000-0000-0000000000b1', ((current_date + 5)::timestamp + interval '9 hours') at time zone 'America/Toronto', 'pricing')$$);
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
select peer_cancel((select (my_peer_calls() -> 0 ->> 'id')::uuid));
select t.expect('the owner can cancel', (select my_peer_calls() -> 0 ->> 'status' = 'cancelled'));
select t.expect_denied('a member can''t read the team numbers', $$select unstuck_stats()$$);
reset role;
insert into hub_settings (key, value) values ('manager', '{}') on conflict (key) do nothing;
select t.expect('the manager settings row is accepted', exists (select 1 from hub_settings where key = 'manager'));
-- 0107: one link between posts and comments, and a deleted accepted answer is cleared
select t.expect('posts and comments have one link again', not exists (select 1 from pg_constraint where conname = 'posts_answer_id_fkey'));
delete from comments where id = '00000000-0000-0000-0000-00000000c001';
select t.expect('a deleted accepted answer is cleared', (select answer_id is null from posts where id = '00000000-0000-0000-0000-00000000e001'));
