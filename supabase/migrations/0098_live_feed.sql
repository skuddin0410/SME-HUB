-- Live feed: a new post shows in everyone's feed by itself, with no "N new posts" button.
-- When a post becomes published (posted now, a scheduled post going out, or a held post approved), the database
-- sends one empty "new_post" message on the private channel "feed". Nothing about the post travels in it:
-- each member's page then asks the server which new posts THEY may see (blocks, hidden posts, private groups and
-- the feed's own rules still apply), and shows them.
-- A live message never blocks the post: if Realtime is down, the feed's 30-second check still picks it up.
-- Safe to run more than once.

-- ---------- who may listen: as in 0082, plus "feed" for any signed-in member ----------
do $do$
begin
  if to_regclass('realtime.messages') is null then
    raise notice 'Realtime is not installed here: live feed channel skipped';
    return;
  end if;
  execute 'drop policy if exists "SME Hub live channels" on realtime.messages';
  execute $p$
    create policy "SME Hub live channels" on realtime.messages for select to authenticated using (
      realtime.messages.extension = 'broadcast'
      and (
        (select realtime.topic()) = 'member:' || (select auth.uid())::text
        or (select realtime.topic()) = 'feed'
        or (
          (select realtime.topic()) like 'post:%'
          -- the posts table's own rules decide who can see the post (blocked, hidden, private groups)
          and exists (select 1 from public.posts p where p.id::text = substr((select realtime.topic()), 6))
        )
      )
    )
  $p$;
end
$do$;

-- ---------- posts: "something new was published" ----------
create or replace function live_feed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'published' and (tg_op = 'INSERT' or old.status is distinct from 'published') then
    perform public.live_send('feed', 'new_post', '{}'::jsonb);
  end if;
  return new;
end $$;
revoke execute on function live_feed() from public, anon, authenticated;
drop trigger if exists live_feed on posts;
create trigger live_feed after insert or update of status on posts
  for each row execute function live_feed();
