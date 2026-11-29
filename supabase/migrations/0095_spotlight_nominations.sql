-- Update 66 (review item 6): Member Spotlight: nominate another member, and the Featured Member badge.
create table if not exists spotlight_nominations (
  id uuid primary key default gen_random_uuid(),
  nominator_id uuid not null references profiles (id) on delete cascade,
  nominee_id uuid not null references profiles (id) on delete cascade,
  reason text not null check (char_length(reason) between 10 and 600),
  status text not null default 'received' check (status in ('received', 'contacted', 'closed')),
  created_at timestamptz not null default now(),
  check (nominator_id <> nominee_id)
);
create unique index if not exists spotlight_nominations_once on spotlight_nominations (nominator_id, nominee_id) where status = 'received';
alter table spotlight_nominations enable row level security;
create policy "nominations: own and staff read" on spotlight_nominations for select to authenticated using ((select auth.uid()) = nominator_id or is_staff());
create policy "nominations: add own" on spotlight_nominations for insert to authenticated with check ((select auth.uid()) = nominator_id);
create policy "nominations: staff update" on spotlight_nominations for update to authenticated using (is_staff()) with check (is_staff());
grant select, insert, update on spotlight_nominations to authenticated;

-- which of these members were featured (a published Spotlight), for the Featured Member badge; nothing else is shown
create or replace function featured_members(p_ids uuid[]) returns setof uuid
language sql stable security definer set search_path = public as $$
  select distinct member_id from spotlight_applications where status = 'published' and member_id = any(p_ids) limit 500
$$;
revoke execute on function featured_members(uuid[]) from public;
grant execute on function featured_members(uuid[]) to anon, authenticated;
