-- Dec 5 (SK): Workflows (migration 0124). Run by run-workflows.sh.
-- The exhibitor journey end to end, plus delays, replays, retries, schedules, moderation, courses and permissions.
\set ON_ERROR_STOP on
\set QUIET on
\pset tuples_only on
\pset format unaligned
create schema t;
create function t.expect(label text, ok boolean) returns text language sql as $$ select case when ok then 'PASS  ' else 'FAIL  ' end || label $$;
create function t.expect_err(label text, stmt text) returns text language plpgsql as $$
begin execute stmt; return 'FAIL  ' || label || ' (no error)'; exception when others then return 'PASS  ' || label; end $$;
grant usage on schema t to anon, authenticated;
-- fast-forward a run as if its wait were over
create function t.wake() returns void language sql as $$ update wf_runs set wake_at = now() - interval '1 second' where status = 'waiting'; select wf_tick(); $$;

-- people: Sam (team), the SMB Circle Team sender, Ella and Finn (exhibitor contacts), Gus (Ella's teammate), Lou (learner), Ina (inactive)
insert into auth.users (id, email, raw_user_meta_data, last_sign_in_at) values
  ('00000000-0000-0000-0000-00000000000a','sam@canadiansme.ca', '{"full_name":"Sam Staff"}', now()),
  ('00000000-0000-0000-0000-00000000000b','team@canadiansme.ca','{"full_name":"SMB Circle Team"}', now()),
  ('00000000-0000-0000-0000-0000000000e1','ella@x.ca',  '{"full_name":"Ella Evans"}', now()),
  ('00000000-0000-0000-0000-0000000000f1','finn@x.ca',  '{"full_name":"Finn Fox"}', now()),
  ('00000000-0000-0000-0000-0000000000a5','gus@x.ca',   '{"full_name":"Gus Green"}', now()),
  ('00000000-0000-0000-0000-0000000000c1','lou@x.ca',   '{"full_name":"Lou Lee"}', now()),
  ('00000000-0000-0000-0000-0000000000d1','ina@x.ca',   '{"full_name":"Ina Ito"}', now() - interval '40 days'),
  ('00000000-0000-0000-0000-0000000000d2','ray@x.ca',   '{"full_name":"Ray Roy"}', now() - interval '40 days'),
  ('00000000-0000-0000-0000-0000000000d3','ann@x.ca',   '{"full_name":"Ann Ames"}', now()),
  ('00000000-0000-0000-0000-0000000000d4','bob@x.ca',   '{"full_name":"Bob Brown"}', now());
update profiles set created_at = now() - interval '60 days' where id in ('00000000-0000-0000-0000-0000000000d1','00000000-0000-0000-0000-0000000000d2');
insert into team_roles (user_id, role) values ('00000000-0000-0000-0000-00000000000a', 'admin');
update member_settings set digest = 'off' where member_id = '00000000-0000-0000-0000-0000000000d2';   -- Ray turned off community updates

insert into companies (id, owner_id, slug, name) values
  ('00000000-0000-0000-0000-0000000c0e01', '00000000-0000-0000-0000-0000000000e1', 'ella-bakes', 'Ella Bakes'),
  ('00000000-0000-0000-0000-0000000c0f01', '00000000-0000-0000-0000-0000000000f1', 'fox-print', 'Fox Print');
insert into business_team (company_id, user_id, role) values ('00000000-0000-0000-0000-0000000c0e01', '00000000-0000-0000-0000-0000000000a5', 'manager') on conflict do nothing;
insert into groups (id, slug, name, is_private, created_by) values ('00000000-0000-0000-0000-00000000a001', 'sbs-2027-exhibitors', 'SBS 2027 Exhibitors', true, '00000000-0000-0000-0000-00000000000a');
insert into hub_events (id, slug, title, starts_at, ends_at, exhibitor_group_id, type) values
  ('00000000-0000-0000-0000-00000000e501', 'sbs-2027', 'Small Business Show 2027', now() + interval '60 days', now() + interval '60 days 8 hours', '00000000-0000-0000-0000-00000000a001', 'Conference'),
  ('00000000-0000-0000-0000-00000000e502', 'cash-flow-workshop', 'Cash flow workshop', now() + interval '5 days', now() + interval '5 days 1 hour', null, 'Workshop');

-- ---------------------------------------------------------------- the team sets things up
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
update wf_settings set sender_id = '00000000-0000-0000-0000-00000000000b';
select t.expect('six starter templates are there, all drafts', (select count(*) = 6 from workflows where template_key in ('exhibitor_onboarding','event_countdown','member_reengagement','course_milestone','membership_renewal','moderation_followup') and status = 'draft'));
select wf_set_status((select id from workflows where template_key = 'exhibitor_onboarding'), 'active');
select t.expect('the exhibitor template is active', (select status = 'active' from workflows where template_key = 'exhibitor_onboarding'));

-- test mode: what would happen for Finn, changing nothing
select t.expect('a test run describes each step without sending anything',
  (select jsonb_array_length(x) = 5 and x->0->>'reason' like 'Would add them to “SBS 2027 Exhibitors”' and x->1->>'reason' like 'Would send a message: Hi Finn,%'
     from wf_test((select id from workflows where template_key = 'exhibitor_onboarding'), '00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000c0f01', '00000000-0000-0000-0000-00000000e501') x)
  and (select count(*) = 0 from messages) and (select count(*) = 0 from group_members where group_id = '00000000-0000-0000-0000-00000000a001' and user_id <> '00000000-0000-0000-0000-00000000000a'));

-- ---------------------------------------------------------------- two exhibitors are confirmed
select wf_confirm_exhibitor('00000000-0000-0000-0000-00000000e501', '00000000-0000-0000-0000-0000000c0e01');
select wf_confirm_exhibitor('00000000-0000-0000-0000-00000000e501', '00000000-0000-0000-0000-0000000c0f01');
reset role;
select t.expect('both contacts get the exhibitor group', (select count(*) = 2 from group_members where group_id = '00000000-0000-0000-0000-00000000a001' and user_id in ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000f1')));
select t.expect('each contact gets exactly one welcome, from the team account',
  (select count(*) = 1 from messages where recipient_id = '00000000-0000-0000-0000-0000000000e1' and sender_id = '00000000-0000-0000-0000-00000000000b')
  and (select count(*) = 1 from messages where recipient_id = '00000000-0000-0000-0000-0000000000f1'));
select t.expect('the welcome is personal (name, show, business)', (select body like 'Hi Ella, welcome aboard as an exhibitor at Small Business Show 2027!%Ella Bakes%' from messages where recipient_id = '00000000-0000-0000-0000-0000000000e1'));
select t.expect('Ella’s teammate Gus gets no copy', (select count(*) = 0 from messages where recipient_id = '00000000-0000-0000-0000-0000000000a5'));
select t.expect('both runs are waiting 3 days', (select count(*) = 2 from wf_runs where status = 'waiting' and wake_at > now() + interval '2 days 23 hours'));

-- ---------------------------------------------------------------- the delay: Ella finishes her page, Finn doesn't
update companies set logo_url = 'https://kjxbjqcmtjopamxyojzs.supabase.co/storage/v1/object/public/media/ella/logo.png', about = 'Small-batch sourdough and pastries, baked fresh every morning in Hamilton.', website = 'https://ellabakes.ca', city = 'Hamilton' where id = '00000000-0000-0000-0000-0000000c0e01';
select t.wake();
select t.expect('only Finn gets the reminder', (select count(*) = 2 from messages where recipient_id = '00000000-0000-0000-0000-0000000000f1') and (select count(*) = 1 from messages where recipient_id = '00000000-0000-0000-0000-0000000000e1'));
select t.expect('the reminder names what is missing', (select body like '%Fox Print is still missing logo, short description, website, phone or email, city%' from messages where recipient_id = '00000000-0000-0000-0000-0000000000f1' order by created_at desc limit 1));
select t.expect('Ella’s history says why she was skipped', (select reason = 'Ella Bakes’s profile is complete' from wf_step_log l join wf_runs r on r.id = l.run_id where r.member_id = '00000000-0000-0000-0000-0000000000e1' and l.status = 'stopped'));
select t.expect('both runs have finished', (select count(*) = 2 from wf_runs where status in ('done', 'stopped')));

-- ---------------------------------------------------------------- replaying the confirmation sends nothing new
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select t.expect('a replay is recorded as already handled', (select wf_replay_exhibitor('00000000-0000-0000-0000-00000000e501', '00000000-0000-0000-0000-0000000c0e01') like '%already handled%'));
select wf_replay_exhibitor('00000000-0000-0000-0000-00000000e501', '00000000-0000-0000-0000-0000000c0f01');
reset role;
select t.expect('neither exhibitor gets a second welcome', (select count(*) = 1 from messages where recipient_id = '00000000-0000-0000-0000-0000000000e1') and (select count(*) = 2 from messages where recipient_id = '00000000-0000-0000-0000-0000000000f1'));
select t.expect('a tick run twice changes nothing', (select wf_tick() = 0) and (select count(*) = 3 from messages where sender_id = '00000000-0000-0000-0000-00000000000b'));

-- ---------------------------------------------------------------- a failed step is retried without repeating the ones before
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select wf_save(null, '{"name":"Tag then message","mode":"event","trigger":"tag_added","trigger_cfg":{"tag":"vip"},"steps":[{"k":"tag_add","tag":"welcomed"},{"k":"message","text":"Hi {{first_name|there}}, welcome to the VIP circle."}]}');
select wf_set_status((select id from workflows where name = 'Tag then message'), 'active');
update wf_settings set sender_id = null;   -- the sender is missing: the message step fails
insert into member_tags (member_id, tag) values ('00000000-0000-0000-0000-0000000000c1', 'vip');
reset role;
select t.expect('the run fails at the message step, with the reason', (select status = 'failed' and step_index = 1 and note = 'No sender account is set in Workflow settings' from wf_runs where run_key like 'tag_added:vip:%'));
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
update wf_settings set sender_id = '00000000-0000-0000-0000-00000000000b';
select wf_retry((select id from wf_runs where run_key like 'tag_added:vip:%'));
reset role;
select t.expect('the retry finishes the run', (select status = 'done' from wf_runs where run_key like 'tag_added:vip:%'));
select t.expect('the tag step ran once, the message once', (select count(*) = 1 from wf_step_log l join wf_runs r on r.id = l.run_id where r.run_key like 'tag_added:vip:%' and l.label = 'Add tag “welcomed”')
  and (select count(*) = 1 from messages where recipient_id = '00000000-0000-0000-0000-0000000000c1'));

-- ---------------------------------------------------------------- event countdown: follows the event, skips cancellations
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select wf_set_status((select id from workflows where template_key = 'event_countdown'), 'active');
reset role;
insert into event_rsvps (event_id, user_id) values ('00000000-0000-0000-0000-00000000e502', '00000000-0000-0000-0000-0000000000d3'), ('00000000-0000-0000-0000-00000000e502', '00000000-0000-0000-0000-0000000000d4');
select t.expect('the reminder waits for 24 hours before the start', (select count(*) = 2 from wf_runs r join workflows w on w.id = r.workflow_id where w.template_key = 'event_countdown' and r.wake_at between now() + interval '3 days 23 hours' and now() + interval '4 days 1 hour'));
update hub_events set starts_at = starts_at + interval '2 days', ends_at = ends_at + interval '2 days' where id = '00000000-0000-0000-0000-00000000e502';
select wf_tick();
select t.expect('moving the event moves the pending reminder', (select count(*) = 2 from wf_runs r join workflows w on w.id = r.workflow_id where w.template_key = 'event_countdown' and r.status = 'waiting' and r.wake_at between now() + interval '5 days 23 hours' and now() + interval '6 days 1 hour'));
delete from event_rsvps where user_id = '00000000-0000-0000-0000-0000000000d4';
-- the event is tomorrow now
update hub_events set starts_at = now() + interval '1 hour', ends_at = now() + interval '2 hours' where id = '00000000-0000-0000-0000-00000000e502';
select wf_tick();
select t.expect('the registered member gets the reminder', (select count(*) = 1 from notifications where user_id = '00000000-0000-0000-0000-0000000000d3' and type = 'workflow' and note like 'Reminder: Cash flow workshop%'));
select t.expect('a cancelled registration is skipped, with the reason', (select count(*) = 0 from notifications where user_id = '00000000-0000-0000-0000-0000000000d4' and type = 'workflow')
  and exists (select 1 from wf_step_log l join wf_runs r on r.id = l.run_id where r.member_id = '00000000-0000-0000-0000-0000000000d4' and l.reason = 'Registration was cancelled'));
-- afterwards: no attendance, no replay -> nothing; then a replay appears for a second absentee scenario
update hub_events set starts_at = now() - interval '5 hours', ends_at = now() - interval '3 hours' where id = '00000000-0000-0000-0000-00000000e502';
select t.wake();
select t.expect('an absentee gets nothing when there is no replay', (select count(*) = 1 from notifications where user_id = '00000000-0000-0000-0000-0000000000d3' and type = 'workflow')
  and exists (select 1 from wf_step_log l join wf_runs r on r.id = l.run_id where r.member_id = '00000000-0000-0000-0000-0000000000d3' and l.reason = 'No replay is available'));

-- ---------------------------------------------------------------- re-engagement on a schedule: opt-outs and the cooldown
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select wf_set_status((select id from workflows where template_key = 'member_reengagement'), 'active');
select t.expect('the next run is shown (Mondays 10:00 Toronto)', (select next_run_at > now() and extract(dow from next_run_at at time zone 'America/Toronto') = 1 from workflows where template_key = 'member_reengagement'));
select t.expect('the audience preview counts inactive members', (select (wf_audience_preview('{"inactive_days":30}')->>'count')::int = 2));
reset role;
update workflows set next_run_at = now() - interval '1 minute' where template_key = 'member_reengagement';
select wf_tick();
select t.expect('the inactive member gets one invitation', (select count(*) = 1 from messages where recipient_id = '00000000-0000-0000-0000-0000000000d1'));
select t.expect('the member who opted out gets none, with the reason', (select count(*) = 0 from messages where recipient_id = '00000000-0000-0000-0000-0000000000d2')
  and exists (select 1 from wf_step_log l join wf_runs r on r.id = l.run_id where r.member_id = '00000000-0000-0000-0000-0000000000d2' and l.reason = 'Turned off community updates in Settings'));
update workflows set next_run_at = now() - interval '1 minute' where template_key = 'member_reengagement';
select wf_tick();
select t.expect('next week the cooldown stops a second invitation', (select count(*) = 1 from messages where recipient_id = '00000000-0000-0000-0000-0000000000d1'));

-- ---------------------------------------------------------------- course milestone: the badge once
update courses set badge_name = 'Cash Flow Pro' where false;   -- (no sample course needed: use a fresh one)
insert into courses (id, slug, title, status, badge_name) values ('00000000-0000-0000-0000-0000000c0c01', 'cash-flow-basics', 'Cash flow basics', 'published', 'Cash Flow Pro');
insert into enrolments (member_id, course_id) values ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000c0c01');
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select wf_set_status((select id from workflows where template_key = 'course_milestone'), 'active');
reset role;
update enrolments set completed_at = now() where member_id = '00000000-0000-0000-0000-0000000000c1';
update enrolments set completed_at = null where member_id = '00000000-0000-0000-0000-0000000000c1';
update enrolments set completed_at = now() where member_id = '00000000-0000-0000-0000-0000000000c1';
select t.expect('the course badge is given once, with one congratulations', (select count(*) = 1 from member_badges where member_id = '00000000-0000-0000-0000-0000000000c1' and label = 'Cash Flow Pro')
  and (select count(*) = 1 from notifications where user_id = '00000000-0000-0000-0000-0000000000c1' and note like 'Congratulations on finishing Cash flow basics%'));

-- ---------------------------------------------------------------- moderation follow-up: 3 different members
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select wf_set_status((select id from workflows where template_key = 'moderation_followup'), 'active');
reset role;
insert into posts (id, author_id, body) values ('00000000-0000-0000-0000-00000000b001', '00000000-0000-0000-0000-0000000000c1', 'Some post');
insert into reports (reporter_id, post_id, reason) values ('00000000-0000-0000-0000-0000000000d3', '00000000-0000-0000-0000-00000000b001', 'spam'), ('00000000-0000-0000-0000-0000000000d3', '00000000-0000-0000-0000-00000000b001', 'other');
select t.expect('two reports from the same member are not enough', (select count(*) = 0 from notifications where type = 'workflow' and note like 'A post has been reported%'));
insert into reports (reporter_id, post_id, reason) values ('00000000-0000-0000-0000-0000000000d4', '00000000-0000-0000-0000-00000000b001', 'spam'), ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-00000000b001', 'spam');
insert into reports (reporter_id, post_id, reason) values ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-00000000b001', 'spam');
select t.expect('the third member flags it to the moderators once', (select count(*) = 1 from notifications where type = 'workflow' and note like 'A post has been reported%' and user_id = '00000000-0000-0000-0000-00000000000a'));

-- ---------------------------------------------------------------- membership renewal is checked again at delivery
insert into subscriptions (user_id, plan, billing_interval, status, stripe_subscription_id, current_period_end, event_created)
  values ('00000000-0000-0000-0000-0000000000d3', 'plus', 'year', 'active', 'sub_test_1', now() + interval '40 days', now());
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select t.expect('someone who has renewed would not get the reminder', (select exists (select 1 from jsonb_array_elements(x) e where e->>'status' = 'stopped' and e->>'reason' like 'Already renewed%') from wf_test((select id from workflows where template_key = 'membership_renewal'), '00000000-0000-0000-0000-0000000000d3') x));

-- ---------------------------------------------------------------- a live bulk run shows the count, the message and the access first
select wf_save(null, jsonb_build_object('name','Add SBS exhibitors to the group','mode','audience','audience',jsonb_build_object('exhibitors_of','00000000-0000-0000-0000-00000000e501'),'steps','[{"k":"group_add","group":"show_group"}]'::jsonb));
select t.expect('the bulk preview shows 2 businesses and the group change', (select (x->>'count')::int = 2 and x->'access'->>0 like 'Give group access%' and (x->>'started')::int = 0 from wf_run_now((select id from workflows where name = 'Add SBS exhibitors to the group'), false) x));

-- ---------------------------------------------------------------- permissions
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';
select t.expect('members cannot see workflows', (select count(*) = 0 from workflows));
select t.expect_err('members cannot save workflows', $$select wf_save(null, '{"name":"x"}')$$);
select t.expect_err('members cannot run the clock', $$select wf_tick()$$);
select t.expect_err('members cannot tag themselves', $$insert into member_tags (member_id, tag) values ('00000000-0000-0000-0000-0000000000c1', 'vip2')$$);
reset role;
set role anon;
select t.expect_err('visitors cannot preview audiences', $$select wf_audience_preview('{}')$$);
reset role;
