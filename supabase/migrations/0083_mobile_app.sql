-- Update 49: the SME Hub mobile app (iPhone and Android).
-- The app signs in with the same Supabase accounts and reads and writes the same tables under the same row rules
-- as the website. This migration adds only what a phone needs that the website did not have:
--   1. push devices and per-member push choices (messages, replies, event reminders, learning updates)
--   2. a push queue filled from the existing notifications, direct messages and business inquiry replies
--   3. one call that syncs lesson progress saved offline, without undoing progress made on another device
--   4. a 'mobile' page in the team settings (tabs, More links, home sections) read by the app
--   5. Apple and Google in-app purchases, applied to the same subscriptions and enrolments as Stripe
-- Nothing here changes how the website behaves.

-- ---------- 1. devices and choices ----------
create table if not exists push_devices (
  token text primary key check (token ~ '^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_-]{10,200}\]$'),
  member_id uuid not null references profiles (id) on delete cascade,
  platform text not null check (platform in ('ios', 'android')),
  locale text not null default 'en' check (locale in ('en', 'fr')),
  app_version text not null default '' check (char_length(app_version) <= 20),
  created_at timestamptz not null default now(),
  last_seen timestamptz not null default now()
);
create index if not exists push_devices_member on push_devices (member_id);
alter table push_devices enable row level security;
create policy "own devices read" on push_devices for select to authenticated using (member_id = auth.uid());
create policy "own devices delete" on push_devices for delete to authenticated using (member_id = auth.uid());
revoke all on push_devices from anon, authenticated;
grant select, delete on push_devices to authenticated;

-- a phone registers itself; a token that moves to another account (shared phone) moves with it
create or replace function register_push_device(p_token text, p_platform text, p_locale text default 'en', p_version text default '')
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not is_active() then raise exception 'push: sign in first'; end if;
  if (select count(*) from push_devices where member_id = auth.uid()) >= 10
     and not exists (select 1 from push_devices where token = p_token) then
    delete from push_devices where token = (select token from push_devices where member_id = auth.uid() order by last_seen limit 1);
  end if;
  insert into push_devices (token, member_id, platform, locale, app_version)
  values (p_token, auth.uid(), p_platform, case when p_locale = 'fr' then 'fr' else 'en' end, left(coalesce(p_version, ''), 20))
  on conflict (token) do update set member_id = excluded.member_id, platform = excluded.platform,
    locale = excluded.locale, app_version = excluded.app_version, last_seen = now();
end $$;
revoke all on function register_push_device(text, text, text, text) from public, anon;
grant execute on function register_push_device(text, text, text, text) to authenticated;

-- push is off until the member turns a kind on in the app (the app asks the phone for permission at that moment)
alter table member_settings add column if not exists push_messages boolean not null default false;
alter table member_settings add column if not exists push_replies boolean not null default false;
alter table member_settings add column if not exists push_events boolean not null default false;
alter table member_settings add column if not exists push_learning boolean not null default false;

-- ---------- 2. the push queue ----------
-- Only a title, a short line and the website path to open. Private text (message bodies) never goes in a push:
-- the app opens the path and the database checks access again before anything is shown.
create table if not exists push_queue (
  id bigint generated always as identity primary key,
  member_id uuid not null references profiles (id) on delete cascade,
  kind text not null check (kind in ('messages', 'replies', 'events', 'learning')),
  title text not null check (char_length(title) between 1 and 80),
  body text not null default '' check (char_length(body) <= 140),
  path text not null check (path ~ '^/[A-Za-z0-9/_?=&.-]*$' and char_length(path) <= 300),
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  tries smallint not null default 0
);
create index if not exists push_queue_unsent on push_queue (created_at) where sent_at is null;
alter table push_queue enable row level security;   -- no policies: only the push-send function (service role) reads it
revoke all on push_queue from anon, authenticated;

create or replace function push_name(p uuid) returns text language sql stable security definer set search_path = public as $$
  select coalesce(nullif(btrim(full_name), ''), 'A member') from profiles where id = p;
$$;
revoke all on function push_name(uuid) from public, anon, authenticated;

create or replace function push_enqueue(p_member uuid, p_kind text, p_title text, p_body text, p_path text)
returns void language plpgsql security definer set search_path = public as $$
declare on_ boolean;
begin
  select case p_kind when 'messages' then s.push_messages when 'replies' then s.push_replies
                     when 'events' then s.push_events when 'learning' then s.push_learning end
    into on_ from member_settings s where s.member_id = p_member;
  if not coalesce(on_, false) or not exists (select 1 from push_devices d where d.member_id = p_member) then return; end if;
  insert into push_queue (member_id, kind, title, body, path)
  values (p_member, p_kind, left(p_title, 80), left(coalesce(p_body, ''), 140), p_path);
end $$;
revoke all on function push_enqueue(uuid, text, text, text, text) from public, anon, authenticated;

-- existing notifications become pushes when the member chose that kind
create or replace function push_from_notification() returns trigger
language plpgsql security definer set search_path = public as $$
declare k text; t text; b text; p text; who text := push_name(new.actor_id); grp uuid;
begin
  if new.type = 'comment' then
    select group_id into grp from posts where id = new.post_id;
    k := 'replies'; t := case when grp is null then 'New comment' else 'New reply in your group' end;
    b := who || ' commented on your post'; p := '/posts/' || new.post_id;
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
drop trigger if exists push_from_notification on notifications;
create trigger push_from_notification after insert on notifications for each row execute function push_from_notification();

create or replace function push_from_message() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform push_enqueue(new.recipient_id, 'messages', push_name(new.sender_id), 'Sent you a message', '/messages?with=' || new.sender_id);
  return new;
end $$;
drop trigger if exists push_from_message on messages;
create trigger push_from_message after insert on messages for each row execute function push_from_message();

-- a business answers an inquiry: the member who asked hears about it
create or replace function push_from_inquiry_reply() returns trigger
language plpgsql security definer set search_path = public as $$
declare q business_inquiries; biz text;
begin
  select * into q from business_inquiries where id = new.inquiry_id;
  if not found or new.author_id = q.sender_id then return new; end if;
  select name into biz from companies where id = q.company_id;
  perform push_enqueue(q.sender_id, 'messages', coalesce(biz, 'A business'), 'Replied to your enquiry', '/businesses/messages?i=' || q.id);
  return new;
end $$;
drop trigger if exists push_from_inquiry_reply on business_inquiry_messages;
create trigger push_from_inquiry_reply after insert on business_inquiry_messages for each row execute function push_from_inquiry_reply();

-- the push-send function claims a batch, then marks what went out
create or replace function push_claim(p_limit int default 200)
returns table (id bigint, member_id uuid, kind text, title text, body text, path text, tokens text[])
language sql security definer set search_path = public as $$
  update push_queue q set tries = q.tries + 1
  where q.id in (select x.id from push_queue x where x.sent_at is null and x.tries < 3 and x.created_at > now() - interval '1 day'
                 order by x.created_at limit greatest(1, least(p_limit, 500)) for update skip locked)
  returning q.id, q.member_id, q.kind, q.title, q.body, q.path,
    array(select d.token from push_devices d where d.member_id = q.member_id);
$$;
create or replace function push_done(p_ids bigint[], p_dead_tokens text[]) returns void
language sql security definer set search_path = public as $$
  update push_queue set sent_at = now() where id = any(p_ids);
  delete from push_devices where token = any(coalesce(p_dead_tokens, '{}'));
  delete from push_queue where created_at < now() - interval '14 days';
$$;
revoke all on function push_claim(int) from public, anon, authenticated;
revoke all on function push_done(bigint[], text[]) from public, anon, authenticated;
grant execute on function push_claim(int), push_done(bigint[], text[]) to service_role;

-- ---------- 3. offline lesson progress ----------
-- The app keeps what a learner did offline and sends it once on reconnection. Rules:
--   * a lesson done anywhere stays done (the earliest time is kept; nothing is ever un-done)
--   * a video position only replaces the saved one if it was saved later
--   * the same access checks as on the website (enrolment, order, drip); a locked lesson is skipped, not an error
-- Returns, per lesson, what the database now holds, so the app shows the merged state.
create or replace function sync_lesson_progress(p_items jsonb)
returns table (lesson_id uuid, done_at timestamptz, video_pos numeric, skipped text)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare it jsonb; lid uuid; l lessons; d timestamptz; at_ timestamptz; pos numeric; me uuid := auth.uid(); n int := 0; touched uuid[] := '{}';
begin
  if me is null then raise exception 'sync: sign in first'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 200 then raise exception 'sync: send up to 200 lessons at a time'; end if;
  for it in select * from jsonb_array_elements(p_items) loop
    n := n + 1;
    begin
      lid := (it ->> 'lesson_id')::uuid;
    exception when others then
      continue;
    end;
    select * into l from lessons x where x.id = lid;
    if not found then lesson_id := lid; done_at := null; video_pos := null; skipped := 'missing'; return next; continue; end if;
    if not lesson_open_ok(lid) or not exists (select 1 from enrolments e where e.member_id = me and e.course_id = l.course_id) then
      lesson_id := lid; done_at := null; video_pos := null; skipped := 'locked'; return next; continue;
    end if;
    -- times from the phone are never in the future and never before enrolment
    at_ := least(now(), coalesce(nullif(it ->> 'updated_at', '')::timestamptz, now()));
    d := case when l.type in ('video', 'text') and nullif(it ->> 'done_at', '') is not null
              then least(now(), (it ->> 'done_at')::timestamptz) end;
    pos := greatest(0, least(coalesce(nullif(it ->> 'video_pos', '')::numeric, 0), 86400));
    insert into lesson_progress as lp (member_id, lesson_id, course_id, done_at, video_pos, updated_at)
    values (me, lid, l.course_id, d, case when d is null then pos else 0 end, at_)
    on conflict (member_id, lesson_id) do update set
      done_at = case when lp.done_at is null then excluded.done_at
                     when excluded.done_at is null then lp.done_at
                     else least(lp.done_at, excluded.done_at) end,
      video_pos = case when coalesce(lp.done_at, excluded.done_at) is not null then 0
                       when excluded.updated_at > lp.updated_at then excluded.video_pos else lp.video_pos end,
      updated_at = greatest(lp.updated_at, excluded.updated_at);
    touched := touched || l.course_id;
    if (it ->> 'opened')::boolean is true then
      update enrolments set last_lesson_id = lid, last_opened_at = greatest(coalesce(last_opened_at, at_), at_)
      where member_id = me and course_id = l.course_id and coalesce(last_opened_at, '-infinity') <= at_;
    end if;
    return query select p.lesson_id, p.done_at, p.video_pos::numeric, null::text from lesson_progress p where p.member_id = me and p.lesson_id = lid;
  end loop;
  perform course_check_complete(c, me) from unnest(touched) as c group by c;
end $$;
revoke all on function sync_lesson_progress(jsonb) from public, anon;
grant execute on function sync_lesson_progress(jsonb) to authenticated;

-- ---------- 4. the team's mobile settings ----------
alter table hub_settings drop constraint if exists hub_settings_key_check;
alter table hub_settings add constraint hub_settings_key_check
  check (key in ('profiles', 'feed', 'groups', 'blogs', 'hashtags', 'stories', 'automations', 'help', 'mobile'));

-- ---------- 5. Apple and Google in-app purchases ----------
-- Which store product unlocks which Hub product. Prices live in the stores; the app shows the store's own price.
create table if not exists store_products (
  id text primary key check (id ~ '^[a-z0-9_.]{3,60}$'),
  kind text not null check (kind in ('plan', 'course')),
  plan text check (plan in ('plus', 'advisor')),
  billing_interval text check (billing_interval in ('month', 'year')),
  course_id uuid references courses (id) on delete cascade,
  apple_id text unique check (apple_id ~ '^[A-Za-z0-9_.]{3,100}$'),
  google_id text unique check (google_id ~ '^[a-z0-9_.]{3,100}$'),
  active boolean not null default false,
  created_at timestamptz not null default now(),
  check ((kind = 'plan' and plan is not null and billing_interval is not null and course_id is null)
      or (kind = 'course' and course_id is not null and plan is null))
);
alter table store_products enable row level security;
create policy "store products readable" on store_products for select to anon, authenticated using (active or is_staff());
create policy "team edits store products" on store_products for all to authenticated using (is_staff()) with check (is_staff());
revoke all on store_products from anon, authenticated;
grant select on store_products to anon, authenticated;
grant insert, update, delete on store_products to authenticated;

create table if not exists store_purchases (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references profiles (id) on delete cascade,
  store text not null check (store in ('apple', 'google')),
  product_id text not null references store_products (id),
  transaction_id text not null,
  original_id text not null,
  environment text not null check (environment in ('sandbox', 'production')),
  status text not null check (status in ('active', 'expired', 'refunded', 'revoked', 'grace')),
  purchased_at timestamptz not null,
  expires_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (store, transaction_id)
);
create index if not exists store_purchases_original on store_purchases (store, original_id);
alter table store_purchases enable row level security;
create policy "own purchases readable" on store_purchases for select to authenticated using (member_id = auth.uid() or is_staff());
revoke all on store_purchases from anon, authenticated;
grant select on store_purchases to authenticated;

-- Called only by the store-verify and store-notify functions after the store itself confirmed the purchase.
-- Plans go through the same apply_subscription as Stripe; courses through the same enrol_paid.
-- A purchase already tied to one Hub account can never be moved to another by a restore.
create or replace function apply_store_purchase(
  p_member uuid, p_store text, p_product text, p_tx text, p_original text, p_env text,
  p_status text, p_purchased timestamptz, p_expires timestamptz, p_price_cents int default 0
) returns text language plpgsql security definer set search_path = public as $$
declare prod store_products; owner_ uuid; r text; sub_status text;
begin
  select * into prod from store_products where id = p_product;
  if not found then raise exception 'store: unknown product %', p_product; end if;
  select member_id into owner_ from store_purchases where store = p_store and original_id = p_original limit 1;
  if owner_ is not null and owner_ <> p_member then return 'belongs to another account'; end if;

  insert into store_purchases (member_id, store, product_id, transaction_id, original_id, environment, status, purchased_at, expires_at)
  values (p_member, p_store, p_product, p_tx, p_original, p_env, p_status, p_purchased, p_expires)
  on conflict (store, transaction_id) do update set status = excluded.status, expires_at = excluded.expires_at, updated_at = now();

  if prod.kind = 'plan' then
    sub_status := case p_status when 'active' then 'active' when 'grace' then 'past_due' else 'canceled' end;
    r := apply_subscription(p_store || ':' || p_tx || ':' || p_status, 'store.' || p_status, clock_timestamp(), p_member, null,
                            p_store || ':' || p_original, prod.plan, prod.billing_interval, sub_status,
                            p_expires, p_status <> 'active', false);
  elsif p_status in ('active', 'grace') then
    r := enrol_paid(p_member, prod.course_id, p_store || ':' || p_original, greatest(0, p_price_cents), 0,
                    case p_store when 'apple' then 'App Store' else 'Google Play' end);
  else
    -- refunds and revokes remove a store-bought course, the same as a Stripe refund would
    delete from enrolments where member_id = p_member and course_id = prod.course_id and payment_id = p_store || ':' || p_original;
    r := 'removed';
  end if;
  return coalesce(r, 'ok');
end $$;
revoke all on function apply_store_purchase(uuid, text, text, text, text, text, text, timestamptz, timestamptz, int) from public, anon, authenticated;
grant execute on function apply_store_purchase(uuid, text, text, text, text, text, text, timestamptz, timestamptz, int) to service_role;
