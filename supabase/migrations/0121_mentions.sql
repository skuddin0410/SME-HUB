-- Dec 4 (SK): @mentions in posts and comments.
-- The text keeps the plain "@Full Name"; posts.mentions and comments.mentions keep who was picked ({id, name}),
-- so the name links to the right member. The database checks every list again before saving it, and tells each
-- person once ("mentioned you", in the bell and on their phone), only if they can actually open the post.
-- Members who turned off "Let members tag me in posts" (Settings › Privacy) cannot be mentioned.

alter table posts add column if not exists mentions jsonb not null default '[]'::jsonb;
alter table comments add column if not exists mentions jsonb not null default '[]'::jsonb;
-- Settings › Notifications › "Mentions": the email (the bell always shows it)
alter table member_settings add column if not exists alert_mentions boolean not null default true;

alter table notifications drop constraint if exists notifications_type_check;
alter table notifications add constraint notifications_type_check check (type in ('like', 'comment', 'connection_request', 'connection_accepted', 'course_feedback', 'course_submission', 'sale_enquiry', 'deadline', 'match_booked', 'advisor_booking', 'advisor_cancel', 'lead', 'event', 'consult', 'group_question', 'post_type', 'thread', 'repost', 'mention'));

-- ---------------------------------------------------------------- who may be mentioned, and the clean list
-- A person can be mentioned when: it isn't you, their account is not suspended, neither of you blocked the other,
-- and they allow tags. The name must be their current name and appear as "@Name" in the text. At most 10.
create or replace function clean_mentions(p_body text, p_list jsonb, p_actor uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare e jsonb; uid uuid; nm text; outl jsonb := '[]'::jsonb;
begin
  if p_actor is null or jsonb_typeof(p_list) is distinct from 'array' then return '[]'::jsonb; end if;
  for e in select value from jsonb_array_elements(p_list) loop
    exit when jsonb_array_length(outl) >= 10;
    continue when jsonb_typeof(e) <> 'object' or coalesce(e->>'id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
    uid := (e->>'id')::uuid;
    continue when uid = p_actor or outl @> jsonb_build_array(jsonb_build_object('id', uid::text));
    select trim(p.full_name) into nm from profiles p where p.id = uid and coalesce(p.status, 'active') <> 'suspended';
    continue when nm is null or nm = '' or e->>'name' is distinct from nm;
    -- "@Name" followed by the end of the text or by something that isn't a letter or digit
    continue when coalesce(p_body, '') !~ ('(^|[^[:alnum:]_])@' || regexp_replace(nm, '([.^$*+?()\[\]{}|\\-])', '\\\1', 'g') || '([^[:alnum:]_]|$)');
    continue when not coalesce((select s.allow_tags from member_settings s where s.member_id = uid), true);
    continue when exists (select 1 from blocks b where (b.blocker_id = uid and b.blocked_id = p_actor) or (b.blocker_id = p_actor and b.blocked_id = uid));
    outl := outl || jsonb_build_array(jsonb_build_object('id', uid::text, 'name', nm));
  end loop;
  return outl;
end $$;
revoke execute on function clean_mentions(text, jsonb, uuid) from public, anon, authenticated;

-- Can this member open this post? (the "posts readable" rule, for a named member instead of the caller)
create or replace function mention_can_see(p_post uuid, p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from posts p
     where p.id = p_post and p.status = 'published' and p.hidden_at is null and coalesce(p.is_anonymous, false) = false
       and p.author_id is not null and not is_suspended(p.author_id)
       and not exists (select 1 from blocks b where b.blocker_id = p_user and b.blocked_id = p.author_id)
       and (p.group_id is null or not is_private_group(p.group_id)
            or exists (select 1 from group_members g where g.group_id = p.group_id and g.user_id = p_user))
       and (p.visibility in ('public', 'members')
            or (p.visibility = 'connections' and exists (
                  select 1 from connections c where c.status = 'accepted'
                     and ((c.requester_id = p.author_id and c.addressee_id = p_user) or (c.addressee_id = p.author_id and c.requester_id = p_user))))))
$$;
revoke execute on function mention_can_see(uuid, uuid) from public, anon, authenticated;

-- One "mentioned you" per person, per post, per day (editing a post or mentioning twice doesn't repeat it)
create or replace function notify_mention(p_user uuid, p_actor uuid, p_post uuid, p_where text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_user is null or p_actor is null or p_user = p_actor or not mention_can_see(p_post, p_user) then return; end if;
  if exists (select 1 from notifications where user_id = p_user and actor_id = p_actor and post_id = p_post and type = 'mention'
             and created_at > now() - interval '1 day') then return; end if;
  insert into notifications (user_id, actor_id, type, post_id, note) values (p_user, p_actor, 'mention', p_post, p_where);
end $$;
revoke execute on function notify_mention(uuid, uuid, uuid, text) from public, anon, authenticated;

-- ---------------------------------------------------------------- posts
create or replace function posts_clean_mentions() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and new.body is not distinct from old.body and new.mentions is not distinct from old.mentions then return new; end if;
  if coalesce(new.is_anonymous, false) or new.author_id is null then new.mentions := '[]'::jsonb;
  else new.mentions := clean_mentions(new.body, new.mentions, new.author_id); end if;
  return new;
end $$;
revoke execute on function posts_clean_mentions() from public, anon, authenticated;
drop trigger if exists posts_clean_mentions on posts;
create trigger posts_clean_mentions before insert or update of body, mentions on posts for each row execute function posts_clean_mentions();

-- people newly in the list are told; a scheduled or held post tells them when it goes live
create or replace function notify_post_mentions() returns trigger
language plpgsql security definer set search_path = public as $$
declare e jsonb; was jsonb := '[]'::jsonb;
begin
  if new.status <> 'published' or jsonb_array_length(new.mentions) = 0 then return null; end if;
  if tg_op = 'UPDATE' and old.status = 'published' then was := old.mentions; end if;
  for e in select value from jsonb_array_elements(new.mentions) loop
    continue when was @> jsonb_build_array(jsonb_build_object('id', e->>'id'));
    perform notify_mention((e->>'id')::uuid, new.author_id, new.id, 'post');
  end loop;
  return null;
end $$;
revoke execute on function notify_post_mentions() from public, anon, authenticated;
drop trigger if exists notify_post_mentions on posts;
create trigger notify_post_mentions after insert or update of status, mentions on posts for each row execute function notify_post_mentions();

-- ---------------------------------------------------------------- comments
create or replace function comments_clean_mentions() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and new.body is not distinct from old.body and new.mentions is not distinct from old.mentions then return new; end if;
  new.mentions := clean_mentions(new.body, new.mentions, new.author_id);
  return new;
end $$;
revoke execute on function comments_clean_mentions() from public, anon, authenticated;
drop trigger if exists comments_clean_mentions on comments;
create trigger comments_clean_mentions before insert or update of body, mentions on comments for each row execute function comments_clean_mentions();

create or replace function notify_comment_mentions() returns trigger
language plpgsql security definer set search_path = public as $$
declare e jsonb; was jsonb := case when tg_op = 'UPDATE' then old.mentions else '[]'::jsonb end;
begin
  for e in select value from jsonb_array_elements(new.mentions) loop
    continue when was @> jsonb_build_array(jsonb_build_object('id', e->>'id'));
    perform notify_mention((e->>'id')::uuid, new.author_id, new.post_id, 'comment');
  end loop;
  return null;
end $$;
revoke execute on function notify_comment_mentions() from public, anon, authenticated;
drop trigger if exists notify_comment_mentions on comments;
create trigger notify_comment_mentions after insert or update of mentions on comments for each row execute function notify_comment_mentions();

-- ---------------------------------------------------------------- the name list under "@"
-- Up to 8 members whose name matches, connections first. Only people who can be mentioned, and only people who
-- are in the member directory or connected to you (someone hidden from the directory can't be found by typing).
create or replace function mention_search(p_q text) returns table (id uuid, full_name text, headline text, avatar_url text, connected boolean)
language sql stable security definer set search_path = public as $$
  with q as (select trim(regexp_replace(coalesce(p_q, ''), '[%_\\]', '', 'g')) as s),
  hits as (
    select p.id, p.full_name, p.headline, p.avatar_url,
           exists (select 1 from connections c where c.status = 'accepted'
                     and ((c.requester_id = auth.uid() and c.addressee_id = p.id) or (c.addressee_id = auth.uid() and c.requester_id = p.id))) as connected,
           p.full_name ilike (select s from q) || '%' as starts
      from profiles p, q
     where auth.uid() is not null and p.id <> auth.uid()
       and trim(coalesce(p.full_name, '')) <> ''
       and coalesce(p.status, 'active') <> 'suspended'
       and (p.full_name ilike q.s || '%' or p.full_name ilike '% ' || q.s || '%')
       and coalesce((select s.allow_tags from member_settings s where s.member_id = p.id), true)
       and not exists (select 1 from blocks b where (b.blocker_id = p.id and b.blocked_id = auth.uid()) or (b.blocker_id = auth.uid() and b.blocked_id = p.id))
  )
  select h.id, trim(h.full_name), h.headline, h.avatar_url, h.connected
    from hits h
   where h.connected or coalesce((select s.in_directory from member_settings s where s.member_id = h.id), true)
   order by h.connected desc, h.starts desc, h.full_name
   limit 8
$$;
revoke execute on function mention_search(text) from public, anon;
grant execute on function mention_search(text) to authenticated;

-- ---------------------------------------------------------------- phone: "mentioned you" goes with replies
create or replace function push_from_notification() returns trigger
language plpgsql security definer set search_path = public as $$
declare k text; t text; b text; p text; who text := push_name(new.actor_id); grp uuid;
begin
  if new.type = 'comment' then
    select group_id into grp from posts where id = new.post_id;
    k := 'replies'; t := case when grp is null then 'New comment' else 'New reply in your group' end;
    b := who || ' commented on your post'; p := '/posts/' || new.post_id;
  elsif new.type = 'mention' then
    k := 'replies'; t := 'You were mentioned';
    b := who || case when new.note = 'comment' then ' mentioned you in a comment' else ' mentioned you in a post' end;
    p := '/posts/' || new.post_id;
  elsif new.type = 'event' then
    k := 'events'; t := 'Event update'; b := coalesce(new.note, 'An event you saved has news'); p := coalesce(new.href, '/events');
  elsif new.type in ('course_feedback', 'course_submission') then
    k := 'learning'; t := case when new.type = 'course_feedback' then 'Feedback on your work' else 'New submission' end;
    b := coalesce(new.note, 'Open the course to see it'); p := coalesce(new.href, '/courses/my-learning');
  elsif new.type in ('lead', 'sale_enquiry') then
    k := 'messages'; t := 'New enquiry'; b := who || ' sent your business an enquiry'; p := coalesce(new.href, '/leads');
  else
    return new;   -- likes, connections, deadlines and bookings stay in-app and by email, as today
  end if;
  if p !~ '^/[A-Za-z0-9/_?=&.-]*$' then p := '/notifications'; end if;
  perform push_enqueue(new.user_id, k, t, b, p);
  return new;
end $$;
revoke execute on function push_from_notification() from public, anon, authenticated;
