-- Update 64 (review item 16): members choose which post types notify them.
-- "New questions in my industry" and "New hiring posts" (both off by default). Only public or members-only posts
-- outside groups are announced, at most once per post, never to the author, and only to members who switched it on.

alter table member_settings add column if not exists alert_questions boolean not null default false;
alter table member_settings add column if not exists alert_hiring boolean not null default false;

alter table notifications drop constraint if exists notifications_type_check;
alter table notifications add constraint notifications_type_check check (type in ('like', 'comment', 'connection_request', 'connection_accepted', 'course_feedback', 'course_submission', 'sale_enquiry', 'deadline', 'match_booked', 'advisor_booking', 'advisor_cancel', 'lead', 'event', 'consult', 'group_question', 'post_type'));

create or replace function notify_post_type() returns trigger
language plpgsql security definer set search_path = public as $$
declare ind text;
begin
  if new.status <> 'published' or new.group_id is not null or new.visibility not in ('public', 'members') or new.kind not in ('question', 'hiring') then return null; end if;
  if tg_op = 'UPDATE' and old.status = 'published' then return null; end if;   -- announce once, when it first goes live
  if new.kind = 'hiring' then
    insert into notifications (user_id, actor_id, type, post_id, href, note)
    select s.member_id, new.author_id, 'post_type', new.id, '/posts/' || new.id, 'New hiring post'
    from member_settings s where s.alert_hiring and s.member_id <> new.author_id limit 2000;
  else
    select nullif(d.core->>'industry', '') into ind from profile_details d where d.user_id = new.author_id;
    if ind is null then return null; end if;
    insert into notifications (user_id, actor_id, type, post_id, href, note)
    select s.member_id, new.author_id, 'post_type', new.id, '/posts/' || new.id, 'New question in ' || ind
    from member_settings s join profile_details d on d.user_id = s.member_id
    where s.alert_questions and s.member_id <> new.author_id and d.core->>'industry' = ind limit 2000;
  end if;
  return null;
end $$;
revoke execute on function notify_post_type() from public, anon, authenticated;
drop trigger if exists posts_notify_type on posts;
create trigger posts_notify_type after insert or update of status on posts for each row execute function notify_post_type();
