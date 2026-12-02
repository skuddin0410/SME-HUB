-- Speed phase 0: how fast the Hub feels, measured in members' browsers (plan: claude/sme-hub-speed-plan.md).
-- One row per timing: which kind of page (never an id or a name), what was measured, how long, signed in or not,
-- phone or computer. Kept 30 days. Written only by the website server; only the team can read the summary.

create table if not exists public.speed_samples (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  route text not null check (char_length(route) between 1 and 120),
  metric text not null check (metric in ('TTFB', 'FCP', 'LCP', 'INP', 'CLS', 'NAV')),
  value real not null check (value >= 0 and value <= 60000),
  signed boolean not null default false,
  mobile boolean not null default false
);
create index if not exists speed_samples_at on public.speed_samples (at);
alter table public.speed_samples enable row level security;
-- no policies: nobody reads or writes the table directly

-- the website server's /api/vitals saves a small batch (at most 20 timings)
create or replace function public.speed_log(p_rows jsonb, p_signed boolean)
returns integer
language plpgsql security definer set search_path to ''
as $function$
declare n int;
begin
  if not public.hub_server() or jsonb_typeof(p_rows) <> 'array' then return 0; end if;
  -- about one call in a hundred clears timings older than 30 days
  if random() < 0.01 then delete from public.speed_samples where at < now() - interval '30 days'; end if;
  insert into public.speed_samples (route, metric, value, signed, mobile)
  select left(r.route, 120), r.metric, r.value, coalesce(p_signed, false), coalesce(r.mobile, false)
  from (select * from jsonb_to_recordset(p_rows) as x(route text, metric text, value real, mobile boolean) limit 20) r
  where r.route is not null and char_length(r.route) >= 1
    and r.metric in ('TTFB', 'FCP', 'LCP', 'INP', 'CLS', 'NAV')
    and r.value is not null and r.value >= 0 and r.value <= 60000;
  get diagnostics n = row_count;
  return n;
end $function$;

-- the team's speed card: middle, typical-slow (75%) and slowest (95%) time per page and measure
create or replace function public.speed_summary(p_days integer default 7)
returns table(route text, metric text, n bigint, p50 real, p75 real, p95 real)
language plpgsql stable security definer set search_path to ''
as $function$
begin
  if not public.is_staff() then raise exception 'Only the SME Hub team can see speed timings'; end if;
  return query
  select s.route, s.metric, count(*),
         percentile_cont(0.5) within group (order by s.value)::real,
         percentile_cont(0.75) within group (order by s.value)::real,
         percentile_cont(0.95) within group (order by s.value)::real
  from public.speed_samples s
  where s.at > now() - make_interval(days => greatest(1, least(coalesce(p_days, 7), 30)))
  group by s.route, s.metric;
end $function$;

revoke all on function public.speed_log(jsonb, boolean) from public;
grant execute on function public.speed_log(jsonb, boolean) to anon, authenticated;
revoke all on function public.speed_summary(integer) from public;
grant execute on function public.speed_summary(integer) to authenticated;
