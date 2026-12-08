-- Update 75: feedback round 2 (migration 0100). Run by run-round2.sh after every migration. Prints PASS or FAIL.
\set ON_ERROR_STOP on
\set QUIET on
\pset tuples_only on
\pset format unaligned
create schema t;
create function t.expect_denied(label text, stmt text) returns text language plpgsql as $$
begin execute stmt; return 'FAIL  ' || label || ' (was allowed)'; exception when others then return 'PASS  ' || label; end $$;
create function t.expect(label text, ok boolean) returns text language sql as $$ select case when ok then 'PASS  ' else 'FAIL  ' end || label $$;
grant usage on schema t to anon, authenticated;
alter table profiles alter column avatar_url set default 'https://kjxbjqcmtjopamxyojzs.supabase.co/storage/v1/object/public/media/t/p.jpg', alter column headline set default 'Owner, Test Co';
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1','ann@x.ca'), ('00000000-0000-0000-0000-0000000000b1','ben@x.ca'), ('00000000-0000-0000-0000-0000000000c1','cat@x.ca');
update profiles set plan = 'advisor' where id = '00000000-0000-0000-0000-0000000000c1';
insert into posts (id, author_id, body) select ('00000000-0000-0000-0000-00000000e00' || g)::uuid, '00000000-0000-0000-0000-0000000000a1', 'post ' || g from generate_series(1, 4) g;
insert into weekly_threads (id, kind, week_start, title, sub, rules, opens_at, closes_at) values
 ('00000000-0000-0000-0000-0000000000f1', 'mon', '2020-01-06', 'What are you working on?', '', '{}', now() - interval '1 hour', now() + interval '1 day'),
 ('00000000-0000-0000-0000-0000000000f2', 'wed', '2020-01-06', 'Ask an Advisor', '', '{}', now() - interval '1 hour', now() + interval '1 day'),
 ('00000000-0000-0000-0000-0000000000f3', 'fri', '2020-01-06', 'Wins and promote', '', '{}', now() - interval '1 hour', now() + interval '1 day');

-- 1. pins
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
update posts set profile_pinned = true where id in ('00000000-0000-0000-0000-00000000e001', '00000000-0000-0000-0000-00000000e002', '00000000-0000-0000-0000-00000000e003');
select t.expect('a member can pin 3 posts, numbered in order', (select array_agg(profile_pin_order order by profile_pin_order) = '{1,2,3}' from posts where profile_pinned));
select t.expect_denied('a 4th pin is refused', $$update posts set profile_pinned = true where id = '00000000-0000-0000-0000-00000000e004'$$);
select move_profile_pin('00000000-0000-0000-0000-00000000e003', true);
select t.expect('moving a pin up swaps it with the one above', (select profile_pin_order from posts where id = '00000000-0000-0000-0000-00000000e003') = 2);
update posts set profile_pinned = false where id = '00000000-0000-0000-0000-00000000e001';
update posts set profile_pinned = true, profile_pin_until = now() + interval '2 days' where id = '00000000-0000-0000-0000-00000000e004';
select t.expect('a pin can have an end date', (select profile_pin_until is not null from posts where id = '00000000-0000-0000-0000-00000000e004'));
reset role;
update posts set profile_pin_until = now() - interval '1 minute' where id = '00000000-0000-0000-0000-00000000e004';
set role anon;
select expire_profile_pins('00000000-0000-0000-0000-0000000000a1');
reset role;
select t.expect('a pin past its end date comes off', (select not profile_pinned from posts where id = '00000000-0000-0000-0000-00000000e004'));

-- 2. replies under replies, follow, notifications
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select thread_reply('00000000-0000-0000-0000-0000000000f1', 'Launching our new menu this week');
reset role;
select t.expect('posting in a thread follows it', exists (select 1 from thread_follows where user_id = '00000000-0000-0000-0000-0000000000a1'));
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
select thread_reply('00000000-0000-0000-0000-0000000000f1', 'Good luck with it!', (select id from thread_replies where body like 'Launching%'));
reset role;
select t.expect('any member can reply under a Monday reply', (select count(*) = 1 from thread_replies where parent_id is not null));
select t.expect('the member is told someone replied', (select count(*) = 1 from notifications where user_id = '00000000-0000-0000-0000-0000000000a1' and type = 'thread' and note like 'ben%replied to you%' or (user_id = '00000000-0000-0000-0000-0000000000a1' and type = 'thread')));
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
select thread_reply('00000000-0000-0000-0000-0000000000f1', 'And again!', (select id from thread_replies where body like 'Launching%'));
reset role;
select t.expect('more replies don''t pile up unread notes', (select count(*) = 1 from notifications where user_id = '00000000-0000-0000-0000-0000000000a1' and type = 'thread'));
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
select thread_follow('00000000-0000-0000-0000-0000000000f2', true);
select t.expect('a member can follow a discussion', exists (select 1 from thread_follows where thread_id = '00000000-0000-0000-0000-0000000000f2'));
select thread_follow('00000000-0000-0000-0000-0000000000f2', false);
select t.expect('and unfollow it', not exists (select 1 from thread_follows where thread_id = '00000000-0000-0000-0000-0000000000f2'));

-- 3. Ask an Advisor: one follow-up, Solved
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select thread_reply('00000000-0000-0000-0000-0000000000f2', 'How do I register for HST?');
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
select t.expect_denied('on Wednesday, other members can''t answer', $$select thread_reply('00000000-0000-0000-0000-0000000000f2', 'I think...', (select id from thread_replies where body like 'How do I%'))$$);
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';
select thread_reply('00000000-0000-0000-0000-0000000000f2', 'Register online with CRA once you pass $30,000.', (select id from thread_replies where body like 'How do I%'));
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select thread_reply('00000000-0000-0000-0000-0000000000f2', 'Does that include US sales?', (select id from thread_replies where body like 'How do I%'));
select t.expect_denied('the asker gets one follow-up only', $$select thread_reply('00000000-0000-0000-0000-0000000000f2', 'One more?', (select id from thread_replies where body like 'How do I%'))$$);
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
select t.expect_denied('only the asker can mark Solved', $$select thread_solve((select id from thread_replies where body like 'Register online%'), true)$$);
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select thread_solve((select id from thread_replies where body like 'Register online%'), true);
select t.expect('the asker marks the Advisor''s answer Solved', (select solved_at is not null from thread_replies where body like 'Register online%'));
reset role;
select t.expect('the asker was told an Advisor answered', exists (select 1 from notifications where user_id = '00000000-0000-0000-0000-0000000000a1' and note like 'An SMB Circle Advisor answered%'));

-- 4. Friday structured promotion
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
select t.expect_denied('a promotion link must start with https://', $$select thread_reply('00000000-0000-0000-0000-0000000000f3', 'Ben Legal', null, '{"does":"Contracts","link":"javascript:alert(1)"}')$$);
select t.expect_denied('a promotion can''t run more than 30 days', $$select thread_reply('00000000-0000-0000-0000-0000000000f3', 'Ben Legal', null, jsonb_build_object('does','Contracts','ends',(current_date + 60)::text))$$);
select thread_reply('00000000-0000-0000-0000-0000000000f3', 'Ben Legal: contracts for small businesses', null,
  jsonb_build_object('does', 'Contracts and leases', 'helps', 'Small retailers', 'offer', 'Free 20-minute review', 'where', 'Calgary, AB', 'link', 'https://benlegal.ca', 'ends', (current_date + 7)::text, 'junk', 'x'));
reset role;
select t.expect('the promotion keeps its fields, drops unknown ones', (select promo ->> 'offer' = 'Free 20-minute review' and promo ->> 'link' = 'https://benlegal.ca' and not promo ? 'junk' from thread_replies where body like 'Ben Legal%'));

-- 5. contact visibility: connections only
insert into companies (id, owner_id, slug, name, status, show_email, contact_vis) values ('00000000-0000-0000-0000-00000000c0a1', '00000000-0000-0000-0000-0000000000a1', 'ann-co', 'Ann Co', 'published', true, '{"email":"connections"}');
alter table companies disable trigger user;
update companies set status = 'published' where id = '00000000-0000-0000-0000-00000000c0a1';
alter table companies enable trigger user;
insert into business_private (company_id, email) values ('00000000-0000-0000-0000-00000000c0a1', 'ann@annco.ca') on conflict (company_id) do update set email = excluded.email;
set role anon;
select t.expect('a connections-only email is hidden from visitors', (select email is null from business_contact('00000000-0000-0000-0000-00000000c0a1')));
reset role;
insert into connections (requester_id, addressee_id, status) values ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000a1', 'accepted');
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
select t.expect('and shown to a member connected to the owner', (select email = 'ann@annco.ca' from business_contact('00000000-0000-0000-0000-00000000c0a1')));
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';
select t.expect('but not to a member who isn''t connected', (select email is null from business_contact('00000000-0000-0000-0000-00000000c0a1')));
