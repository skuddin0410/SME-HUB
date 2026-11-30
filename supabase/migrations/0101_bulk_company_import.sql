-- CMS bulk company import from Excel (30 Nov 2026). Plan: docs/superpowers/plans/2026-11-30-bulk-company-import.md
-- An admin uploads up to 50 companies; the server checks them, stages the clean rows here, creates one account per
-- owner (Auth, with the service key), then cms_import_companies() writes every page in ONE transaction. Each owner gets
-- a one-time set-up link (only its SHA-256 is stored) to choose their own password. No email is sent by the import.
-- Safe to run more than once.

-- ---------- staged jobs and rows (admins only) ----------
create table if not exists import_jobs (
  id uuid primary key default gen_random_uuid(),
  kind text not null default 'companies' check (kind in ('companies')),
  created_by uuid not null references profiles (id),
  created_by_name text not null default '' check (char_length(created_by_name) <= 120),
  file_name text not null check (char_length(file_name) <= 200),
  file_sha256 text not null check (file_sha256 ~ '^[0-9a-f]{64}$'),
  row_count int not null check (row_count between 1 and 50),
  draft boolean not null default false,
  status text not null default 'checked' check (status in ('checked', 'importing', 'done', 'rolled_back')),
  error text check (char_length(error) <= 500),
  created_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz,
  lease_until timestamptz                       -- one server call at a time works on a job (see actions.ts)
);
alter table import_jobs add column if not exists lease_until timestamptz;
create index if not exists import_jobs_recent on import_jobs (created_at desc);
create index if not exists import_jobs_file on import_jobs (file_sha256);

create table if not exists import_rows (
  job_id uuid not null references import_jobs (id) on delete cascade,
  row_no int not null check (row_no between 2 and 100),
  data jsonb,                                   -- the cleaned row; set to null after 90 days
  user_id uuid references auth.users (id) on delete set null,
  company_id uuid references companies (id) on delete set null,
  logo_url text,
  cover_url text,
  status text not null default 'pending' check (status in ('pending', 'created', 'linked')),
  primary key (job_id, row_no)                  -- no password or token column, on purpose
);

alter table import_jobs enable row level security;
alter table import_rows enable row level security;
drop policy if exists "import jobs by admins" on import_jobs;
drop policy if exists "import rows by admins" on import_rows;
create policy "import jobs by admins" on import_jobs for all to authenticated using (is_admin()) with check (is_admin() and created_by = auth.uid());
create policy "import rows by admins" on import_rows for all to authenticated using (is_admin()) with check (is_admin());
revoke all on import_jobs, import_rows from anon, authenticated;
grant select, insert, update on import_jobs, import_rows to authenticated;

-- ---------- the check against what's already on the Hub ----------
-- p_names: [{"key": "<letters and digits of the name>", "city": "<city>", "name": "<as typed>"}]
create or replace function cms_import_conflicts(p_emails text[], p_names jsonb)
returns table (kind text, value text, detail text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  return query
    select 'email'::text, lower(u.email)::text, null::text from auth.users u where lower(u.email) = any (p_emails)
    union all
    select case when lower(c.city) = lower(n ->> 'city') then 'company' else 'company_elsewhere' end,
           n ->> 'key', c.name || ', ' || c.city
    from jsonb_array_elements(coalesce(p_names, '[]')) n
    join companies c on c.status in ('published', 'pending')
      and regexp_replace(lower(c.name), '[^a-z0-9]+', '', 'g') = n ->> 'key'
    union all
    select 'name_blocked', n ->> 'key', safety_name_taken(n ->> 'name')
    from jsonb_array_elements(coalesce(p_names, '[]')) n
    where safety_name_taken(n ->> 'name') is not null;
end $$;
revoke execute on function cms_import_conflicts(text[], jsonb) from public, anon;
grant execute on function cms_import_conflicts(text[], jsonb) to authenticated;

-- ---------- the pages: every row in one transaction ----------
create or replace function cms_import_companies(p_job uuid) returns int
language plpgsql security definer set search_path = public as $$
declare r record; d jsonb; cid uuid; base text; s text; n int := 0; i int; v_draft boolean;
begin
  if not is_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  select draft into v_draft from import_jobs where id = p_job and status = 'importing' and created_by = auth.uid() for update;
  if not found then raise exception 'This import is not ready or belongs to someone else.'; end if;
  for r in select * from import_rows where job_id = p_job order by row_no loop
    begin
      if r.company_id is not null then continue; end if; -- made by an earlier try: never a second page
      if r.user_id is null then raise exception 'the account is missing'; end if;
      d := r.data;
      base := trim(both '-' from regexp_replace(lower(d ->> 'name'), '[^a-z0-9]+', '-', 'g'));
      if base = '' then base := 'business'; end if;
      base := left(base, 70);
      s := base; i := 1;
      -- taken slugs, and the words the site uses for its own pages (/businesses/new, mine, category, city)
      while s in ('new', 'mine', 'category', 'city') or exists (select 1 from companies where slug = s) loop
        i := i + 1; s := base || '-' || i;
      end loop;
      insert into companies (owner_id, slug, name, category, sub, kind, description, about, website, city, province, tz,
          service_area, show_address, show_email, show_phone, booking_url, social, logo_url, cover_url, status, claimable, primary_action)
      values (r.user_id, s, d ->> 'name', d ->> 'category', coalesce(d ->> 'sub', ''), coalesce(nullif(d ->> 'kind', ''), 'storefront'),
          d ->> 'description', coalesce(d ->> 'about', ''), coalesce(d ->> 'website', ''), d ->> 'city', d ->> 'province',
          case d ->> 'province'
            when 'BC' then 'America/Vancouver' when 'AB' then 'America/Edmonton' when 'MB' then 'America/Winnipeg'
            when 'SK' then 'America/Regina' when 'NS' then 'America/Halifax' when 'NB' then 'America/Halifax'
            when 'PE' then 'America/Halifax' when 'NL' then 'America/St_Johns' when 'YT' then 'America/Whitehorse'
            when 'NT' then 'America/Yellowknife' when 'NU' then 'America/Iqaluit' else 'America/Toronto' end,
          coalesce(d ->> 'serviceArea', ''), coalesce((d ->> 'showAddress')::boolean, false), coalesce((d ->> 'showEmail')::boolean, false),
          coalesce((d ->> 'showPhone')::boolean, false), coalesce(d ->> 'bookingUrl', ''),
          jsonb_strip_nulls(jsonb_build_object('instagram', nullif(d ->> 'instagram', ''), 'facebook', nullif(d ->> 'facebook', ''), 'linkedin', nullif(d ->> 'linkedin', ''))),
          r.logo_url, r.cover_url, case when v_draft then 'draft' else 'published' end, false, 'message')
      returning id into cid;
      -- the owner's team row is added by the company_owner_on_team trigger
      insert into business_private (company_id, street, postal, email, phone)
      values (cid, coalesce(d ->> 'street', ''), coalesce(d ->> 'postal', ''), coalesce(d ->> 'bizEmail', ''),
              case when coalesce(d ->> 'phone', '') <> '' then '+1' || (d ->> 'phone') else '' end)
      on conflict (company_id) do update set street = excluded.street, postal = excluded.postal, email = excluded.email, phone = excluded.phone;
      update profiles set full_name = left((d ->> 'ownerFirst') || ' ' || (d ->> 'ownerLast'), 80),
             headline = coalesce(d ->> 'ownerTitle', ''), location = d ->> 'city'
      where id = r.user_id;
      update import_rows set company_id = cid, status = 'created' where job_id = p_job and row_no = r.row_no;
      n := n + 1;
    exception when others then
      raise exception 'Row %: %', r.row_no, sqlerrm;
    end;
  end loop;
  return n;
end $$;
revoke execute on function cms_import_companies(uuid) from public, anon;
grant execute on function cms_import_companies(uuid) to authenticated;

-- ---------- one-time set-up links (server only; only the token's SHA-256 is kept) ----------
create table if not exists owner_setup_links (
  token_hash text primary key check (token_hash ~ '^[0-9a-f]{64}$'),
  user_id uuid not null references auth.users (id) on delete cascade,
  job_id uuid references import_jobs (id) on delete set null,
  created_by uuid,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz
);
create index if not exists owner_setup_links_user on owner_setup_links (user_id, created_at desc);
alter table owner_setup_links enable row level security;
revoke all on owner_setup_links from public, anon, authenticated;
-- the server (service key) reads and writes jobs, rows and links for the daily cleanup and the set-up page
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant select, insert, update, delete on owner_setup_links, import_jobs, import_rows to service_role;
  end if;
end $$;

create or replace function setup_link_new(p_user uuid, p_hash text, p_job uuid, p_by uuid) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare exp timestamptz := now() + interval '14 days';
begin
  delete from owner_setup_links where user_id = p_user and used_at is null;
  insert into owner_setup_links (token_hash, user_id, job_id, created_by, expires_at) values (p_hash, p_user, p_job, p_by, exp);
  return exp;
end $$;

create or replace function setup_link_peek(p_hash text)
returns table (user_id uuid, email text, full_name text, ok boolean)
language sql stable security definer set search_path = public as $$
  select l.user_id, u.email::text, coalesce(p.full_name, '')::text, l.used_at is null and l.expires_at > now()
  from owner_setup_links l join auth.users u on u.id = l.user_id left join profiles p on p.id = l.user_id
  where l.token_hash = p_hash
$$;

create or replace function setup_link_use(p_hash text) returns uuid
language sql security definer set search_path = public as $$
  update owner_setup_links set used_at = now() where token_hash = p_hash and used_at is null and expires_at > now() returning user_id
$$;

create or replace function setup_link_unuse(p_hash text) returns void
language sql security definer set search_path = public as $$
  update owner_setup_links set used_at = null where token_hash = p_hash and expires_at > now()
$$;

revoke execute on function setup_link_new(uuid, text, uuid, uuid), setup_link_peek(text), setup_link_use(text), setup_link_unuse(text) from public, anon, authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function setup_link_new(uuid, text, uuid, uuid), setup_link_peek(text), setup_link_use(text), setup_link_unuse(text) to service_role;
  end if;
end $$;

-- each owner's set-up state, for the CMS member page and import results (admins only)
create or replace function cms_setup_status(p_users uuid[])
returns table (user_id uuid, state text, expires_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  return query
    select distinct on (l.user_id) l.user_id,
           case when l.used_at is not null then 'done' when l.expires_at <= now() then 'expired' else 'waiting' end,
           l.expires_at
    from owner_setup_links l where l.user_id = any (p_users)
    order by l.user_id, (l.used_at is not null) desc, l.created_at desc;
end $$;
revoke execute on function cms_setup_status(uuid[]) from public, anon;
grant execute on function cms_setup_status(uuid[]) to authenticated;

-- ---------- housekeeping (the daily cleanup route, with the service key) ----------
create or replace function import_stale_jobs() returns setof uuid
language sql stable security definer set search_path = public as $$
  select id from import_jobs where status = 'importing' and coalesce(started_at, created_at) < now() - interval '1 hour'
$$;
create or replace function import_clear_old_rows() returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  update import_rows r set data = null from import_jobs j
  where j.id = r.job_id and r.data is not null and j.created_at < now() - interval '90 days';
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function import_stale_jobs(), import_clear_old_rows() from public, anon, authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function import_stale_jobs(), import_clear_old_rows() to service_role;
  end if;
end $$;

-- ---------- the CMS Audit log covers import jobs, but not the rows' personal data ----------
create or replace function cms_audit_attach() returns void
language plpgsql security definer set search_path = public as $$
declare t text;
begin
  for t in
    select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind = 'r'
       and c.relname <> all (array[
         'cms_events', 'messages', 'maple_messages', 'maple_usage', 'ai_asks', 'hub_ai_use', 'grant_ai_use',
         'rate_hits', 'login_attempts', 'signin_challenges', 'trusted_devices', 'user_security', 'push_devices', 'push_queue',
         'keep_warm', 'link_cache', 'mail_sent', 'cron_targets', 'founding_counter', 'welcome_emails', 'signup_log',
         'profile_views', 'business_page_views', 'sale_views', 'story_seen', 'directory_searches', 'business_card_stats',
         'deadline_sent', 'event_reminders_sent', 'course_mail_log', 'post_edits', 'mod_log',
         'billing_customers', 'billing_details', 'billing_events', 'store_purchases', 'subscriptions',
         'lesson_progress', 'quiz_attempts', 'poll_votes', 'reactions', 'story_likes', 'thread_votes', 'saved_posts',
         'saved_courses', 'event_saves', 'grant_saves', 'job_saves', 'sale_saves', 'article_marks', 'notifications',
         'work_email_codes',
         -- 0101: imported rows hold owners' names and emails, cleared after 90 days; the audit log must not keep a copy
         'import_rows', 'owner_setup_links'])
  loop
    execute format('drop trigger if exists cms_admin_track on %I', t);
    execute format('drop trigger if exists cms_audit_mark_start on %I', t);
    execute format('drop trigger if exists cms_audit_mark_end on %I', t);
    execute format('create trigger cms_audit_mark_start before insert or update or delete on %I for each statement execute function cms_audit_mark()', t);
    execute format('create trigger cms_audit_mark_end after insert or update or delete on %I for each statement execute function cms_audit_mark()', t);
    execute format('create trigger cms_admin_track after insert or update or delete on %I for each row execute function cms_admin_track()', t);
  end loop;
end $$;
revoke execute on function cms_audit_attach() from public, anon, authenticated;
select cms_audit_attach();
drop trigger if exists cms_admin_track on import_rows;
drop trigger if exists cms_audit_mark_start on import_rows;
drop trigger if exists cms_audit_mark_end on import_rows;
