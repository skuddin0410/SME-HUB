-- Round 3 product feedback (Update 77). Safe to run more than once.
--
-- 1. Maple: a suggestion can now be marked "completed" (the member finished what it asked, e.g. saved who they want
--    to meet), so the CMS can show which prompts lead to completed profiles, not only which were opened.
-- 3. Help Centre: "New-member limits", so the Welcome week explanation stays available after the week ends.

-- Fix (found while testing): the "at most 300 a day" rule from 0103 counted rows in maple_nudges from inside a
-- maple_nudges policy, which Postgres refuses ("infinite recursion detected in policy"), so no suggestion was ever
-- recorded and the CMS numbers stayed empty. The count now runs in a small helper that only counts the member's own rows.
create or replace function public.maple_nudges_today(p_user uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select count(*) from public.maple_nudges n where n.user_id = p_user and n.created_at > now() - interval '1 day'
$$;
revoke execute on function public.maple_nudges_today(uuid) from public, anon;
grant execute on function public.maple_nudges_today(uuid) to authenticated;
drop policy if exists "Members log their own Maple suggestions" on public.maple_nudges;
create policy "Members log their own Maple suggestions" on public.maple_nudges for insert to authenticated
  with check ((select auth.uid()) = user_id and public.maple_nudges_today((select auth.uid())) < 300);

alter table public.maple_nudges drop constraint if exists maple_nudges_act_check;
alter table public.maple_nudges add constraint maple_nudges_act_check check (act in ('shown', 'opened', 'dismissed', 'why', 'completed'));

drop function if exists public.maple_nudge_stats(integer);
create function public.maple_nudge_stats(p_days integer default 30)
returns table (kind text, shown bigint, opened bigint, dismissed bigint, why bigint, completed bigint, members bigint)
language sql stable security definer set search_path = '' as $$
  select n.kind,
         count(*) filter (where n.act = 'shown'),
         count(*) filter (where n.act = 'opened'),
         count(*) filter (where n.act = 'dismissed'),
         count(*) filter (where n.act = 'why'),
         count(*) filter (where n.act = 'completed'),
         count(distinct n.user_id)
    from public.maple_nudges n
   where public.is_staff()
     and n.created_at > now() - make_interval(days => greatest(1, least(coalesce(p_days, 30), 365)))
   group by n.kind
   order by count(*) filter (where n.act = 'shown') desc;
$$;
revoke execute on function public.maple_nudge_stats(integer) from public, anon;
grant execute on function public.maple_nudge_stats(integer) to authenticated;

insert into help_articles (id, topic, title, summary, tags, popular, html, position, updated_on)
select $h$new-member-limits$h$, $h$start$h$, $h$New-member limits (Welcome week)$h$,
  $h$What is limited in your first week on SME Hub, why, and how to finish it early.$h$,
  $h$welcome week new member limits links groups offers messages connection requests unlock early$h$, false,
  $h$<p>To keep SME Hub free of spam, a few things are limited during a new member's first week. Everything else works from day one.</p>
<h3>What is limited</h3>
<ul><li><b>Links in posts and messages</b>: stops spam links.</li><li><b>Starting a group</b>: groups need real members.</li><li><b>Offer posts</b>: stops sales spam.</li><li><b>Many connection requests or new messages in one day</b>: stops mass messaging. The daily numbers are shown on your Welcome week card.</li></ul>
<h3>When it ends</h3>
<p>Welcome week lasts 7 days, counted from the day you joined. Everything unlocks at midnight, Toronto time, at the end of the last day. Your Welcome week card on the Home page shows the exact day and, on the last day, the hours left.</p>
<h3>Finish early</h3>
<ol><li>Add a profile photo.</li><li>Make one connection.</li></ol>
<p>Do both and Welcome week ends after day 3 instead of day 7.</p>
<div class="call tip"><b>When it's over</b><span>You'll see a short "You're fully unlocked" card on your Home page with an <b>Explore everything</b> button. This article stays here if you want to read it again.</span></div>$h$,
  99, current_date
where exists (select 1 from help_topics where id = 'start')
on conflict (id) do update set title = excluded.title, summary = excluded.summary, tags = excluded.tags, html = excluded.html, updated_on = excluded.updated_on;
