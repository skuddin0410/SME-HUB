-- Dec 3 (SK): reposts notify the author (migration 0119). Run by run-repost-notes.sh.
\set ON_ERROR_STOP on
\set QUIET on
\pset tuples_only on
\pset format unaligned
create schema t;
create function t.expect(label text, ok boolean) returns text language sql as $$ select case when ok then 'PASS  ' else 'FAIL  ' end || label $$;
create function t.expect_ok(label text, stmt text) returns text language plpgsql as $$
begin execute stmt; return 'PASS  ' || label; exception when others then return 'FAIL  ' || label || ' (' || sqlerrm || ')'; end $$;
grant usage on schema t to anon, authenticated;
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1','ann@x.ca'), ('00000000-0000-0000-0000-0000000000b1','bob@x.ca');
insert into posts (id, author_id, body, visibility) values ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000a1', 'Ann''s post', 'public');

-- Bob reposts Ann's post, as a member
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
select t.expect_ok('a member can repost', $$insert into reposts (post_id, user_id) values ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000b1')$$);
reset role;
select t.expect('the author is told about the repost', (select count(*) = 1 from notifications where user_id = '00000000-0000-0000-0000-0000000000a1' and actor_id = '00000000-0000-0000-0000-0000000000b1' and type = 'repost' and post_id = '00000000-0000-0000-0000-0000000000f1'));

-- taking it back and reposting again does not send a second one
delete from reposts where user_id = '00000000-0000-0000-0000-0000000000b1';
insert into reposts (post_id, user_id) values ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000b1');
select t.expect('reposting again the same day sends nothing new', (select count(*) = 1 from notifications where type = 'repost'));

-- reposting your own post sends nothing
insert into reposts (post_id, user_id) values ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000a1');
select t.expect('your own repost sends nothing', (select count(*) = 0 from notifications where type = 'repost' and actor_id = '00000000-0000-0000-0000-0000000000a1'));

-- a repost with thoughts (a post quoting Ann's)
delete from notifications;
insert into posts (author_id, body, visibility, quoted_post_id) values ('00000000-0000-0000-0000-0000000000b1', 'Worth reading', 'public', '00000000-0000-0000-0000-0000000000f1');
select t.expect('a repost with thoughts tells the author too', (select count(*) = 1 from notifications where type = 'repost' and note = 'quote' and user_id = '00000000-0000-0000-0000-0000000000a1'));

-- the backfill: an old repost without a notification gets one, already read
delete from notifications;
insert into notifications (user_id, actor_id, type, post_id, created_at, read_at)
select o.owner, r.user_id, 'repost', r.post_id, r.created_at, now() from reposts r cross join lateral (select post_owner(r.post_id) as owner) o
where o.owner is not null and o.owner <> r.user_id and not exists (select 1 from notifications n where n.user_id = o.owner and n.actor_id = r.user_id and n.post_id = r.post_id and n.type = 'repost');
select t.expect('old reposts are filled in once, marked read', (select count(*) = 1 and bool_and(read_at is not null) from notifications where type = 'repost'));
select t.expect('members cannot send repost notifications themselves', not has_function_privilege('authenticated', 'notify_repost(uuid, uuid, text)', 'execute'));
