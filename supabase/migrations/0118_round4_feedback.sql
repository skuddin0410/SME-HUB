-- Update 83: product feedback round 4 (3 December 2026). Safe to run more than once.
--  1. Maple matchmaking: one search across what members made visible (can help with, headline, businesses,
--     recent public posts, recommendations), with each field reported so Maple can say "why this match";
--     and the member's "good match / not a match" feedback.
--  2. Ask the community: a structured help request (title, topic, place, timing, what's needed) with a status,
--     and a note to up to 5 members whose expertise matches.
--  3. Get human help: a daily limit on private messages started from Maple.
--  4. Grant Finder: the tracker gains Decision pending and Completed; "Not relevant"; match and deadline alerts.
--  6. Business pages: how strong the cover fade is.
--  9. Ask an Advisor: a topic on each question, which notifies the Advisors in that field.
-- 10. Business photos: one featured photo.

-- ---------- 1. Maple matchmaking ----------
create or replace function maple_match_pool(p_terms text[], p_limit int default 40)
returns table (id uuid, full_name text, headline text, location text, avatar_url text, profile_type text, plan text,
               helps text[], availability text[], biz text, hit_helps boolean, hit_headline boolean, hit_biz boolean,
               post_hits int, rec_hits int, recs int, last_active timestamptz)
language plpgsql stable security definer set search_path = public, extensions as $$
declare pats text[];
begin
  if auth.uid() is null then return; end if;
  select coalesce(array_agg('%' || replace(replace(lower(extensions.unaccent(t)), '%', ''), '_', '') || '%'), '{}')
    into pats
    from unnest(coalesce(p_terms, '{}')) t
   where char_length(btrim(t)) between 2 and 40;
  if cardinality(pats) = 0 then return; end if;
  pats := pats[1:24];
  return query
  with base as (
    select p.id, p.full_name, coalesce(p.headline, '') as headline,
           case when field_visible(p.id, 'location') then coalesce(p.location, '') else '' end as location,
           p.avatar_url, p.profile_type, p.plan::text as plan,
           case when d.user_id is not null and field_visible(p.id, 'helps_with') then d.helps_with else '{}'::text[] end as helps,
           case when d.user_id is not null and field_visible(p.id, 'availability') then d.availability else '{}'::text[] end as availability,
           coalesce((select string_agg(c.name || ' ' || c.category || ' ' || coalesce(c.sub, ''), ' | ')
                       from companies c
                      where c.status = 'published'
                        and (c.owner_id = p.id or exists (select 1 from business_team bt where bt.company_id = c.id and bt.user_id = p.id))), '')
             || ' ' || coalesce((select string_agg(v.name || ' ' || coalesce(v.blurb, ''), ' | ') from profile_ventures v where v.user_id = p.id), '') as biz
      from profiles p
      left join profile_details d on d.user_id = p.id
     where p.status = 'active'
       and p.id <> auth.uid()
       and (p.ready_count = 5 or p.profile_type not in ('owner', 'provider', 'maker'))
       and not blocked_between(auth.uid(), p.id)
  ), scored as (
    select b.*,
           lower(extensions.unaccent(array_to_string(b.helps, ' '))) like any (pats) as hit_helps,
           lower(extensions.unaccent(b.headline)) like any (pats) as hit_headline,
           lower(extensions.unaccent(b.biz)) like any (pats) as hit_biz,
           (select count(*)::int from posts po
             where po.author_id = b.id and po.visibility = 'public' and po.created_at > now() - interval '120 days'
               and lower(extensions.unaccent(coalesce(po.title, '') || ' ' || po.body)) like any (pats)) as post_hits,
           (select count(*)::int from recommendations r
             where r.subject_id = b.id and not r.hidden and lower(extensions.unaccent(r.body)) like any (pats)) as rec_hits,
           (select count(*)::int from recommendations r where r.subject_id = b.id and not r.hidden) as recs
      from base b
  )
  select s.id, s.full_name, s.headline, s.location, s.avatar_url, s.profile_type, s.plan, s.helps, s.availability, s.biz,
         s.hit_helps, s.hit_headline, s.hit_biz, s.post_hits, s.rec_hits, s.recs, profile_last_active(s.id)
    from scored s
   where s.hit_helps or s.hit_headline or s.hit_biz or s.post_hits > 0 or s.rec_hits > 0
   order by (s.hit_helps::int * 4 + s.hit_biz::int * 3 + s.hit_headline::int * 2 + least(s.post_hits, 3) + least(s.rec_hits, 2) * 2) desc
   limit least(greatest(coalesce(p_limit, 40), 1), 60);
end $$;
revoke execute on function maple_match_pool(text[], int) from public, anon;
grant execute on function maple_match_pool(text[], int) to authenticated;

create table if not exists maple_match_feedback (
  user_id uuid not null references profiles (id) on delete cascade,
  person_id uuid not null references profiles (id) on delete cascade,
  query text not null default '' check (char_length(query) <= 600),
  good boolean not null,
  created_at timestamptz not null default now(),
  primary key (user_id, person_id, query)
);
alter table maple_match_feedback enable row level security;
drop policy if exists "own match feedback" on maple_match_feedback;
create policy "own match feedback" on maple_match_feedback for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "team reads match feedback" on maple_match_feedback;
create policy "team reads match feedback" on maple_match_feedback for select to authenticated using (is_staff());
grant select, insert, update, delete on maple_match_feedback to authenticated;
create index if not exists maple_match_feedback_person on maple_match_feedback (person_id);

-- ---------- 2. Ask the community: structured help requests ----------
create table if not exists help_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles (id) on delete cascade,
  post_id uuid not null unique references posts (id) on delete cascade,
  question text not null default '' check (char_length(question) <= 600),
  topic text not null default '' check (topic in ('', 'financing', 'tax', 'legal', 'ai', 'marketing', 'hr', 'export', 'esg')),
  place text not null default '' check (char_length(place) <= 100),
  timing text not null default '' check (timing in ('', 'asap', 'week', 'month', 'flexible')),
  status text not null default 'open' check (status in ('open', 'discussion', 'resolved')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists help_requests_user on help_requests (user_id, created_at desc);
alter table help_requests enable row level security;
drop policy if exists "help requests readable" on help_requests;
create policy "help requests readable" on help_requests for select to authenticated using (true);
drop policy if exists "own help requests" on help_requests;
create policy "own help requests" on help_requests for insert to authenticated
  with check (user_id = (select auth.uid()) and exists (select 1 from posts p where p.id = post_id and p.author_id = (select auth.uid())));
drop policy if exists "own help requests change" on help_requests;
create policy "own help requests change" on help_requests for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select, insert, update on help_requests to authenticated;

-- a short note to the members Maple matched (at most 5, once per request, only to active members)
create or replace function help_request_notify(p_request uuid, p_members uuid[]) returns int
language plpgsql security definer set search_path = public as $$
declare r help_requests; n int := 0; m uuid; who text;
begin
  select * into r from help_requests where id = p_request;
  if r.id is null or r.user_id is distinct from auth.uid() then raise exception 'Only the member who asked can do that.'; end if;
  select coalesce(full_name, 'A member') into who from profiles where id = r.user_id;
  foreach m in array (coalesce(p_members, '{}'::uuid[]))[1:5] loop
    if m <> r.user_id and exists (select 1 from profiles where id = m and status = 'active') and not blocked_between(r.user_id, m)
       and not exists (select 1 from notifications where user_id = m and type = 'thread' and href = '/posts/' || r.post_id) then
      insert into notifications (user_id, actor_id, type, post_id, href, note)
      values (m, r.user_id, 'thread', r.post_id, '/posts/' || r.post_id, left(who || ' asked the community for help you list on your profile. Can you help?', 200));
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;
revoke execute on function help_request_notify(uuid, uuid[]) from public, anon;
grant execute on function help_request_notify(uuid, uuid[]) to authenticated;

-- ---------- 3. Get human help: at most 5 new people a day from Maple ----------
create table if not exists help_contacts (
  user_id uuid not null references profiles (id) on delete cascade,
  to_id uuid not null references profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists help_contacts_user on help_contacts (user_id, created_at desc);
alter table help_contacts enable row level security;
drop policy if exists "own help contacts" on help_contacts;
create policy "own help contacts" on help_contacts for select to authenticated using (user_id = (select auth.uid()));
grant select on help_contacts to authenticated;
create index if not exists help_contacts_to on help_contacts (to_id);

-- true when the member may start one more private conversation from Maple today (it is then counted)
create or replace function help_contact_take(p_to uuid) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or p_to = auth.uid() then return false; end if;
  if exists (select 1 from help_contacts where user_id = auth.uid() and to_id = p_to and created_at > now() - interval '1 day') then return true; end if;
  if (select count(*) from help_contacts where user_id = auth.uid() and created_at > now() - interval '1 day') >= 5 then return false; end if;
  insert into help_contacts (user_id, to_id) values (auth.uid(), p_to);
  return true;
end $$;
revoke execute on function help_contact_take(uuid) from public, anon;
grant execute on function help_contact_take(uuid) to authenticated;

-- ---------- 4. Grant Finder ----------
alter table grant_saves drop constraint if exists grant_saves_stage_check;
update grant_saves set stage = 'Completed' where stage = 'Approved';
alter table grant_saves add constraint grant_saves_stage_check check (stage in ('Saved', 'Preparing', 'Submitted', 'Decision pending', 'Completed'));

create table if not exists grant_hidden (
  user_id uuid not null references profiles (id) on delete cascade,
  program_id text not null references grant_programs (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, program_id)
);
alter table grant_hidden enable row level security;
drop policy if exists "own hidden programs" on grant_hidden;
create policy "own hidden programs" on grant_hidden for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select, insert, delete on grant_hidden to authenticated;
create index if not exists grant_hidden_program on grant_hidden (program_id);

create table if not exists grant_alerts (
  user_id uuid primary key references profiles (id) on delete cascade,
  new_matches boolean not null default true,
  closing_soon boolean not null default true,
  updated_at timestamptz not null default now()
);
alter table grant_alerts enable row level security;
drop policy if exists "own grant alerts" on grant_alerts;
create policy "own grant alerts" on grant_alerts for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select, insert, update on grant_alerts to authenticated;

-- ---------- 6. Business pages: the cover fade ----------
alter table companies add column if not exists cover_fade text not null default 'medium';
alter table companies drop constraint if exists companies_cover_fade_check;
alter table companies add constraint companies_cover_fade_check check (cover_fade in ('light', 'medium', 'strong'));

-- ---------- 9. Ask an Advisor: a topic on each question ----------
create table if not exists thread_reply_topics (
  reply_id uuid primary key references thread_replies (id) on delete cascade,
  topic text not null check (topic in ('financing', 'tax', 'legal', 'ai', 'marketing', 'hr', 'export', 'esg')),
  created_at timestamptz not null default now()
);
alter table thread_reply_topics enable row level security;
drop policy if exists "reply topics readable" on thread_reply_topics;
create policy "reply topics readable" on thread_reply_topics for select using (exists (select 1 from thread_replies r where r.id = reply_id));
grant select on thread_reply_topics to anon, authenticated;

-- the member who asked sets the topic once; the Advisors whose field matches hear about it
create or replace function set_reply_topic(p_reply uuid, p_topic text) returns int
language plpgsql security definer set search_path = public as $$
declare r thread_replies; t weekly_threads; pat text; n int := 0; a record;
begin
  select * into r from thread_replies where id = p_reply;
  if r.id is null or r.author_id is distinct from auth.uid() or r.parent_id is not null then raise exception 'Only the member who asked can choose the topic.'; end if;
  select * into t from weekly_threads where id = r.thread_id;
  if t.kind is distinct from 'wed' then raise exception 'Topics are for Ask an Advisor questions.'; end if;
  insert into thread_reply_topics (reply_id, topic) values (p_reply, p_topic) on conflict (reply_id) do nothing;
  pat := case p_topic
    when 'financing' then 'financ|fund|loan|grant|bank|cash|capital'
    when 'tax' then 'tax|account|bookkeep|cpa|gst|hst|payroll'
    when 'legal' then 'law|legal|lawyer|contract|lease|complian'
    when 'ai' then '\mai\M|tech|automat|software|digital|data'
    when 'marketing' then 'market|brand|sales|social|seo|advertis|growth'
    when 'hr' then '\mhr\M|hiring|human|people|talent|recruit|payroll'
    when 'export' then 'export|import|trade|customs|international'
    when 'esg' then 'sustain|esg|green|climate|impact'
  end;
  for a in select ap.user_id from advisor_profiles ap join profiles p on p.id = ap.user_id
            where p.status = 'active' and ap.user_id <> r.author_id and ap.field ~* pat limit 10 loop
    perform thread_note(a.user_id, r.author_id, t.id, 'A new question for your field in “' || t.title || '”');
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function set_reply_topic(uuid, text) from public, anon;
grant execute on function set_reply_topic(uuid, text) to authenticated;

-- ---------- 10. Business photos: one featured photo ----------
alter table business_photos add column if not exists featured boolean not null default false;
create unique index if not exists business_photos_one_featured on business_photos (company_id) where featured;
