-- Workflows (Dec 5, SK): the engine that actually runs workflows, plus Admin → Workflows.
--
-- Until now the Automations screen only saved the design of a workflow in hub_settings and nothing ran it.
-- This adds:
--   workflows        one row per workflow: Draft / Active / Paused / Archived, how it starts, its audience and steps
--   wf_events        every event a workflow could start from (member joined, tag added, exhibitor confirmed, ...)
--   wf_runs          one run per person (or business) per workflow, with where it is and when it wakes up
--   wf_step_log      what each step did, skipped or would do, in plain English, with the time
--   member_tags, show_exhibitors, member_badges, event_attendance, wf_outbox, wf_settings
-- Runs live in the database, so delays survive a server restart: wf_tick() picks up whatever is due (pg_cron, every
-- minute). Every send is keyed, so a retried job or a replayed event never sends twice, and a retry starts from
-- the step that failed. Standard steps (tags, access, prepared messages, badges, moderation) need no AI provider.
-- Saved designs from the old Automations screen are copied in as drafts, unchanged (legacy keeps the original).
-- Safe to run more than once.

-- ============================================================ 1. the data the workflows use
-- Tags on members (applied by staff or by a workflow)
create table if not exists member_tags (
  member_id uuid not null references profiles (id) on delete cascade,
  tag text not null check (tag ~ '^[a-z0-9][a-z0-9 -]{0,39}$'),
  added_by uuid references profiles (id) on delete set null,
  added_at timestamptz not null default now(),
  primary key (member_id, tag)
);
create index if not exists member_tags_tag on member_tags (tag);
alter table member_tags enable row level security;
drop policy if exists "tags: own or team" on member_tags;
create policy "tags: own or team" on member_tags for select to authenticated using (member_id = (select auth.uid()) or is_staff());
drop policy if exists "tags: team adds" on member_tags;
create policy "tags: team adds" on member_tags for insert to authenticated with check (is_staff());
drop policy if exists "tags: team removes" on member_tags;
create policy "tags: team removes" on member_tags for delete to authenticated using (is_staff());
revoke all on member_tags from anon;
grant select, insert, delete on member_tags to authenticated;

-- Exhibitors at a CanadianSME show: the business, the show (an event) and the one person who gets the instructions
create table if not exists show_exhibitors (
  event_id uuid not null references hub_events (id) on delete cascade,
  company_id uuid not null references companies (id) on delete cascade,
  contact_id uuid references profiles (id) on delete set null,   -- the designated contact; the owner when empty
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'cancelled')),
  booth text not null default '' check (char_length(booth) <= 40),
  confirmed_at timestamptz,
  confirmed_by uuid references profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (event_id, company_id)
);
alter table show_exhibitors enable row level security;
drop policy if exists "exhibitors: team" on show_exhibitors;
create policy "exhibitors: team" on show_exhibitors for all to authenticated using (is_staff()) with check (is_staff());
drop policy if exists "exhibitors: own business" on show_exhibitors;
create policy "exhibitors: own business" on show_exhibitors for select to authenticated
  using (contact_id = (select auth.uid()) or exists (select 1 from companies c where c.id = company_id and c.owner_id = (select auth.uid())));
revoke all on show_exhibitors from anon;
grant select, insert, update, delete on show_exhibitors to authenticated;

-- each show can have a private exhibitor group, and an event can have a replay
alter table hub_events add column if not exists exhibitor_group_id uuid references groups (id) on delete set null;
alter table hub_events add column if not exists replay_url text check (replay_url is null or replay_url ~ '^https://');
-- a course can give a badge when it is completed
alter table courses add column if not exists badge_name text not null default '' check (char_length(badge_name) <= 60);

-- Badges a member has earned (shown on their profile). One of each, whoever gives it.
create table if not exists member_badges (
  member_id uuid not null references profiles (id) on delete cascade,
  badge_key text not null check (char_length(badge_key) between 1 and 80),
  label text not null check (char_length(label) between 1 and 80),
  source text not null default '' check (char_length(source) <= 80),
  awarded_at timestamptz not null default now(),
  primary key (member_id, badge_key)
);
alter table member_badges enable row level security;
drop policy if exists "badges are public" on member_badges;
create policy "badges are public" on member_badges for select to anon, authenticated using (true);
revoke all on member_badges from anon, authenticated;
grant select on member_badges to anon, authenticated;

-- Confirmed attendance at an event (the host or the team ticks who came)
create table if not exists event_attendance (
  event_id uuid not null references hub_events (id) on delete cascade,
  user_id uuid not null references profiles (id) on delete cascade,
  confirmed_by uuid references profiles (id) on delete set null,
  confirmed_at timestamptz not null default now(),
  primary key (event_id, user_id)
);
alter table event_attendance enable row level security;
drop policy if exists "attendance: own, host or team" on event_attendance;
create policy "attendance: own, host or team" on event_attendance for select to authenticated
  using (user_id = (select auth.uid()) or is_staff() or exists (select 1 from hub_events e where e.id = event_id and e.host_id = (select auth.uid())));
drop policy if exists "attendance: host or team confirms" on event_attendance;
create policy "attendance: host or team confirms" on event_attendance for insert to authenticated
  with check ((is_staff() or exists (select 1 from hub_events e where e.id = event_id and e.host_id = (select auth.uid())))
              and exists (select 1 from event_rsvps r where r.event_id = event_attendance.event_id and r.user_id = event_attendance.user_id));
drop policy if exists "attendance: host or team removes" on event_attendance;
create policy "attendance: host or team removes" on event_attendance for delete to authenticated
  using (is_staff() or exists (select 1 from hub_events e where e.id = event_id and e.host_id = (select auth.uid())));
revoke all on event_attendance from anon;
grant select, insert, delete on event_attendance to authenticated;

-- Workflow settings: who prepared messages come from, and which channels are switched on
create table if not exists wf_settings (
  id int primary key default 1 check (id = 1),
  sender_id uuid references profiles (id) on delete set null,     -- the team account messages come from
  email_on boolean not null default false,                       -- turn on once email sending is set up
  push_on boolean not null default true,
  monthly_ai_limit int not null default 500 check (monthly_ai_limit between 0 and 1000000),
  updated_at timestamptz not null default now(),
  updated_by uuid references profiles (id) on delete set null
);
insert into wf_settings (id) values (1) on conflict (id) do nothing;
alter table wf_settings enable row level security;
drop policy if exists "wf settings: team" on wf_settings;
create policy "wf settings: team" on wf_settings for all to authenticated using (is_staff()) with check (is_staff());
revoke all on wf_settings from anon;
grant select, update on wf_settings to authenticated;

-- Emails a workflow wants to send. The website's server sends them (it has the email keys) and marks them sent.
create table if not exists wf_outbox (
  id bigint generated always as identity primary key,
  member_id uuid not null references profiles (id) on delete cascade,
  run_id uuid,
  subject text not null check (char_length(subject) between 1 and 160),
  body text not null check (char_length(body) between 1 and 6000),
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  error text
);
create index if not exists wf_outbox_unsent on wf_outbox (created_at) where sent_at is null;
alter table wf_outbox enable row level security;   -- no policies: only the server (service role) reads it
revoke all on wf_outbox from anon, authenticated;

-- notifications from workflows (the bell)
alter table notifications drop constraint if exists notifications_type_check;
alter table notifications add constraint notifications_type_check check (type in ('like', 'comment', 'connection_request', 'connection_accepted', 'course_feedback', 'course_submission', 'sale_enquiry', 'deadline', 'match_booked', 'advisor_booking', 'advisor_cancel', 'lead', 'event', 'consult', 'group_question', 'post_type', 'thread', 'repost', 'mention', 'workflow'));

-- ============================================================ 2. workflows, events, runs, history
create table if not exists workflows (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120),
  description text not null default '' check (char_length(description) <= 600),
  status text not null default 'draft' check (status in ('draft', 'active', 'paused', 'archived')),
  mode text not null default 'event' check (mode in ('event', 'audience', 'schedule')),
  trigger text not null default '' check (trigger in ('', 'member_joined', 'tag_added', 'exhibitor_confirmed', 'event_registered', 'course_completed', 'reports_reached', 'attendance_confirmed')),
  trigger_cfg jsonb not null default '{}' check (jsonb_typeof(trigger_cfg) = 'object'),
  audience jsonb not null default '{}' check (jsonb_typeof(audience) = 'object'),
  schedule jsonb not null default '{}' check (jsonb_typeof(schedule) = 'object'),
  next_run_at timestamptz,
  steps jsonb not null default '[]' check (jsonb_typeof(steps) = 'array' and jsonb_array_length(steps) <= 30),
  settings jsonb not null default '{}' check (jsonb_typeof(settings) = 'object'),
  template_key text,
  legacy jsonb,                              -- the design saved on the old Automations screen, kept as it was
  created_by uuid references profiles (id) on delete set null,
  updated_by uuid references profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (pg_column_size(steps) < 60000)
);
create unique index if not exists workflows_template on workflows (template_key) where template_key is not null;
alter table workflows enable row level security;
drop policy if exists "workflows: team reads" on workflows;
create policy "workflows: team reads" on workflows for select to authenticated using (is_staff());
revoke all on workflows from anon, authenticated;
grant select on workflows to authenticated;   -- changes go through wf_save / wf_set_status

-- every event that could start a workflow, whether or not one started (so staff see replays too)
create table if not exists wf_events (
  id bigint generated always as identity primary key,
  kind text not null,
  member_id uuid references profiles (id) on delete cascade,
  company_id uuid references companies (id) on delete set null,
  event_id uuid references hub_events (id) on delete set null,
  ref text not null default '',
  ctx jsonb not null default '{}',
  at timestamptz not null default now(),
  outcome text not null default ''
);
create index if not exists wf_events_at on wf_events (at desc);
alter table wf_events enable row level security;
drop policy if exists "wf events: team" on wf_events;
create policy "wf events: team" on wf_events for select to authenticated using (is_staff());
revoke all on wf_events from anon, authenticated;
grant select on wf_events to authenticated;

create table if not exists wf_runs (
  id uuid primary key default gen_random_uuid(),
  workflow_id uuid not null references workflows (id) on delete cascade,
  member_id uuid references profiles (id) on delete cascade,
  company_id uuid references companies (id) on delete set null,
  event_id uuid references hub_events (id) on delete set null,
  run_key text not null,                         -- one run per workflow per key: replays never start a second one
  ctx jsonb not null default '{}',
  status text not null default 'waiting' check (status in ('waiting', 'done', 'stopped', 'failed', 'cancelled')),
  step_index int not null default 0,
  wake_at timestamptz not null default now(),
  started_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  finished_at timestamptz,
  note text not null default ''
);
create unique index if not exists wf_runs_once on wf_runs (workflow_id, run_key);
create index if not exists wf_runs_due on wf_runs (wake_at) where status = 'waiting';
create index if not exists wf_runs_member on wf_runs (member_id, started_at desc);
create index if not exists wf_runs_company on wf_runs (company_id, started_at desc);
create index if not exists wf_runs_event on wf_runs (event_id, started_at desc);
alter table wf_runs enable row level security;
drop policy if exists "wf runs: team" on wf_runs;
create policy "wf runs: team" on wf_runs for select to authenticated using (is_staff());
revoke all on wf_runs from anon, authenticated;
grant select on wf_runs to authenticated;

create table if not exists wf_step_log (
  id bigint generated always as identity primary key,
  run_id uuid not null references wf_runs (id) on delete cascade,
  step_index int not null,
  label text not null default '',
  status text not null check (status in ('done', 'skipped', 'failed', 'waiting', 'stopped')),
  reason text not null default '',
  at timestamptz not null default now()
);
create index if not exists wf_step_log_run on wf_step_log (run_id, id);
alter table wf_step_log enable row level security;
drop policy if exists "wf log: team" on wf_step_log;
create policy "wf log: team" on wf_step_log for select to authenticated using (is_staff());
revoke all on wf_step_log from anon, authenticated;
grant select on wf_step_log to authenticated;

-- one send per run and step: a retried tick never sends the same thing twice
create table if not exists wf_sends (
  run_id uuid not null references wf_runs (id) on delete cascade,
  step_key text not null,
  at timestamptz not null default now(),
  primary key (run_id, step_key)
);
alter table wf_sends enable row level security;
revoke all on wf_sends from anon, authenticated;

-- the "doing that too often" limit doesn't count messages a workflow sends from the team account
create or replace function enforce_rate() returns trigger
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if (select auth.uid()) is null then return new; end if; -- maintenance from the SQL editor
  if coalesce(current_setting('app.wf', true), '') = '1' then return new; end if; -- a workflow step
  execute format('select count(*) from %I.%I where %I = $1 and created_at > now() - $2::interval', tg_table_schema, tg_table_name, tg_argv[0])
    into n using (to_jsonb(new) ->> tg_argv[0])::uuid, tg_argv[2];
  if n >= tg_argv[1]::integer then
    raise exception 'You are doing that too often. Please try again later.';
  end if;
  return new;
end $$;

-- ============================================================ 3. small helpers
create or replace function wf_first(p_member uuid) returns text language sql stable security definer set search_path = public as $$
  select nullif(split_part(btrim(full_name), ' ', 1), '') from profiles where id = p_member
$$;

-- province from "Toronto, ON" (the profile's location), or the member's business
create or replace function wf_province(p_member uuid) returns text language sql stable security definer set search_path = public as $$
  select coalesce(
    nullif(upper(substring(p.location from ',\s*([A-Za-z]{2})\s*$')), ''),
    (select nullif(c.province, '') from companies c where c.owner_id = p.id order by c.created_at limit 1), '')
  from profiles p where p.id = p_member
$$;

-- last time the member did something: signed in, posted or commented
create or replace function wf_last_active(p_member uuid) returns timestamptz language sql stable security definer set search_path = public, auth as $$
  select greatest(
    (select u.last_sign_in_at from auth.users u where u.id = p_member),
    (select max(created_at) from posts where author_id = p_member),
    (select max(created_at) from comments where author_id = p_member),
    (select created_at from profiles where id = p_member))
$$;

-- the person who should hear about a business: the exhibitor's designated contact, else the owner
create or replace function wf_contact(p_company uuid, p_event uuid default null) returns uuid language sql stable security definer set search_path = public as $$
  select coalesce((select contact_id from show_exhibitors where company_id = p_company and event_id = p_event), (select owner_id from companies where id = p_company))
$$;

-- what a business page is still missing, in plain words (logo, a short description, a way to reach them)
create or replace function wf_biz_missing(p_company uuid) returns text[] language sql stable security definer set search_path = public as $$
  select array_remove(array[
    case when c.logo_url is null then 'logo' end,
    case when char_length(btrim(coalesce(c.about, ''))) <= 40 then 'short description' end,
    case when coalesce(c.website, '') = '' and not exists (select 1 from business_private bp where bp.company_id = c.id and (coalesce(bp.phone, '') <> '' or coalesce(bp.email, '') <> ''))
         then 'website, phone or email' end,
    case when coalesce(c.city, '') = '' then 'city' end
  ], null)
  from companies c where c.id = p_company
$$;

-- {{first_name|there}} style placeholders, filled from real fields, with the fallback after the bar
create or replace function wf_render(p_text text, p_member uuid, p_ctx jsonb) returns text
language plpgsql stable security definer set search_path = public as $$
declare
  out text := coalesce(p_text, '');
  m text[];
  val text;
  ev record;
  co record;
begin
  select title, starts_at, slug, tz into ev from hub_events where id = nullif(p_ctx->>'event_id', '')::uuid;
  select name, slug into co from companies where id = nullif(p_ctx->>'company_id', '')::uuid;
  for m in select regexp_matches(out, '\{\{\s*([a-z_]+)\s*(?:\|([^}]*))?\}\}', 'g') loop
    val := case m[1]
      when 'first_name' then wf_first(p_member)
      when 'full_name' then (select nullif(btrim(full_name), '') from profiles where id = p_member)
      when 'business_name' then co.name
      when 'business_link' then case when co.slug is not null then '/businesses/' || co.slug end
      when 'event_title' then ev.title
      when 'event_date' then case when ev.starts_at is not null then to_char(ev.starts_at at time zone 'America/Toronto', 'FMDay, FMMonth FMDD "at" FMHH12:MI am') || ' ET' end
      when 'event_link' then case when ev.slug is not null then '/events/' || ev.slug end
      when 'group_link' then (select '/groups/' || g.slug from groups g where g.id = nullif(p_ctx->>'group_id', '')::uuid)
      when 'missing' then array_to_string(wf_biz_missing(nullif(p_ctx->>'company_id', '')::uuid), ', ')
      when 'course_title' then (select title from courses where id = nullif(p_ctx->>'course_id', '')::uuid)
      when 'replay_link' then (select replay_url from hub_events where id = nullif(p_ctx->>'event_id', '')::uuid)
      else null end;
    out := replace(out, '{{' || m[1] || coalesce('|' || m[2], '') || '}}', coalesce(nullif(val, ''), m[2], ''));
    -- also the spaced form {{ first_name }}
    out := regexp_replace(out, '\{\{\s*' || m[1] || '\s*(\|[^}]*)?\}\}', coalesce(nullif(val, ''), m[2], ''), 'g');
  end loop;
  return out;
end $$;

-- ============================================================ 4. who is in an audience
-- filters: province, industry, role (owner/advisor/plus/free/staff), tag, inactive_days, active_days,
--          group_id, event_id (registered), course_id + course ('enrolled'|'completed'|'not_completed'),
--          expiring_days (paid membership ends within N days)
create or replace function wf_matches(p_member uuid, f jsonb) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare p record;
begin
  select * into p from profiles where id = p_member;
  if p.id is null or p.status <> 'active' or p.is_sample then return false; end if;
  if coalesce(f->>'province', '') <> '' and wf_province(p_member) <> upper(f->>'province') then return false; end if;
  if coalesce(f->>'industry', '') <> '' and not exists (select 1 from companies c where c.owner_id = p_member and c.category = f->>'industry') then return false; end if;
  if coalesce(f->>'role', '') <> '' then
    if f->>'role' = 'staff' then if not exists (select 1 from team_roles where user_id = p_member) then return false; end if;
    elsif f->>'role' in ('plus', 'advisor', 'free') then if p.plan <> f->>'role' then return false; end if;
    elsif p.profile_type <> f->>'role' then return false; end if;
  end if;
  if coalesce(f->>'tag', '') <> '' and not exists (select 1 from member_tags t where t.member_id = p_member and t.tag = f->>'tag') then return false; end if;
  if coalesce(f->>'inactive_days', '') <> '' and wf_last_active(p_member) > now() - make_interval(days => (f->>'inactive_days')::int) then return false; end if;
  if coalesce(f->>'active_days', '') <> '' and wf_last_active(p_member) <= now() - make_interval(days => (f->>'active_days')::int) then return false; end if;
  if coalesce(f->>'group_id', '') <> '' and not exists (select 1 from group_members g where g.user_id = p_member and g.group_id = (f->>'group_id')::uuid) then return false; end if;
  if coalesce(f->>'event_id', '') <> '' and not exists (select 1 from event_rsvps r where r.user_id = p_member and r.event_id = (f->>'event_id')::uuid) then return false; end if;
  if coalesce(f->>'course_id', '') <> '' then
    if coalesce(f->>'course', 'enrolled') = 'completed' then
      if not exists (select 1 from enrolments e where e.member_id = p_member and e.course_id = (f->>'course_id')::uuid and e.completed_at is not null) then return false; end if;
    elsif f->>'course' = 'not_completed' then
      if not exists (select 1 from enrolments e where e.member_id = p_member and e.course_id = (f->>'course_id')::uuid and e.completed_at is null) then return false; end if;
    elsif not exists (select 1 from enrolments e where e.member_id = p_member and e.course_id = (f->>'course_id')::uuid) then return false; end if;
  end if;
  if coalesce(f->>'expiring_days', '') <> '' and not exists (
      select 1 from subscriptions s where s.user_id = p_member and s.status in ('active', 'trialing')
        and s.current_period_end between now() and now() + make_interval(days => (f->>'expiring_days')::int)) then return false; end if;
  return wf_matches_more(p_member, f);
end $$;

-- the members an audience reaches (company workflows: one designated contact per business)
create or replace function wf_audience_ids(f jsonb, p_limit int default 100000) returns table (member_id uuid, company_id uuid)
language plpgsql stable security definer set search_path = public as $$
begin
  if coalesce(f->>'exhibitors_of', '') <> '' then
    return query select wf_contact(x.company_id, x.event_id), x.company_id from show_exhibitors x
      where x.event_id = (f->>'exhibitors_of')::uuid and x.status = 'confirmed' and wf_contact(x.company_id, x.event_id) is not null
        and wf_matches(wf_contact(x.company_id, x.event_id), f - 'exhibitors_of') limit p_limit;
  elsif coalesce((f->>'per_company')::boolean, false) then
    return query select distinct on (c.id) c.owner_id, c.id from companies c
      where c.owner_id is not null and wf_matches(c.owner_id, f) limit p_limit;
  else
    return query select p.id, null::uuid from profiles p where p.status = 'active' and not p.is_sample and wf_matches(p.id, f) limit p_limit;
  end if;
end $$;

-- count and five sample names, for the editor ("Who this reaches")
create or replace function wf_audience_preview(f jsonb) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare n int; s jsonb;
begin
  if not is_staff() then raise exception 'Only the team can preview audiences'; end if;
  select count(*) into n from wf_audience_ids(coalesce(f, '{}'));
  select coalesce(jsonb_agg(jsonb_build_object('id', a.member_id, 'name', coalesce(nullif(p.full_name, ''), 'Member'), 'business', c.name)), '[]')
    into s from (select * from wf_audience_ids(coalesce(f, '{}'), 5)) a join profiles p on p.id = a.member_id left join companies c on c.id = a.company_id;
  return jsonb_build_object('count', n, 'sample', s);
end $$;

-- ============================================================ 5. checks (the "Only if" and branch tests)
-- returns ok + a plain-English reason
create or replace function wf_check(t jsonb, r wf_runs) returns table (ok boolean, reason text)
language plpgsql stable security definer set search_path = public as $$
declare
  k text := t->>'test';
  miss text[];
  ev record;
  s record;
  co text;
begin
  select e.title, e.starts_at, e.cancelled_at, e.status, e.replay_url, pv.wrap into ev from hub_events e left join hub_event_private pv on pv.event_id = e.id where e.id = r.event_id;
  if k = 'biz_incomplete' then
    miss := wf_biz_missing(r.company_id);
    co := (select name from companies where id = r.company_id);
    if miss is null then return query select false, 'No business on this run'; return; end if;
    if cardinality(miss) = 0 then return query select false, coalesce(co, 'The business') || '’s profile is complete'; return; end if;
    return query select true, coalesce(co, 'The business') || ' is still missing: ' || array_to_string(miss, ', '); return;
  elsif k = 'rsvp_active' then
    if exists (select 1 from event_rsvps where event_id = r.event_id and user_id = r.member_id) then return query select true, 'Still registered'; return; end if;
    return query select false, 'Registration was cancelled'; return;
  elsif k = 'event_on' then
    if ev.cancelled_at is null and ev.status = 'published' then return query select true, 'The event is still on'; return; end if;
    return query select false, 'The event was cancelled'; return;
  elsif k = 'attended' then
    if exists (select 1 from event_attendance where event_id = r.event_id and user_id = r.member_id) then return query select true, 'Attendance confirmed'; return; end if;
    return query select false, 'Not marked as attended'; return;
  elsif k = 'replay_available' then
    if coalesce(ev.replay_url, ev.wrap->>'recording_url', '') <> '' then return query select true, 'A replay is available'; return; end if;
    return query select false, 'No replay is available'; return;
  elsif k = 'still_inactive' then
    if wf_last_active(r.member_id) <= now() - make_interval(days => coalesce((t->>'days')::int, 30)) then return query select true, 'Still inactive'; return; end if;
    return query select false, 'Active again since the workflow started'; return;
  elsif k = 'engage_ok' then
    -- the member's "community updates" choice in Settings (the digest); the marketing newsletter is separate and opt-in
    if coalesce((select digest from member_settings where member_id = r.member_id), 'weekly') <> 'off' then return query select true, 'Accepts community updates'; return; end if;
    return query select false, 'Turned off community updates in Settings'; return;
  elsif k = 'still_expiring' then
    select * into s from subscriptions where user_id = r.member_id;
    if s.user_id is null or s.status not in ('active', 'trialing') then return query select false, 'No active paid membership'; return; end if;
    if s.current_period_end > now() + make_interval(days => coalesce((t->>'days')::int, 7)) then return query select false, 'Already renewed (now ends ' || to_char(s.current_period_end, 'Mon DD, YYYY') || ')'; return; end if;
    if s.cancel_at_period_end then return query select true, 'Ends ' || to_char(s.current_period_end, 'Mon DD, YYYY') || ' and is set to cancel'; return; end if;
    return query select true, 'Renews ' || to_char(s.current_period_end, 'Mon DD, YYYY'); return;
  elsif k = 'has_tag' then
    if exists (select 1 from member_tags where member_id = r.member_id and tag = t->>'tag') then return query select true, 'Has the tag “' || (t->>'tag') || '”'; return; end if;
    return query select false, 'Doesn’t have the tag “' || (t->>'tag') || '”'; return;
  elsif k = 'audience' then
    if wf_matches(r.member_id, coalesce(t->'filters', '{}')) then return query select true, 'Still matches the audience'; return; end if;
    return query select false, 'No longer matches the audience'; return;
  end if;
  return query select false, 'Unknown check “' || coalesce(k, '') || '”';
end $$;

-- ============================================================ 6. what a step does
-- later features add step kinds, audience filters and labels by replacing these three
create or replace function wf_act_more(st jsonb, r wf_runs, p_dry boolean, p_key text) returns table (status text, reason text)
language plpgsql security definer set search_path = public as $$
begin
  return query select 'failed', 'Unknown step “' || coalesce(st->>'k', '') || '”';
end $$;
create or replace function wf_matches_more(p_member uuid, f jsonb) returns boolean
language sql stable security definer set search_path = public as $$ select true $$;
create or replace function wf_more_kinds() returns text[] language sql immutable as $$ select '{}'::text[] $$;

-- Returns status ('done' | 'skipped' | 'failed') and a reason. p_dry: describe it, change nothing.
create or replace function wf_act(st jsonb, r wf_runs, p_dry boolean, p_key text) returns table (status text, reason text)
language plpgsql security definer set search_path = public as $$
declare
  k text := st->>'k';
  cfg wf_settings;
  txt text;
  subj text;
  gid uuid;
  gname text;
  badge text;
  bkey text;
  n int;
  sets member_settings;
begin
  select * into cfg from wf_settings where id = 1;
  select * into sets from member_settings where member_id = r.member_id;
  txt := wf_render(st->>'text', r.member_id, r.ctx || jsonb_build_object('event_id', r.event_id, 'company_id', r.company_id));

  -- never twice for the same run and step (a retried tick or a replayed event)
  if not p_dry and exists (select 1 from wf_sends where run_id = r.id and step_key = p_key) then
    return query select 'skipped', 'Already done on an earlier attempt — not repeated'; return;
  end if;

  if k = 'message' then
    if cfg.sender_id is null then return query select 'failed', 'No sender account is set in Workflow settings'; return; end if;
    if r.member_id = cfg.sender_id then return query select 'skipped', 'The recipient is the sender account'; return; end if;
    if exists (select 1 from blocks where (blocker_id = r.member_id and blocked_id = cfg.sender_id)) then return query select 'skipped', 'The member blocked the team account'; return; end if;
    if coalesce(sets.who_message, 'anyone') = 'conn' and not exists (
         select 1 from connections c where c.status = 'accepted' and least(c.requester_id, c.addressee_id) = least(r.member_id, cfg.sender_id) and greatest(c.requester_id, c.addressee_id) = greatest(r.member_id, cfg.sender_id)) then
      -- respect "only my connections can message me": the bell instead
      if p_dry then return query select 'done', 'Would put this in their notifications (they only accept messages from connections): ' || left(txt, 300); return; end if;
      insert into notifications (user_id, actor_id, type, note, href) values (r.member_id, cfg.sender_id, 'workflow', left(txt, 200), nullif(st->>'href', ''));
      insert into wf_sends values (r.id, p_key);
      return query select 'done', 'Sent as a notification (they only accept messages from connections)'; return;
    end if;
    if p_dry then return query select 'done', 'Would send a message: ' || left(txt, 400); return; end if;
    -- workflow messages are not counted toward the team account's "too many messages" limit
    perform set_config('app.wf', '1', true);
    insert into messages (sender_id, recipient_id, body) values (cfg.sender_id, r.member_id, left(txt, 4000));
    perform set_config('app.wf', '', true);
    insert into wf_sends values (r.id, p_key);
    return query select 'done', 'Message sent'; return;

  elsif k = 'email' then
    if not cfg.email_on then return query select 'skipped', 'Email sending is not switched on yet (Workflow settings)'; return; end if;
    if coalesce((st->>'marketing')::boolean, false) and coalesce(sets.digest, 'weekly') = 'off' then return query select 'skipped', 'The member turned off community emails'; return; end if;
    subj := left(wf_render(coalesce(nullif(st->>'subject', ''), 'A note from SME Hub'), r.member_id, r.ctx || jsonb_build_object('event_id', r.event_id, 'company_id', r.company_id)), 160);
    if p_dry then return query select 'done', 'Would email “' || subj || '”'; return; end if;
    insert into wf_outbox (member_id, run_id, subject, body) values (r.member_id, r.id, subj, left(txt, 6000));
    insert into wf_sends values (r.id, p_key);
    return query select 'done', 'Email queued: “' || subj || '”'; return;

  elsif k = 'notify' then
    if p_dry then return query select 'done', 'Would notify: ' || left(txt, 200); return; end if;
    insert into notifications (user_id, actor_id, type, note, href) values (r.member_id, coalesce(cfg.sender_id, r.member_id), 'workflow', left(txt, 200),
      case when coalesce(st->>'href', '') ~ '^/[A-Za-z0-9/_-]*$' then st->>'href' end);
    if cfg.push_on then perform push_enqueue(r.member_id, coalesce(nullif(st->>'push_kind', ''), 'events'), left(coalesce(nullif(st->>'title', ''), 'SME Hub'), 80), left(txt, 140), coalesce(nullif(st->>'href', ''), '/notifications')); end if;
    insert into wf_sends values (r.id, p_key);
    return query select 'done', 'Notification sent'; return;

  elsif k in ('tag_add', 'tag_remove') then
    if coalesce(st->>'tag', '') = '' then return query select 'failed', 'No tag chosen'; return; end if;
    if p_dry then return query select 'done', case k when 'tag_add' then 'Would add the tag “' else 'Would remove the tag “' end || (st->>'tag') || '”'; return; end if;
    if k = 'tag_add' then insert into member_tags (member_id, tag) values (r.member_id, st->>'tag') on conflict do nothing;
    else delete from member_tags where member_id = r.member_id and tag = st->>'tag'; end if;
    insert into wf_sends values (r.id, p_key);
    return query select 'done', case k when 'tag_add' then 'Tag “' else 'Removed tag “' end || (st->>'tag') || '”'; return;

  elsif k = 'group_add' then
    gid := case when st->>'group' = 'show_group' then (select exhibitor_group_id from hub_events where id = r.event_id) else nullif(st->>'group', '')::uuid end;
    if gid is null then return query select 'failed', case when st->>'group' = 'show_group' then 'This show has no exhibitor group set' else 'No group chosen' end; return; end if;
    gname := (select name from groups where id = gid);
    if exists (select 1 from group_members where group_id = gid and user_id = r.member_id) then
      if not p_dry then insert into wf_sends values (r.id, p_key) on conflict do nothing; end if;
      return query select 'skipped', 'Already in “' || gname || '”'; return;
    end if;
    if p_dry then return query select 'done', 'Would add them to “' || gname || '”'; return; end if;
    insert into group_members (group_id, user_id) values (gid, r.member_id) on conflict do nothing;
    insert into wf_sends values (r.id, p_key);
    return query select 'done', 'Added to “' || gname || '”'; return;

  elsif k = 'badge' then
    if st->>'from' = 'course' then
      badge := (select nullif(badge_name, '') from courses where id = nullif(r.ctx->>'course_id', '')::uuid);
      bkey := 'course:' || (r.ctx->>'course_id');
      if badge is null then return query select 'skipped', 'This course has no badge set'; return; end if;
    else
      badge := nullif(st->>'badge', ''); bkey := 'badge:' || lower(coalesce(st->>'badge', ''));
      if badge is null then return query select 'failed', 'No badge chosen'; return; end if;
    end if;
    if exists (select 1 from member_badges where member_id = r.member_id and badge_key = bkey) then
      if not p_dry then insert into wf_sends values (r.id, p_key) on conflict do nothing; end if;
      return query select 'skipped', 'Already has the “' || badge || '” badge'; return;
    end if;
    if p_dry then return query select 'done', 'Would give the “' || badge || '” badge'; return; end if;
    insert into member_badges (member_id, badge_key, label, source) values (r.member_id, bkey, badge, 'Workflow') on conflict do nothing;
    insert into wf_sends values (r.id, p_key);
    return query select 'done', 'Gave the “' || badge || '” badge'; return;

  elsif k = 'flag_moderation' then
    if p_dry then return query select 'done', 'Would flag the post for a moderator'; return; end if;
    insert into notifications (user_id, actor_id, type, note, href)
      select t.user_id, coalesce(cfg.sender_id, t.user_id), 'workflow', left(coalesce(nullif(txt, ''), 'A post needs review'), 200), '/cms/reports' from team_roles t;
    insert into wf_sends values (r.id, p_key);
    return query select 'done', 'Flagged for moderators (' || (select count(*) from team_roles) || ' told)'; return;

  elsif k = 'close_comments' then
    if nullif(r.ctx->>'post_id', '') is null then return query select 'failed', 'No post on this run'; return; end if;
    if p_dry then return query select 'done', 'Would close replies on the post until it is reviewed'; return; end if;
    update posts set comments_closed = true where id = (r.ctx->>'post_id')::uuid;
    insert into wf_sends values (r.id, p_key);
    return query select 'done', 'Replies closed until a moderator reviews it'; return;
  end if;
  -- steps added by later features (Member Recognition, AI steps) answer here
  return query select * from wf_act_more(st, r, p_dry, p_key);
end $$;

-- ============================================================ 7. the runner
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
    else coalesce(st->>'k', 'Step') end
$$;

create or replace function wf_log(p_run uuid, p_i int, p_label text, p_status text, p_reason text) returns void
language sql security definer set search_path = public as $$
  insert into wf_step_log (run_id, step_index, label, status, reason) values (p_run, p_i, p_label, p_status, left(p_reason, 600));
$$;

-- when a "wait until" step should wake, from the event's current times (so a moved event moves the reminder)
create or replace function wf_until(st jsonb, r wf_runs) returns timestamptz language sql stable security definer set search_path = public as $$
  select case coalesce(st->>'ref', 'event_start')
    when 'event_start' then e.starts_at
    when 'event_end' then coalesce(e.ends_at, e.starts_at + interval '1 hour')
    when 'renewal' then (select current_period_end from subscriptions where user_id = r.member_id)
  end + make_interval(hours => coalesce((st->>'hours')::int, 0))
  from (select 1) x left join hub_events e on e.id = r.event_id
$$;

-- Runs a run's steps from where it is, until it has to wait or it ends.
create or replace function wf_advance(p_run uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  r wf_runs;
  w workflows;
  st jsonb;
  b jsonb;
  i int;
  j int;
  res record;
  c record;
  target timestamptz;
  path jsonb;
  yes boolean;
  guard int := 0;
begin
  select * into r from wf_runs where id = p_run for update skip locked;
  if r.id is null or r.status <> 'waiting' then return; end if;
  select * into w from workflows where id = r.workflow_id;
  if w.status not in ('active') then
    -- paused: leave it waiting; archived: stop it
    if w.status = 'archived' then
      update wf_runs set status = 'cancelled', finished_at = now(), updated_at = now(), note = 'Workflow archived' where id = r.id;
    end if;
    return;
  end if;
  i := r.step_index;
  loop
    guard := guard + 1; exit when guard > 60;
    if i >= jsonb_array_length(w.steps) then
      update wf_runs set status = 'done', step_index = i, finished_at = now(), updated_at = now() where id = r.id;
      return;
    end if;
    st := w.steps -> i;
    r.step_index := i;

    if st->>'k' in ('delay', 'delay_until') then
      if st->>'k' = 'delay' then
        -- the wake time is fixed once, when the run first reaches this step
        if r.note <> 'delay:' || i then
          target := now() + make_interval(days => coalesce((st->>'days')::int, 0), hours => coalesce((st->>'hours')::int, 0));
          update wf_runs set step_index = i, wake_at = target, note = 'delay:' || i, updated_at = now() where id = r.id;
          perform wf_log(r.id, i, wf_label(st), 'waiting', 'Waiting until ' || to_char(target at time zone 'America/Toronto', 'Mon DD, HH12:MI am') || ' ET');
          return;
        end if;
      else
        target := wf_until(st, r);
        if target is null then perform wf_log(r.id, i, wf_label(st), 'skipped', 'No date to wait for');
        elsif target > now() then
          if r.note <> 'delay:' || i or r.wake_at <> target then
            update wf_runs set step_index = i, wake_at = target, note = 'delay:' || i, updated_at = now() where id = r.id;
            perform wf_log(r.id, i, wf_label(st), 'waiting', 'Waiting until ' || to_char(target at time zone 'America/Toronto', 'Mon DD, HH12:MI am') || ' ET');
          end if;
          return;
        end if;
      end if;
      -- woke up: recheck the audience after every wait
      if w.audience <> '{}'::jsonb and not wf_matches(r.member_id, w.audience) then
        perform wf_log(r.id, i, wf_label(st), 'stopped', 'No longer matches the audience after the wait');
        update wf_runs set status = 'stopped', step_index = i, finished_at = now(), updated_at = now(), note = 'No longer matches the audience' where id = r.id;
        return;
      end if;
      perform wf_log(r.id, i, wf_label(st), 'done', 'Wait over');
      update wf_runs set note = '' where id = r.id; r.note := '';
      i := i + 1; continue;

    elsif st->>'k' = 'check' then
      select * into c from wf_check(st, r);
      if not c.ok then
        perform wf_log(r.id, i, wf_label(st), 'stopped', c.reason);
        update wf_runs set status = 'stopped', step_index = i, finished_at = now(), updated_at = now(), note = c.reason where id = r.id;
        return;
      end if;
      perform wf_log(r.id, i, wf_label(st), 'done', c.reason);
      i := i + 1; continue;

    elsif st->>'k' = 'if' then
      -- branches hold actions and checks only (no waits), so they finish in one go
      select * into c from wf_check(st, r);
      yes := c.ok;
      path := case when yes then coalesce(st->'then', '[]') else coalesce(st->'else', '[]') end;
      perform wf_log(r.id, i, wf_label(st), 'done', c.reason || case when yes then ' → yes' else ' → otherwise' end);
      j := 0;
      for b in select x from jsonb_array_elements(path) x loop
        if b->>'k' = 'check' then
          select * into c from wf_check(b, r);
          perform wf_log(r.id, i, '  ' || wf_label(b), case when c.ok then 'done' else 'stopped' end, c.reason);
          exit when not c.ok;
        else
          select * into res from wf_act(b, r, false, i || '.' || case when yes then 'y' else 'n' end || j);
          perform wf_log(r.id, i, '  ' || wf_label(b), res.status, res.reason);
          if res.status = 'failed' then
            update wf_runs set status = 'failed', step_index = i, updated_at = now(), note = res.reason where id = r.id;
            return;
          end if;
        end if;
        j := j + 1;
      end loop;
      i := i + 1; continue;

    else
      select * into res from wf_act(st, r, false, i::text);
      perform wf_log(r.id, i, wf_label(st), res.status, res.reason);
      if res.status = 'failed' then
        update wf_runs set status = 'failed', step_index = i, updated_at = now(), note = res.reason where id = r.id;
        return;
      end if;
      i := i + 1; continue;
    end if;
  end loop;
end $$;

-- Start a run (once per workflow and key). Returns the run, or null when one already exists.
create or replace function wf_start(w workflows, p_member uuid, p_key text, p_ctx jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare rid uuid; cd int;
begin
  if p_member is null then return null; end if;
  -- people already processed recently (cooldown), e.g. "not more than once every 4 weeks"
  cd := nullif(w.settings->>'cooldown_days', '')::int;
  if cd is not null and exists (select 1 from wf_runs x where x.workflow_id = w.id and x.member_id = p_member and x.started_at > now() - make_interval(days => cd)) then
    return null;
  end if;
  insert into wf_runs (workflow_id, member_id, company_id, event_id, run_key, ctx)
    values (w.id, p_member, nullif(p_ctx->>'company_id', '')::uuid, nullif(p_ctx->>'event_id', '')::uuid, p_key, p_ctx)
    on conflict (workflow_id, run_key) do nothing returning id into rid;
  if rid is not null then perform wf_advance(rid); end if;
  return rid;
end $$;

-- An event happened: record it and start every active workflow listening for it.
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
    -- trigger settings narrow it: a given tag, show, event, course, or (for events) a type such as Workshop
    if coalesce(w.trigger_cfg->>'tag', '') <> '' and w.trigger_cfg->>'tag' <> p_ctx->>'tag' then matched := false; end if;
    if coalesce(w.trigger_cfg->>'event_id', '') <> '' and w.trigger_cfg->>'event_id' <> p_ctx->>'event_id' then matched := false; end if;
    if coalesce(w.trigger_cfg->>'course_id', '') <> '' and w.trigger_cfg->>'course_id' <> p_ctx->>'course_id' then matched := false; end if;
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

-- Everything that is due: waiting runs whose time has come, and scheduled workflows. pg_cron calls it every minute.
create or replace function wf_tick(p_limit int default 200) returns int
language plpgsql security definer set search_path = public as $$
declare x record; n int := 0; w workflows; a record; k text; nxt timestamptz;
begin
  -- scheduled workflows
  for w in select * from workflows where status = 'active' and mode = 'schedule' and next_run_at is not null and next_run_at <= now() for update skip locked loop
    for a in select * from wf_audience_ids(w.audience) loop
      k := case when coalesce((w.schedule->>'include_processed')::boolean, false)
                then 'sched:' || a.member_id || ':' || to_char(w.next_run_at, 'YYYYMMDDHH24MI')
                when w.settings->>'key_by' = 'subscription_period'
                then 'sched:' || a.member_id || ':' || coalesce((select to_char(current_period_end, 'YYYYMMDD') from subscriptions where user_id = a.member_id), '')
                else 'sched:' || a.member_id end;
      perform wf_start(w, a.member_id, k, jsonb_build_object('company_id', a.company_id));
    end loop;
    nxt := wf_next_run(w.schedule, w.next_run_at);
    update workflows set next_run_at = nxt where id = w.id;
  end loop;
  -- runs whose wait is over
  for x in select id from wf_runs where status = 'waiting' and wake_at <= now() order by wake_at limit p_limit loop
    perform wf_advance(x.id); n := n + 1;
  end loop;
  return n;
end $$;

-- the next time a schedule runs after p_after. schedule: {kind: once|daily|weekly|monthly, date, time 'HH:MI', dow 0-6, day 1-28, tz}
create or replace function wf_next_run(s jsonb, p_after timestamptz default now()) returns timestamptz
language plpgsql stable set search_path = public as $$
declare
  tz text := coalesce(nullif(s->>'tz', ''), 'America/Toronto');
  t time := coalesce(nullif(s->>'time', ''), '09:00')::time;
  d date := (p_after at time zone tz)::date;
  cand timestamptz;
  i int;
begin
  if s->>'kind' = 'once' then
    cand := ((s->>'date')::date + t) at time zone tz;
    return case when cand > p_after then cand end;
  end if;
  for i in 0..62 loop
    cand := ((d + i) + t) at time zone tz;
    if cand > p_after and (
       s->>'kind' = 'daily'
       or (s->>'kind' = 'weekly' and extract(dow from d + i) = coalesce((s->>'dow')::int, 1))
       or (s->>'kind' = 'monthly' and extract(day from d + i) = coalesce((s->>'day')::int, 1))) then
      return cand;
    end if;
  end loop;
  return null;
end $$;

-- ============================================================ 8. where events come from
create or replace function wf_on_member_joined() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not new.is_sample then perform wf_emit('member_joined', new.id, new.id::text, '{}'); end if;
  return null;
end $$;
drop trigger if exists wf_member_joined on profiles;
create trigger wf_member_joined after insert on profiles for each row execute function wf_on_member_joined();

create or replace function wf_on_tag() returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform wf_emit('tag_added', new.member_id, new.tag || ':' || new.member_id, jsonb_build_object('tag', new.tag));
  return null;
end $$;
drop trigger if exists wf_tag_added on member_tags;
create trigger wf_tag_added after insert on member_tags for each row execute function wf_on_tag();

-- an exhibitor becomes confirmed (or is confirmed again: a replay, which never starts a second run)
create or replace function wf_exhibitor_stamp() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'confirmed' and new.confirmed_at is null then new.confirmed_at := now(); end if;
  return new;
end $$;
drop trigger if exists wf_exhibitor_stamp on show_exhibitors;
create trigger wf_exhibitor_stamp before insert or update on show_exhibitors for each row execute function wf_exhibitor_stamp();

create or replace function wf_on_exhibitor() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'confirmed' and (tg_op = 'INSERT' or old.status is distinct from 'confirmed' or coalesce(current_setting('app.wf_replay', true), '') = '1') then
    perform wf_emit('exhibitor_confirmed', wf_contact(new.company_id, new.event_id), new.event_id || ':' || new.company_id,
      jsonb_build_object('company_id', new.company_id, 'event_id', new.event_id, 'group_id', (select exhibitor_group_id from hub_events where id = new.event_id)));
  end if;
  return null;
end $$;
drop trigger if exists wf_exhibitor_confirmed on show_exhibitors;
create trigger wf_exhibitor_confirmed after insert or update on show_exhibitors for each row execute function wf_on_exhibitor();

-- staff can replay a confirmation (e.g. after fixing a workflow): it is recorded, but nobody gets a second welcome
create or replace function wf_replay_exhibitor(p_event uuid, p_company uuid) returns text
language plpgsql security definer set search_path = public as $$
begin
  if not is_staff() then raise exception 'Only the team can replay events'; end if;
  perform set_config('app.wf_replay', '1', true);
  update show_exhibitors set status = 'confirmed' where event_id = p_event and company_id = p_company and status = 'confirmed';
  perform set_config('app.wf_replay', '', true);
  return (select outcome from wf_events where kind = 'exhibitor_confirmed' and ref = p_event || ':' || p_company order by id desc limit 1);
end $$;

create or replace function wf_on_rsvp() returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform wf_emit('event_registered', new.user_id, new.event_id || ':' || new.user_id, jsonb_build_object('event_id', new.event_id));
  return null;
end $$;
drop trigger if exists wf_event_registered on event_rsvps;
create trigger wf_event_registered after insert on event_rsvps for each row execute function wf_on_rsvp();

create or replace function wf_on_course_done() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.completed_at is not null and old.completed_at is null then
    perform wf_emit('course_completed', new.member_id, new.course_id || ':' || new.member_id, jsonb_build_object('course_id', new.course_id));
  end if;
  return null;
end $$;
drop trigger if exists wf_course_completed on enrolments;
create trigger wf_course_completed after update of completed_at on enrolments for each row execute function wf_on_course_done();

create or replace function wf_on_attended() returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform wf_emit('attendance_confirmed', new.user_id, new.event_id || ':' || new.user_id, jsonb_build_object('event_id', new.event_id));
  return null;
end $$;
drop trigger if exists wf_attendance_confirmed on event_attendance;
create trigger wf_attendance_confirmed after insert on event_attendance for each row execute function wf_on_attended();

-- a post reported by N different members (the author is the "member" of the run; moderators are told)
create or replace function wf_on_report() returns trigger language plpgsql security definer set search_path = public as $$
declare n int; author uuid;
begin
  if new.post_id is null then return null; end if;
  select count(distinct reporter_id) into n from reports where post_id = new.post_id and status = 'open';
  select author_id into author from posts where id = new.post_id;
  -- each new distinct reporter is a new event; a workflow starts once per post (its key is the post)
  perform wf_emit('reports_reached', author, new.post_id::text, jsonb_build_object('post_id', new.post_id, 'reports', n));
  return null;
end $$;
drop trigger if exists wf_reports_reached on reports;
create trigger wf_reports_reached after insert on reports for each row execute function wf_on_report();

-- an event moved: reminders waiting on its start or end wake up now and work out the new time
create or replace function wf_on_event_moved() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.starts_at is distinct from old.starts_at or new.ends_at is distinct from old.ends_at then
    update wf_runs set wake_at = now() where status = 'waiting' and event_id = new.id and note like 'delay:%';
  end if;
  return null;
end $$;
drop trigger if exists wf_event_moved on hub_events;
create trigger wf_event_moved after update of starts_at, ends_at on hub_events for each row execute function wf_on_event_moved();

-- ============================================================ 9. what staff call
create or replace function wf_valid_steps(s jsonb) returns boolean language plpgsql stable as $$
declare x jsonb; b jsonb;
begin
  if jsonb_typeof(s) <> 'array' then return false; end if;
  for x in select v from jsonb_array_elements(s) v loop
    if not (x->>'k' in ('delay', 'delay_until', 'check', 'if', 'message', 'email', 'notify', 'tag_add', 'tag_remove', 'group_add', 'badge', 'flag_moderation', 'close_comments') or x->>'k' = any (wf_more_kinds())) then return false; end if;
    if x->>'k' = 'if' then
      for b in select v from jsonb_array_elements(coalesce(x->'then', '[]') || coalesce(x->'else', '[]')) v loop
        if b->>'k' in ('delay', 'delay_until', 'if') then return false; end if;   -- no waits inside a branch
      end loop;
    end if;
  end loop;
  return true;
end $$;

-- save (create when p_id is null). Status changes go through wf_set_status.
create or replace function wf_save(p_id uuid, p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare rid uuid; sch jsonb := coalesce(p->'schedule', '{}');
begin
  if not is_staff() then raise exception 'Only the team can change workflows'; end if;
  if not wf_valid_steps(coalesce(p->'steps', '[]')) then raise exception 'A step is not allowed here (waits cannot go inside an “If” branch)'; end if;
  if p_id is null then
    insert into workflows (name, description, mode, trigger, trigger_cfg, audience, schedule, steps, settings, created_by, updated_by)
      values (left(coalesce(nullif(btrim(p->>'name'), ''), 'New workflow'), 120), left(coalesce(p->>'description', ''), 600), coalesce(p->>'mode', 'event'),
              coalesce(p->>'trigger', ''), coalesce(p->'trigger_cfg', '{}'), coalesce(p->'audience', '{}'), sch, coalesce(p->'steps', '[]'),
              coalesce(p->'settings', '{}'), (select auth.uid()), (select auth.uid()))
      returning id into rid;
  else
    update workflows set name = left(coalesce(nullif(btrim(p->>'name'), ''), name), 120), description = left(coalesce(p->>'description', description), 600),
      mode = coalesce(p->>'mode', mode), trigger = coalesce(p->>'trigger', trigger), trigger_cfg = coalesce(p->'trigger_cfg', trigger_cfg),
      audience = coalesce(p->'audience', audience), schedule = sch, steps = coalesce(p->'steps', steps), settings = coalesce(p->'settings', settings),
      next_run_at = case when status = 'active' and coalesce(p->>'mode', mode) = 'schedule' then wf_next_run(sch, now()) else next_run_at end,
      updated_by = (select auth.uid()), updated_at = now()
    where id = p_id returning id into rid;
  end if;
  return rid;
end $$;

create or replace function wf_set_status(p_id uuid, p_status text) returns void
language plpgsql security definer set search_path = public as $$
declare w workflows;
begin
  if not is_staff() then raise exception 'Only the team can change workflows'; end if;
  select * into w from workflows where id = p_id;
  if w.id is null then raise exception 'Workflow not found'; end if;
  if p_status = 'active' then
    if w.mode = 'event' and w.trigger = '' then raise exception 'Choose what starts this workflow first'; end if;
    if jsonb_array_length(w.steps) = 0 then raise exception 'Add at least one step first'; end if;
  end if;
  update workflows set status = p_status, updated_by = (select auth.uid()), updated_at = now(),
    next_run_at = case when p_status = 'active' and w.mode = 'schedule' then wf_next_run(w.schedule, now()) else null end
  where id = p_id;
  -- resuming: anything that came due while paused runs now
  if p_status = 'active' then perform wf_tick(); end if;
end $$;

create or replace function wf_duplicate(p_id uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare rid uuid;
begin
  if not is_staff() then raise exception 'Only the team can change workflows'; end if;
  insert into workflows (name, description, mode, trigger, trigger_cfg, audience, schedule, steps, settings, created_by, updated_by)
    select left('Copy of ' || name, 120), description, mode, trigger, trigger_cfg, audience, schedule, steps, settings, (select auth.uid()), (select auth.uid()) from workflows where id = p_id
    returning id into rid;
  return rid;
end $$;

-- "Run now" for the chosen audience: what would happen (p_go false), or do it (p_go true)
create or replace function wf_run_now(p_id uuid, p_go boolean default false) returns jsonb
language plpgsql security definer set search_path = public as $$
declare w workflows; a record; n int := 0; started int := 0; sample jsonb; msgs jsonb; access jsonb;
begin
  if not is_staff() then raise exception 'Only the team can run workflows'; end if;
  select * into w from workflows where id = p_id;
  if w.id is null then raise exception 'Workflow not found'; end if;
  select count(*) into n from wf_audience_ids(w.audience);
  select coalesce(jsonb_agg(coalesce(nullif(p.full_name, ''), 'Member') || coalesce(' (' || c.name || ')', '')), '[]') into sample
    from (select * from wf_audience_ids(w.audience, 5)) au join profiles p on p.id = au.member_id left join companies c on c.id = au.company_id;
  select coalesce(jsonb_agg(jsonb_build_object('label', wf_label(s), 'text', s->>'text', 'subject', s->>'subject')), '[]') into msgs
    from jsonb_array_elements(w.steps) s where s->>'k' in ('message', 'email', 'notify');
  select coalesce(jsonb_agg(wf_label(s) || coalesce(': ' || (select name from groups where id::text = s->>'group'), case when s->>'group' = 'show_group' then ': the show’s exhibitor group' else '' end) || coalesce(' “' || (s->>'tag') || '”', '')), '[]') into access
    from jsonb_array_elements(w.steps) s where s->>'k' in ('group_add', 'tag_add', 'tag_remove', 'badge');
  if p_go then
    if w.status <> 'active' then raise exception 'Activate the workflow before a live run'; end if;
    for a in select * from wf_audience_ids(w.audience) loop
      if wf_start(w, a.member_id, 'now:' || a.member_id, jsonb_build_object('company_id', a.company_id, 'event_id', w.audience->>'exhibitors_of')) is not null then started := started + 1; end if;
    end loop;
  end if;
  return jsonb_build_object('count', n, 'sample', sample, 'messages', msgs, 'access', access, 'started', started);
end $$;

-- Test: what each step would do for one person (and business or event), changing nothing and contacting nobody
create or replace function wf_test(p_id uuid, p_member uuid, p_company uuid default null, p_event uuid default null, p_course uuid default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare w workflows; r wf_runs; st jsonb; b jsonb; out jsonb := '[]'; res record; c record; i int := 0; path jsonb;
begin
  if not is_staff() then raise exception 'Only the team can test workflows'; end if;
  select * into w from workflows where id = p_id;
  r.id := gen_random_uuid(); r.workflow_id := p_id; r.member_id := p_member; r.company_id := p_company;
  r.event_id := coalesce(p_event, nullif(w.audience->>'exhibitors_of', '')::uuid, (select event_id from show_exhibitors where company_id = p_company order by confirmed_at desc nulls last limit 1));
  r.ctx := jsonb_build_object('company_id', p_company, 'event_id', r.event_id, 'course_id', p_course, 'group_id', (select exhibitor_group_id from hub_events where id = r.event_id));
  if w.audience <> '{}'::jsonb then
    out := out || jsonb_build_object('label', 'Audience', 'status', case when wf_matches(p_member, w.audience) then 'done' else 'stopped' end,
      'reason', case when wf_matches(p_member, w.audience) then 'This person matches the audience' else 'This person is not in the audience' end);
  end if;
  for st in select x from jsonb_array_elements(w.steps) x loop
    if st->>'k' in ('delay', 'delay_until') then
      out := out || jsonb_build_object('label', wf_label(st), 'status', 'waiting', 'reason', case when st->>'k' = 'delay_until' then 'Would wait until ' || coalesce(to_char(wf_until(st, r) at time zone 'America/Toronto', 'Mon DD, HH12:MI am') || ' ET', 'a date that isn’t set') else 'Would wait, then check again' end);
    elsif st->>'k' in ('check', 'if') then
      select * into c from wf_check(st, r);
      out := out || jsonb_build_object('label', wf_label(st), 'status', case when c.ok or st->>'k' = 'if' then 'done' else 'stopped' end, 'reason', c.reason || ' (as of now)');
      if st->>'k' = 'if' then
        path := case when c.ok then coalesce(st->'then', '[]') else coalesce(st->'else', '[]') end;
        for b in select x from jsonb_array_elements(path) x loop
          if b->>'k' = 'check' then select * into c from wf_check(b, r); out := out || jsonb_build_object('label', '  ' || wf_label(b), 'status', case when c.ok then 'done' else 'stopped' end, 'reason', c.reason);
          else select * into res from wf_act(b, r, true, 'test'); out := out || jsonb_build_object('label', '  ' || wf_label(b), 'status', res.status, 'reason', res.reason); end if;
        end loop;
      end if;
    else
      select * into res from wf_act(st, r, true, 'test');
      out := out || jsonb_build_object('label', wf_label(st), 'status', res.status, 'reason', res.reason);
    end if;
    i := i + 1;
  end loop;
  return out;
end $$;

-- retry a failed run from the step that failed (earlier steps are not repeated)
create or replace function wf_retry(p_run uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_staff() then raise exception 'Only the team can retry runs'; end if;
  update wf_runs set status = 'waiting', wake_at = now(), updated_at = now(), note = 'Retried by the team' where id = p_run and status = 'failed';
  perform wf_log(p_run, (select step_index from wf_runs where id = p_run), 'Retry', 'done', 'Retried by the team from the step that failed');
  perform wf_advance(p_run);
end $$;

-- staff confirm an exhibitor (the events team's button)
create or replace function wf_confirm_exhibitor(p_event uuid, p_company uuid, p_contact uuid default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_staff() then raise exception 'Only the team can confirm exhibitors'; end if;
  insert into show_exhibitors (event_id, company_id, contact_id, status, confirmed_by)
    values (p_event, p_company, p_contact, 'confirmed', (select auth.uid()))
    on conflict (event_id, company_id) do update set status = 'confirmed', contact_id = coalesce(excluded.contact_id, show_exhibitors.contact_id), confirmed_by = (select auth.uid());
end $$;

-- ============================================================ 10. permissions
revoke all on function wf_first(uuid), wf_province(uuid), wf_last_active(uuid), wf_contact(uuid, uuid), wf_biz_missing(uuid), wf_render(text, uuid, jsonb),
  wf_matches(uuid, jsonb), wf_audience_ids(jsonb, int), wf_check(jsonb, wf_runs), wf_act(jsonb, wf_runs, boolean, text), wf_log(uuid, int, text, text, text),
  wf_until(jsonb, wf_runs), wf_advance(uuid), wf_act_more(jsonb, wf_runs, boolean, text), wf_matches_more(uuid, jsonb), wf_start(workflows, uuid, text, jsonb), wf_emit(text, uuid, text, jsonb), wf_tick(int),
  wf_on_member_joined(), wf_on_tag(), wf_exhibitor_stamp(), wf_on_exhibitor(), wf_on_rsvp(), wf_on_course_done(), wf_on_attended(), wf_on_report(), wf_on_event_moved()
  from public, anon, authenticated;
revoke all on function wf_audience_preview(jsonb), wf_save(uuid, jsonb), wf_set_status(uuid, text), wf_duplicate(uuid), wf_run_now(uuid, boolean),
  wf_test(uuid, uuid, uuid, uuid, uuid), wf_retry(uuid), wf_confirm_exhibitor(uuid, uuid, uuid), wf_replay_exhibitor(uuid, uuid) from public, anon;
grant execute on function wf_audience_preview(jsonb), wf_save(uuid, jsonb), wf_set_status(uuid, text), wf_duplicate(uuid), wf_run_now(uuid, boolean),
  wf_test(uuid, uuid, uuid, uuid, uuid), wf_retry(uuid), wf_confirm_exhibitor(uuid, uuid, uuid), wf_replay_exhibitor(uuid, uuid) to authenticated;

-- ============================================================ 11. the clock
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('workflows', '* * * * *', 'select public.wf_tick()');
  end if;
exception when others then
  raise notice 'workflows not scheduled: %', sqlerrm;
end $$;

-- ============================================================ 12. starter templates (drafts) and the old designs
insert into workflows (template_key, name, description, mode, trigger, trigger_cfg, audience, steps, settings) values
('exhibitor_onboarding', 'Exhibitor onboarding',
 'When a business is confirmed as an exhibitor, its designated contact gets the show’s exhibitor group and the checklist once. Three days later, one reminder only if the business profile is still missing details.',
 'event', 'exhibitor_confirmed', '{}', '{}',
 '[{"k":"group_add","group":"show_group"},
   {"k":"message","text":"Hi {{first_name|there}}, welcome aboard as an exhibitor at {{event_title|the Small Business Show}}! You now have access to the exhibitor group: {{group_link|see your groups}}. Your setup checklist: 1) add your logo and a short description to {{business_name|your business page}}, 2) confirm your booth contact, 3) upload your product photos. Reply here if you need a hand."},
   {"k":"delay","days":3},
   {"k":"check","test":"biz_incomplete","title":"the business profile is still missing details"},
   {"k":"message","text":"Hi {{first_name|there}}, quick reminder: {{business_name|your business page}} is still missing {{missing|a few details}}. Visitors look you up before the show, so a complete page brings more people to your booth."}]', '{}'),
('event_countdown', 'Event countdown and follow-up',
 'Reminds registered members 24 hours before a workshop (it follows the event if the time changes), skips cancelled registrations, then sends attendees a feedback link and absentees the replay when there is one.',
 'event', 'event_registered', '{"event_type":"Workshop"}', '{}',
 '[{"k":"delay_until","ref":"event_start","hours":-24},
   {"k":"check","test":"rsvp_active","title":"they are still registered"},
   {"k":"check","test":"event_on","title":"the event is still on"},
   {"k":"notify","title":"Tomorrow: {{event_title}}","text":"Reminder: {{event_title}} starts {{event_date}}. See you there!","href":"/events","push_kind":"events"},
   {"k":"delay_until","ref":"event_end","hours":2},
   {"k":"if","test":"attended","title":"they attended","then":[{"k":"notify","text":"Thanks for joining {{event_title}}! Two minutes of feedback helps us plan the next one.","href":"/events"}],
     "else":[{"k":"check","test":"replay_available","title":"a replay is available"},{"k":"notify","text":"Sorry we missed you at {{event_title}}. The replay is ready: {{replay_link}}","href":"/events"}]}]', '{}'),
('member_reengagement', 'Member re-engagement',
 'Once a week, members inactive for 30 days get one relevant invitation. Opt-outs are honoured and nobody gets it more than once every 4 weeks.',
 'schedule', '', '{}', '{"inactive_days":30}',
 '[{"k":"check","test":"engage_ok","title":"they accept community updates"},
   {"k":"message","text":"Hi {{first_name|there}}, it’s been a while! This week owners are swapping tips on cash flow and hiring. Pop in and say hello: /feed"}]',
 '{"cooldown_days":28}'),
('course_milestone', 'Course milestone',
 'When a learner completes a course, they get its badge once and a link to their certificate or the next course.',
 'event', 'course_completed', '{}', '{}',
 '[{"k":"badge","from":"course"},
   {"k":"notify","text":"Congratulations on finishing {{course_title|your course}}! Your certificate is in My learning, along with what to take next.","href":"/courses/my-learning"}]', '{}'),
('membership_renewal', 'Membership renewal',
 'Seven days before a paid membership ends, a reminder — checked again at delivery so anyone who has renewed doesn’t get it.',
 'schedule', '', '{}', '{"expiring_days":7}',
 '[{"k":"check","test":"still_expiring","days":7,"title":"the membership still ends within 7 days"},
   {"k":"notify","text":"Your SME Hub membership renews soon. Check your plan and payment details in Billing.","href":"/billing"}]',
 '{"key_by":"subscription_period"}'),
('moderation_followup', 'Moderation follow-up',
 'When a discussion is reported by 3 different members, the moderators are told. Closing replies while it is reviewed is a separate step the team can switch on.',
 'event', 'reports_reached', '{"threshold":3}', '{}',
 '[{"k":"flag_moderation","text":"A post has been reported by several members and needs review."}]', '{}')
on conflict (template_key) where template_key is not null do nothing;

update workflows set schedule = '{"kind":"weekly","dow":1,"time":"10:00","tz":"America/Toronto","include_processed":true}' where template_key = 'member_reengagement' and schedule = '{}';
update workflows set schedule = '{"kind":"daily","time":"09:30","tz":"America/Toronto","include_processed":false}' where template_key = 'membership_renewal' and schedule = '{}';

-- designs saved on the old Automations screen: kept as drafts with the original saved alongside
insert into workflows (name, description, status, mode, legacy, steps)
select left(coalesce(nullif(f->>'name', ''), 'Saved workflow'), 120),
       'Brought over from the old Automations screen (' || coalesce(f->>'trigger', 'no trigger') || '). Rebuild its steps here before turning it on.',
       'draft', 'event', f, '[]'
  from hub_settings h, jsonb_array_elements(coalesce(h.value->'flows', '[]')) f
 where h.key = 'automations'
   and not exists (select 1 from workflows w where w.legacy = f);

-- ============================================================ 13. indexes for the links between tables
create index if not exists member_tags_added_by on member_tags (added_by);
create index if not exists show_exhibitors_company on show_exhibitors (company_id);
create index if not exists show_exhibitors_contact on show_exhibitors (contact_id);
create index if not exists show_exhibitors_confirmed_by on show_exhibitors (confirmed_by);
create index if not exists hub_events_exhibitor_group on hub_events (exhibitor_group_id);
create index if not exists event_attendance_user on event_attendance (user_id);
create index if not exists event_attendance_confirmed_by on event_attendance (confirmed_by);
create index if not exists wf_settings_sender on wf_settings (sender_id);
create index if not exists wf_settings_updated_by on wf_settings (updated_by);
create index if not exists wf_outbox_member on wf_outbox (member_id);
create index if not exists workflows_created_by on workflows (created_by);
create index if not exists workflows_updated_by on workflows (updated_by);
create index if not exists wf_events_member on wf_events (member_id);
create index if not exists wf_events_company on wf_events (company_id);
create index if not exists wf_events_event on wf_events (event_id);

-- the website's scheduled job (service key) runs the clock too, as a backup to pg_cron
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant execute on function wf_tick(int) to service_role';
  end if;
end $$;
