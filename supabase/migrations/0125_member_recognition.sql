-- Member Recognition (Dec 5, SK): points for contributions members value, levels, a Top Contributors leaderboard,
-- and rewards that run on the Workflows engine (migration 0124).
--
--   point_events          every point, with its date, reason and source, so a member can see how they got their total
--   member_recognition    each member's total and level (kept up to date from point_events)
--   recognition_levels    the 9 levels; names and thresholds are editable, with a preview before saving
--   level_changes         each level a member has reached, once, so a reward is never sent twice
--   member_rewards        the perks a member received (thank-you, event invitation, access, discount)
--   comment_reactions     likes on comments (new): a like on a comment earns its author a point too
--
-- Rules: one point to the author the first time another member likes their post or comment. Self-likes and
-- automated accounts never earn. Unliking and liking again never earns a second point, and a removed like or
-- removed content keeps the point. Level changes are a workflow trigger, and the level an audience filter.
-- Safe to run more than once.

-- ============================================================ 1. settings, levels, flags
create table if not exists recognition_settings (
  id int primary key default 1 check (id = 1),
  enabled boolean not null default true,           -- switch recognition off for everyone
  leaderboard_on boolean not null default true,    -- hide the Top Contributors leaderboard from members
  exclude_staff boolean not null default true,     -- keep team accounts off the leaderboard
  updated_at timestamptz not null default now(),
  updated_by uuid references profiles (id) on delete set null
);
insert into recognition_settings (id) values (1) on conflict (id) do nothing;
alter table recognition_settings enable row level security;
drop policy if exists "recognition settings readable" on recognition_settings;
create policy "recognition settings readable" on recognition_settings for select to anon, authenticated using (true);
drop policy if exists "recognition settings: team" on recognition_settings;
create policy "recognition settings: team" on recognition_settings for update to authenticated using (is_staff()) with check (is_staff());
revoke all on recognition_settings from anon, authenticated;
grant select on recognition_settings to anon, authenticated;
grant update on recognition_settings to authenticated;
create index if not exists recognition_settings_updated_by on recognition_settings (updated_by);

create table if not exists recognition_levels (
  level smallint primary key check (level between 1 and 9),
  name text not null check (char_length(name) between 1 and 40),
  min_points int not null check (min_points >= 0),
  unique (min_points)
);
insert into recognition_levels (level, name, min_points) values
  (1, 'Member', 0), (2, 'Participant', 10), (3, 'Contributor', 25), (4, 'Regular', 50), (5, 'Helper', 100),
  (6, 'Mentor', 200), (7, 'Leader', 350), (8, 'Champion', 600), (9, 'Legend', 1000)
on conflict (level) do nothing;
alter table recognition_levels enable row level security;
drop policy if exists "levels readable" on recognition_levels;
create policy "levels readable" on recognition_levels for select to anon, authenticated using (true);
revoke all on recognition_levels from anon, authenticated;
grant select on recognition_levels to anon, authenticated;

-- automated accounts (bots, imports) never give or earn points; the team marks them
alter table profiles add column if not exists is_automated boolean not null default false;
-- "Hide my ranking": off the leaderboard, own progress still visible to the member
alter table member_settings add column if not exists hide_ranking boolean not null default false;

-- ============================================================ 2. comment likes
create table if not exists comment_reactions (
  comment_id uuid not null references comments (id) on delete cascade,
  user_id uuid not null references profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (comment_id, user_id)
);
create index if not exists comment_reactions_user on comment_reactions (user_id);
alter table comment_reactions enable row level security;
drop policy if exists "comment likes readable" on comment_reactions;
create policy "comment likes readable" on comment_reactions for select using (exists (select 1 from comments c where c.id = comment_id));
drop policy if exists "comment likes: own" on comment_reactions;
create policy "comment likes: own" on comment_reactions for insert to authenticated
  with check (user_id = (select auth.uid()) and is_active() and exists (select 1 from comments c where c.id = comment_id));
drop policy if exists "comment likes: remove own" on comment_reactions;
create policy "comment likes: remove own" on comment_reactions for delete to authenticated using (user_id = (select auth.uid()));
revoke all on comment_reactions from anon, authenticated;
grant select on comment_reactions to anon, authenticated;
grant insert, delete on comment_reactions to authenticated;

-- counts and my likes for a list of comments
create or replace function comment_like_info(p_ids uuid[]) returns table (comment_id uuid, likes int, mine boolean)
language sql stable security definer set search_path = public as $$
  select c.id, (select count(*)::int from comment_reactions r where r.comment_id = c.id),
         exists (select 1 from comment_reactions r where r.comment_id = c.id and r.user_id = (select auth.uid()))
  from unnest(p_ids) i(id) join comments c on c.id = i.id
$$;
revoke all on function comment_like_info(uuid[]) from public;
grant execute on function comment_like_info(uuid[]) to anon, authenticated;

-- ============================================================ 3. the ledger
create table if not exists point_events (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references profiles (id) on delete cascade,
  points int not null check (points between -10000 and 10000 and points <> 0),
  source text not null check (source in ('like', 'import', 'staff', 'reversal', 'workflow')),
  reason text not null default '' check (char_length(reason) <= 300),
  item_type text check (item_type in ('post', 'comment')),
  item_id uuid,                                    -- kept even if the post or comment is removed later
  liker_id uuid references profiles (id) on delete set null,
  awarded_by uuid references profiles (id) on delete set null,
  workflow_id uuid references workflows (id) on delete set null,
  reverses uuid references point_events (id) on delete set null,
  earned_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
-- one point per liker per item, ever (live likes and imported likes share it)
create unique index if not exists point_events_one_like on point_events (liker_id, item_type, item_id) where source in ('like', 'import');
create unique index if not exists point_events_one_reversal on point_events (reverses) where reverses is not null;
create index if not exists point_events_member on point_events (member_id, earned_at desc);
create index if not exists point_events_earned on point_events (earned_at);
create index if not exists point_events_liker on point_events (liker_id);
create index if not exists point_events_awarded_by on point_events (awarded_by);
create index if not exists point_events_workflow on point_events (workflow_id);
alter table point_events enable row level security;
drop policy if exists "points: own or team" on point_events;
create policy "points: own or team" on point_events for select to authenticated using (member_id = (select auth.uid()) or is_staff());
revoke all on point_events from anon, authenticated;
grant select on point_events to authenticated;

create table if not exists member_recognition (
  member_id uuid primary key references profiles (id) on delete cascade,
  total int not null default 0,
  level smallint not null default 1,
  updated_at timestamptz not null default now()
);
alter table member_recognition enable row level security;
drop policy if exists "recognition: own or team" on member_recognition;
create policy "recognition: own or team" on member_recognition for select to authenticated using (member_id = (select auth.uid()) or is_staff());
revoke all on member_recognition from anon, authenticated;
grant select on member_recognition to authenticated;

create table if not exists level_changes (
  member_id uuid not null references profiles (id) on delete cascade,
  level smallint not null,
  reached_at timestamptz not null default now(),
  silent boolean not null default false,          -- reached during an import or a threshold change: no notice, no reward
  primary key (member_id, level)
);
alter table level_changes enable row level security;
drop policy if exists "level changes: own or team" on level_changes;
create policy "level changes: own or team" on level_changes for select to authenticated using (member_id = (select auth.uid()) or is_staff());
revoke all on level_changes from anon, authenticated;
grant select on level_changes to authenticated;

create table if not exists member_rewards (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references profiles (id) on delete cascade,
  kind text not null check (kind in ('thank_you', 'event_invite', 'course_access', 'group_access', 'discount', 'badge', 'points')),
  title text not null check (char_length(title) between 1 and 160),
  body text not null default '' check (char_length(body) <= 1000),
  href text check (href is null or href ~ '^/[A-Za-z0-9/_-]*$'),
  code text check (code is null or char_length(code) <= 60),
  milestone text not null default '',
  run_id uuid references wf_runs (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists member_rewards_member on member_rewards (member_id, created_at desc);
create index if not exists member_rewards_run on member_rewards (run_id);
alter table member_rewards enable row level security;
drop policy if exists "rewards: own or team" on member_rewards;
create policy "rewards: own or team" on member_rewards for select to authenticated using (member_id = (select auth.uid()) or is_staff());
revoke all on member_rewards from anon, authenticated;
grant select on member_rewards to authenticated;

-- existing discounts the team can hand out as a reward (the code is never public)
create table if not exists recognition_discounts (
  key text primary key check (key ~ '^[a-z0-9-]{2,40}$'),
  label text not null check (char_length(label) between 1 and 80),
  code text not null check (char_length(code) between 1 and 60),
  active boolean not null default true
);
alter table recognition_discounts enable row level security;
drop policy if exists "discounts: team" on recognition_discounts;
create policy "discounts: team" on recognition_discounts for all to authenticated using (is_staff()) with check (is_staff());
revoke all on recognition_discounts from anon, authenticated;
grant select, insert, update, delete on recognition_discounts to authenticated;

alter table notifications drop constraint if exists notifications_type_check;
alter table notifications add constraint notifications_type_check check (type in ('like', 'comment', 'connection_request', 'connection_accepted', 'course_feedback', 'course_submission', 'sale_enquiry', 'deadline', 'match_booked', 'advisor_booking', 'advisor_cancel', 'lead', 'event', 'consult', 'group_question', 'post_type', 'thread', 'repost', 'mention', 'workflow', 'recognition'));

-- level reached is a workflow trigger
alter table workflows drop constraint if exists workflows_trigger_check;
alter table workflows add constraint workflows_trigger_check check (trigger in ('', 'member_joined', 'tag_added', 'exhibitor_confirmed', 'event_registered', 'course_completed', 'reports_reached', 'attendance_confirmed', 'level_reached'));

-- ============================================================ 4. points and levels
create or replace function rec_on() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select enabled from recognition_settings where id = 1), true)
$$;

create or replace function rec_level_for(p_total int) returns smallint language sql stable security definer set search_path = public as $$
  select coalesce((select level from recognition_levels where min_points <= p_total order by min_points desc limit 1), 1)::smallint
$$;

-- Recount a member. Levels reached for the first time are recorded once; unless silent, the member is told and the
-- "level reached" workflows start (each level once, ever).
create or replace function rec_refresh(p_member uuid, p_silent boolean default false) returns void
language plpgsql security definer set search_path = public as $$
declare tot int; old smallint; nl smallint; lv smallint; nm text; added int;
begin
  select coalesce(sum(points), 0) into tot from point_events where member_id = p_member;
  select level into old from member_recognition where member_id = p_member;
  nl := rec_level_for(greatest(tot, 0));
  insert into member_recognition (member_id, total, level, updated_at) values (p_member, tot, nl, now())
    on conflict (member_id) do update set total = excluded.total, level = excluded.level, updated_at = now();
  if nl > coalesce(old, 1) then
    for lv in (coalesce(old, 1) + 1)..nl loop
      insert into level_changes (member_id, level, silent) values (p_member, lv, p_silent) on conflict do nothing;
      get diagnostics added = row_count;
      if added = 1 and not p_silent then
        nm := (select name from recognition_levels where level = lv);
        insert into notifications (user_id, actor_id, type, note, href)
          values (p_member, p_member, 'recognition', left('You reached ' || nm || '! See what earned it in My rewards.', 200), '/rewards');
        perform wf_emit('level_reached', p_member, p_member || ':' || lv, jsonb_build_object('level', lv, 'level_name', nm));
      end if;
    end loop;
  end if;
end $$;

-- a like on a post or comment: one point to the author, once per liker per item
create or replace function rec_award_like(p_author uuid, p_liker uuid, p_type text, p_item uuid, p_at timestamptz, p_import boolean) returns boolean
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if p_author is null or p_liker is null or p_author = p_liker then return false; end if;
  if exists (select 1 from profiles where id in (p_author, p_liker) and (is_automated or is_sample)) then return false; end if;
  insert into point_events (member_id, points, source, reason, item_type, item_id, liker_id, earned_at)
    values (p_author, 1, case when p_import then 'import' else 'like' end,
            case when p_type = 'post' then 'A member liked your post' else 'A member liked your comment' end, p_type, p_item, p_liker, p_at)
    on conflict do nothing;
  get diagnostics n = row_count;
  return n = 1;
end $$;

create or replace function rec_on_post_like() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if rec_on() and rec_award_like((select author_id from posts where id = new.post_id), new.user_id, 'post', new.post_id, new.created_at, false) then
    perform rec_refresh((select author_id from posts where id = new.post_id));
  end if;
  return null;
end $$;
drop trigger if exists rec_post_like on reactions;
create trigger rec_post_like after insert on reactions for each row execute function rec_on_post_like();

create or replace function rec_on_comment_like() returns trigger language plpgsql security definer set search_path = public as $$
declare a uuid;
begin
  select author_id into a from comments where id = new.comment_id;
  if rec_on() and rec_award_like(a, new.user_id, 'comment', new.comment_id, new.created_at, false) then perform rec_refresh(a); end if;
  return null;
end $$;
drop trigger if exists rec_comment_like on comment_reactions;
create trigger rec_comment_like after insert on comment_reactions for each row execute function rec_on_comment_like();

-- ============================================================ 5. the team: bonus points, reversals, levels, import
create or replace function rec_adjust(p_member uuid, p_points int, p_reason text) returns uuid
language plpgsql security definer set search_path = public as $$
declare rid uuid;
begin
  if not is_staff() then raise exception 'Only the team can award points'; end if;
  if coalesce(btrim(p_reason), '') = '' then raise exception 'Give a reason the member will see'; end if;
  if p_points = 0 or abs(p_points) > 1000 then raise exception 'Points must be between -1000 and 1000, and not 0'; end if;
  insert into point_events (member_id, points, source, reason, awarded_by) values (p_member, p_points, 'staff', left(btrim(p_reason), 300), (select auth.uid()))
    returning id into rid;
  perform rec_refresh(p_member);
  perform cms_log('recognition.adjust', 'profiles', p_member::text, jsonb_build_object('points', p_points, 'reason', p_reason));
  return rid;
end $$;

-- take back one award (a bonus, a workflow award, or a like point), with a reason; only once
create or replace function rec_reverse(p_event uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare e point_events;
begin
  if not is_staff() then raise exception 'Only the team can reverse points'; end if;
  select * into e from point_events where id = p_event;
  if e.id is null or e.source = 'reversal' then raise exception 'That award can’t be reversed'; end if;
  if coalesce(btrim(p_reason), '') = '' then raise exception 'Give a reason the member will see'; end if;
  insert into point_events (member_id, points, source, reason, awarded_by, reverses)
    values (e.member_id, -e.points, 'reversal', left('Reversed: ' || btrim(p_reason), 300), (select auth.uid()), e.id);
  perform rec_refresh(e.member_id);
  perform cms_log('recognition.reverse', 'profiles', e.member_id::text, jsonb_build_object('event', p_event, 'reason', p_reason));
exception when unique_violation then raise exception 'That award was already reversed';
end $$;

-- how many members would move up or down with new thresholds (nothing is saved)
create or replace function rec_levels_preview(p jsonb) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare up int; down int; per jsonb;
begin
  if not is_staff() then raise exception 'Only the team can change levels'; end if;
  with nl as (select (x->>'level')::smallint as level, x->>'name' as name, (x->>'min_points')::int as min_points from jsonb_array_elements(p) x),
       m as (select r.member_id, r.level as old, coalesce((select level from nl where nl.min_points <= r.total order by nl.min_points desc limit 1), 1) as new from member_recognition r)
  select count(*) filter (where new > old), count(*) filter (where new < old),
         (select coalesce(jsonb_agg(jsonb_build_object('level', nl.level, 'name', nl.name, 'before', (select count(*) from m where m.old = nl.level), 'after', (select count(*) from m where m.new = nl.level)) order by nl.level), '[]') from nl)
    into up, down, per from m;
  return jsonb_build_object('up', up, 'down', down, 'levels', per);
end $$;

-- save names and thresholds; members are recounted without new notices or rewards (points stay as they are)
create or replace function rec_levels_save(p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare x jsonb; prev int := -1; i int := 0; m record;
begin
  if not is_staff() then raise exception 'Only the team can change levels'; end if;
  if jsonb_array_length(p) <> 9 then raise exception 'There must be 9 levels'; end if;
  for x in select v from jsonb_array_elements(p) v order by (v->>'level')::int loop
    i := i + 1;
    if (x->>'level')::int <> i then raise exception 'Levels must be numbered 1 to 9'; end if;
    if coalesce(btrim(x->>'name'), '') = '' then raise exception 'Every level needs a name'; end if;
    if i = 1 and (x->>'min_points')::int <> 0 then raise exception 'The first level starts at 0 points'; end if;
    if (x->>'min_points')::int <= prev then raise exception 'Each level needs more points than the one before'; end if;
    prev := (x->>'min_points')::int;
  end loop;
  -- move thresholds out of the way first (they must stay unique)
  update recognition_levels set min_points = min_points + 1000000;
  update recognition_levels l set name = left(btrim(v->>'name'), 40), min_points = (v->>'min_points')::int
    from jsonb_array_elements(p) v where l.level = (v->>'level')::int;
  for m in select member_id from member_recognition loop perform rec_refresh(m.member_id, true); end loop;
  perform cms_log('recognition.levels', 'recognition_levels', null, jsonb_build_object('levels', p));
end $$;

-- one-time import of past likes: preview, then run. Uses the original like dates, sends nothing.
create or replace function rec_import_preview() returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not is_staff() then null else (
    select jsonb_build_object('likes', count(*), 'members', count(distinct p.author_id), 'oldest', min(r.created_at))
      from reactions r join posts p on p.id = r.post_id join profiles a on a.id = p.author_id join profiles l on l.id = r.user_id
     where p.author_id <> r.user_id and not a.is_automated and not l.is_automated and not a.is_sample and not l.is_sample
       and not exists (select 1 from point_events e where e.liker_id = r.user_id and e.item_type = 'post' and e.item_id = r.post_id and e.source in ('like', 'import'))) end
$$;

create or replace function rec_import_run() returns jsonb
language plpgsql security definer set search_path = public as $$
declare n int := 0; x record; m record;
begin
  if not is_staff() then raise exception 'Only the team can import'; end if;
  for x in select r.post_id, r.user_id, r.created_at, p.author_id from reactions r join posts p on p.id = r.post_id loop
    if rec_award_like(x.author_id, x.user_id, 'post', x.post_id, x.created_at, true) then n := n + 1; end if;
  end loop;
  for m in select distinct member_id from point_events where source = 'import' loop perform rec_refresh(m.member_id, true); end loop;
  perform cms_log('recognition.import', 'point_events', null, jsonb_build_object('points', n));
  return jsonb_build_object('imported', n);
end $$;

-- ============================================================ 6. what members see
create or replace function rec_levels_of(p_ids uuid[]) returns table (member_id uuid, level smallint, name text)
language sql stable security definer set search_path = public as $$
  select i.id, coalesce(r.level, 1)::smallint, l.name
    from unnest(p_ids) i(id) left join member_recognition r on r.member_id = i.id join recognition_levels l on l.level = coalesce(r.level, 1)
   where rec_on()
$$;

-- the Recognition section on a profile: level, points, progress in plain words, badges (own perks: only to the member)
create or replace function rec_profile(p_member uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare tot int; lv smallint; cur recognition_levels; nxt recognition_levels; mine boolean := p_member = (select auth.uid());
begin
  if not rec_on() then return null; end if;
  if exists (select 1 from blocks where (blocker_id = p_member and blocked_id = (select auth.uid())) or (blocker_id = (select auth.uid()) and blocked_id = p_member)) then return null; end if;
  select coalesce(total, 0), coalesce(level, 1) into tot, lv from (select 1) x left join member_recognition r on r.member_id = p_member;
  select * into cur from recognition_levels where level = lv;
  select * into nxt from recognition_levels where level = lv + 1;
  return jsonb_build_object(
    'level', lv, 'name', cur.name, 'points', greatest(tot, 0),
    'next', nxt.name, 'next_at', nxt.min_points, 'to_next', case when nxt.level is null then null else greatest(nxt.min_points - tot, 0) end,
    'pct', case when nxt.level is null then 100 else least(100, greatest(0, round(100.0 * (tot - cur.min_points) / greatest(nxt.min_points - cur.min_points, 1)))) end,
    'badges', (select coalesce(jsonb_agg(jsonb_build_object('label', b.label, 'at', b.awarded_at) order by b.awarded_at desc), '[]') from member_badges b where b.member_id = p_member),
    'perks', case when mine then (select coalesce(jsonb_agg(jsonb_build_object('title', w.title, 'href', w.href, 'kind', w.kind) order by w.created_at desc), '[]')
                                    from member_rewards w where w.member_id = p_member and w.kind in ('event_invite', 'course_access', 'group_access', 'discount')) end,
    'hidden_ranking', case when mine then coalesce((select hide_ranking from member_settings where member_id = p_member), false) end);
end $$;

-- Top Contributors: points earned in the period. Signed-in members only. Privacy, blocks and the team's choices apply.
create or replace function rec_leaderboard(p_period text) returns table (rank int, member_id uuid, full_name text, avatar_url text, headline text, points int, is_me boolean)
language sql stable security definer set search_path = public as $$
  with cfg as (select * from recognition_settings where id = 1),
  since as (select case p_period when '7d' then now() - interval '7 days' when '30d' then now() - interval '30 days' else '-infinity'::timestamptz end as t),
  pts as (
    select e.member_id, sum(e.points)::int as pts, max(e.earned_at) as last
      from point_events e, since where e.earned_at >= since.t group by e.member_id),
  ok as (
    select p.member_id, p.pts, p.last from pts p join profiles pr on pr.id = p.member_id, cfg
     where p.pts > 0 and pr.status = 'active' and not pr.is_automated and not pr.is_sample
       and not coalesce((select hide_ranking from member_settings s where s.member_id = p.member_id), false)
       and p.member_id not in (select hidden_member_ids())
       and not (cfg.exclude_staff and exists (select 1 from team_roles t where t.user_id = p.member_id))
       and not exists (select 1 from blocks b where (b.blocker_id = p.member_id and b.blocked_id = (select auth.uid())) or (b.blocker_id = (select auth.uid()) and b.blocked_id = p.member_id))),
  ranked as (select ok.*, (rank() over (order by ok.pts desc))::int as rk, row_number() over (order by ok.pts desc, ok.last asc, ok.member_id) as rn from ok)
  select r.rk, r.member_id, pr.full_name, pr.avatar_url, pr.headline, r.pts, r.member_id = (select auth.uid())
    from ranked r join profiles pr on pr.id = r.member_id, cfg
   where (select auth.uid()) is not null and cfg.enabled and (cfg.leaderboard_on or is_staff())
     and (r.rn <= 10 or r.member_id = (select auth.uid()))
   order by r.rn
$$;

-- my history: every point with its date, reason and source; the page decides which items the member can still open
create or replace function rec_my_history(p_limit int default 200) returns table (id uuid, points int, source text, reason text, earned_at timestamptz, item_type text, item_id uuid, liker text)
language sql stable security definer set search_path = public as $$
  select e.id, e.points, e.source, e.reason, e.earned_at, e.item_type, e.item_id,
         case when e.liker_id is not null and not exists (select 1 from blocks b where b.blocker_id = e.liker_id and b.blocked_id = e.member_id) then (select full_name from profiles where id = e.liker_id) end
    from point_events e where e.member_id = (select auth.uid()) order by e.earned_at desc, e.created_at desc limit least(p_limit, 500)
$$;

create or replace function rec_set_hide_ranking(p_hide boolean) returns void
language sql security definer set search_path = public as $$
  insert into member_settings (member_id, hide_ranking) values ((select auth.uid()), p_hide)
    on conflict (member_id) do update set hide_ranking = excluded.hide_ranking
$$;

-- ============================================================ 7. Workflows: level filter, reward steps
create or replace function wf_matches_more(p_member uuid, f jsonb) returns boolean
language sql stable security definer set search_path = public as $$
  select (coalesce(f->>'min_level', '') = '' or coalesce((select level from member_recognition where member_id = p_member), 1) >= (f->>'min_level')::int)
     and (coalesce(f->>'max_level', '') = '' or coalesce((select level from member_recognition where member_id = p_member), 1) <= (f->>'max_level')::int)
$$;

create or replace function wf_more_kinds() returns text[] language sql immutable as $$
  select array['award_points', 'thank_you', 'event_invite', 'course_access', 'discount']
$$;

create or replace function wf_act_more(st jsonb, r wf_runs, p_dry boolean, p_key text) returns table (status text, reason text)
language plpgsql security definer set search_path = public as $$
declare
  k text := st->>'k';
  pts int;
  txt text;
  ev record;
  co record;
  dc recognition_discounts;
  ms text := coalesce(r.ctx->>'level', r.ctx->>'course_id', r.ctx->>'event_id', '');
begin
  if k = 'award_points' then
    pts := coalesce((st->>'points')::int, 0);
    if pts = 0 then return query select 'failed', 'No points set'; return; end if;
    if not rec_on() then return query select 'skipped', 'Member Recognition is switched off'; return; end if;
    if p_dry then return query select 'done', 'Would award ' || pts || ' point(s): ' || coalesce(nullif(st->>'reason', ''), 'Workflow reward'); return; end if;
    insert into point_events (member_id, points, source, reason, workflow_id) values (r.member_id, pts, 'workflow', left(coalesce(nullif(st->>'reason', ''), 'Workflow reward'), 300), r.workflow_id);
    insert into wf_sends values (r.id, p_key);
    perform rec_refresh(r.member_id);
    return query select 'done', 'Awarded ' || pts || ' point(s)'; return;

  elsif k = 'thank_you' then
    txt := wf_render(st->>'text', r.member_id, r.ctx || jsonb_build_object('event_id', r.event_id, 'company_id', r.company_id));
    if coalesce(btrim(txt), '') = '' then return query select 'failed', 'The thank-you is empty'; return; end if;
    if p_dry then return query select 'done', 'Would send a personal thank-you: ' || left(txt, 300); return; end if;
    insert into member_rewards (member_id, kind, title, body, href, milestone, run_id) values (r.member_id, 'thank_you', 'A thank-you from the SME Hub team', left(txt, 1000), '/rewards', ms, r.id);
    insert into notifications (user_id, actor_id, type, note, href) values (r.member_id, coalesce((select sender_id from wf_settings where id = 1), r.member_id), 'recognition', left(txt, 200), '/rewards');
    insert into wf_sends values (r.id, p_key);
    return query select 'done', 'Thank-you sent'; return;

  elsif k = 'event_invite' then
    select id, slug, title, starts_at, cancelled_at into ev from hub_events where id = nullif(st->>'event', '')::uuid;
    if ev.id is null then return query select 'failed', 'No event attached to the invitation yet'; return; end if;
    if ev.cancelled_at is not null then return query select 'skipped', 'The event was cancelled'; return; end if;
    if p_dry then return query select 'done', 'Would invite them to “' || ev.title || '”'; return; end if;
    insert into member_rewards (member_id, kind, title, body, href, milestone, run_id)
      values (r.member_id, 'event_invite', 'You’re invited: ' || left(ev.title, 140), coalesce(left(wf_render(st->>'text', r.member_id, r.ctx), 1000), ''), '/events/' || ev.slug, ms, r.id);
    insert into notifications (user_id, actor_id, type, note, href) values (r.member_id, coalesce((select sender_id from wf_settings where id = 1), r.member_id), 'recognition', left('You’re invited: ' || ev.title, 200), '/events/' || ev.slug);
    insert into wf_sends values (r.id, p_key);
    return query select 'done', 'Invited to “' || ev.title || '”'; return;

  elsif k = 'course_access' then
    select id, slug, title into co from courses where id = nullif(st->>'course', '')::uuid;
    if co.id is null then return query select 'failed', 'No course chosen'; return; end if;
    if exists (select 1 from enrolments where member_id = r.member_id and course_id = co.id) then
      if not p_dry then insert into wf_sends values (r.id, p_key) on conflict do nothing; end if;
      return query select 'skipped', 'Already enrolled in “' || co.title || '”'; return;
    end if;
    if p_dry then return query select 'done', 'Would give free access to “' || co.title || '”'; return; end if;
    insert into enrolments (member_id, course_id) values (r.member_id, co.id) on conflict do nothing;
    insert into member_rewards (member_id, kind, title, href, milestone, run_id) values (r.member_id, 'course_access', 'Free access: ' || left(co.title, 140), '/courses/' || co.slug, ms, r.id);
    insert into wf_sends values (r.id, p_key);
    return query select 'done', 'Gave access to “' || co.title || '”'; return;

  elsif k = 'discount' then
    select * into dc from recognition_discounts where key = st->>'discount';
    if dc.key is null or not dc.active then return query select 'skipped', 'That discount isn’t set up (Admin → Member Recognition → Discounts)'; return; end if;
    if p_dry then return query select 'done', 'Would give the discount “' || dc.label || '”'; return; end if;
    insert into member_rewards (member_id, kind, title, code, href, milestone, run_id) values (r.member_id, 'discount', dc.label, dc.code, '/rewards', ms, r.id);
    insert into wf_sends values (r.id, p_key);
    return query select 'done', 'Gave the discount “' || dc.label || '”'; return;
  end if;
  return query select 'failed', 'Unknown step “' || coalesce(k, '') || '”';
end $$;

-- badges given by workflows also appear in My rewards
create or replace function rec_badge_reward() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into member_rewards (member_id, kind, title, milestone) values (new.member_id, 'badge', left('Badge: ' || new.label, 160), new.badge_key);
  return null;
end $$;
drop trigger if exists rec_badge_reward on member_badges;
create trigger rec_badge_reward after insert on member_badges for each row execute function rec_badge_reward();

-- labels for the new steps in the run history
create or replace function wf_label(st jsonb) returns text language sql immutable as $$
  select case st->>'k'
    when 'delay' then 'Wait ' || coalesce(st->>'days', '0') || ' day(s)' || case when coalesce((st->>'hours')::int, 0) > 0 then ' ' || (st->>'hours') || ' hour(s)' else '' end
    when 'delay_until' then 'Wait until ' || case when coalesce((st->>'hours')::int, 0) < 0 then abs((st->>'hours')::int) || ' h before ' when coalesce((st->>'hours')::int, 0) > 0 then (st->>'hours') || ' h after ' else '' end || replace(coalesce(st->>'ref', 'event_start'), '_', ' ')
    when 'check' then 'Only if: ' || coalesce(st->>'title', st->>'test')
    when 'if' then 'If ' || coalesce(st->>'title', st->>'test')
    when 'message' then 'Send a message'
    when 'email' then 'Send an email'
    when 'notify' then 'Send a notification'
    when 'tag_add' then 'Add tag “' || coalesce(st->>'tag', '') || '”'
    when 'tag_remove' then 'Remove tag “' || coalesce(st->>'tag', '') || '”'
    when 'group_add' then 'Give group access'
    when 'badge' then 'Give a badge'
    when 'flag_moderation' then 'Flag for a moderator'
    when 'close_comments' then 'Close replies pending review'
    when 'award_points' then 'Award ' || coalesce(st->>'points', '0') || ' point(s)'
    when 'thank_you' then 'Send a personal thank-you'
    when 'event_invite' then 'Send an event invitation'
    when 'course_access' then 'Give course access'
    when 'discount' then 'Give a discount'
    else coalesce(st->>'k', 'Step') end
$$;

-- "level reached" narrows to the chosen level (wf_emit compares trigger_cfg.level with the event)
create or replace function wf_emit(p_kind text, p_member uuid, p_ref text, p_ctx jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare w workflows; started int := 0; dup int := 0; rid uuid; matched boolean;
begin
  if p_member is null then
    insert into wf_events (kind, ref, ctx, outcome, company_id, event_id) values (p_kind, p_ref, p_ctx, 'No person to contact — nothing started',
      nullif(p_ctx->>'company_id', '')::uuid, nullif(p_ctx->>'event_id', '')::uuid);
    return;
  end if;
  for w in select * from workflows where status = 'active' and mode = 'event' and trigger = p_kind loop
    matched := true;
    if coalesce(w.trigger_cfg->>'tag', '') <> '' and w.trigger_cfg->>'tag' <> p_ctx->>'tag' then matched := false; end if;
    if coalesce(w.trigger_cfg->>'event_id', '') <> '' and w.trigger_cfg->>'event_id' <> p_ctx->>'event_id' then matched := false; end if;
    if coalesce(w.trigger_cfg->>'course_id', '') <> '' and w.trigger_cfg->>'course_id' <> p_ctx->>'course_id' then matched := false; end if;
    if coalesce(w.trigger_cfg->>'level', '') <> '' and w.trigger_cfg->>'level' <> p_ctx->>'level' then matched := false; end if;
    if coalesce(w.trigger_cfg->>'event_type', '') <> '' and not exists (select 1 from hub_events e where e.id = nullif(p_ctx->>'event_id', '')::uuid and e.type = w.trigger_cfg->>'event_type') then matched := false; end if;
    if p_kind = 'reports_reached' and coalesce((p_ctx->>'reports')::int, 0) < coalesce((w.trigger_cfg->>'threshold')::int, 3) then matched := false; end if;
    if matched and w.audience <> '{}'::jsonb and not wf_matches(p_member, w.audience) then matched := false; end if;
    if matched then
      rid := wf_start(w, p_member, p_kind || ':' || p_ref, p_ctx);
      if rid is null then dup := dup + 1; else started := started + 1; end if;
    end if;
  end loop;
  insert into wf_events (kind, member_id, company_id, event_id, ref, ctx, outcome)
    values (p_kind, p_member, nullif(p_ctx->>'company_id', '')::uuid, nullif(p_ctx->>'event_id', '')::uuid, p_ref, p_ctx,
      case when started > 0 then 'Started ' || started || ' run(s)' else '' end ||
      case when dup > 0 then case when started > 0 then '; ' else '' end || dup || ' already handled — not started again' else '' end ||
      case when started = 0 and dup = 0 then 'No active workflow for this' else '' end);
end $$;

-- ============================================================ 8. two draft reward workflows
insert into workflows (template_key, name, description, mode, trigger, trigger_cfg, audience, steps, settings) values
('first_contributor', 'First Contributor Milestone',
 'When a member reaches Contributor, they get a personal thank-you. Attach an existing roundtable invitation before turning it on.',
 'event', 'level_reached', '{"level":"3"}', '{}',
 '[{"k":"thank_you","text":"Hi {{first_name|there}}, you just reached Contributor on SME Hub. Your answers are helping other owners every week — thank you!"},
   {"k":"event_invite","event":"","text":"As a thank-you, you’re invited to our member roundtable."}]', '{}'),
('course_graduate', 'Course Graduate',
 'Gives the course’s badge once when a member completes the selected course. If the course already gave that badge, the existing one is kept.',
 'event', 'course_completed', '{}', '{}',
 '[{"k":"badge","from":"course"}]', '{}')
on conflict (template_key) where template_key is not null do nothing;

-- ============================================================ 9. permissions
revoke all on function rec_on(), rec_level_for(int), rec_refresh(uuid, boolean), rec_award_like(uuid, uuid, text, uuid, timestamptz, boolean),
  rec_on_post_like(), rec_on_comment_like(), rec_badge_reward(), wf_matches_more(uuid, jsonb), wf_act_more(jsonb, wf_runs, boolean, text)
  from public, anon, authenticated;
revoke all on function rec_adjust(uuid, int, text), rec_reverse(uuid, text), rec_levels_preview(jsonb), rec_levels_save(jsonb), rec_import_preview(), rec_import_run(),
  rec_leaderboard(text), rec_my_history(int), rec_set_hide_ranking(boolean) from public, anon;
grant execute on function rec_adjust(uuid, int, text), rec_reverse(uuid, text), rec_levels_preview(jsonb), rec_levels_save(jsonb), rec_import_preview(), rec_import_run(),
  rec_leaderboard(text), rec_my_history(int), rec_set_hide_ranking(boolean) to authenticated;
revoke all on function rec_levels_of(uuid[]), rec_profile(uuid) from public;
grant execute on function rec_levels_of(uuid[]), rec_profile(uuid) to anon, authenticated;
