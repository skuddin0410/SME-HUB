-- Update 71: the live feed ping (migration 0098). Run by run-live-feed.sh after every migration.
-- A stand-in realtime.send records what would be sent.
\set ON_ERROR_STOP 1
create schema if not exists realtime;
create table if not exists realtime.sent (topic text, event text, payload jsonb);
create or replace function realtime.send(payload jsonb, event text, topic text, private boolean) returns void
language sql as $$ insert into realtime.sent values (topic, event, payload) $$;

insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000f001', 'feed@x.ca');

-- 1. posting now: one empty ping on "feed"
insert into posts (id, author_id, body) values ('00000000-0000-0000-0000-00000000a001', '00000000-0000-0000-0000-00000000f001', 'hello');
do $$ begin
  if (select count(*) from realtime.sent where topic = 'feed' and event = 'new_post' and payload = '{}'::jsonb) <> 1 then
    raise exception 'live feed: a new post should send one empty ping';
  end if;
end $$;

-- 2. editing a published post: no ping
update posts set body = 'hello again' where id = '00000000-0000-0000-0000-00000000a001';
do $$ begin
  if (select count(*) from realtime.sent where topic = 'feed') <> 1 then raise exception 'live feed: an edit must not ping'; end if;
end $$;

-- 3. a scheduled post: no ping until it goes out, then one
insert into posts (id, author_id, body, status, scheduled_at) values ('00000000-0000-0000-0000-00000000a002', '00000000-0000-0000-0000-00000000f001', 'later', 'scheduled', now() + interval '1 day');
do $$ begin
  if (select count(*) from realtime.sent where topic = 'feed') <> 1 then raise exception 'live feed: a scheduled post must not ping yet'; end if;
end $$;
update posts set status = 'published' where id = '00000000-0000-0000-0000-00000000a002';
do $$ begin
  if (select count(*) from realtime.sent where topic = 'feed') <> 2 then raise exception 'live feed: a post going out should ping'; end if;
end $$;

-- 4. Realtime down: the post is still saved
create or replace function realtime.send(payload jsonb, event text, topic text, private boolean) returns void
language plpgsql as $$ begin raise exception 'realtime down'; end $$;
insert into posts (author_id, body) values ('00000000-0000-0000-0000-00000000f001', 'still saved');
do $$ begin
  if not exists (select 1 from posts where body = 'still saved') then raise exception 'live feed: a Realtime failure blocked the post'; end if;
end $$;

select 'live feed: all checks passed' as result;
