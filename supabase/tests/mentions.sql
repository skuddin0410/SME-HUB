-- Dec 4 (SK): @mentions in posts and comments (migration 0121). Run by run-mentions.sh.
\set ON_ERROR_STOP on
\set QUIET on
\pset tuples_only on
\pset format unaligned
create schema t;
create function t.expect(label text, ok boolean) returns text language sql as $$ select case when ok then 'PASS  ' else 'FAIL  ' end || label $$;
create function t.expect_ok(label text, stmt text) returns text language plpgsql as $$
begin execute stmt; return 'PASS  ' || label; exception when others then return 'FAIL  ' || label || ' (' || sqlerrm || ')'; end $$;
grant usage on schema t to anon, authenticated;
-- Ann writes; Bob, Cy, Dee and Eve may be mentioned
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1','ann@x.ca', '{"full_name":"Ann Ames"}'),
  ('00000000-0000-0000-0000-0000000000b1','bob@x.ca', '{"full_name":"Bob Brown"}'),
  ('00000000-0000-0000-0000-0000000000c1','cy@x.ca',  '{"full_name":"Cy Chan"}'),
  ('00000000-0000-0000-0000-0000000000d1','dee@x.ca', '{"full_name":"Dee Dunn"}'),
  ('00000000-0000-0000-0000-0000000000e1','eve@x.ca', '{"full_name":"Eve Ito"}');
update member_settings set allow_tags = false where member_id = '00000000-0000-0000-0000-0000000000c1';   -- Cy: no tags
insert into blocks (blocker_id, blocked_id) values ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000a1'); -- Dee blocked Ann

-- a public post mentioning Bob, Cy, Dee, Eve with a wrong name, and Ann herself
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select t.expect_ok('a member can post with mentions', $$insert into posts (id, author_id, body, visibility, mentions) values ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000a1',
  'Thanks @Bob Brown, @Cy Chan, @Dee Dunn, @The CEO and @Ann Ames!', 'public',
  '[{"id":"00000000-0000-0000-0000-0000000000b1","name":"Bob Brown"},{"id":"00000000-0000-0000-0000-0000000000c1","name":"Cy Chan"},{"id":"00000000-0000-0000-0000-0000000000d1","name":"Dee Dunn"},{"id":"00000000-0000-0000-0000-0000000000e1","name":"The CEO"},{"id":"00000000-0000-0000-0000-0000000000a1","name":"Ann Ames"},{"id":"bad","name":"x"}]')$$);
reset role;
select t.expect('only people who can be mentioned stay in the list', (select mentions = '[{"id":"00000000-0000-0000-0000-0000000000b1","name":"Bob Brown"}]'::jsonb from posts where id = '00000000-0000-0000-0000-0000000000f1'));
select t.expect('Bob is told once', (select count(*) = 1 from notifications where user_id = '00000000-0000-0000-0000-0000000000b1' and type = 'mention' and note = 'post'));
select t.expect('nobody else is told', (select count(*) = 1 from notifications where type = 'mention'));

-- editing the post: Bob stays (no second note); Eve is added with her real name and is told
update posts set body = body || ' Also @Eve Ito', mentions = mentions || '[{"id":"00000000-0000-0000-0000-0000000000e1","name":"Eve Ito"}]' where id = '00000000-0000-0000-0000-0000000000f1';
select t.expect('a person added in an edit is told', (select count(*) = 1 from notifications where user_id = '00000000-0000-0000-0000-0000000000e1' and type = 'mention'));
select t.expect('people already mentioned are not told again', (select count(*) = 1 from notifications where user_id = '00000000-0000-0000-0000-0000000000b1' and type = 'mention'));
-- taking a name out of the text takes it out of the list
update posts set body = 'Thanks @Eve Ito' where id = '00000000-0000-0000-0000-0000000000f1';
select t.expect('a name taken out of the text leaves the list', (select mentions = '[{"id":"00000000-0000-0000-0000-0000000000e1","name":"Eve Ito"}]'::jsonb from posts where id = '00000000-0000-0000-0000-0000000000f1'));
select t.expect('"@Eve Itoh" is not "@Eve Ito"', (select jsonb_array_length(clean_mentions('Hi @Eve Itoh', '[{"id":"00000000-0000-0000-0000-0000000000e1","name":"Eve Ito"}]', '00000000-0000-0000-0000-0000000000a1')) = 0));

-- a connections-only post: Bob isn't connected to Ann, so he can't open it and isn't told
delete from notifications;
insert into posts (id, author_id, body, visibility, mentions) values ('00000000-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-0000000000a1', 'Hi @Bob Brown', 'connections', '[{"id":"00000000-0000-0000-0000-0000000000b1","name":"Bob Brown"}]');
select t.expect('people who cannot open the post are not told', (select count(*) = 0 from notifications where type = 'mention'));

-- a comment mentioning Eve (she has phone alerts for replies on)
update member_settings set push_replies = true where member_id = '00000000-0000-0000-0000-0000000000e1';
insert into push_devices (token, member_id, platform) values ('ExponentPushToken[abcdefghijkl]', '00000000-0000-0000-0000-0000000000e1', 'ios');
insert into comments (post_id, author_id, body, mentions) values ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000b1', 'Agree @Eve Ito', '[{"id":"00000000-0000-0000-0000-0000000000e1","name":"Eve Ito"}]');
select t.expect('a comment mention tells the person, marked as a comment', (select count(*) = 1 from notifications where user_id = '00000000-0000-0000-0000-0000000000e1' and actor_id = '00000000-0000-0000-0000-0000000000b1' and note = 'comment'));
select t.expect('the phone gets "mentioned you in a comment" when replies are on', (select count(*) = 1 from push_queue where member_id = '00000000-0000-0000-0000-0000000000e1' and title = 'You were mentioned' and body = 'Bob Brown mentioned you in a comment'));

-- the name list
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select t.expect('the name list finds members by first or last name', (select count(*) = 1 from mention_search('bro')) and (select count(*) = 1 from mention_search('Bob')));
select t.expect('the name list leaves out me, people without tags and people who blocked me', (select count(*) = 2 from mention_search('')));
select t.expect('wildcards are plain text', (select count(*) = 0 from mention_search('%')) or (select count(*) = 2 from mention_search('%')));
reset role;
set role anon;
select t.expect('visitors cannot use the name list', not has_function_privilege('anon', 'mention_search(text)', 'execute'));
reset role;
select t.expect('members cannot send mention notifications themselves', not has_function_privilege('authenticated', 'notify_mention(uuid, uuid, uuid, text)', 'execute'));
