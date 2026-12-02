-- Speed plan, phase 4: the hashtag counts behind the post-box hints, the trending list and the hashtag pages.
--
-- hashtag_usage() reads every post and comment with a text search, under the full row rules, on every feed load
-- (44 ms with today's few posts; it grows with every post and would take seconds at 10,000). The counts are now kept
-- in hashtag_stats and refreshed every 5 minutes, so a page only reads a small table.
--
-- Two scopes, so nobody sees a tag from a post they couldn't read:
--   public   tags from public posts (what a visitor sees)
--   members  tags from public and members-only posts (what every signed-in member can read)
-- Posts for connections only, private posts, private groups, held or hidden posts, and suspended authors' posts are
-- never counted. Posting (is this hashtag new?) and the team's hashtag page still use the exact, live hashtag_usage().

create table if not exists public.hashtag_stats (
  scope text not null check (scope in ('public', 'members')),
  with_comments boolean not null,
  tag text not null,
  uses bigint not null,
  fresh bigint not null,
  people bigint not null,
  last_used timestamptz,
  primary key (scope, with_comments, tag)
);
alter table public.hashtag_stats enable row level security;
drop policy if exists "hashtag stats readable" on public.hashtag_stats;
create policy "hashtag stats readable" on public.hashtag_stats for select
  using (scope = 'public' or (scope = 'members' and (select auth.uid()) is not null));
grant select on public.hashtag_stats to anon, authenticated;

create or replace function public.hashtag_stats_refresh()
returns integer
language plpgsql security definer set search_path to ''
as $function$
declare n int;
begin
  delete from public.hashtag_stats;
  with base as (
    select p.id, p.author_id, p.body, p.created_at, p.visibility
    from public.posts p
    where p.status = 'published' and p.hidden_at is null
      and p.visibility in ('public', 'members')
      and (p.group_id is null or not public.is_private_group(p.group_id))
      and not public.is_suspended(p.author_id)
  ),
  scopes as (select 'public'::text as scope union all select 'members'),
  src as (
    -- posts, for both comment settings
    select s.scope, wc.with_comments, b.author_id, b.body, b.created_at
    from scopes s cross join (values (true), (false)) wc(with_comments)
    join base b on (s.scope = 'members' or b.visibility = 'public')
    union all
    -- comments on those posts, only where comments count
    select s.scope, true, c.author_id, c.body, c.created_at
    from scopes s
    join base b on (s.scope = 'members' or b.visibility = 'public')
    join public.comments c on c.post_id = b.id
    where not public.is_suspended(c.author_id)
  ),
  found as (
    select distinct x.scope, x.with_comments, x.author_id, x.created_at, x.body, lower(m[1]) as tag
    from src x, regexp_matches(x.body, '#([A-Za-zÀ-ſ][A-Za-z0-9_À-ſ]*)', 'g') as m
  )
  insert into public.hashtag_stats (scope, with_comments, tag, uses, fresh, people, last_used)
  select scope, with_comments, tag, count(*), count(*) filter (where created_at > now() - interval '7 days'),
         count(distinct author_id), max(created_at)
  from found group by scope, with_comments, tag;
  get diagnostics n = row_count;
  return n;
end $function$;
revoke execute on function public.hashtag_stats_refresh() from public, anon, authenticated;

-- what the pages read: the same columns as hashtag_usage(), for the caller's scope
create or replace function public.hashtag_usage_fast(with_comments boolean)
returns table(tag text, uses bigint, fresh bigint, people bigint, last_used timestamptz)
language sql stable set search_path to ''
as $function$
  select h.tag, h.uses, h.fresh, h.people, h.last_used
  from public.hashtag_stats h
  where h.with_comments = hashtag_usage_fast.with_comments
    and h.scope = case when (select auth.uid()) is null then 'public' else 'members' end;
$function$;
grant execute on function public.hashtag_usage_fast(boolean) to anon, authenticated;

select public.hashtag_stats_refresh();

-- refresh every 5 minutes where the database has the scheduler (Supabase does; a plain test database does not)
do $$ begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('hashtag-stats', '*/5 * * * *', 'select public.hashtag_stats_refresh()');
  end if;
exception when others then
  raise notice 'pg_cron not set up: %', sqlerrm;
end $$;

-- Speed plan, phase 4: a post's reactions, reposts and bookmarks, read once instead of four times.
-- Every reaction row is checked against the post's own rules (can this member see the post?), and the old version read
-- the reactions four separate times per post, so those checks ran four times over (22 ms for a 25-post feed today,
-- growing with every like). Same columns, same rules (still runs as the member), same answers: each table is read
-- once for all the posts on screen.
create or replace function public.post_extras(ids uuid[])
returns table (post_id uuid, kinds text[], my_kind text, reposts int, reposted boolean, counts jsonb, saved boolean)
language sql stable set search_path = public as $$
  with me as (select auth.uid() as uid),
  vis as (select p.id from posts p where p.id = any (ids)),
  rx as (select r.post_id, r.kind, r.user_id from reactions r where r.post_id = any (ids)),
  rk as (select rx.post_id, rx.kind, count(*)::int as n from rx group by rx.post_id, rx.kind),
  rs as (
    select s.post_id, count(*)::int as n, coalesce(bool_or(s.user_id = (select uid from me)), false) as mine
    from reposts s where s.post_id = any (ids) group by s.post_id
  )
  select v.id,
    coalesce((select array_agg(k.kind order by k.kind) from rk k where k.post_id = v.id), '{}'),
    (select x.kind from rx x where x.post_id = v.id and x.user_id = (select uid from me) limit 1),
    coalesce((select rs.n from rs where rs.post_id = v.id), 0),
    coalesce((select rs.mine from rs where rs.post_id = v.id), false),
    coalesce((select jsonb_object_agg(k.kind, k.n) from rk k where k.post_id = v.id), '{}'::jsonb),
    exists (select 1 from saved_posts sv where sv.post_id = v.id and sv.user_id = (select uid from me))
  from vis v
$$;
grant execute on function public.post_extras(uuid[]) to anon, authenticated;
