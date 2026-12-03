-- Dec 4 (SK): how many times a post has been seen, shown beside its comments and reposts ("1.2K views").
-- A view is counted when a signed-in member has the post at least half on screen for about a second, once per
-- member per post per day; the author's own views and hidden posts don't count. Counting starts with this change.
-- Safe to run more than once.

alter table posts add column if not exists view_count integer not null default 0;

create table if not exists post_views (
  post_id uuid not null references posts(id) on delete cascade,
  viewer_id uuid not null references profiles(id) on delete cascade,
  day date not null default (now() at time zone 'America/Toronto')::date,
  primary key (post_id, viewer_id, day)
);
create index if not exists post_views_day on post_views (day);
alter table post_views enable row level security;
-- nobody reads or writes this table directly; record_post_views() does the counting
revoke all on post_views from anon, authenticated;

-- Records views for up to 50 posts at a time for the signed-in member. Returns how many new views were counted.
create or replace function record_post_views(p_ids uuid[])
returns integer language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); n integer := 0;
begin
  if me is null or p_ids is null then return 0; end if;
  with fresh as (
    insert into post_views (post_id, viewer_id)
    select p.id, me
    from posts p
    where p.id = any (p_ids[1:50])
      and p.author_id is distinct from me
      and p.status = 'published' and p.hidden_at is null
    on conflict do nothing
    returning post_id
  ), bumped as (
    update posts set view_count = view_count + 1 where id in (select post_id from fresh) returning 1
  )
  select count(*) into n from bumped;
  return n;
end $$;
revoke execute on function record_post_views(uuid[]) from public, anon;
grant execute on function record_post_views(uuid[]) to authenticated;

-- members may not set view_count themselves when they edit their own post
create or replace function posts_keep_view_count() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.view_count is distinct from old.view_count and current_user in ('authenticated', 'anon') then
    new.view_count := old.view_count;
  end if;
  return new;
end $$;
drop trigger if exists posts_keep_view_count on posts;
create trigger posts_keep_view_count before update of view_count on posts for each row execute function posts_keep_view_count();
