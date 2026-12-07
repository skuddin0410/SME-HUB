-- Dec 5 (SK): Member Recognition (migration 0125). Run by run-recognition.sh.
\set ON_ERROR_STOP on
\set QUIET on
\pset tuples_only on
\pset format unaligned
create schema t;
create function t.expect(label text, ok boolean) returns text language sql as $$ select case when ok then 'PASS  ' else 'FAIL  ' end || label $$;
create function t.expect_err(label text, stmt text) returns text language plpgsql as $$
begin execute stmt; return 'FAIL  ' || label || ' (no error)'; exception when others then return 'PASS  ' || label; end $$;
grant usage on schema t to anon, authenticated;
create function t.as_(u text) returns void language sql as $$ select set_config('request.jwt.claim.sub', u, false) $$;

-- Priya answers; Omar and Lena like; Sam is the team; Bot is an automated account; Hide hides her ranking
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1','priya@x.ca','{"full_name":"Priya Raman"}'),
  ('00000000-0000-0000-0000-0000000000b1','omar@x.ca', '{"full_name":"Omar Haddad"}'),
  ('00000000-0000-0000-0000-0000000000c1','lena@x.ca', '{"full_name":"Lena Brooks"}'),
  ('00000000-0000-0000-0000-00000000000a','sam@canadiansme.ca','{"full_name":"Sam Staff"}'),
  ('00000000-0000-0000-0000-0000000000d1','bot@x.ca',  '{"full_name":"Import Bot"}'),
  ('00000000-0000-0000-0000-0000000000e1','hide@x.ca', '{"full_name":"Hana Hide"}'),
  ('00000000-0000-0000-0000-00000000000b','team@canadiansme.ca','{"full_name":"SMB Circle Team"}');
insert into team_roles (user_id, role) values ('00000000-0000-0000-0000-00000000000a', 'admin');
update profiles set is_automated = true where id = '00000000-0000-0000-0000-0000000000d1';
update wf_settings set sender_id = '00000000-0000-0000-0000-00000000000b';

-- Priya's answer about overdue invoices, and a comment
insert into posts (id, author_id, body) values ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000a1', 'How I collect overdue invoices: a friendly reminder at day 7, a call at day 14, and a payment link every time.');
insert into comments (id, post_id, author_id, body) values ('00000000-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000a1', 'Also: offer a 2% early payment discount.');

-- a roundtable event, and the team turns on the First Contributor Milestone with the invitation attached
insert into hub_events (id, slug, title, starts_at) values ('00000000-0000-0000-0000-00000000e001', 'member-roundtable', 'Member roundtable: cash flow', now() + interval '20 days');
update workflows set steps = jsonb_set(steps, '{1,event}', '"00000000-0000-0000-0000-00000000e001"') where template_key = 'first_contributor';
select t.as_('00000000-0000-0000-0000-00000000000a'); set role authenticated;
select t.expect('the two reward templates are drafts', (select count(*) = 2 from workflows where template_key in ('first_contributor', 'course_graduate') and status = 'draft'));
select wf_set_status((select id from workflows where template_key = 'first_contributor'), 'active');
reset role;

-- Priya already has 24 points (earlier contributions), reached quietly
insert into point_events (member_id, points, source, reason, earned_at) values ('00000000-0000-0000-0000-0000000000a1', 24, 'staff', 'Earlier contributions', now() - interval '60 days');
select rec_refresh('00000000-0000-0000-0000-0000000000a1', true);
select t.expect('Priya starts at 24 points, Participant', (select total = 24 and level = 2 from member_recognition where member_id = '00000000-0000-0000-0000-0000000000a1'));

-- ---------------------------------------------------------------- the edge cases cannot earn
select t.as_('00000000-0000-0000-0000-0000000000a1'); set role authenticated;
insert into reactions (post_id, user_id, kind) values ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000a1', 'like');
reset role;
select t.expect('a self-like earns nothing', (select total = 24 from member_recognition where member_id = '00000000-0000-0000-0000-0000000000a1'));
insert into reactions (post_id, user_id, kind) values ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000d1', 'like');
select t.expect('an automated account earns her nothing', (select total = 24 from member_recognition where member_id = '00000000-0000-0000-0000-0000000000a1'));

-- ---------------------------------------------------------------- another owner likes her answer: 25, Contributor, the reward once
select t.as_('00000000-0000-0000-0000-0000000000b1'); set role authenticated;
insert into reactions (post_id, user_id, kind) values ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000b1', 'insight');
reset role;
select t.expect('Priya reaches 25 and becomes a Contributor', (select total = 25 and level = 3 from member_recognition where member_id = '00000000-0000-0000-0000-0000000000a1'));
select t.expect('she can see exactly which contribution earned it', (select count(*) = 1 from point_events where member_id = '00000000-0000-0000-0000-0000000000a1' and source = 'like' and item_type = 'post' and item_id = '00000000-0000-0000-0000-0000000000f1' and reason = 'A member liked your post'));
select t.expect('she is told she reached Contributor', (select count(*) = 1 from notifications where user_id = '00000000-0000-0000-0000-0000000000a1' and type = 'recognition' and note like 'You reached Contributor!%'));
select t.expect('the thank-you and the roundtable invitation arrive once', (select count(*) = 1 from member_rewards where member_id = '00000000-0000-0000-0000-0000000000a1' and kind = 'thank_you')
  and (select count(*) = 1 from member_rewards where member_id = '00000000-0000-0000-0000-0000000000a1' and kind = 'event_invite' and href = '/events/member-roundtable'));
select t.as_('00000000-0000-0000-0000-0000000000a1'); set role authenticated;
select t.expect('the invitation opens from her profile', (select rec_profile('00000000-0000-0000-0000-0000000000a1')->'perks'->0->>'href' = '/events/member-roundtable'));
select t.expect('her profile says how far to the next level', (select x->>'name' = 'Contributor' and (x->>'points')::int = 25 and x->>'next' = 'Regular' and (x->>'to_next')::int = 25 from rec_profile('00000000-0000-0000-0000-0000000000a1') x));
reset role;
select t.as_('00000000-0000-0000-0000-0000000000c1'); set role authenticated;
select t.expect('others don’t see her perks', (select rec_profile('00000000-0000-0000-0000-0000000000a1')->'perks' = 'null'::jsonb));
reset role;

-- unlike and like again: no second point; changing the reaction: no second point
select t.as_('00000000-0000-0000-0000-0000000000b1'); set role authenticated;
delete from reactions where post_id = '00000000-0000-0000-0000-0000000000f1' and user_id = '00000000-0000-0000-0000-0000000000b1';
insert into reactions (post_id, user_id, kind) values ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000b1', 'like');
update reactions set kind = 'celebrate' where post_id = '00000000-0000-0000-0000-0000000000f1' and user_id = '00000000-0000-0000-0000-0000000000b1';
reset role;
select t.expect('unlike and like again earns no second point, and the point stays', (select total = 25 from member_recognition where member_id = '00000000-0000-0000-0000-0000000000a1'));

-- a retried workflow run: nothing twice
select wf_advance(id) from wf_runs where run_key like 'level_reached:%';
update wf_runs set status = 'waiting', step_index = 0 where run_key like 'level_reached:%';
select wf_advance(id) from wf_runs where run_key like 'level_reached:%';
select wf_emit('level_reached', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a1:3', '{"level":"3"}');
select t.expect('a retried or replayed workflow never gives the reward twice', (select count(*) = 1 from member_rewards where member_id = '00000000-0000-0000-0000-0000000000a1' and kind = 'thank_you')
  and (select count(*) = 1 from member_rewards where member_id = '00000000-0000-0000-0000-0000000000a1' and kind = 'event_invite'));

-- a comment like counts too; removing content keeps the point
select t.as_('00000000-0000-0000-0000-0000000000c1'); set role authenticated;
insert into comment_reactions (comment_id, user_id) values ('00000000-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-0000000000c1');
reset role;
select t.expect('a like on her comment earns a point', (select total = 26 from member_recognition where member_id = '00000000-0000-0000-0000-0000000000a1'));
delete from comments where id = '00000000-0000-0000-0000-0000000000f2';
select rec_refresh('00000000-0000-0000-0000-0000000000a1');
select t.expect('removing the comment keeps the point', (select total = 26 from member_recognition where member_id = '00000000-0000-0000-0000-0000000000a1'));
select t.as_('00000000-0000-0000-0000-0000000000a1'); set role authenticated;
select t.expect('her history still lists it (the page hides the link)', (select count(*) = 1 from rec_my_history() where item_type = 'comment') and not exists (select 1 from comments where id = '00000000-0000-0000-0000-0000000000f2'));
reset role;

-- ---------------------------------------------------------------- leaderboard periods: a like from 45 days ago counts all-time only
insert into posts (id, author_id, body) values ('00000000-0000-0000-0000-0000000000f3', '00000000-0000-0000-0000-0000000000c1', 'Old post');
insert into reactions (post_id, user_id, kind, created_at) values ('00000000-0000-0000-0000-0000000000f3', '00000000-0000-0000-0000-0000000000b1', 'like', now() - interval '45 days');
select t.as_('00000000-0000-0000-0000-0000000000b1'); set role authenticated;
select t.expect('a 45-day-old like counts all-time', exists (select 1 from rec_leaderboard('all') where member_id = '00000000-0000-0000-0000-0000000000c1' and points = 1));
select t.expect('…but not in the last 30 or 7 days', not exists (select 1 from rec_leaderboard('30d') where member_id = '00000000-0000-0000-0000-0000000000c1') and not exists (select 1 from rec_leaderboard('7d') where member_id = '00000000-0000-0000-0000-0000000000c1'));
select t.expect('the last 30 days ranks Priya by points earned in it (2)', exists (select 1 from rec_leaderboard('30d') where member_id = '00000000-0000-0000-0000-0000000000a1' and points = 2 and rank = 1));
reset role;

-- hiding the ranking, staff and visitors
insert into point_events (member_id, points, source, reason) values ('00000000-0000-0000-0000-0000000000e1', 5, 'staff', 'Helpful answers'), ('00000000-0000-0000-0000-00000000000a', 9, 'staff', 'Team');
select rec_refresh('00000000-0000-0000-0000-0000000000e1'); select rec_refresh('00000000-0000-0000-0000-00000000000a');
select t.as_('00000000-0000-0000-0000-0000000000e1'); set role authenticated;
select rec_set_hide_ranking(true);
select t.expect('a member who hides her ranking is not on the leaderboard', not exists (select 1 from rec_leaderboard('all') where member_id = '00000000-0000-0000-0000-0000000000e1'));
select t.expect('…and can still open My rewards', (select count(*) = 1 from rec_my_history()) and (select (rec_profile('00000000-0000-0000-0000-0000000000e1')->>'points')::int = 5));
select t.expect('team accounts are left off by default', not exists (select 1 from rec_leaderboard('all') where member_id = '00000000-0000-0000-0000-00000000000a'));
reset role;
set role anon;
select t.expect_err('visitors can’t see the leaderboard', $$select * from rec_leaderboard('all')$$);
reset role;
update recognition_settings set leaderboard_on = false;
select t.as_('00000000-0000-0000-0000-0000000000b1'); set role authenticated;
select t.expect('a hidden leaderboard shows members nothing', (select count(*) = 0 from rec_leaderboard('all')));
reset role;
update recognition_settings set leaderboard_on = true;

-- ---------------------------------------------------------------- the team: bonus, reversal, levels, import
select t.as_('00000000-0000-0000-0000-00000000000a'); set role authenticated;
select rec_adjust('00000000-0000-0000-0000-0000000000c1', 3, 'Ran the workshop Q&A');
select t.expect('a bonus is recorded with its reason and source', (select count(*) = 1 from point_events where member_id = '00000000-0000-0000-0000-0000000000c1' and source = 'staff' and reason = 'Ran the workshop Q&A' and awarded_by = '00000000-0000-0000-0000-00000000000a'));
select rec_reverse((select id from point_events where reason = 'Ran the workshop Q&A'), 'Given twice by mistake');
select t.expect_err('a reversal can’t be done twice', $$select rec_reverse((select id from point_events where reason = 'Ran the workshop Q&A'), 'again')$$);
select t.expect_err('a bonus needs a reason', $$select rec_adjust('00000000-0000-0000-0000-0000000000c1', 2, ' ')$$);
select t.expect('the preview counts who would move', (select (x->>'down')::int = 1 from rec_levels_preview('[{"level":1,"name":"Member","min_points":0},{"level":2,"name":"Participant","min_points":10},{"level":3,"name":"Contributor","min_points":30},{"level":4,"name":"Regular","min_points":50},{"level":5,"name":"Helper","min_points":100},{"level":6,"name":"Mentor","min_points":200},{"level":7,"name":"Leader","min_points":350},{"level":8,"name":"Champion","min_points":600},{"level":9,"name":"Legend","min_points":1000}]') x));
select rec_levels_save('[{"level":1,"name":"Member","min_points":0},{"level":2,"name":"Participant","min_points":3},{"level":3,"name":"Contributor","min_points":25},{"level":4,"name":"Regular","min_points":50},{"level":5,"name":"Helper","min_points":100},{"level":6,"name":"Mentor","min_points":200},{"level":7,"name":"Leader","min_points":350},{"level":8,"name":"Champion","min_points":600},{"level":9,"name":"Legend","min_points":1000}]');
reset role;
select t.expect('saving levels keeps points and moves Hana up quietly', (select total = 5 and level = 2 from member_recognition where member_id = '00000000-0000-0000-0000-0000000000e1')
  and (select count(*) = 0 from notifications where user_id = '00000000-0000-0000-0000-0000000000e1' and type = 'recognition'));
select t.expect('…and sends no reward again to Priya', (select count(*) = 1 from member_rewards where member_id = '00000000-0000-0000-0000-0000000000a1' and kind = 'thank_you'));

-- the historical import: likes from before recognition existed, original dates, no notices
alter table reactions disable trigger rec_post_like;
insert into posts (id, author_id, body) values ('00000000-0000-0000-0000-0000000000f4', '00000000-0000-0000-0000-0000000000b1', 'Old answer');
insert into reactions (post_id, user_id, kind, created_at) values ('00000000-0000-0000-0000-0000000000f4', '00000000-0000-0000-0000-0000000000c1', 'like', now() - interval '200 days'),
  ('00000000-0000-0000-0000-0000000000f4', '00000000-0000-0000-0000-0000000000a1', 'like', now() - interval '190 days');
alter table reactions enable trigger rec_post_like;
select t.as_('00000000-0000-0000-0000-00000000000a'); set role authenticated;
select t.expect('the import preview counts eligible likes first', (select (x->>'likes')::int = 2 and (x->>'members')::int = 1 from rec_import_preview() x));
select t.expect('the import runs once', (select (rec_import_run()->>'imported')::int = 2) and (select (rec_import_run()->>'imported')::int = 0));
reset role;
select t.expect('imported points keep the original like dates', (select min(earned_at) < now() - interval '180 days' from point_events where source = 'import'));
select t.expect('the import sends no milestone notices', (select count(*) = 0 from notifications where user_id = '00000000-0000-0000-0000-0000000000b1' and type = 'recognition'));

-- switching recognition off
update recognition_settings set enabled = false;
select t.as_('00000000-0000-0000-0000-0000000000c1'); set role authenticated;
insert into reactions (post_id, user_id, kind) values ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000c1', 'like');
select t.expect('with recognition off, profiles show nothing', rec_profile('00000000-0000-0000-0000-0000000000a1') is null);
reset role;
select t.expect('…and likes earn nothing', (select total = 26 from member_recognition where member_id = '00000000-0000-0000-0000-0000000000a1'));
update recognition_settings set enabled = true;

-- permissions
select t.as_('00000000-0000-0000-0000-0000000000b1'); set role authenticated;
select t.expect_err('members can’t award points', $$select rec_adjust('00000000-0000-0000-0000-0000000000b1', 50, 'me')$$);
select t.expect_err('members can’t run the import', $$select rec_import_run()$$);
select t.expect('members only see their own points', (select count(*) = 0 from point_events where member_id <> '00000000-0000-0000-0000-0000000000b1'));
select t.expect_err('members can’t like for someone else', $$insert into comment_reactions (comment_id, user_id) values ('00000000-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-0000000000c1')$$);
reset role;
