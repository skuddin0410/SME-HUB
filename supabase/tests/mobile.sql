-- Update 49 tests: the database side of the mobile app. Each check prints PASS or FAIL.
-- Run with supabase/tests/run-mobile.sh (all migrations, then this file, on a throwaway local Postgres).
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
grant usage on schema t to anon, authenticated, service_role;
grant execute on all functions in schema t to anon, authenticated, service_role;

-- ---------- setup, as the database owner (no row rules, no safety pacing) ----------
-- on Supabase the service role can read every table; the stub leaves that out
grant select on all tables in schema public to service_role;
insert into auth.users (id, email, created_at) values
 ('00000000-0000-0000-0000-0000000000a1', 'member@x.ca', now() - interval '60 days'),
 ('00000000-0000-0000-0000-0000000000b1', 'owner@x.ca',  now() - interval '60 days'),
 ('00000000-0000-0000-0000-0000000000c1', 'other@x.ca',  now() - interval '60 days'),
 ('00000000-0000-0000-0000-0000000000d1', 'staff@x.ca',  now() - interval '60 days');
update profiles set full_name = 'Mia Member', created_at = now() - interval '60 days' where id = '00000000-0000-0000-0000-0000000000a1';
update profiles set full_name = 'Omar Owner', created_at = now() - interval '60 days' where id = '00000000-0000-0000-0000-0000000000b1';
update profiles set full_name = 'Cal Other',  created_at = now() - interval '60 days' where id = '00000000-0000-0000-0000-0000000000c1';
update profiles set role = 'admin' where id = '00000000-0000-0000-0000-0000000000d1';
insert into member_settings (member_id) select id from profiles on conflict do nothing;

insert into companies (id, owner_id, slug, name, status) values
 ('00000000-0000-0000-0000-00000000c0c0', '00000000-0000-0000-0000-0000000000b1', 'maple-bakery', 'Maple Bakery', 'published');
insert into business_team (company_id, user_id, role) values ('00000000-0000-0000-0000-00000000c0c0', '00000000-0000-0000-0000-0000000000b1', 'owner') on conflict do nothing;

insert into courses (id, slug, title, status, order_rule) values ('00000000-0000-0000-0000-0000000c0e5e', 'cash-flow-basics', 'Cash flow basics', 'published', 'any');
insert into courses (id, slug, title, status) values ('00000000-0000-0000-0000-0000000c0e5f', 'not-enrolled', 'Other course', 'published');
insert into course_sections (id, course_id, title) values ('00000000-0000-0000-0000-00000005ec01', '00000000-0000-0000-0000-0000000c0e5e', 'Start'),
                                                          ('00000000-0000-0000-0000-00000005ec02', '00000000-0000-0000-0000-0000000c0e5f', 'Start');
insert into lessons (id, course_id, section_id, title, type, position) values
 ('00000000-0000-0000-0000-0000000001e1', '00000000-0000-0000-0000-0000000c0e5e', '00000000-0000-0000-0000-00000005ec01', 'One', 'video', 1),
 ('00000000-0000-0000-0000-0000000001e2', '00000000-0000-0000-0000-0000000c0e5e', '00000000-0000-0000-0000-00000005ec01', 'Two', 'text', 2),
 ('00000000-0000-0000-0000-0000000001e3', '00000000-0000-0000-0000-0000000c0e5e', '00000000-0000-0000-0000-00000005ec01', 'Three', 'video', 3),
 ('00000000-0000-0000-0000-0000000001f1', '00000000-0000-0000-0000-0000000c0e5f', '00000000-0000-0000-0000-00000005ec02', 'Locked', 'video', 1);
insert into enrolments (member_id, course_id, enrolled_at) values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000c0e5e', now() - interval '10 days');

-- ===== the show-floor journey, as the member =====
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select t.expect('member finds the business by name', exists (select 1 from companies where name ilike '%maple%' and status = 'published'));
insert into business_follows (company_id, user_id) values ('00000000-0000-0000-0000-00000000c0c0', auth.uid());
select t.expect('member follows the business', exists (select 1 from business_follows where user_id = auth.uid()));
select t.expect_denied('member cannot follow for someone else',
  $$insert into business_follows (company_id, user_id) values ('00000000-0000-0000-0000-00000000c0c0', '00000000-0000-0000-0000-0000000000c1')$$);
insert into business_inquiries (id, company_id, sender_id, kind) values ('00000000-0000-0000-0000-0000000e0001', '00000000-0000-0000-0000-00000000c0c0', auth.uid(), 'message');
insert into business_inquiry_messages (inquiry_id, author_id, body) values ('00000000-0000-0000-0000-0000000e0001', auth.uid(), 'Hi, I am at your booth. Do you cater 40 people?');
select t.expect('member sees their own inquiry', exists (select 1 from business_inquiries where id = '00000000-0000-0000-0000-0000000e0001'));

-- ===== the owner, on the website =====
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
select t.expect('owner receives the inquiry in the business inbox', exists (
  select 1 from business_inquiry_messages m join business_inquiries q on q.id = m.inquiry_id
  where q.company_id = '00000000-0000-0000-0000-00000000c0c0' and m.body like 'Hi, I am at your booth%'));
select t.expect('owner sees the new follower count', business_follower_count('00000000-0000-0000-0000-00000000c0c0') = 1);

-- ===== a stranger =====
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';
select t.expect('a stranger cannot read the inquiry', not exists (select 1 from business_inquiry_messages where inquiry_id = '00000000-0000-0000-0000-0000000e0001'));

-- ===== push: devices, choices, queue =====
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select register_push_device('ExponentPushToken[member-phone-0001]', 'ios', 'fr', '1.0.0');
select t.expect('member registers a phone', (select locale = 'fr' from push_devices where token = 'ExponentPushToken[member-phone-0001]'));
select t.expect_denied('a bad token is refused', $$select register_push_device('not-a-token', 'ios')$$);
select t.expect_denied('member cannot read the push queue', $$select * from push_queue$$);
select t.expect_denied('member cannot claim pushes', $$select * from push_claim(10)$$);
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';
select t.expect('another member cannot see that phone', not exists (select 1 from push_devices where token = 'ExponentPushToken[member-phone-0001]'));

-- push is off by default: a message makes no push
reset role; set request.jwt.claim.sub = '';
insert into messages (sender_id, recipient_id, body) values ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a1', 'secret pricing details');
select t.expect('no push until the member turns messages on', not exists (select 1 from push_queue));
update member_settings set push_messages = true where member_id = '00000000-0000-0000-0000-0000000000a1';
insert into messages (sender_id, recipient_id, body) values ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a1', 'secret pricing details');
select t.expect('a message pushes with the sender and a path', exists (select 1 from push_queue where title = 'Cal Other' and path = '/messages?with=00000000-0000-0000-0000-0000000000c1'));
select t.expect('the message text never goes in a push', not exists (select 1 from push_queue where body like '%secret%' or title like '%secret%'));
insert into business_inquiry_messages (inquiry_id, author_id, as_business, body) values ('00000000-0000-0000-0000-0000000e0001', '00000000-0000-0000-0000-0000000000b1', true, 'Yes we do!');
select t.expect('the business reply pushes to the member', exists (select 1 from push_queue where title = 'Maple Bakery' and path like '/businesses/messages?i=%'));
set role service_role;
select t.expect('the push sender claims the batch with tokens', (select count(*) from push_claim(50) where 'ExponentPushToken[member-phone-0001]' = any(tokens)) = 2);
reset role; create temp table ids as select id from push_queue; grant select on ids to service_role; set role service_role;
select push_done(array(select id from ids), array['ExponentPushToken[member-phone-0001]']);
reset role;
select t.expect('sent pushes are marked and dead phones removed', not exists (select 1 from push_queue where sent_at is null) and not exists (select 1 from push_devices));

-- ===== offline learning =====
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
-- on the website: lesson three finished
select mark_lesson_done('00000000-0000-0000-0000-0000000001e3') \g /dev/null
-- on the train, before that sync reached the phone: lesson two finished offline an hour ago, lesson one half watched
select * from sync_lesson_progress(jsonb_build_array(
  jsonb_build_object('lesson_id', '00000000-0000-0000-0000-0000000001e2', 'done_at', now() - interval '1 hour', 'updated_at', now() - interval '1 hour', 'opened', true),
  jsonb_build_object('lesson_id', '00000000-0000-0000-0000-0000000001e1', 'video_pos', 312.5, 'updated_at', now() - interval '50 minutes'),
  jsonb_build_object('lesson_id', '00000000-0000-0000-0000-0000000001e3', 'video_pos', 40, 'updated_at', now() - interval '2 hours'),
  jsonb_build_object('lesson_id', '00000000-0000-0000-0000-0000000001f1', 'done_at', now())
)) \g /dev/null
select t.expect('lesson three, finished on the web, stays complete', (select done_at is not null from lesson_progress where lesson_id = '00000000-0000-0000-0000-0000000001e3' and member_id = auth.uid()));
select t.expect('lesson two, finished offline, is complete', (select done_at is not null and done_at < now() - interval '50 minutes' from lesson_progress where lesson_id = '00000000-0000-0000-0000-0000000001e2' and member_id = auth.uid()));
select t.expect('the video position from the phone is kept', (select video_pos = 312.5 from lesson_progress where lesson_id = '00000000-0000-0000-0000-0000000001e1' and member_id = auth.uid()));
select t.expect('a lesson in a course the member is not in is skipped', not exists (select 1 from lesson_progress where lesson_id = '00000000-0000-0000-0000-0000000001f1'));
select t.expect('continue learning points at the lesson opened offline', (select last_lesson_id = '00000000-0000-0000-0000-0000000001e2' from enrolments where member_id = auth.uid()));
-- an older position arriving late does not overwrite a newer one
select * from sync_lesson_progress(jsonb_build_array(jsonb_build_object('lesson_id', '00000000-0000-0000-0000-0000000001e1', 'video_pos', 10, 'updated_at', now() - interval '3 hours'))) \g /dev/null
select t.expect('an older position does not replace a newer one', (select video_pos = 312.5 from lesson_progress where lesson_id = '00000000-0000-0000-0000-0000000001e1' and member_id = auth.uid()));
-- syncing the same thing twice changes nothing
select * from sync_lesson_progress(jsonb_build_array(jsonb_build_object('lesson_id', '00000000-0000-0000-0000-0000000001e2', 'done_at', now(), 'updated_at', now()))) \g /dev/null
select t.expect('a second sync keeps the earliest completion time', (select done_at < now() - interval '50 minutes' from lesson_progress where lesson_id = '00000000-0000-0000-0000-0000000001e2' and member_id = auth.uid()));
select t.expect('a future time from a phone is not trusted', (select max(updated_at) <= now() from lesson_progress where member_id = auth.uid()));
-- finishing the last one offline completes the course
select * from sync_lesson_progress(jsonb_build_array(jsonb_build_object('lesson_id', '00000000-0000-0000-0000-0000000001e1', 'done_at', now() - interval '5 minutes', 'updated_at', now() - interval '5 minutes'))) \g /dev/null
select t.expect('the course is complete once every lesson is done', (select completed_at is not null from enrolments where member_id = auth.uid() and course_id = '00000000-0000-0000-0000-0000000c0e5e'));
set request.jwt.claim.sub = '';
select t.expect_denied('a signed-out phone cannot sync', $$select * from sync_lesson_progress('[]'::jsonb)$$);

-- ===== the team's mobile settings =====
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select t.expect_denied('a member cannot change the mobile settings', $$insert into hub_settings (key, value) values ('mobile', '{}')$$);
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000d1';
insert into hub_settings (key, value, updated_by) values ('mobile', '{"more": [{"label": "Magazine", "url": "https://canadiansme.ca"}]}', auth.uid());
insert into hub_settings (key, value, updated_by) values ('help', '{}', auth.uid()) on conflict (key) do nothing;
select t.expect('the existing settings pages still save', exists (select 1 from hub_settings where key = 'help'));
set role anon; set request.jwt.claim.sub = '';
select t.expect('the app can read the mobile settings before sign-in', exists (select 1 from hub_settings where key = 'mobile'));
reset role;

-- ===== store purchases =====
insert into store_products (id, kind, plan, billing_interval, apple_id, google_id, active) values ('plus_month', 'plan', 'plus', 'month', 'ca.smehub.plus.month', 'plus_month', true);
insert into store_products (id, kind, course_id, apple_id, google_id, active) values ('course_cash_flow', 'course', '00000000-0000-0000-0000-0000000c0e5f', 'ca.smehub.course.cashflow', 'course_cash_flow', true);
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select t.expect('members see the store products', (select count(*) from store_products) = 2);
select t.expect_denied('a member cannot grant themselves a purchase',
  $$select apply_store_purchase(auth.uid(), 'apple', 'plus_month', 't1', 'o1', 'sandbox', 'active', now(), now() + interval '1 month')$$);
select t.expect_denied('a member cannot write purchases directly',
  $$insert into store_purchases (member_id, store, product_id, transaction_id, original_id, environment, status, purchased_at) values (auth.uid(), 'apple', 'plus_month', 'x', 'x', 'sandbox', 'active', now())$$);
-- the store functions run with the service key: no signed-in member
reset role; set request.jwt.claim.sub = ''; set role service_role;
select apply_store_purchase('00000000-0000-0000-0000-0000000000a1', 'apple', 'plus_month', 'tx-1', 'orig-1', 'sandbox', 'active', now(), now() + interval '1 month') \g /dev/null
select t.expect('a verified Apple purchase gives the Plus plan on the same account', (select plan = 'plus' from profiles where id = '00000000-0000-0000-0000-0000000000a1'));
select t.expect('a restore on another account is refused', apply_store_purchase('00000000-0000-0000-0000-0000000000c1', 'apple', 'plus_month', 'tx-1b', 'orig-1', 'sandbox', 'active', now(), now() + interval '1 month') = 'belongs to another account');
select t.expect('the other account did not get the plan', (select coalesce(plan, 'free') <> 'plus' from profiles where id = '00000000-0000-0000-0000-0000000000c1'));
select apply_store_purchase('00000000-0000-0000-0000-0000000000a1', 'apple', 'plus_month', 'tx-2', 'orig-1', 'sandbox', 'active', now(), now() + interval '2 months') \g /dev/null
select t.expect('a renewal keeps the plan and moves the end date', (select plan = 'plus' from profiles where id = '00000000-0000-0000-0000-0000000000a1')
  and (select current_period_end > now() + interval '50 days' from subscriptions where user_id = '00000000-0000-0000-0000-0000000000a1'));
select apply_store_purchase('00000000-0000-0000-0000-0000000000a1', 'apple', 'plus_month', 'tx-2', 'orig-1', 'sandbox', 'refunded', now(), now()) \g /dev/null
select t.expect('a refund ends the plan', (select plan = 'free' from profiles where id = '00000000-0000-0000-0000-0000000000a1'));
select apply_store_purchase('00000000-0000-0000-0000-0000000000a1', 'google', 'course_cash_flow', 'GPA.1', 'GPA.1', 'sandbox', 'active', now(), null, 4999) \g /dev/null
select t.expect('a Google course purchase enrols the member', exists (select 1 from enrolments where member_id = '00000000-0000-0000-0000-0000000000a1' and course_id = '00000000-0000-0000-0000-0000000c0e5f'));
select apply_store_purchase('00000000-0000-0000-0000-0000000000a1', 'google', 'course_cash_flow', 'GPA.1', 'GPA.1', 'sandbox', 'refunded', now(), null) \g /dev/null
select t.expect('a refunded course is removed', not exists (select 1 from enrolments where member_id = '00000000-0000-0000-0000-0000000000a1' and course_id = '00000000-0000-0000-0000-0000000c0e5f'));
reset role;
