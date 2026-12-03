-- Dec 3 (SK): reposts notify the post's author, like reactions and comments do.
-- A repost (and a repost with your thoughts, a post quoting another) now sends the author a "reposted your post"
-- notification. Taking a repost back and reposting again within a day does not send a second one. Reposts made
-- before this change are added once, at the time they were made.
-- Safe to run more than once.

alter table notifications drop constraint if exists notifications_type_check;
alter table notifications add constraint notifications_type_check check (type in ('like', 'comment', 'connection_request', 'connection_accepted', 'course_feedback', 'course_submission', 'sale_enquiry', 'deadline', 'match_booked', 'advisor_booking', 'advisor_cancel', 'lead', 'event', 'consult', 'group_question', 'post_type', 'thread', 'repost'));

create or replace function notify_repost(p_post uuid, p_actor uuid, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare owner uuid := post_owner(p_post);
begin
  if owner is null or owner = p_actor then return; end if;
  if exists (select 1 from notifications where user_id = owner and actor_id = p_actor and post_id = p_post and type = 'repost'
             and created_at > now() - interval '1 day') then return; end if;
  insert into notifications (user_id, actor_id, type, post_id, note) values (owner, p_actor, 'repost', p_post, p_note);
end $$;
revoke execute on function notify_repost(uuid, uuid, text) from public, anon, authenticated;

create or replace function notify_repost_row() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform notify_repost(new.post_id, new.user_id, null);
  return null;
end $$;
revoke execute on function notify_repost_row() from public, anon, authenticated;
drop trigger if exists notify_repost on reposts;
create trigger notify_repost after insert on reposts for each row execute function notify_repost_row();

-- a repost with your thoughts is a new post quoting the original
create or replace function notify_quote_post() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.quoted_post_id is not null and new.author_id is not null and new.status = 'published'
     and (tg_op = 'INSERT' or old.status is distinct from 'published') then
    perform notify_repost(new.quoted_post_id, new.author_id, 'quote');
  end if;
  return null;
end $$;
revoke execute on function notify_quote_post() from public, anon, authenticated;
drop trigger if exists notify_quote_post on posts;
create trigger notify_quote_post after insert or update of status on posts for each row execute function notify_quote_post();

-- reposts from before this change: one notification each, dated when the repost was made (marked read, so nobody
-- gets a burst of old alerts)
insert into notifications (user_id, actor_id, type, post_id, created_at, read_at)
select o.owner, r.user_id, 'repost', r.post_id, r.created_at, now()
from reposts r
cross join lateral (select post_owner(r.post_id) as owner) o
where o.owner is not null and o.owner <> r.user_id
  and not exists (select 1 from notifications n where n.user_id = o.owner and n.actor_id = r.user_id and n.post_id = r.post_id and n.type = 'repost');
