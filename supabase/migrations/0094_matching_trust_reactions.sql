-- Updates 65 (colleague review items 1, 3, 14, 20).

-- ---------- item 3: business reactions ----------
-- Valuable (like), Insightful (insight), Interested, I can help (support), Collaborate, Celebrate.
-- Past reactions are kept: heart becomes Celebrate, "funny" becomes Valuable.
alter table reactions drop constraint if exists reactions_kind_check;
update reactions set kind = 'celebrate' where kind = 'love';
update reactions set kind = 'like' where kind = 'funny';
alter table reactions add constraint reactions_kind_check check (kind in ('like', 'insight', 'interested', 'support', 'collaborate', 'celebrate'));

-- ---------- item 1: how a member can help, what they look for, how to reach them ----------
-- Readable by signed-in members (it powers search, the directory and introductions); written only by the member.
create table if not exists member_matching (
  member_id uuid primary key references profiles (id) on delete cascade,
  who_i_help text not null default '' check (char_length(who_i_help) <= 200),
  ways text[] not null default '{}' check (ways <@ array['referrals', 'mentorship', 'partnerships', 'speaking', 'media', 'paid']::text[]),
  want_to_meet text not null default '' check (char_length(want_to_meet) <= 200),
  service_area text not null default '' check (char_length(service_area) <= 120),
  languages text[] not null default '{}' check (cardinality(languages) <= 6),
  connect_by text not null default 'message' check (connect_by in ('message', 'call', 'email')),
  stage text check (stage in ('idea', 'startup', 'growing', 'established')),
  open_referrals boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table member_matching enable row level security;
create policy "member_matching: members read" on member_matching for select to authenticated using (true);
create policy "member_matching: own, add" on member_matching for insert to authenticated with check ((select auth.uid()) = member_id);
create policy "member_matching: own, change" on member_matching for update to authenticated using ((select auth.uid()) = member_id) with check ((select auth.uid()) = member_id);
create policy "member_matching: own, remove" on member_matching for delete to authenticated using ((select auth.uid()) = member_id);
grant select, insert, update, delete on member_matching to authenticated;
create index if not exists member_matching_referrals on member_matching (open_referrals) where open_referrals;

-- "I am looking for" as active requests: at most 3 open at a time, closed with "Mark as fulfilled"
create table if not exists member_requests (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references profiles (id) on delete cascade,
  title text not null check (char_length(title) between 3 and 120),
  category text not null check (category in ('customers', 'suppliers', 'funding', 'partners', 'staff', 'advice', 'referrals', 'other')),
  location text not null default '' check (char_length(location) <= 80),
  needed_by date,
  status text not null default 'open' check (status in ('open', 'fulfilled')),
  created_at timestamptz not null default now(),
  fulfilled_at timestamptz
);
alter table member_requests enable row level security;
create policy "member_requests: members read open ones and their own" on member_requests for select to authenticated using (status = 'open' or (select auth.uid()) = member_id);
create policy "member_requests: own, add" on member_requests for insert to authenticated with check ((select auth.uid()) = member_id);
create policy "member_requests: own, change" on member_requests for update to authenticated using ((select auth.uid()) = member_id) with check ((select auth.uid()) = member_id);
create policy "member_requests: own, remove" on member_requests for delete to authenticated using ((select auth.uid()) = member_id);
grant select, insert, update, delete on member_requests to authenticated;
create index if not exists member_requests_open on member_requests (member_id, created_at desc) where status = 'open';

create or replace function member_requests_limit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'open' and (select count(*) from member_requests where member_id = new.member_id and status = 'open' and id <> new.id) >= 3 then
    raise exception 'requests_limit: you can have 3 open requests at a time';
  end if;
  if new.status = 'fulfilled' and new.fulfilled_at is null then new.fulfilled_at := now(); end if;
  return new;
end $$;
revoke execute on function member_requests_limit() from public, anon, authenticated;
drop trigger if exists member_requests_limit on member_requests;
create trigger member_requests_limit before insert or update on member_requests for each row execute function member_requests_limit();

-- ---------- item 20: "I can vouch for this" on recommendations ----------
-- Only the subject's connections or verified members (work_verifications, migration 0084) can vouch; once each;
-- never the recommendation's author or its subject.
create table if not exists recommendation_vouches (
  recommendation_id uuid not null references recommendations (id) on delete cascade,
  voucher_id uuid not null references profiles (id) on delete cascade,
  relationship text not null check (relationship in ('client', 'colleague', 'partner', 'employee', 'community')),
  note text not null default '' check (char_length(note) <= 200),
  created_at timestamptz not null default now(),
  primary key (recommendation_id, voucher_id)
);
alter table recommendation_vouches enable row level security;
create policy "vouches: everyone signed in reads" on recommendation_vouches for select to authenticated using (true);
create policy "vouches: own, remove" on recommendation_vouches for delete to authenticated using ((select auth.uid()) = voucher_id);
grant select, delete on recommendation_vouches to authenticated;

create or replace function vouch_recommendation(p_rec uuid, p_rel text, p_note text) returns text
language plpgsql security definer set search_path = public as $$
declare r recommendations; me uuid := auth.uid();
begin
  if me is null then return 'signin'; end if;
  select * into r from recommendations where id = p_rec;
  if r.id is null then return 'none'; end if;
  if me in (r.author_id, r.subject_id) then return 'self'; end if;
  if p_rel not in ('client', 'colleague', 'partner', 'employee', 'community') then return 'bad'; end if;
  if not exists (select 1 from connections c where c.status = 'accepted' and ((c.requester_id = me and c.addressee_id = r.subject_id) or (c.addressee_id = me and c.requester_id = r.subject_id)))
     and not exists (select 1 from work_verifications w where w.member_id = me) then
    return 'not_allowed';
  end if;
  insert into recommendation_vouches (recommendation_id, voucher_id, relationship, note)
  values (p_rec, me, p_rel, left(coalesce(btrim(p_note), ''), 200))
  on conflict (recommendation_id, voucher_id) do nothing;
  return 'ok';
end $$;
revoke execute on function vouch_recommendation(uuid, text, text) from public, anon;
grant execute on function vouch_recommendation(uuid, text, text) to authenticated;

-- the profile owner can pin one recommendation to the top
alter table recommendations add column if not exists pinned_at timestamptz;
create or replace function pin_recommendation(p_rec uuid, p_pin boolean) returns text
language plpgsql security definer set search_path = public as $$
declare r recommendations;
begin
  select * into r from recommendations where id = p_rec and subject_id = auth.uid();
  if r.id is null then return 'none'; end if;
  update recommendations set pinned_at = null where subject_id = r.subject_id and pinned_at is not null;
  if p_pin then update recommendations set pinned_at = now() where id = p_rec; end if;
  return 'ok';
end $$;
revoke execute on function pin_recommendation(uuid, boolean) from public, anon;
grant execute on function pin_recommendation(uuid, boolean) to authenticated;
