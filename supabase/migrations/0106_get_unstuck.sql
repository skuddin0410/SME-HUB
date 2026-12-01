-- Update 77: Get unstuck. Ask the forum, talk to an owner like you, book an expert.
-- The forum is the Hub's existing questions (posts of kind 'question') with a topic and an accepted answer. Answers
-- are comments, so content safety, notifications and "new question in my industry" alerts already work.
-- Owner calls are new: an owner offers a few short calls a week on topics they have been through, and another
-- member books one. Book an expert stays the existing Advisor consultations.
-- Safe to run more than once.

-- ---------- topics (the 8 desks from the Ask an Expert Zone) ----------
create or replace function unstuck_topic_ok(t text) returns boolean
language sql immutable as $$
  select t in ('financing', 'tax', 'legal', 'ai', 'marketing', 'hr', 'export', 'esg')
$$;

alter table posts add column if not exists topic text;
alter table posts drop constraint if exists posts_topic_ok;
alter table posts add constraint posts_topic_ok check (topic is null or (kind = 'question' and unstuck_topic_ok(topic)));
alter table posts add column if not exists answer_id uuid references comments (id) on delete set null;
create index if not exists posts_questions on posts (created_at desc) where kind = 'question';
create index if not exists posts_question_topic on posts (topic, created_at desc) where kind = 'question' and topic is not null;

-- an accepted answer must be a comment on that same question (members can't point it anywhere else)
create or replace function posts_answer_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.answer_id is not null and new.answer_id is distinct from old.answer_id then
    if new.kind <> 'question' then raise exception 'unstuck: only a question has an accepted answer'; end if;
    if not exists (select 1 from comments c where c.id = new.answer_id and c.post_id = new.id) then
      raise exception 'unstuck: that answer is not on this question';
    end if;
  end if;
  return new;
end $$;
revoke execute on function posts_answer_guard() from public, anon, authenticated;
drop trigger if exists posts_answer_guard on posts;
create trigger posts_answer_guard before update of answer_id on posts for each row execute function posts_answer_guard();

-- who asked: the author, or (anonymous question) the hidden owner
create or replace function unstuck_asker(p posts) returns uuid
language sql stable security definer set search_path = public as $$
  select coalesce(p.author_id, (select o.owner_id from post_owners o where o.post_id = p.id))
$$;
revoke execute on function unstuck_asker(posts) from public, anon, authenticated;

-- the asker sets the topic of their question (used right after an anonymous question, which has no author)
create or replace function question_topic(p_post uuid, p_topic text) returns void
language plpgsql security definer set search_path = public as $$
declare p posts;
begin
  if auth.uid() is null or not is_active() then raise exception 'unstuck: sign in first'; end if;
  if p_topic is not null and not unstuck_topic_ok(p_topic) then raise exception 'unstuck: pick a topic from the list'; end if;
  select * into p from posts where id = p_post for update;
  if p.id is null or p.kind <> 'question' or p.status <> 'published' then raise exception 'unstuck: this is not a question'; end if;
  if unstuck_asker(p) is distinct from auth.uid() and not is_staff() then raise exception 'unstuck: only the person who asked can change the topic'; end if;
  update posts set topic = p_topic where id = p_post;
end $$;
revoke execute on function question_topic(uuid, text) from public, anon;
grant execute on function question_topic(uuid, text) to authenticated;

-- the asker marks the answer that helped (null clears it); the person who answered is told
create or replace function accept_answer(p_post uuid, p_comment uuid) returns void
language plpgsql security definer set search_path = public as $$
declare p posts; c comments;
begin
  if auth.uid() is null or not is_active() then raise exception 'unstuck: sign in first'; end if;
  select * into p from posts where id = p_post for update;
  if p.id is null or p.kind <> 'question' or p.status <> 'published' then raise exception 'unstuck: this is not a question'; end if;
  if unstuck_asker(p) is distinct from auth.uid() then raise exception 'unstuck: only the person who asked can choose the answer'; end if;
  if p_comment is not null then
    select * into c from comments where id = p_comment and post_id = p_post;
    if c.id is null then raise exception 'unstuck: that answer is not on this question'; end if;
  end if;
  update posts set answer_id = p_comment where id = p_post;
  if c.id is not null and c.author_id <> auth.uid() and p.answer_id is distinct from p_comment then
    -- the asker's name is not shown for an anonymous question
    insert into notifications (user_id, actor_id, type, post_id, href, note)
    values (c.author_id, case when p.is_anonymous then c.author_id else auth.uid() end, 'thread', p.id, '/posts/' || p.id,
            'Your answer was marked as the one that helped');
  end if;
end $$;
revoke execute on function accept_answer(uuid, uuid) from public, anon;
grant execute on function accept_answer(uuid, uuid) to authenticated;

-- ---------- owner calls: the offer ----------
create table if not exists peer_offers (
  user_id uuid primary key references profiles (id) on delete cascade,
  active boolean not null default false,
  topics text[] not null default '{}'
    check (topics <@ array['financing', 'tax', 'legal', 'ai', 'marketing', 'hr', 'export', 'esg']::text[] and cardinality(topics) <= 8),
  been text not null default '' check (char_length(been) <= 160),     -- "Has been through": short, shown on the card
  pitch text not null default '' check (char_length(pitch) <= 160),   -- one line for people deciding to book
  len int not null default 20 check (len in (20, 30)),
  per_week int not null default 3 check (per_week between 1 and 5),
  hours jsonb not null default '{"mon":{"am":false,"pm":false},"tue":{"am":false,"pm":true},"wed":{"am":false,"pm":false},"thu":{"am":true,"pm":false},"sat":{"am":false,"pm":false},"sun":{"am":false,"pm":false},"fri":{"am":false,"pm":false}}'
    check (consult_hours_ok(hours)),
  link text not null default '' check (link = '' or (char_length(link) <= 300 and link ~ '^https://[^\s<>"]+$')),   -- the owner's own meeting link
  updated_at timestamptz not null default now(),
  check (not active or (link <> '' and cardinality(topics) > 0))
);
alter table peer_offers enable row level security;
drop policy if exists "own peer offer" on peer_offers;
create policy "own peer offer" on peer_offers for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid() and is_active());
revoke all on peer_offers from anon, authenticated;
grant select, insert, update on peer_offers to authenticated;

-- ---------- owner calls: the bookings ----------
create table if not exists peer_calls (
  id uuid primary key default gen_random_uuid(),
  peer_id uuid not null references profiles (id) on delete cascade,
  member_id uuid not null references profiles (id) on delete cascade,
  starts_at timestamptz not null,
  minutes int not null check (minutes in (20, 30)),
  topic text not null check (char_length(topic) between 1 and 600),
  post_id uuid references posts (id) on delete set null,
  status text not null default 'booked' check (status in ('booked', 'cancelled')),
  cancelled_by uuid references profiles (id) on delete set null,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  check (peer_id <> member_id)
);
create unique index if not exists peer_calls_slot on peer_calls (peer_id, starts_at) where status = 'booked';
create index if not exists peer_calls_member on peer_calls (member_id, starts_at desc);
alter table peer_calls enable row level security;
drop policy if exists "both people see the call" on peer_calls;
create policy "both people see the call" on peer_calls for select to authenticated
  using (peer_id = auth.uid() or member_id = auth.uid() or is_staff());
revoke all on peer_calls from anon, authenticated;
grant select on peer_calls to authenticated;

-- the CMS keeps Get unstuck's settings in hub_settings (key 'unstuck'). 'manager' was missing here since Update 75,
-- so the Maple hub manager page could not save; it is added too.
alter table hub_settings drop constraint if exists hub_settings_key_check;
alter table hub_settings add constraint hub_settings_key_check
  check (key in ('profiles', 'feed', 'groups', 'blogs', 'hashtags', 'stories', 'automations', 'help', 'mobile', 'manager', 'unstuck'));

-- the team's settings (CMS): free owner calls a month per member, default 2
create or replace function unstuck_free_calls() returns int
language sql stable security definer set search_path = public as $$
  select least(10, greatest(0, coalesce((select (value ->> 'freeCalls')::int from hub_settings where key = 'unstuck'), 2)))
$$;

-- every rule a booking must meet (Toronto time, 9 to 12 and 1 to 5, a 10-minute gap between calls)
create or replace function peer_check(p_peer uuid, p_member uuid, p_start timestamptz) returns peer_offers
language plpgsql stable security definer set search_path = public as $$
declare o peer_offers; loc timestamp; m int; dk text; ok boolean := false; b int; e int; wk timestamp;
begin
  if p_member is null or p_peer is null or p_member = p_peer then raise exception 'unstuck: you can’t book yourself'; end if;
  select * into o from peer_offers where user_id = p_peer;
  if o.user_id is null or not o.active or is_suspended(p_peer)
     or not exists (select 1 from profiles where id = p_peer and status = 'active') then
    raise exception 'unstuck: this owner isn’t taking calls right now';
  end if;
  if blocked_between(p_member, p_peer) then raise exception 'unstuck: that time is no longer available'; end if;
  if p_start < now() + interval '12 hours' then raise exception 'unstuck: that time is too soon. Pick a later one'; end if;
  if p_start > now() + interval '14 days' then raise exception 'unstuck: pick a time in the next 2 weeks'; end if;
  loc := p_start at time zone 'America/Toronto';
  if extract(second from loc) <> 0 then raise exception 'unstuck: that time is no longer available'; end if;
  m := extract(hour from loc)::int * 60 + extract(minute from loc)::int;
  dk := (array['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'])[extract(dow from loc)::int + 1];
  foreach b in array array[540, 780] loop
    e := case when b = 540 then 720 else 1020 end;
    if ((o.hours -> dk ->> case when b = 540 then 'am' else 'pm' end)::boolean)
       and m >= b and m + o.len <= e and (m - b) % (o.len + 10) = 0 then ok := true; end if;
  end loop;
  if not ok then raise exception 'unstuck: that time is no longer available'; end if;
  if exists (select 1 from peer_calls c where c.peer_id = p_peer and c.status = 'booked'
             and c.starts_at < p_start + make_interval(mins => o.len + 10) and c.starts_at + make_interval(mins => c.minutes + 10) > p_start) then
    raise exception 'unstuck: someone just booked that time. Pick another';
  end if;
  wk := date_trunc('week', loc);
  if (select count(*) from peer_calls c where c.peer_id = p_peer and c.status = 'booked'
      and date_trunc('week', c.starts_at at time zone 'America/Toronto') = wk) >= o.per_week then
    raise exception 'unstuck: this owner is fully booked that week. Pick another week';
  end if;
  return o;
end $$;
revoke execute on function peer_check(uuid, uuid, timestamptz) from public, anon, authenticated;

create or replace function peer_book(p_peer uuid, p_start timestamptz, p_topic text, p_post uuid default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); o peer_offers; v_id uuid; v_topic text := left(btrim(coalesce(p_topic, '')), 600); v_free int := unstuck_free_calls();
begin
  if me is null or not is_active() or is_suspended(me) then raise exception 'unstuck: sign in to book a call'; end if;
  if v_topic = '' then raise exception 'unstuck: write a line about what you want to talk about'; end if;
  o := peer_check(p_peer, me, p_start);
  if exists (select 1 from peer_calls where member_id = me and peer_id = p_peer and status = 'booked' and starts_at > now()) then
    raise exception 'unstuck: you already have a call booked with this owner';
  end if;
  if (select count(*) from peer_calls where member_id = me and status = 'booked' and starts_at > now()) >= 3 then
    raise exception 'unstuck: you can have up to 3 upcoming owner calls';
  end if;
  if (select count(*) from peer_calls where member_id = me and status = 'booked'
      and date_trunc('month', created_at at time zone 'America/Toronto') = date_trunc('month', now() at time zone 'America/Toronto')) >= v_free then
    raise exception 'unstuck: you have used your % free owner calls this month', v_free;
  end if;
  if p_post is not null and not exists (select 1 from posts where id = p_post and kind = 'question') then p_post := null; end if;
  insert into peer_calls (peer_id, member_id, starts_at, minutes, topic, post_id) values (p_peer, me, p_start, o.len, v_topic, p_post) returning id into v_id;
  insert into notifications (user_id, actor_id, type, href, note)
  values (p_peer, me, 'consult', '/unstuck/calls',
          left('owner call booked for ' || to_char(p_start at time zone 'America/Toronto', 'Dy, Mon FMDD · FMHH12:MI am') || ' ET', 200));
  return v_id;
end $$;
revoke execute on function peer_book(uuid, timestamptz, text, uuid) from public, anon;
grant execute on function peer_book(uuid, timestamptz, text, uuid) to authenticated;

create or replace function peer_cancel(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare c peer_calls; me uuid := auth.uid();
begin
  select * into c from peer_calls where id = p_id and status = 'booked' for update;
  if c.id is null or (me is distinct from c.member_id and me is distinct from c.peer_id) then raise exception 'unstuck: no call to cancel'; end if;
  if c.starts_at < now() then raise exception 'unstuck: this call has already started'; end if;
  update peer_calls set status = 'cancelled', cancelled_by = me, cancelled_at = now() where id = p_id;
  insert into notifications (user_id, actor_id, type, href, note)
  values (case when me = c.member_id then c.peer_id else c.member_id end, me, 'consult', '/unstuck/calls',
          left('owner call cancelled: ' || to_char(c.starts_at at time zone 'America/Toronto', 'Dy, Mon FMDD · FMHH12:MI am') || ' ET', 200));
end $$;
revoke execute on function peer_cancel(uuid) from public, anon;
grant execute on function peer_cancel(uuid) to authenticated;

-- the owners a member can book: open offers only, never their meeting link, never the bookers' names
create or replace function peer_directory(p_topic text default null) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x order by x ->> 'name'), '[]'::jsonb) from (
    select jsonb_build_object(
      'id', p.id, 'name', p.full_name, 'avatar', p.avatar_url, 'headline', p.headline, 'location', p.location,
      'industry', nullif(d.core ->> 'industry', ''),
      'topics', o.topics, 'been', o.been, 'pitch', o.pitch, 'len', o.len, 'perWeek', o.per_week, 'hours', o.hours,
      'taken', coalesce((select jsonb_agg(jsonb_build_array(c.starts_at, c.minutes)) from peer_calls c
                         where c.peer_id = o.user_id and c.status = 'booked' and c.starts_at > now() - interval '1 day'), '[]'::jsonb)
    ) x
    from peer_offers o
    join profiles p on p.id = o.user_id and p.status = 'active'
    left join profile_details d on d.user_id = o.user_id
    where o.active and auth.uid() is not null and o.user_id <> auth.uid()
      and not is_suspended(o.user_id) and not blocked_between(auth.uid(), o.user_id)
      and (p_topic is null or p_topic = any (o.topics))
    limit 200
  ) s
$$;
revoke execute on function peer_directory(text) from public, anon;
grant execute on function peer_directory(text) to authenticated;

-- my owner calls, both ways; the meeting link only for the two people on the call
create or replace function my_peer_calls() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id, 'startsAt', c.starts_at, 'minutes', c.minutes, 'topic', c.topic, 'postId', c.post_id, 'status', c.status,
    'mine', c.peer_id = auth.uid(),
    'other', jsonb_build_object('id', p.id, 'name', p.full_name, 'avatar', p.avatar_url, 'headline', p.headline),
    'link', case when c.status = 'booked' then o.link end
  ) order by c.starts_at desc), '[]'::jsonb)
  from peer_calls c
  join profiles p on p.id = case when c.peer_id = auth.uid() then c.member_id else c.peer_id end
  left join peer_offers o on o.user_id = c.peer_id
  where auth.uid() is not null and (c.peer_id = auth.uid() or c.member_id = auth.uid())
    and c.starts_at > now() - interval '60 days'
$$;
revoke execute on function my_peer_calls() from public, anon;
grant execute on function my_peer_calls() to authenticated;

-- the team's numbers for the CMS page
create or replace function unstuck_stats() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_staff() then raise exception 'unstuck: team only'; end if;
  return jsonb_build_object(
    'questions7', (select count(*) from posts where kind = 'question' and status = 'published' and created_at > now() - interval '7 days'),
    'waiting', (select count(*) from posts p where p.kind = 'question' and p.status = 'published' and p.hidden_at is null
                and p.created_at < now() - interval '48 hours' and p.created_at > now() - interval '30 days'
                and not exists (select 1 from comments c where c.post_id = p.id)),
    'answered30', (select count(*) from posts where kind = 'question' and answer_id is not null and created_at > now() - interval '30 days'),
    'owners', (select count(*) from peer_offers where active),
    'booked30', (select count(*) from peer_calls where status = 'booked' and created_at > now() - interval '30 days'),
    'cancelled30', (select count(*) from peer_calls where status = 'cancelled' and created_at > now() - interval '30 days'));
end $$;
revoke execute on function unstuck_stats() from public, anon;
grant execute on function unstuck_stats() to authenticated;
