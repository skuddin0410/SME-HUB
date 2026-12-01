-- Update 77: product feedback round 2 (first written as 0100_round2_feedback.sql; renumbered to run after 0104).
--   1. Pin to profile: up to 3 pinned posts, in the order the member chooses, each with an optional end date.
--   2-4. This week on SME Hub: follow a discussion, reply under any reply, notifications, Solved answers on
--        Ask an Advisor (plus one follow-up question from the asker), and structured Friday promotions with an end date.
--   5. Business contact details are private until the owner turns each one on.
--   Also: the content rules (0104) check weekly thread replies too, and contact details still answer only the
--   SME Hub server (0100_hub_guard), so they can't be copied in bulk.
-- Safe to run more than once.

-- ============ 1. Pin to profile ============
drop index if exists posts_one_profile_pin;
alter table posts add column if not exists profile_pin_order smallint;
alter table posts add column if not exists profile_pin_until timestamptz;

create or replace function profile_pin_rules() returns trigger
language plpgsql set search_path = public as $$
begin
  if not new.profile_pinned then
    new.profile_pin_order := null; new.profile_pin_until := null;
    return new;
  end if;
  if tg_op = 'UPDATE' and old.profile_pinned then return new; end if; -- reordering or a new end date
  if (select count(*) from posts where author_id = new.author_id and profile_pinned and id <> new.id) >= 3 then
    raise exception 'You can pin up to 3 posts. Unpin one first.';
  end if;
  if new.profile_pin_until is not null and new.profile_pin_until <= now() then
    raise exception 'Choose an end date in the future.';
  end if;
  new.profile_pin_order := coalesce((select max(profile_pin_order) from posts where author_id = new.author_id and profile_pinned and id <> new.id), 0) + 1;
  return new;
end $$;
drop trigger if exists posts_pin_rules on posts;
create trigger posts_pin_rules before update of profile_pinned, profile_pin_order, profile_pin_until on posts
  for each row execute function profile_pin_rules();

-- pins whose end date has passed come off the profile the next time it is opened
create or replace function expire_profile_pins(p_author uuid) returns void
language sql security definer set search_path = public as $$
  update posts set profile_pinned = false where author_id = p_author and profile_pinned and profile_pin_until is not null and profile_pin_until <= now();
$$;
revoke execute on function expire_profile_pins(uuid) from public;
grant execute on function expire_profile_pins(uuid) to anon, authenticated;

-- move one of my pinned posts up or down
create or replace function move_profile_pin(p_post uuid, p_up boolean) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); a posts; b posts;
begin
  select * into a from posts where id = p_post and author_id = me and profile_pinned;
  if a.id is null then raise exception 'That post isn’t pinned.'; end if;
  if p_up then
    select * into b from posts where author_id = me and profile_pinned and profile_pin_order < a.profile_pin_order order by profile_pin_order desc limit 1;
  else
    select * into b from posts where author_id = me and profile_pinned and profile_pin_order > a.profile_pin_order order by profile_pin_order limit 1;
  end if;
  if b.id is null then return; end if;
  update posts set profile_pin_order = b.profile_pin_order where id = a.id;
  update posts set profile_pin_order = a.profile_pin_order where id = b.id;
end $$;
revoke execute on function move_profile_pin(uuid, boolean) from public, anon;
grant execute on function move_profile_pin(uuid, boolean) to authenticated;

-- ============ 2-4. Weekly threads ============
alter table thread_replies add column if not exists solved_at timestamptz;
alter table thread_replies add column if not exists promo jsonb
  check (promo is null or (jsonb_typeof(promo) = 'object' and pg_column_size(promo) < 4000));

create table if not exists thread_follows (
  thread_id uuid not null references weekly_threads (id) on delete cascade,
  user_id uuid not null references profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (thread_id, user_id)
);
alter table thread_follows enable row level security;
drop policy if exists "own follows" on thread_follows;
create policy "own follows" on thread_follows for select to authenticated using (user_id = auth.uid());
revoke all on thread_follows from anon, authenticated;
grant select on thread_follows to authenticated;

create or replace function thread_follow(p_thread uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Sign in to follow.'; end if;
  if p_on then
    insert into thread_follows (thread_id, user_id)
      select t.id, auth.uid() from weekly_threads t
      where t.id = p_thread and (t.group_id is null or not is_private_group(t.group_id) or is_group_member(t.group_id))
      on conflict do nothing;
  else
    delete from thread_follows where thread_id = p_thread and user_id = auth.uid();
  end if;
end $$;
revoke execute on function thread_follow(uuid, boolean) from public, anon;
grant execute on function thread_follow(uuid, boolean) to authenticated;

-- notifications about a thread link to it and say what happened
alter table notifications drop constraint if exists notifications_type_check;
alter table notifications add constraint notifications_type_check check (type in ('like', 'comment', 'connection_request', 'connection_accepted', 'course_feedback', 'course_submission', 'sale_enquiry', 'deadline', 'match_booked', 'advisor_booking', 'advisor_cancel', 'lead', 'event', 'consult', 'group_question', 'post_type', 'thread'));

-- one unread note per person per thread: more activity doesn't pile up new ones
create or replace function thread_note(p_user uuid, p_actor uuid, p_thread uuid, p_note text) returns void
language sql security definer set search_path = public as $$
  insert into notifications (user_id, actor_id, type, href, note)
  select p_user, p_actor, 'thread', '/thread/' || p_thread, left(p_note, 200)
  where p_user <> p_actor
    and not exists (select 1 from notifications n where n.user_id = p_user and n.type = 'thread' and n.href = '/thread/' || p_thread and n.read_at is null);
$$;
revoke execute on function thread_note(uuid, uuid, uuid, text) from public, anon, authenticated;

create or replace function thread_reply_notify() returns trigger
language plpgsql security definer set search_path = public as $$
declare t weekly_threads; par thread_replies; who text; f record;
begin
  select * into t from weekly_threads where id = new.thread_id;
  select coalesce(full_name, 'A member') into who from profiles where id = new.author_id;
  -- whoever posts in a thread follows it
  insert into thread_follows (thread_id, user_id) values (new.thread_id, new.author_id) on conflict do nothing;
  if new.parent_id is not null then
    select * into par from thread_replies where id = new.parent_id;
    perform thread_note(par.author_id, new.author_id, t.id,
      case when new.is_advisor and t.kind = 'wed' then 'An SME Advisor answered your question in “' || t.title || '”'
           else who || ' replied to you in “' || t.title || '”' end);
  end if;
  for f in select user_id from thread_follows where thread_id = new.thread_id and user_id <> new.author_id and user_id is distinct from par.author_id loop
    perform thread_note(f.user_id, new.author_id, t.id, 'New replies in “' || t.title || '”');
  end loop;
  return new;
end $$;
revoke execute on function thread_reply_notify() from public, anon, authenticated;
drop trigger if exists thread_replies_notify on thread_replies;
create trigger thread_replies_notify after insert on thread_replies for each row execute function thread_reply_notify();

create or replace function thread_vote_notify() returns trigger
language plpgsql security definer set search_path = public as $$
declare r thread_replies; t weekly_threads;
begin
  select * into r from thread_replies where id = new.reply_id;
  select * into t from weekly_threads where id = r.thread_id;
  perform thread_note(r.author_id, new.user_id, t.id,
    case when t.kind = 'fri' then 'Someone is interested in your promotion in “' || t.title || '”'
         else 'Someone marked your reply helpful in “' || t.title || '”' end);
  return new;
end $$;
revoke execute on function thread_vote_notify() from public, anon, authenticated;
drop trigger if exists thread_votes_notify on thread_votes;
create trigger thread_votes_notify after insert on thread_votes for each row execute function thread_vote_notify();

-- Ask an Advisor: the member who asked marks the answer that solved it (or takes the mark off)
create or replace function thread_solve(p_answer uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
declare a thread_replies; q thread_replies;
begin
  select * into a from thread_replies where id = p_answer and parent_id is not null and hidden_at is null;
  select * into q from thread_replies where id = a.parent_id;
  if a.id is null or q.author_id is distinct from auth.uid() then raise exception 'Only the member who asked can mark an answer as solved.'; end if;
  update thread_replies set solved_at = null where parent_id = q.id and id <> a.id;
  update thread_replies set solved_at = case when p_on then now() end where id = a.id;
end $$;
revoke execute on function thread_solve(uuid, boolean) from public, anon;
grant execute on function thread_solve(uuid, boolean) to authenticated;

-- replies: anyone can now reply under a reply (Monday, Friday, group check-ins). On Wednesday the Advisors answer,
-- and the member who asked can add one follow-up. Friday promotions carry their structured fields.
drop function if exists thread_reply(uuid, text, uuid);
create or replace function thread_reply(p_thread uuid, p_body text, p_parent uuid default null, p_promo jsonb default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  t weekly_threads; me profiles; par thread_replies; r thread_replies; reasons text[];
  body text := btrim(coalesce(p_body, ''));
  advisor boolean; biz uuid; promo jsonb;
  k text; cs jsonb;
begin
  if auth.uid() is null or not is_active() then raise exception 'Sign in to reply.'; end if;
  select * into me from profiles where id = auth.uid();
  select * into t from weekly_threads where id = p_thread;
  if t.id is null then raise exception 'This thread has ended.'; end if;
  if t.group_id is not null and is_private_group(t.group_id) and not is_group_member(t.group_id) then raise exception 'This thread has ended.'; end if;
  if t.closes_at <= now() and not is_staff() then raise exception 'This thread is archived. A new one opens on its day each week.'; end if;
  if char_length(body) not between 1 and 2000 then raise exception 'Write a reply of up to 2,000 characters.'; end if;
  if (select count(*) from thread_replies where author_id = auth.uid() and created_at > now() - interval '1 hour') >= 20 then
    raise exception 'You can post up to 20 replies an hour. Try again a little later.';
  end if;
  advisor := me.plan = 'advisor' or me.member_type = 'advisor';
  if p_parent is not null then
    select * into par from thread_replies where id = p_parent and thread_id = t.id and parent_id is null and hidden_at is null;
    if par.id is null then raise exception 'That reply isn’t here any more.'; end if;
    if t.kind = 'wed' and not (is_staff() or advisor) then
      if par.author_id <> auth.uid() then raise exception 'On Ask an Advisor, the Advisors answer questions.'; end if;
      if exists (select 1 from thread_replies where parent_id = par.id and author_id = auth.uid()) then
        raise exception 'You’ve already asked your follow-up question. An Advisor will answer it here.';
      end if;
    end if;
  elsif t.kind = 'fri' then
    select c.id into biz from business_team bt join companies c on c.id = bt.company_id
      where bt.user_id = auth.uid() and bt.role in ('owner', 'manager') and c.status = 'published' order by bt.added_at limit 1;
    if exists (select 1 from thread_replies where thread_id = t.id and parent_id is null and author_id = auth.uid())
       or exists (select 1 from held_items where kind = 'thread_reply' and decided_at is null and author_id = auth.uid() and payload ->> 'thread_id' = t.id::text and payload ->> 'parent_id' is null) then
      raise exception 'You’ve posted your promotion for this week. Next one opens on Friday.';
    end if;
    if biz is not null and exists (select 1 from thread_replies where thread_id = t.id and parent_id is null and business_id = biz) then
      raise exception 'Someone on your business page already posted this week’s promotion. Next one opens on Friday.';
    end if;
    -- the structured promotion: short text fields, an http(s) link and an end date within 30 days
    if p_promo is not null then
      promo := '{}'::jsonb;
      foreach k in array array['does', 'helps', 'offer', 'where', 'cta'] loop
        if char_length(coalesce(p_promo ->> k, '')) > 200 then raise exception 'Keep each part of your promotion under 200 characters.'; end if;
        if btrim(coalesce(p_promo ->> k, '')) <> '' then promo := promo || jsonb_build_object(k, btrim(p_promo ->> k)); end if;
      end loop;
      if coalesce(p_promo ->> 'link', '') <> '' then
        if (p_promo ->> 'link') !~* '^https?://[^[:space:]]+$' or char_length(p_promo ->> 'link') > 300 then raise exception 'Add a link that starts with https://'; end if;
        promo := promo || jsonb_build_object('link', p_promo ->> 'link');
      end if;
      if coalesce(p_promo ->> 'ends', '') <> '' then
        if (p_promo ->> 'ends')::date < toronto_week(now()) or (p_promo ->> 'ends')::date > current_date + 30 then
          raise exception 'Choose an end date within the next 30 days.';
        end if;
        promo := promo || jsonb_build_object('ends', (p_promo ->> 'ends')::date);
      end if;
      if biz is not null then promo := promo || jsonb_build_object('biz', (select slug from companies where id = biz)); end if;
    end if;
  end if;
  -- the content rules (0104): a hit is never posted and counts as a strike; "sometimes rude" words go to the team
  cs := cs_check(body);
  if cs ->> 'level' = 'strike' then
    perform cs_record(auth.uid(), 'thread', cs ->> 'rule', body, cs ->> 'hit');
    return jsonb_build_object('blocked', true);
  end if;
  r := row(gen_random_uuid(), t.id, p_parent, auth.uid(), biz, body,
           t.kind = 'group' and auth.uid() = t.host_id, advisor, 0, null, now(), null, promo)::thread_replies;
  reasons := safety_check('reply', auth.uid(), body);
  if cs ->> 'level' = 'review' then reasons := reasons || ('Possibly offensive: ' || (cs ->> 'hit')); end if;
  if cardinality(reasons) > 0 then
    perform safety_hold_reply(r, reasons, 'In “' || t.title || '”');
    return jsonb_build_object('held', true);
  end if;
  insert into thread_replies select r.*;
  return jsonb_build_object('id', r.id);
end $$;
revoke execute on function thread_reply(uuid, text, uuid, jsonb) from public, anon;
grant execute on function thread_reply(uuid, text, uuid, jsonb) to authenticated;

-- ============ 5. Contact details: who sees each one ============
-- Contact details already start hidden (show_* default false). Each shown detail can now be for everyone or
-- only for members connected to someone on the business team: contact_vis = {"email": "connections", ...}.
alter table companies add column if not exists contact_vis jsonb not null default '{}'::jsonb
  check (jsonb_typeof(contact_vis) = 'object');

create or replace function business_contact(cid uuid) returns table (street text, postal text, email text, phone text, whatsapp text)
language sql stable security definer set search_path = public as $$
  with c as (
    select c.*, (is_team(c.id) or is_staff()
                 or exists (select 1 from business_team bt where bt.company_id = c.id and auth.uid() is not null and bt.user_id <> auth.uid() and is_connected(bt.user_id))) as near
    from companies c where c.id = cid
  )
  select case when c.show_address and (coalesce(c.contact_vis ->> 'address', 'public') = 'public' or c.near) then p.street end,
         case when c.show_address and (coalesce(c.contact_vis ->> 'address', 'public') = 'public' or c.near) then p.postal end,
         case when c.show_email and (coalesce(c.contact_vis ->> 'email', 'public') = 'public' or c.near) then p.email end,
         case when c.show_phone and (coalesce(c.contact_vis ->> 'phone', 'public') = 'public' or c.near) then p.phone end,
         case when c.show_whatsapp and (coalesce(c.contact_vis ->> 'whatsapp', 'public') = 'public' or c.near) then p.whatsapp end
  from c join business_private p on p.company_id = c.id
  where (c.status = 'published' or is_team(c.id) or is_staff())
    and hub_server();   -- 0100_hub_guard: only the SME Hub server reads contact details, so they can't be copied in bulk
$$;
grant execute on function business_contact(uuid) to anon, authenticated;

-- ============ 6. Content rules on weekly thread replies (0104) ============
alter table cs_violations drop constraint if exists cs_violations_surface_check;
alter table cs_violations add constraint cs_violations_surface_check check (surface in ('post', 'comment', 'message', 'story', 'blog', 'review', 'thread'));
-- a held reply the team removes is a strike, like a held post (0104 cs_held_decided)
create or replace function cs_held_decided() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.decision in ('remove', 'limit', 'suspend') and old.decision is null and exists (select 1 from unnest(new.reasons) x where x like 'Possibly offensive%') then
    perform cs_record(new.author_id, case new.kind when 'comment' then 'comment' when 'message' then 'message' when 'thread_reply' then 'thread' else 'post' end,
      'team', new.body, replace((select x from unnest(new.reasons) x where x like 'Possibly offensive%' limit 1), 'Possibly offensive: ', ''));
  end if;
  return null;
end $$;
