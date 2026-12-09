-- Dec 9 (SK): CMS Phase 2, Members.
-- 1. Suspensions keep a reason and a note the member sees, with who and when.
-- 2. Demo accounts (profiles.is_sample): the team can mark or unmark them, and one switch
--    ("Show demo accounts on the site", on until launch) hides every demo account and its content from members.
--    Dashboard counts, Entrepreneur and Business of the Day follow the same switch.
-- 3. Grants get an optional "Closes on" date; a program hides from members by itself the day after it.

-- ---------- 1. suspension details ----------
alter table profiles
  add column if not exists suspend_reason text,
  add column if not exists suspend_note text,
  add column if not exists suspended_at timestamptz,
  add column if not exists suspended_by uuid references profiles(id) on delete set null;
create index if not exists profiles_suspended_by_idx on profiles (suspended_by) where suspended_by is not null;

-- ---------- 3. grant closing date ----------
alter table grant_programs add column if not exists closes_on date;

drop policy if exists "anyone reads active programs" on grant_programs;
create policy "anyone reads active programs" on grant_programs for select
  using ((active and (closes_on is null or closes_on >= (now() at time zone 'America/Toronto')::date)) or is_staff());

-- ---------- 2. demo accounts ----------
-- the switch: on (true) until launch. hub_settings only takes known keys: add 'demo' to whatever the list is now.
do $$
declare def text;
begin
  select pg_get_constraintdef(oid) into def from pg_constraint where conname = 'hub_settings_key_check' and conrelid = 'hub_settings'::regclass;
  if def is not null and position('''demo''' in def) = 0 then
    alter table hub_settings drop constraint hub_settings_key_check;
    execute 'alter table hub_settings add constraint hub_settings_key_check ' || replace(def, 'ARRAY[', 'ARRAY[''demo''::text, ');
  end if;
end $$;
insert into hub_settings (key, value) values ('demo', '{"show": true}') on conflict (key) do nothing;

create or replace function public.demo_on_site() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select (value ->> 'show')::boolean from hub_settings where key = 'demo'), true)
$$;

-- what a viewer may see: the team always sees demo accounts
create or replace function public.demo_shown() returns boolean
language sql stable security definer set search_path = public as $$
  select demo_on_site() or is_staff()
$$;

create or replace function public.is_demo_user(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select is_sample from profiles where id = p_user), false)
$$;

revoke all on function public.demo_on_site(), public.demo_shown(), public.is_demo_user(uuid) from public;
grant execute on function public.demo_on_site(), public.demo_shown(), public.is_demo_user(uuid) to anon, authenticated, service_role;

-- restrictive rules: they add to every existing read rule, so nothing else about who sees what changes
drop policy if exists "demo hidden" on profiles;
create policy "demo hidden" on profiles as restrictive for select
  using (demo_shown() or not is_sample or id = (select auth.uid()));
drop policy if exists "demo hidden" on posts;
create policy "demo hidden" on posts as restrictive for select
  using (demo_shown() or author_id = (select auth.uid()) or (not is_sample and not is_demo_user(author_id)));
drop policy if exists "demo hidden" on comments;
create policy "demo hidden" on comments as restrictive for select
  using (demo_shown() or author_id = (select auth.uid()) or (not is_sample and not is_demo_user(author_id)));
drop policy if exists "demo hidden" on groups;
create policy "demo hidden" on groups as restrictive for select
  using (demo_shown() or created_by = (select auth.uid()) or (not is_sample and not is_demo_user(created_by)));
drop policy if exists "demo hidden" on courses;
create policy "demo hidden" on courses as restrictive for select
  using (demo_shown() or course_can_edit(id) or not is_sample);
drop policy if exists "demo hidden" on sale_listings;
create policy "demo hidden" on sale_listings as restrictive for select
  using (demo_shown() or seller_id = (select auth.uid()) or (not is_sample and not is_demo_user(seller_id)));
drop policy if exists "demo hidden" on companies;
create policy "demo hidden" on companies as restrictive for select
  using (demo_shown() or owner_id is null or owner_id = (select auth.uid()) or is_team(id) or not is_demo_user(owner_id));

-- the team (and only the team) can now change the demo flag on a profile, through cms_set_demo below
create or replace function public.protect_profile_fields()
returns trigger language plpgsql security definer set search_path = public as $function$
begin
  if auth.uid() is not null then
    if not is_staff() then
      new.member_type := old.member_type;
      if coalesce(current_setting('app.system', true), '') <> '1' then new.status := old.status; end if;
      if new.profile_type in ('advisor', 'team') then new.profile_type := old.profile_type; end if;
      if old.profile_type in ('advisor', 'team') then new.profile_type := old.profile_type; end if;
    end if;
    if not is_admin() then
      new.role := old.role;
      new.plan := old.plan;
    end if;
    new.founding_number := old.founding_number;
    if not (is_staff() and coalesce(current_setting('app.demo', true), '') = '1') then
      new.is_sample := old.is_sample;
    end if;
  end if;
  if coalesce(current_setting('app.ready', true), '') <> '1' then
    new.ready_count := old.ready_count;
    new.ready_at := old.ready_at;
  end if;
  return new;
end $function$;

create or replace function public.cms_set_demo(p_ids uuid[], p_demo boolean) returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  perform cms_require_staff();
  if exists (select 1 from profiles where id = any (p_ids) and role = 'admin') and p_demo then
    raise exception 'An admin account cannot be marked as demo.';
  end if;
  perform set_config('app.demo', '1', true);
  update profiles set is_sample = p_demo where id = any (p_ids) and is_sample is distinct from p_demo;
  get diagnostics n = row_count;
  perform set_config('app.demo', '', true);
  return n;
end $$;

-- the switch itself, from the Members page
create or replace function public.cms_set_demo_on_site(p_show boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform cms_require_staff();
  insert into hub_settings (key, value, updated_at, updated_by) values ('demo', jsonb_build_object('show', p_show), now(), auth.uid())
  on conflict (key) do update set value = excluded.value, updated_at = now(), updated_by = auth.uid();
end $$;

-- suspend many at once, with the reason and the note the member sees
create or replace function public.cms_suspend(p_ids uuid[], p_reason text, p_note text) returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  perform cms_require_staff();
  if auth.uid() = any (p_ids) then raise exception 'You cannot suspend your own account.'; end if;
  if exists (select 1 from profiles where id = any (p_ids) and role = 'admin') then
    raise exception 'An admin account cannot be suspended. Remove their admin role first.';
  end if;
  update profiles set status = 'suspended', suspend_reason = nullif(left(trim(p_reason), 120), ''),
         suspend_note = nullif(left(trim(p_note), 600), ''), suspended_at = now(), suspended_by = auth.uid()
   where id = any (p_ids) and status <> 'suspended';
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function public.cms_reactivate(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform cms_require_staff();
  update profiles set status = 'active', suspend_reason = null, suspend_note = null, suspended_at = null, suspended_by = null where id = p_id;
end $$;

revoke all on function public.cms_set_demo(uuid[], boolean), public.cms_set_demo_on_site(boolean), public.cms_suspend(uuid[], text, text), public.cms_reactivate(uuid) from public, anon;
grant execute on function public.cms_set_demo(uuid[], boolean), public.cms_set_demo_on_site(boolean), public.cms_suspend(uuid[], text, text), public.cms_reactivate(uuid) to authenticated;

-- the Members list: a demo filter and the demo flag in each row
drop function if exists public.cms_users(text, text, text, text, integer, integer, uuid, text);
create function public.cms_users(p_search text default '', p_status text default '', p_role text default '', p_plan text default '',
  p_limit integer default 25, p_offset integer default 0, p_id uuid default null, p_confirmed text default '', p_demo text default '')
returns table(id uuid, email text, full_name text, headline text, location text, avatar_url text, member_type text, role text, status text,
  created_at timestamptz, last_sign_in_at timestamptz, email_confirmed_at timestamptz, provider text, posts bigint, connections bigint,
  is_sample boolean, total bigint)
language plpgsql stable security definer set search_path = public, auth as $function$
begin
  perform cms_require_staff();
  return query
  with base as (
    select p.*, u.email::text as email, u.last_sign_in_at, u.email_confirmed_at,
           coalesce(u.raw_app_meta_data ->> 'provider', 'email') as provider
      from profiles p join auth.users u on u.id = p.id
     where (p_id is null or p.id = p_id)
       and (coalesce(p_search, '') = '' or p.full_name ilike '%' || p_search || '%' or u.email ilike '%' || p_search || '%'
            or p.headline ilike '%' || p_search || '%' or p.location ilike '%' || p_search || '%')
       and (coalesce(p_status, '') = '' or p.status = p_status)
       and (coalesce(p_role, '') = '' or p.role = p_role)
       and (coalesce(p_plan, '') = '' or p.member_type = p_plan)
       and (coalesce(p_confirmed, '') = '' or (p_confirmed = 'yes') = (u.email_confirmed_at is not null))
       -- '' = real members only (the default), 'all' = everyone, 'only' = demo accounts only; one id always shows
       and (p_id is not null or p_demo = 'all' or (p_demo = 'only') = coalesce(p.is_sample, false))
  )
  select b.id, b.email, b.full_name, b.headline, b.location, b.avatar_url, b.member_type, b.role, b.status,
         b.created_at, b.last_sign_in_at, b.email_confirmed_at, b.provider,
         (select count(*) from posts x where x.author_id = b.id),
         (select count(*) from connections c where c.status = 'accepted' and (c.requester_id = b.id or c.addressee_id = b.id)),
         coalesce(b.is_sample, false),
         count(*) over ()
    from base b
   order by b.created_at desc
   limit least(greatest(p_limit, 1), 1000) offset greatest(p_offset, 0);
end $function$;
revoke all on function public.cms_users(text, text, text, text, integer, integer, uuid, text, text) from public, anon;
grant execute on function public.cms_users(text, text, text, text, integer, integer, uuid, text, text) to authenticated;

-- dashboard counts: members are real members; demo accounts are counted separately
create or replace function public.cms_overview()
returns jsonb language plpgsql stable security definer set search_path = public, auth as $function$
declare res jsonb;
begin
  perform cms_require_staff();
  select jsonb_build_object(
    'members', (select count(*) from profiles where not is_sample),
    'demo', (select count(*) from profiles where is_sample),
    'active', (select count(*) from profiles where status = 'active' and not is_sample),
    'suspended', (select count(*) from profiles where status = 'suspended' and not is_sample),
    'admins', (select count(*) from profiles where role = 'admin'),
    'unconfirmed', (select count(*) from auth.users u join profiles p on p.id = u.id where u.email_confirmed_at is null and not p.is_sample),
    'signed_in_7d', (select count(*) from auth.users u join profiles p on p.id = u.id where u.last_sign_in_at > now() - interval '7 days' and not p.is_sample),
    'posts', (select count(*) from posts),
    'comments', (select count(*) from comments),
    'reactions', (select count(*) from reactions),
    'reposts', (select count(*) from reposts),
    'saves', (select count(*) from saved_posts),
    'groups', (select count(*) from groups),
    'group_members', (select count(*) from group_members),
    'connections', (select count(*) from connections where status = 'accepted'),
    'pending_connections', (select count(*) from connections where status = 'pending'),
    'messages', (select count(*) from messages),
    'companies', (select count(*) from companies),
    'reviews', (select count(*) from company_reviews),
    'open_reports', (select count(*) from reports where status = 'open'),
    'plans', (select coalesce(jsonb_object_agg(member_type, n), '{}') from (select member_type, count(*) n from profiles where not is_sample group by 1) x),
    'kinds', (select coalesce(jsonb_object_agg(kind, n), '{}') from (select kind, count(*) n from posts group by 1) x),
    'series', (
      select jsonb_agg(jsonb_build_object(
               'day', d::date,
               'signups', (select count(*) from profiles where created_at::date = d::date and not is_sample),
               'posts', (select count(*) from posts where created_at::date = d::date),
               'comments', (select count(*) from comments where created_at::date = d::date),
               'reactions', (select count(*) from reactions where created_at::date = d::date)) order by d)
        from generate_series(current_date - 29, current_date, interval '1 day') d)
  ) into res;
  return res;
end $function$;

-- functions that read profiles past the read rules: they follow the switch too.
-- Entrepreneur and Business of the Day stop picking demo accounts once the switch is off.
do $$
declare f record; def text; out text;
begin
  for f in select p.oid, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname in ('get_profile_details', 'group_card_extras', 'match_candidates', 'mutual_connection_list', 'motd_auto', 'botd_auto')
  loop
    def := pg_get_functiondef(f.oid);
    out := case f.proname
      when 'get_profile_details' then replace(def, 'p.status = ''active''', 'p.status = ''active'' and (demo_shown() or not p.is_sample or p.id = auth.uid())')
      when 'group_card_extras' then replace(def, 'pr.status = ''active''', 'pr.status = ''active'' and (demo_shown() or not pr.is_sample)')
      when 'match_candidates' then replace(def, 'p.status = ''active''', 'p.status = ''active'' and (demo_shown() or not p.is_sample)')
      when 'mutual_connection_list' then replace(def, 'p.status = ''active''', 'p.status = ''active'' and (demo_shown() or not p.is_sample)')
      when 'motd_auto' then regexp_replace(def, '(\s+)order by p\.is_sample,', '\1and (demo_on_site() or not p.is_sample)\1order by p.is_sample,')
      when 'botd_auto' then regexp_replace(def, '(\s+)order by o\.is_sample,', '\1and (demo_on_site() or not o.is_sample)\1order by o.is_sample,')
    end;
    if out = def then raise exception 'cms phase 2: % did not change', f.proname; end if;
    execute out;
  end loop;
end $$;
