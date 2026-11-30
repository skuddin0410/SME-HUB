-- No automated posting or bulk copying through the database API (30 Nov 2026).
--
-- The problem: the site's public key is in every page. With it, a member could sign in once and then post, comment,
-- react, review and add stories straight into the database from n8n, a script or an AI agent, without ever opening
-- SME Hub. And anyone, signed in or not, could download every business's phone, email and street address
-- (business_contact) and the whole member list (search_members with any limit).
--
-- The fix:
-- 1. The SME Hub website's server sends a secret header on every database request. Only its SHA-256 is stored here,
--    in a table nobody can read through the API; the secret itself lives only in AWS Amplify (HUB_SERVER_KEY).
-- 2. Writes of posts, comments, reactions, reposts, reviews, poll votes and stories are checked
--    (posts and comments on edit too). What happens to a write that doesn't come from the server depends on the mode:
--      'log'     allowed
--      'app'     allowed only from the SME Hub mobile app (until the app posts through the server), else refused
--      'enforce' refused: only the SME Hub server may write (switch on once the app posts through the server)
--    Allowed direct writes are recorded in hub_direct_writes (kept 30 days). A refused write can't be recorded there
--    (the refusal undoes the whole request), but it appears in Supabase's Postgres logs as
--    "safety: Please post on smehub.ca or in the SME Hub app. Automated posting is not allowed." 
--    Until the secret is set (hub_set_server_key), nothing is refused, so the site keeps working during setup.
-- 3. business_contact (phone, email, street) answers only the SME Hub server. Member and business searches return
--    at most 50 at a time and stop after the first 1,000 for anyone else, so lists can't be dumped.
-- Requests from inside the database (cron, the SQL Editor, migrations) and the service key are never affected.
-- Safe to run more than once.

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table if not exists private.hub_guard (
  id int primary key default 1 check (id = 1),
  key_hash text,                      -- sha256 of HUB_SERVER_KEY, hex; null = not set up yet
  mode text not null default 'app' check (mode in ('log', 'app', 'enforce')),
  updated_at timestamptz not null default now()
);
insert into private.hub_guard (id) values (1) on conflict (id) do nothing;

-- one line per allowed write that did not come from the SME Hub server (kept 30 days): today, the app's posts,
-- comments and reactions. Shows the team how much still goes around the server before switching to 'enforce'.
create table if not exists public.hub_direct_writes (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  member_id uuid,
  tbl text not null,
  op text not null,
  client text not null default '',   -- 'app' (the SME Hub mobile app) or 'other'
  agent text not null default ''
);
create index if not exists hub_direct_writes_at on public.hub_direct_writes (at desc);
create index if not exists hub_direct_writes_member on public.hub_direct_writes (member_id, at desc);
alter table public.hub_direct_writes enable row level security;
revoke all on public.hub_direct_writes from anon, authenticated;
drop policy if exists "team reads direct writes" on public.hub_direct_writes;
create policy "team reads direct writes" on public.hub_direct_writes for select to authenticated using (is_staff());
grant select on public.hub_direct_writes to authenticated;

-- who sent this request: 'server' (SME Hub website server, the service key, or inside the database), 'app', or 'other'
create or replace function public.hub_caller() returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  claims text := current_setting('request.jwt.claims', true);
  role text := coalesce(nullif(claims, '')::jsonb ->> 'role', nullif(current_setting('request.jwt.claim.role', true), ''));
  hdrs jsonb := coalesce(nullif(current_setting('request.headers', true), '')::jsonb, '{}'::jsonb);
  want text;
begin
  -- not a request from a browser, app or script (cron, SQL Editor, migrations), or the service key
  if role is null or role not in ('anon', 'authenticated') then return 'server'; end if;
  select g.key_hash into want from private.hub_guard g where g.id = 1;
  if want is null then return 'server'; end if;  -- not set up yet: nothing is refused
  if hdrs ? 'x-hub-server' and encode(sha256(convert_to(hdrs ->> 'x-hub-server', 'UTF8')), 'hex') = want then return 'server'; end if;
  -- the SME Hub mobile app (supabase-js for React Native). Easy to imitate, so it is only trusted in 'app' mode,
  -- until the app writes through the server (with device attestation) and the mode becomes 'enforce'
  -- (supabase-js 2.100+ sends "supabase-js/2.119.2; framework=react-native"; older versions "supabase-js-react-native/2.x")
  if coalesce(hdrs ->> 'x-client-info', '') ~ '(^supabase-js-react-native/|(^|; )framework=react-native(;|$))' then return 'app'; end if;
  return 'other';
end $$;
revoke execute on function public.hub_caller() from public, anon, authenticated;

create or replace function public.hub_server() returns boolean
language sql stable security definer set search_path = '' as $$ select public.hub_caller() = 'server' $$;
revoke execute on function public.hub_server() from public, anon, authenticated;

-- the check on each content table
create or replace function public.hub_guard_write() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  who text := hub_caller();
  m text;
  stop boolean;
  hdrs jsonb;
begin
  if who = 'server' then return coalesce(new, old); end if;
  select g.mode into m from private.hub_guard g where g.id = 1;
  stop := m = 'enforce' or (m = 'app' and who <> 'app');
  if not stop then
    hdrs := coalesce(nullif(current_setting('request.headers', true), '')::jsonb, '{}'::jsonb);
    insert into hub_direct_writes (member_id, tbl, op, client, agent)
    values (auth.uid(), tg_table_name, lower(tg_op), who, left(coalesce(hdrs ->> 'user-agent', ''), 160));
    if random() < 0.01 then delete from hub_direct_writes where at < now() - interval '30 days'; end if;
  else
    -- "safety:" lets the website and the app show the sentence after it
    raise exception 'safety: Please post on smehub.ca or in the SME Hub app. Automated posting is not allowed.' using errcode = '42501';
  end if;
  return coalesce(new, old);
end $$;
revoke execute on function public.hub_guard_write() from public, anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['posts', 'comments', 'reactions', 'reposts', 'company_reviews', 'poll_votes', 'stories'] loop
    if to_regclass('public.' || t) is not null then
      execute format('drop trigger if exists hub_guard on public.%I', t);
      execute format('create trigger hub_guard before insert on public.%I for each row execute function public.hub_guard_write()', t);
    end if;
  end loop;
  -- an automated edit can turn an old post into new spam
  drop trigger if exists hub_guard_edit on public.posts;
  create trigger hub_guard_edit before update of body, title on public.posts for each row
    when (old.body is distinct from new.body or old.title is distinct from new.title) execute function public.hub_guard_write();
  drop trigger if exists hub_guard_edit on public.comments;
  create trigger hub_guard_edit before update of body on public.comments for each row
    when (old.body is distinct from new.body) execute function public.hub_guard_write();
end $$;

-- set up: the team runs this once with the SHA-256 of the HUB_SERVER_KEY set in Amplify (never the key itself)
create or replace function public.hub_set_server_key(p_hash text) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if p_hash is null or p_hash !~ '^[0-9a-f]{64}$' then raise exception 'Give the 64-character SHA-256 (hex) of HUB_SERVER_KEY'; end if;
  update private.hub_guard set key_hash = p_hash, updated_at = now() where id = 1;
  return 'SME Hub server key set';
end $$;
revoke execute on function public.hub_set_server_key(text) from public, anon, authenticated;

create or replace function public.hub_guard_mode(p_mode text) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if p_mode not in ('log', 'app', 'enforce') then raise exception 'Mode is log, app or enforce'; end if;
  update private.hub_guard set mode = p_mode, updated_at = now() where id = 1;
  return 'Mode: ' || p_mode;
end $$;
revoke execute on function public.hub_guard_mode(text) from public, anon, authenticated;

-- ---------- 3. no bulk copying ----------
-- phone, email and street of every business: only through the website's business pages
do $$
begin
  if to_regprocedure('public.business_contact(uuid)') is null then return; end if;
  create or replace function public.business_contact(cid uuid)
  returns table(street text, postal text, email text, phone text, whatsapp text)
  language sql stable security definer set search_path = public as $f$
    select case when c.show_address then p.street end,
           case when c.show_address then p.postal end,
           case when c.show_email then p.email end,
           case when c.show_phone then p.phone end,
           case when c.show_whatsapp then p.whatsapp end
    from companies c join business_private p on p.company_id = c.id
    where c.id = cid and (c.status = 'published' or is_team(c.id) or is_staff())
      and hub_server()
  $f$;
end $$;

-- the member and business searches: for anyone but the SME Hub server, pages of at most 50 and only the first
-- 1,000 results, so the lists can't be dumped. The real queries move to the private schema (which the API doesn't
-- serve); the public names stay the same, with the same arguments, so the website and the app don't change.
grant execute on function public.hub_server() to anon, authenticated;  -- only says whether the caller is the server
grant usage on schema private to anon, authenticated;                  -- the API still can't reach this schema
revoke all on all tables in schema private from anon, authenticated;

do $$
begin
  if to_regprocedure('private.search_members_all(text,text,text,text,text,integer,integer)') is null
     and to_regprocedure('public.search_members(text,text,text,text,text,integer,integer)') is not null then
    alter function public.search_members(text,text,text,text,text,integer,integer) set schema private;
    alter function private.search_members(text,text,text,text,text,integer,integer) rename to search_members_all;
  end if;
  if to_regprocedure('private.search_businesses_all(text,text,text,text,text,boolean,text,integer,integer,text)') is null
     and to_regprocedure('public.search_businesses(text,text,text,text,text,boolean,text,integer,integer,text)') is not null then
    alter function public.search_businesses(text,text,text,text,text,boolean,text,integer,integer,text) set schema private;
    alter function private.search_businesses(text,text,text,text,text,boolean,text,integer,integer,text) rename to search_businesses_all;
  end if;
end $$;

create or replace function public.hub_clamp(n int, dflt int, most int) returns int
language sql stable set search_path = '' as $$
  select case when public.hub_server() then coalesce(n, dflt) else least(greatest(coalesce(n, dflt), 0), most) end $$;
grant execute on function public.hub_clamp(int, int, int) to anon, authenticated;

do $$
begin
  if to_regprocedure('private.search_members_all(text,text,text,text,text,integer,integer)') is not null then
    grant execute on function private.search_members_all(text,text,text,text,text,integer,integer) to anon, authenticated;
    create or replace function public.search_members(q text default '', p_type text default null, p_province text default null,
      p_help text default null, p_avail text default null, p_limit integer default 24, p_offset integer default 0)
    returns table(id uuid, full_name text, headline text, location text, avatar_url text, profile_type text, founding_number integer, helps_with text[])
    language sql stable set search_path = '' as $f$
      select * from private.search_members_all(q, p_type, p_province, p_help, p_avail,
        public.hub_clamp(p_limit, 24, 50), public.hub_clamp(p_offset, 0, 1000))
    $f$;
    grant execute on function public.search_members(text,text,text,text,text,integer,integer) to anon, authenticated;
  end if;
  if to_regprocedure('private.search_businesses_all(text,text,text,text,text,boolean,text,integer,integer,text)') is not null then
    grant execute on function private.search_businesses_all(text,text,text,text,text,boolean,text,integer,integer,text) to anon, authenticated;
    create or replace function public.search_businesses(q text default '', p_cat text default '', p_prov text default '', p_city text default '',
      p_kind text default '', p_open boolean default false, p_sort text default 'rating', p_limit integer default 24, p_offset integer default 0,
      p_terms text default '')
    returns table(id uuid, slug text, name text, category text, description text, logo_url text, cover_url text, city text, province text,
      kind text, rating numeric, reviews integer, followers integer, is_open boolean, claimable boolean, sub text)
    language sql stable set search_path = '' as $f$
      select * from private.search_businesses_all(q, p_cat, p_prov, p_city, p_kind, p_open, p_sort,
        public.hub_clamp(p_limit, 24, 50), public.hub_clamp(p_offset, 0, 1000), p_terms)
    $f$;
    grant execute on function public.search_businesses(text,text,text,text,text,boolean,text,integer,integer,text) to anon, authenticated;
  end if;
end $$;
