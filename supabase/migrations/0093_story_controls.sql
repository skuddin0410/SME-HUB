-- Update 64 (review item 19): members order and pin their live stories. (The limit itself is a Hub team setting:
-- Team > Stories > Active stories per member, set it to 10.) A short wait applies after 5 new stories in an hour.
alter table stories add column if not exists pinned_at timestamptz;
alter table stories add column if not exists sort int not null default 0;

create or replace function story_arrange(p_story uuid, p_action text) returns text
language plpgsql security definer set search_path = public as $$
declare s stories; other stories;
begin
  select * into s from stories where id = p_story and author_id = auth.uid() and status = 'published';
  if s.id is null then return 'none'; end if;
  if p_action = 'pin' then
    update stories set pinned_at = null where author_id = s.author_id and pinned_at is not null;
    update stories set pinned_at = now() where id = s.id;
  elsif p_action = 'unpin' then
    update stories set pinned_at = null where id = s.id;
  elsif p_action in ('up', 'down') then
    -- give the author's stories a clean order first, then swap with the neighbour
    with o as (select id, row_number() over (order by sort, published_at) as n from stories where author_id = s.author_id and status = 'published')
    update stories t set sort = o.n from o where t.id = o.id;
    select * into s from stories where id = p_story;
    select * into other from stories where author_id = s.author_id and status = 'published' and id <> s.id
      and (case when p_action = 'up' then sort < s.sort else sort > s.sort end)
      order by case when p_action = 'up' then -sort else sort end limit 1;
    if other.id is null then return 'edge'; end if;
    update stories set sort = other.sort where id = s.id;
    update stories set sort = s.sort where id = other.id;
  else
    return 'bad';
  end if;
  return 'ok';
end $$;
revoke execute on function story_arrange(uuid, text) from public, anon;
grant execute on function story_arrange(uuid, text) to authenticated;
