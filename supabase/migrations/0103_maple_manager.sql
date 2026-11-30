-- Update 75: Maple, the hub manager. Counts what members do with Maple's suggestions, so the team can see
-- (in the CMS) whether the suggestions help: shown, opened, dismissed, "why am I seeing this" opened.
-- Holds no message text and nothing about the member beyond their id. Safe to run more than once.

create table if not exists public.maple_nudges (
  id          bigint generated always as identity primary key,
  user_id     uuid not null references auth.users (id) on delete cascade,
  kind        text not null check (kind in ('requests', 'deadline', 'business', 'profile', 'network', 'role', 'welcome')),
  nudge_key   text not null default '' check (char_length(nudge_key) <= 80),
  act         text not null check (act in ('shown', 'opened', 'dismissed', 'why')),
  created_at  timestamptz not null default now()
);
create index if not exists maple_nudges_user_idx on public.maple_nudges (user_id, created_at desc);
create index if not exists maple_nudges_recent_idx on public.maple_nudges (created_at, kind);
alter table public.maple_nudges enable row level security;

-- Members add rows for themselves only (at most 300 a day, so the numbers can't be flooded) and read their own.
drop policy if exists "Members log their own Maple suggestions" on public.maple_nudges;
create policy "Members log their own Maple suggestions" on public.maple_nudges for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and (select count(*) from public.maple_nudges n where n.user_id = (select auth.uid()) and n.created_at > now() - interval '1 day') < 300
  );
drop policy if exists "Members read their own Maple suggestions" on public.maple_nudges;
create policy "Members read their own Maple suggestions" on public.maple_nudges for select to authenticated
  using ((select auth.uid()) = user_id or is_staff());

revoke all on public.maple_nudges from anon;
grant select, insert on public.maple_nudges to authenticated;
grant all on public.maple_nudges to service_role;

-- The CMS impact numbers: per kind of suggestion over the last p_days days, counts only.
create or replace function public.maple_nudge_stats(p_days integer default 30)
returns table (kind text, shown bigint, opened bigint, dismissed bigint, why bigint, members bigint)
language sql stable security definer set search_path = '' as $$
  select n.kind,
         count(*) filter (where n.act = 'shown'),
         count(*) filter (where n.act = 'opened'),
         count(*) filter (where n.act = 'dismissed'),
         count(*) filter (where n.act = 'why'),
         count(distinct n.user_id)
    from public.maple_nudges n
   where public.is_staff()
     and n.created_at > now() - make_interval(days => greatest(1, least(coalesce(p_days, 30), 365)))
   group by n.kind
   order by count(*) filter (where n.act = 'shown') desc;
$$;
revoke execute on function public.maple_nudge_stats(integer) from public, anon;
grant execute on function public.maple_nudge_stats(integer) to authenticated;
