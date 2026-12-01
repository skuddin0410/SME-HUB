-- Update 76: Content safety, phases 2 and 3.
--   Phase 2 (text): swearing, sexual words, slurs and abuse aimed at someone are stopped before anyone sees them.
--   Phase 3 (pictures): nudity, rude gestures and offensive words written on pictures are removed by the AI check.
-- Every member gets two warnings; the third time, the account is suspended and hidden from the Hub. This applies to
-- everyone, whatever their plan, role or position. The team can undo a strike in the CMS (Content safety).
--
-- How it works (like LinkedIn's three layers):
--   1. Word rules run here, in the database, on every post, comment, message, story, blog and review, whether it
--      comes from the website, the app or anything else. A hit is never saved: the member sees a warning.
--      Words that are only sometimes rude ("sex", "dick") are held for the team instead, with no strike.
--   2. Within seconds, the website's server asks AWS AI to check the text (Comprehend) and pictures (Rekognition).
--      Clear harm is removed with a strike; unsure cases go to the team's review list and stay up meanwhile.
--   3. Members' reports, as before (Moderation).
-- Warnings show in a window on the member's screen and are emailed. Safe to run more than once.

-- ---------------------------------------------------------------- 1. the team's rules
create table if not exists cs_rules (
  id int primary key default 1 check (id = 1),
  -- removed with a strike. End a word with * to also catch longer forms (fuck* catches fucking, fucker).
  strike_terms text[] not null default array[
    'fuck*','fck','fcking','fuk*','fuq*','phuck*','fvck*','motherfuck*','mofo','wtf','stfu','gtfo',
    'shit*','bullshit*','sh1t','cunt*','twat*','wanker*','wank','bitch*','biatch','bastard*','asshole*','arsehole*','dumbass*','jackass*',
    'cocksucker*','dickhead*','prick','slut*','whore*','hoe','skank*','porn*','porno*','pornhub','xxx','blowjob*','handjob*','nudes',
    'send nudes','horny','boobs','tits','titties','pussy*','dildo*','orgasm*','cum','cumshot*','jerk off','jerkoff','rape*','rapist*',
    'nigger*','nigga*','faggot*','fag','fags','retard*','tranny','trannies','chink*','paki','pakis','spic','spics','kike*','wetback*','raghead*','towelhead*',
    'kill yourself','kys','go die','hope you die','i will kill you','ill kill you'
  ],
  -- held for the team (no strike): words with innocent uses too
  review_terms text[] not null default array['sex','sexy','sexual','dick','cock','ass','nude','naked','boob','kill','die','hate you','stupid','damn you','screw you','piss off','sucks'],
  -- insults that count only when aimed at someone: "you are an idiot", "@name is a loser"
  insult_terms text[] not null default array['idiot','stupid','moron','loser','dumb','imbecile','pathetic','worthless','useless','ugly','fat','scum','trash','garbage','clown','freak','creep','jerk','fool','disgrace','joke','liar','fraud','thief','scammer','pig','dog','rat','donkey'],
  -- words and names that must never count (a business called "Dick's", a place like "Scunthorpe")
  allow_terms text[] not null default array['dicks sporting goods','moby dick','van dyke','scunthorpe','cockburn','penistone','sussex','essex','middlesex','wessex'],
  strikes int not null default 3 check (strikes between 1 and 10),          -- the strike that suspends (3 = two warnings first)
  grace_secs int not null default 120 check (grace_secs between 0 and 3600), -- one strike at most in this window (a double click isn't two)
  text_ai boolean not null default true,
  image_ai boolean not null default true,
  ai_text_strike numeric not null default 0.85 check (ai_text_strike between 0.5 and 1),
  ai_text_review numeric not null default 0.6 check (ai_text_review between 0.3 and 1),
  ai_image_strike numeric not null default 85 check (ai_image_strike between 50 and 100),
  ai_image_review numeric not null default 60 check (ai_image_review between 40 and 100),
  image_strike_labels text[] not null default array['Explicit','Explicit Nudity','Explicit Sexual Activity','Exposed Male Genitalia','Exposed Female Genitalia','Exposed Buttocks or Anus','Exposed Female Nipple','Sex Toys','Non-Explicit Nudity','Obstructed Intimate Parts','Rude Gestures','Middle Finger','Hate Symbols','Nazi Party','White Supremacy','Extremist','Graphic Violence','Visually Disturbing','Corpses','Self-Harm'],
  image_review_labels text[] not null default array['Swimwear or Underwear','Female Swimwear or Underwear','Male Swimwear or Underwear','Kissing on the Lips','Weapons','Weapon Violence','Drugs & Tobacco','Drug Products','Drug Use','Pills','Gambling','Blood & Gore'],
  surfaces jsonb not null default '{"post":true,"comment":true,"message":true,"story":true,"blog":true,"review":true}',
  -- compiled from the lists above whenever they change (cs_rules_compile)
  strike_re text not null default '',
  review_re text not null default '',
  insult_re text not null default '',
  allow_re text not null default '',
  updated_at timestamptz not null default now(),
  updated_by uuid references profiles (id) on delete set null
);
insert into cs_rules (id) values (1) on conflict do nothing;
alter table cs_rules enable row level security;
drop policy if exists "team reads content rules" on cs_rules;
create policy "team reads content rules" on cs_rules for select to authenticated using (is_staff());
drop policy if exists "team changes content rules" on cs_rules;
create policy "team changes content rules" on cs_rules for update to authenticated using (is_staff()) with check (is_staff());
revoke all on cs_rules from anon, authenticated;
grant select, update on cs_rules to authenticated;
grant all on cs_rules to service_role;

-- text as the checks read it: lower case, look-alike letters and number swaps undone (f0ck, $hit, @ss),
-- invisible characters removed, "fuuuuck" squeezed, and spaced-out letters ("f u c k", "f.u.c.k") joined up
create or replace function cs_norm(t text) returns text
language plpgsql immutable as $$
declare s text; runs text;
begin
  s := safety_fold(coalesce(t, ''));
  s := regexp_replace(s, '[​-‏⁠﻿­]', '', 'g');
  s := translate(s, '013457@$!|', 'oieastasil');
  s := regexp_replace(s, '([a-z])\1{2,}', '\1', 'g');
  select string_agg(regexp_replace(m[1], '[^a-z]', '', 'g'), ' ') into runs
    from regexp_matches(s, '(?:^|[^a-z])((?:[a-z][ ._*\-]+){2,}[a-z])(?=[^a-z]|$)', 'g') as m;
  return s || coalesce(' ' || runs, '');
end $$;

-- one list of words as one search: whole words only, a trailing * also matches longer forms, and a starred-out
-- middle ("f*ck", "f**k", "sh!t") still matches
create or replace function cs_compile(terms text[]) returns text
language plpgsql immutable as $$
declare w text; parts text[] := '{}'; p text; i int; c text; pre boolean;
begin
  foreach w in array coalesce(terms, '{}') loop
    w := lower(btrim(w));
    pre := right(w, 1) = '*';
    w := regexp_replace(regexp_replace(w, '[^a-z '']', '', 'g'), '\s+', ' ', 'g');
    w := btrim(w);
    if w = '' then continue; end if;
    p := '';
    for i in 1 .. length(w) loop
      c := substr(w, i, 1);
      if c = ' ' then p := p || '[^a-z]+';
      elsif c = '''' then p := p || '''?';
      elsif i > 1 and i < length(w) and length(w) >= 4 and substr(w, i - 1, 1) <> ' ' and substr(w, i + 1, 1) <> ' ' then p := p || '(?:' || c || '|[*#%])';
      else p := p || c;
      end if;
    end loop;
    parts := parts || (p || case when pre then '[a-z]*' else '' end);
  end loop;
  if cardinality(parts) = 0 then return ''; end if;
  return '(?:^|[^a-z])(' || array_to_string(parts, '|') || ')(?:[^a-z]|$)';
end $$;

create or replace function cs_rules_compile() returns trigger
language plpgsql security definer set search_path = public as $$
declare ins text;
begin
  new.strike_re := cs_compile(new.strike_terms);
  new.review_re := cs_compile(new.review_terms);
  new.allow_re := cs_compile(new.allow_terms);
  ins := regexp_replace(cs_compile(new.insult_terms), '^\(\?:\^\|\[\^a-z\]\)\((.*)\)\(\?:\[\^a-z\]\|\$\)$', '\1');
  -- aimed at someone: "you (are|r) (such) a ___", "ur a ___", "@name is a ___", "___ like you"
  new.insult_re := case when ins = '' then '' else
    '(?:(?:^|[^a-z])(?:you|u|ya|ur|your|youre|you re|you are|u r|ur a)[^a-z]+(?:(?:are|r|re|is|such|so|a|an|the|total|complete|real|big|little|fucking|freaking)[^a-z]+){0,3}(?:' || ins || ')s?(?:[^a-z]|$))'
    || '|(?:@[a-z0-9_.\-]+[^a-z0-9]+(?:is|are|was)[^a-z]+(?:(?:such|so|a|an|the|total|complete|real|big|little)[^a-z]+){0,3}(?:' || ins || ')s?(?:[^a-z]|$))'
    || '|(?:(?:^|[^a-z])(?:' || ins || ')s?[^a-z]+like[^a-z]+(?:you|u)(?:[^a-z]|$))' end;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists cs_rules_compile on cs_rules;
create trigger cs_rules_compile before insert or update on cs_rules for each row execute function cs_rules_compile();
update cs_rules set updated_at = now() where id = 1;   -- compile the starting lists

-- the verdict on one piece of text: {"level":"strike"|"review"|null, "hit":"<the words>"}
create or replace function cs_check(p_text text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare r cs_rules; s text; raw text; m text[]; hit text;
begin
  select * into r from cs_rules where id = 1;
  if r is null or coalesce(btrim(p_text), '') = '' then return jsonb_build_object('level', null); end if;
  s := cs_norm(p_text);
  raw := lower(safety_fold(p_text));   -- keeps "@" for mentions
  if r.allow_re <> '' then
    s := regexp_replace(s, r.allow_re, ' ', 'g');
    raw := regexp_replace(raw, r.allow_re, ' ', 'g');
  end if;
  if r.strike_re <> '' then
    m := regexp_match(s, r.strike_re);
    if m is not null then return jsonb_build_object('level', 'strike', 'hit', m[1], 'rule', 'words'); end if;
  end if;
  if r.insult_re <> '' then
    hit := coalesce(substring(raw from r.insult_re), substring(s from r.insult_re));
    if hit is not null then return jsonb_build_object('level', 'strike', 'hit', left(btrim(regexp_replace(hit, '\s+', ' ', 'g')), 120), 'rule', 'insult'); end if;
  end if;
  if r.review_re <> '' then
    m := regexp_match(s, r.review_re);
    if m is not null then return jsonb_build_object('level', 'review', 'hit', m[1], 'rule', 'words'); end if;
  end if;
  return jsonb_build_object('level', null);
end $$;
revoke execute on function cs_check(text) from public, anon;
grant execute on function cs_check(text) to authenticated, service_role;

-- ---------------------------------------------------------------- 2. strikes
create table if not exists cs_violations (
  id bigint generated always as identity primary key,
  user_id uuid not null references profiles (id) on delete cascade,
  surface text not null check (surface in ('post', 'comment', 'message', 'story', 'blog', 'review')),
  source text not null check (source in ('words', 'insult', 'ai_text', 'ai_image', 'image_words', 'team')),
  excerpt text not null default '' check (char_length(excerpt) <= 600),   -- what was written (for the team and an appeal)
  hit text not null default '' check (char_length(hit) <= 200),           -- the words or labels that matched
  labels jsonb not null default '[]',
  image_path text check (image_path is null or char_length(image_path) <= 400),
  ref_table text, ref_id uuid,                                             -- the item removed after it was posted (AI checks)
  counted boolean not null default true,                                   -- false: a repeat inside the grace window
  strike_no int not null default 0,
  outcome text not null check (outcome in ('warning', 'final', 'suspended', 'blocked')),
  created_at timestamptz not null default now(),
  seen_at timestamptz,                                                     -- the member closed the warning window
  emailed_at timestamptz,
  reversed_at timestamptz, reversed_by uuid references profiles (id) on delete set null,
  reverse_note text check (reverse_note is null or char_length(reverse_note) <= 300)
);
create index if not exists cs_violations_user on cs_violations (user_id, created_at desc);
create index if not exists cs_violations_recent on cs_violations (created_at desc);
alter table cs_violations enable row level security;
drop policy if exists "members see their own warnings" on cs_violations;
create policy "members see their own warnings" on cs_violations for select to authenticated using (user_id = (select auth.uid()) or is_staff());
revoke all on cs_violations from anon, authenticated;
grant select on cs_violations to authenticated;
grant all on cs_violations to service_role;

-- the member's active strikes (reversed ones don't count)
create or replace function cs_strikes(p_user uuid) returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from cs_violations where user_id = p_user and counted and reversed_at is null
$$;

-- records a violation: a strike (unless one was counted in the last grace_secs), a warning or a suspension,
-- and queues the email. Called by the database's own checks and by the AI check (service key).
create or replace function cs_record(p_user uuid, p_surface text, p_source text, p_excerpt text, p_hit text,
  p_labels jsonb default '[]', p_image text default null, p_ref_table text default null, p_ref_id uuid default null) returns bigint
language plpgsql security definer set search_path = public as $$
declare r cs_rules; last_at timestamptz; n int; cnt boolean; outc text; vid bigint;
begin
  select * into r from cs_rules where id = 1;
  perform pg_advisory_xact_lock(hashtext('cs_record:' || p_user::text));
  select max(created_at) into last_at from cs_violations where user_id = p_user and counted and reversed_at is null;
  cnt := last_at is null or last_at < now() - make_interval(secs => coalesce(r.grace_secs, 120));
  n := cs_strikes(p_user) + case when cnt then 1 else 0 end;
  outc := case when not cnt then 'blocked'
               when n >= coalesce(r.strikes, 3) then 'suspended'
               when n = coalesce(r.strikes, 3) - 1 then 'final'
               else 'warning' end;
  insert into cs_violations (user_id, surface, source, excerpt, hit, labels, image_path, ref_table, ref_id, counted, strike_no, outcome)
  values (p_user, p_surface, p_source, left(coalesce(p_excerpt, ''), 600), left(coalesce(p_hit, ''), 200), coalesce(p_labels, '[]'),
          left(p_image, 400), p_ref_table, p_ref_id, cnt, case when cnt then n else 0 end, outc)
  returning id into vid;
  if outc = 'suspended' then
    perform set_config('app.system', '1', true);
    update profiles set status = 'suspended' where id = p_user and status = 'active';
    perform set_config('app.system', '', true);
  end if;
  insert into cs_jobs (kind, violation_id) values ('notify', vid);
  return vid;
end $$;
revoke execute on function cs_record(uuid, text, text, text, text, jsonb, text, text, uuid) from public, anon, authenticated;
grant execute on function cs_record(uuid, text, text, text, text, jsonb, text, text, uuid) to service_role;

-- ---------------------------------------------------------------- 3. the AI check's work list
create table if not exists cs_jobs (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('scan', 'notify')),
  ref_table text, ref_id uuid,
  violation_id bigint references cs_violations (id) on delete cascade,
  created_at timestamptz not null default now(),
  taken_at timestamptz,
  done_at timestamptz,
  tries int not null default 0,
  last_error text
);
create index if not exists cs_jobs_open on cs_jobs (created_at) where done_at is null;
alter table cs_jobs enable row level security;
drop policy if exists "team reads the AI work list" on cs_jobs;
create policy "team reads the AI work list" on cs_jobs for select to authenticated using (is_staff());
revoke all on cs_jobs from anon, authenticated;
grant select on cs_jobs to authenticated;
grant all on cs_jobs to service_role;

-- the AI wasn't sure: the item stays up and the team decides
create table if not exists cs_reviews (
  id bigint generated always as identity primary key,
  user_id uuid not null references profiles (id) on delete cascade,
  surface text not null,
  ref_table text not null, ref_id uuid not null,
  excerpt text not null default '' check (char_length(excerpt) <= 600),
  hit text not null default '' check (char_length(hit) <= 200),
  labels jsonb not null default '[]',
  image_path text,
  created_at timestamptz not null default now(),
  decided_at timestamptz, decided_by uuid references profiles (id) on delete set null,
  decision text check (decision in ('keep', 'remove'))
);
create unique index if not exists cs_reviews_once on cs_reviews (ref_table, ref_id) where decided_at is null;
alter table cs_reviews enable row level security;
drop policy if exists "team reads AI reviews" on cs_reviews;
create policy "team reads AI reviews" on cs_reviews for select to authenticated using (is_staff());
revoke all on cs_reviews from anon, authenticated;
grant select on cs_reviews to authenticated;
grant all on cs_reviews to service_role;

-- wake the website's AI check straight away (the address and secret are the existing cron_targets row)
create or replace function cs_kick() returns void
language plpgsql security definer set search_path = public as $$
declare t record;
begin
  for t in select url, secret from cron_targets where url like '%/api/cron/content-check' loop
    perform net.http_get(url := t.url, headers := jsonb_build_object('Authorization', 'Bearer ' || t.secret), timeout_milliseconds := 25000);
  end loop;
exception when others then null;   -- no pg_net here: the every-minute schedule picks it up
end $$;
revoke all on function cs_kick() from public, anon, authenticated;

create or replace function cs_jobs_kick() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform cs_kick();
  return null;
end $$;
drop trigger if exists cs_jobs_kick on cs_jobs;
create trigger cs_jobs_kick after insert on cs_jobs for each statement execute function cs_jobs_kick();

-- the AI check's address, made from the existing safety cron row (same server, same secret)
insert into cron_targets (url, secret)
  select replace(url, '/api/cron/safety', '/api/cron/content-check'), secret from cron_targets where url like '%/api/cron/safety'
on conflict (url) do nothing;

-- every minute: anything still waiting (the server was busy or asleep) is picked up
create or replace function cs_jobs_tick() returns void
language plpgsql security definer set search_path = public as $$
begin
  update cs_jobs set taken_at = null where done_at is null and taken_at < now() - interval '3 minutes' and tries < 5;
  if exists (select 1 from cs_jobs where done_at is null and taken_at is null and tries < 5) then perform cs_kick(); end if;
  delete from cs_jobs where done_at < now() - interval '30 days';
end $$;
revoke all on function cs_jobs_tick() from public, anon, authenticated;
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('content-check', '* * * * *', 'select public.cs_jobs_tick()');
  end if;
exception when others then raise notice 'content-check not scheduled: %', sqlerrm;
end $$;

-- the server takes up to p_n jobs at once (two servers never take the same one)
create or replace function cs_take_jobs(p_n int) returns setof cs_jobs
language sql security definer set search_path = public as $$
  update cs_jobs j set taken_at = now(), tries = j.tries + 1
   where j.id in (select id from cs_jobs where done_at is null and taken_at is null and tries < 5 order by created_at limit least(greatest(p_n, 1), 50) for update skip locked)
  returning j.*;
$$;
create or replace function cs_job_done(p_id bigint, p_error text default null) returns void
language sql security definer set search_path = public as $$
  update cs_jobs set done_at = case when p_error is null then now() end, taken_at = case when p_error is null then taken_at end,
         last_error = left(p_error, 300) where id = p_id;
$$;
revoke execute on function cs_take_jobs(int), cs_job_done(bigint, text) from public, anon, authenticated;
grant execute on function cs_take_jobs(int), cs_job_done(bigint, text) to service_role;

-- the AI found clear harm in something already posted: take it down and record the strike
create or replace function cs_remove(p_table text, p_id uuid, p_source text, p_hit text, p_labels jsonb, p_image text default null) returns bigint
language plpgsql security definer set search_path = public as $$
declare who uuid; body text; surf text;
begin
  perform set_config('app.system', '1', true);
  if p_table = 'posts' then
    update posts set hidden_at = now() where id = p_id and hidden_at is null returning author_id, btrim(coalesce(title, '') || ' ' || body) into who, body; surf := 'post';
  elsif p_table = 'comments' then
    delete from comments where id = p_id returning author_id, comments.body into who, body; surf := 'comment';
  elsif p_table = 'messages' then
    delete from messages where id = p_id returning sender_id, messages.body into who, body; surf := 'message';
  elsif p_table = 'stories' then
    update stories set status = 'removed' where id = p_id and status in ('published', 'pending') returning author_id, caption into who, body; surf := 'story';
  end if;
  perform set_config('app.system', '', true);
  if who is null then return null; end if;   -- already gone
  update cs_reviews set decided_at = now(), decision = 'remove' where ref_table = p_table and ref_id = p_id and decided_at is null;
  return cs_record(who, surf, p_source, body, p_hit, p_labels, p_image, p_table, p_id);
end $$;
revoke execute on function cs_remove(text, uuid, text, text, jsonb, text) from public, anon, authenticated;
grant execute on function cs_remove(text, uuid, text, text, jsonb, text) to service_role;

-- ---------------------------------------------------------------- 4. the checks on every save
-- System writes (the server key, the team approving a held item, a message sent for someone) aren't checked.
-- The Hub team is checked like everyone else.
create or replace function cs_skip(p_actor uuid) returns boolean
language sql stable as $$
  select current_setting('app.safety_skip', true) = '1' or current_setting('app.system', true) = '1'
      or current_setting('app.system_message', true) = '1' or auth.uid() is null or auth.uid() is distinct from p_actor
$$;
create or replace function cs_on(p_surface text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select (surfaces ->> p_surface)::boolean from cs_rules where id = 1), true)
$$;

create or replace function cs_text_posts() returns trigger
language plpgsql security definer set search_path = public as $$
declare v jsonb; t text := btrim(coalesce(new.title, '') || ' ' || coalesce(new.body, ''));
begin
  if cs_skip(new.author_id) or not cs_on('post') then return new; end if;
  v := cs_check(t);
  if v ->> 'level' = 'strike' then
    perform cs_record(new.author_id, 'post', v ->> 'rule', t, v ->> 'hit');
    return null;
  elsif v ->> 'level' = 'review' then
    if tg_op = 'UPDATE' then raise exception 'safety: This edit needs a different word|“%” can be read the wrong way. Reword it and save again.', v ->> 'hit'; end if;
    perform safety_hold('post', new.author_id, to_jsonb(new), coalesce(nullif(new.title, '') || E'\n', '') || coalesce(new.body, ''),
      case when new.group_id is not null then 'In a group' when new.business_id is not null then 'As a business' else 'Feed' end,
      array['Possibly offensive: ' || (v ->> 'hit')]);
    return null;
  end if;
  return new;
end $$;
drop trigger if exists cs_text on posts;
create trigger cs_text before insert or update of body, title on posts for each row execute function cs_text_posts();

create or replace function cs_text_comments() returns trigger
language plpgsql security definer set search_path = public as $$
declare v jsonb;
begin
  if cs_skip(new.author_id) or not cs_on('comment') then return new; end if;
  v := cs_check(new.body);
  if v ->> 'level' = 'strike' then
    perform cs_record(new.author_id, 'comment', v ->> 'rule', new.body, v ->> 'hit');
    return null;
  elsif v ->> 'level' = 'review' then
    if tg_op = 'UPDATE' then raise exception 'safety: This edit needs a different word|“%” can be read the wrong way. Reword it and save again.', v ->> 'hit'; end if;
    perform safety_hold('comment', new.author_id, to_jsonb(new), new.body,
      left('On “' || coalesce((select coalesce(nullif(title, ''), left(body, 60)) from posts where id = new.post_id), 'a post') || '”', 200),
      array['Possibly offensive: ' || (v ->> 'hit')]);
    return null;
  end if;
  return new;
end $$;
drop trigger if exists cs_text on comments;
create trigger cs_text before insert or update of body on comments for each row execute function cs_text_comments();

create or replace function cs_text_messages() returns trigger
language plpgsql security definer set search_path = public as $$
declare v jsonb;
begin
  if cs_skip(new.sender_id) or not cs_on('message') then return new; end if;
  v := cs_check(new.body);
  if v ->> 'level' = 'strike' then
    perform cs_record(new.sender_id, 'message', v ->> 'rule', new.body, v ->> 'hit');
    return null;
  elsif v ->> 'level' = 'review' then
    perform safety_hold('message', new.sender_id, to_jsonb(new), new.body,
      left('To ' || coalesce((select full_name from profiles where id = new.recipient_id), 'a member'), 200),
      array['Possibly offensive: ' || (v ->> 'hit')]);
    return null;
  end if;
  return new;
end $$;
drop trigger if exists cs_text on messages;
create trigger cs_text before insert on messages for each row execute function cs_text_messages();

-- stories are saved by story_create, which goes on to add the pictures, so a story is marked removed (never shown)
-- or waiting for the team, instead of not saved
create or replace function cs_text_stories() returns trigger
language plpgsql security definer set search_path = public as $$
declare v jsonb;
begin
  if cs_skip(new.author_id) or not cs_on('story') or coalesce(btrim(new.caption), '') = '' then return new; end if;
  v := cs_check(new.caption);
  if v ->> 'level' = 'strike' then
    new.status := 'removed';
    perform cs_record(new.author_id, 'story', v ->> 'rule', new.caption, v ->> 'hit', '[]', null, 'stories', new.id);
  elsif v ->> 'level' = 'review' and new.status = 'published' then
    new.status := 'pending';
  end if;
  return new;
end $$;
drop trigger if exists cs_text on stories;
create trigger cs_text before insert or update of caption on stories for each row execute function cs_text_stories();

create or replace function cs_text_reviews() returns trigger
language plpgsql security definer set search_path = public as $$
declare v jsonb;
begin
  if cs_skip(new.author_id) or not cs_on('review') then return new; end if;
  v := cs_check(new.body);
  if v ->> 'level' = 'strike' then
    perform cs_record(new.author_id, 'review', v ->> 'rule', new.body, v ->> 'hit');
    return null;
  end if;
  return new;
end $$;
drop trigger if exists cs_text on company_reviews;
create trigger cs_text before insert or update of body on company_reviews for each row execute function cs_text_reviews();

create or replace function cs_text_blogs() returns trigger
language plpgsql security definer set search_path = public as $$
declare v jsonb; t text;
begin
  if cs_skip(new.author_id) or not cs_on('blog') then return new; end if;
  select btrim(coalesce(new.title, '') || ' ' || coalesce(string_agg(case jsonb_typeof(e) when 'array' then e ->> 1 when 'object' then coalesce(e ->> 'text', '') when 'string' then e #>> '{}' else '' end, ' '), ''))
    into t from jsonb_array_elements(case when jsonb_typeof(new.blocks) = 'array' then new.blocks else '[]'::jsonb end) e;
  v := cs_check(t);
  if v ->> 'level' = 'strike' then
    perform cs_record(new.author_id, 'blog', v ->> 'rule', t, v ->> 'hit');
    return null;
  end if;
  return new;
end $$;
drop trigger if exists cs_text on member_blogs;
create trigger cs_text before insert or update of title, blocks on member_blogs for each row execute function cs_text_blogs();

-- after a save, queue the AI check (only when it's switched on: no cost otherwise)
create or replace function cs_queue_scan() returns trigger
language plpgsql security definer set search_path = public as $$
declare r cs_rules; who uuid;
begin
  select * into r from cs_rules where id = 1;
  if r is null or not (r.text_ai or r.image_ai) or current_setting('app.system', true) = '1' or current_setting('app.safety_skip', true) = '1' then return null; end if;
  who := coalesce(to_jsonb(new) ->> 'author_id', to_jsonb(new) ->> 'sender_id')::uuid;
  if who is null or auth.uid() is distinct from who then return null; end if;
  insert into cs_jobs (kind, ref_table, ref_id) values ('scan', tg_table_name, new.id);
  return null;
end $$;
drop trigger if exists cs_scan on posts;
create trigger cs_scan after insert or update of body, title, images, image_url, video_poster on posts for each row execute function cs_queue_scan();
drop trigger if exists cs_scan on comments;
create trigger cs_scan after insert or update of body on comments for each row execute function cs_queue_scan();
drop trigger if exists cs_scan on messages;
create trigger cs_scan after insert on messages for each row execute function cs_queue_scan();
drop trigger if exists cs_scan on stories;
create trigger cs_scan after insert on stories for each row execute function cs_queue_scan();

-- ---------------------------------------------------------------- 5. suspended members are hidden
create or replace function is_suspended(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = p_user and status = 'suspended')
$$;

drop policy if exists "posts readable" on posts;
create policy "posts readable" on posts for select using (
  is_staff()
  or author_id = auth.uid()
  or (
    status = 'published'
    and hidden_at is null
    and not has_blocked(author_id)
    and not is_suspended(author_id)
    and (group_id is null or not is_private_group(group_id) or is_group_member(group_id))
    and (
      visibility = 'public'
      or (visibility = 'members' and auth.uid() is not null)
      or (visibility = 'connections' and is_connected(author_id))
    )
  )
);
drop policy if exists "comments readable" on comments;
create policy "comments readable" on comments for select
  using (exists (select 1 from posts p where p.id = post_id) and (author_id = auth.uid() or is_staff() or not is_suspended(author_id)));

-- ---------------------------------------------------------------- 6. what the member and the team call
-- the newest warning the member hasn't closed yet (the warning window)
create or replace function cs_my_warning() returns jsonb
language sql stable security definer set search_path = public as $$
  select to_jsonb(x) from (
    select v.id, v.surface, v.source, v.outcome, v.strike_no, left(v.excerpt, 160) as excerpt, v.hit, v.created_at,
           (select strikes from cs_rules where id = 1) as strikes, cs_strikes(v.user_id) as active
      from cs_violations v
     where v.user_id = auth.uid() and v.seen_at is null and v.reversed_at is null and v.created_at > now() - interval '30 days'
     order by v.created_at desc limit 1) x
$$;
create or replace function cs_seen(p_id bigint) returns void
language sql security definer set search_path = public as $$
  update cs_violations set seen_at = now() where user_id = auth.uid() and seen_at is null and id <= p_id;
$$;
-- did the member's last save just get stopped? (so the screen says why instead of "saved")
create or replace function cs_just_blocked() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from cs_violations where user_id = auth.uid() and created_at > now() - interval '20 seconds')
$$;
revoke execute on function cs_my_warning(), cs_seen(bigint), cs_just_blocked() from public, anon;
grant execute on function cs_my_warning(), cs_seen(bigint), cs_just_blocked() to authenticated;

-- the team: undo a strike (a mistake). A member suspended by these strikes gets their account back when they drop
-- under the limit. Logged in the CMS activity log (safety_log).
create or replace function cs_reverse(p_id bigint, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare v cs_violations; lim int;
begin
  if not is_staff() then raise exception 'Only the Hub team can do that.'; end if;
  update cs_violations set reversed_at = now(), reversed_by = auth.uid(), reverse_note = left(nullif(btrim(p_note), ''), 300)
   where id = p_id and reversed_at is null returning * into v;
  if v.id is null then raise exception 'That strike was already undone.'; end if;
  select strikes into lim from cs_rules where id = 1;
  if cs_strikes(v.user_id) < lim and exists (select 1 from cs_violations where user_id = v.user_id and outcome = 'suspended') then
    perform set_config('app.system', '1', true);
    update profiles set status = 'active' where id = v.user_id and status = 'suspended';
    perform set_config('app.system', '', true);
  end if;
  begin
    perform safety_log('undo strike', 'member', v.user_id::text, left(coalesce(p_note, ''), 120));
  exception when others then null;
  end;
end $$;

-- the team: an AI "not sure" item. Keep it, or remove it with a strike.
create or replace function cs_review_decide(p_id bigint, p_decision text) returns void
language plpgsql security definer set search_path = public as $$
declare r cs_reviews;
begin
  if not is_staff() then raise exception 'Only the Hub team can do that.'; end if;
  if p_decision not in ('keep', 'remove') then raise exception 'Unknown decision.'; end if;
  update cs_reviews set decided_at = now(), decided_by = auth.uid(), decision = p_decision where id = p_id and decided_at is null returning * into r;
  if r.id is null then raise exception 'Someone on the team already decided this one.'; end if;
  if p_decision = 'remove' then perform cs_remove(r.ref_table, r.ref_id, 'team', coalesce(nullif(r.hit, ''), 'Removed by the team'), r.labels, r.image_path); end if;
end $$;

-- the CMS overview: counts for the last p_days days
create or replace function cs_stats(p_days int default 30) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not is_staff() then null else jsonb_build_object(
    'blocked', (select count(*) from cs_violations where created_at > now() - make_interval(days => p_days) and source in ('words', 'insult')),
    'ai_text', (select count(*) from cs_violations where created_at > now() - make_interval(days => p_days) and source = 'ai_text'),
    'ai_image', (select count(*) from cs_violations where created_at > now() - make_interval(days => p_days) and source in ('ai_image', 'image_words')),
    'warnings', (select count(*) from cs_violations where created_at > now() - make_interval(days => p_days) and outcome in ('warning', 'final') and reversed_at is null),
    'suspended', (select count(*) from cs_violations where created_at > now() - make_interval(days => p_days) and outcome = 'suspended' and reversed_at is null),
    'reversed', (select count(*) from cs_violations where created_at > now() - make_interval(days => p_days) and reversed_at is not null),
    'to_review', (select count(*) from cs_reviews where decided_at is null),
    'waiting', (select count(*) from cs_jobs where done_at is null and tries < 5),
    'failing', (select count(*) from cs_jobs where done_at is null and tries >= 5),
    'checked', (select count(*) from cs_jobs where kind = 'scan' and done_at > now() - make_interval(days => p_days)),
    'connected', exists (select 1 from cron_targets where url like '%/api/cron/content-check')
  ) end
$$;
revoke execute on function cs_reverse(bigint, text), cs_review_decide(bigint, text), cs_stats(int) from public, anon;
grant execute on function cs_reverse(bigint, text), cs_review_decide(bigint, text), cs_stats(int) to authenticated;

-- ---------------------------------------------------------------- 7. the warning arrives live
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'cs_violations') then
    alter publication supabase_realtime add table public.cs_violations;
  end if;
end $$;
