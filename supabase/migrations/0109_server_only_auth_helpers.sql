-- Security check (December 2026): close four doors that were open to anyone holding the public key.
--
-- login_failed, login_state, rate_hit and briefing_subscribe were callable straight from the database API by a visitor.
-- That let a script:
--   * lock any member out of signing in for 15 minutes (call login_failed with their email five times),
--   * find out whether an email has an SME Hub account (login_failed's has_account),
--   * use up the sign-up, reset and code limits of someone else's email or of every visitor (rate_hit),
--   * fill the weekly briefing list with emails that never asked for it (briefing_subscribe).
-- The website server already sends its pass (x-hub-server, migration 0100) with every call, so from now on these only
-- work for the website server. The SME Hub app does not call them. Nothing else changes.
--
-- Also: the 19 small helper functions the Supabase security check lists as "search path not set" get a fixed one.

create or replace function public.login_failed(p_email text)
returns table(locked boolean, remaining integer, has_account boolean)
language plpgsql security definer set search_path to ''
as $function$
declare
  e text := lower(btrim(p_email)); n int;
begin
  -- only the website server counts failed sign-ins; anyone else learns nothing and changes nothing
  if not public.hub_server() or char_length(e) not between 3 and 254 then
    return query select false, 5, false;
    return;
  end if;
  delete from public.login_attempts where at < now() - interval '1 day';
  insert into public.login_attempts (email) values (e);
  select count(*) into n from public.login_attempts where email = e and at > now() - interval '15 minutes';
  return query select n >= 5, greatest(5 - n, 0), exists (select 1 from auth.users u where lower(u.email) = e);
end $function$;

create or replace function public.login_state(p_email text)
returns table(locked_until timestamp with time zone, failed integer)
language plpgsql security definer set search_path to ''
as $function$
declare
  n int; last_at timestamptz;
begin
  if not public.hub_server() then
    return query select null::timestamptz, 0;
    return;
  end if;
  select count(*), max(at) into n, last_at
  from public.login_attempts
  where email = lower(btrim(p_email)) and at > now() - interval '15 minutes';
  return query select case when n >= 5 then last_at + interval '15 minutes' end, n;
end $function$;

create or replace function public.rate_hit(p_key text, p_max integer, p_window interval)
returns boolean
language plpgsql security definer set search_path to ''
as $function$
declare
  n int;
begin
  -- only the website server spends a try; a direct call is refused and counts nothing
  if not public.hub_server() then return false; end if;
  if p_key is null or char_length(p_key) not between 1 and 300 or p_max < 1 or p_window > interval '1 day' then
    return false;
  end if;
  delete from public.rate_hits where at < now() - interval '1 day';
  select count(*) into n from public.rate_hits where key = p_key and at > now() - p_window;
  if n >= p_max then return false; end if;
  insert into public.rate_hits (key) values (p_key);
  return true;
end $function$;

create or replace function public.briefing_subscribe(p_email text)
returns boolean
language plpgsql security definer set search_path to 'public'
as $function$
begin
  if not public.hub_server() then return false; end if;
  if p_email is null or char_length(p_email) > 254 or lower(btrim(p_email)) !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then return false; end if;
  insert into briefing_signups (email, user_id) values (lower(btrim(p_email)), auth.uid()) on conflict (email) do nothing;
  return true;
end $function$;

-- a fixed search path for the helpers the security check lists (each still runs with the caller's rights)
alter function public.consult_hours_ok(h jsonb) set search_path = public, pg_temp;
alter function public.cs_compile(terms text[]) set search_path = public, pg_temp;
alter function public.cs_norm(t text) set search_path = public, pg_temp;
alter function public.cs_skip(p_actor uuid) set search_path = public, pg_temp;
alter function public.hub_ai_month() set search_path = public, pg_temp;
alter function public.job_live(j jobs) set search_path = public, pg_temp;
alter function public.job_scam(t text) set search_path = public, pg_temp;
alter function public.mm_overlap(a text, b text) set search_path = public, pg_temp;
alter function public.mm_province(loc text) set search_path = public, pg_temp;
alter function public.mm_stems(t text) set search_path = public, pg_temp;
alter function public.motd_is_leader(p_headline text) set search_path = public, pg_temp;
alter function public.province_of(p_loc text) set search_path = public, pg_temp;
alter function public.safety_domains(t text) set search_path = public, pg_temp;
alter function public.safety_fold(t text) set search_path = public, pg_temp;
alter function public.safety_has_link(t text) set search_path = public, pg_temp;
alter function public.safety_today() set search_path = public, pg_temp;
alter function public.toronto_8am(p_day date) set search_path = public, pg_temp;
alter function public.toronto_week(p_at timestamp with time zone) set search_path = public, pg_temp;
alter function public.unstuck_topic_ok(t text) set search_path = public, pg_temp;
