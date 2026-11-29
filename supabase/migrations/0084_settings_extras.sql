-- Update 61: four new options in Settings and privacy (SK, 29 Nov 2026).
-- 1) People you unfollowed: a private list of members you stopped following, so you can follow them again.
-- 2) Verifications: a verified work-email badge (e.g. "Verified · canadiansme.ca"). Only the website's server
--    (service role) can write it, so members can't give themselves the badge.
-- Dark mode and Autoplay videos are saved on each device (browser storage), so they need no database change.

create table if not exists public.unfollows (
  follower_id uuid not null references public.profiles(id) on delete cascade,
  followee_id uuid not null references public.profiles(id) on delete cascade,
  unfollowed_at timestamptz not null default now(),
  primary key (follower_id, followee_id)
);
alter table public.unfollows enable row level security;
create policy "unfollows: own list, read" on public.unfollows for select to authenticated using ((select auth.uid()) = follower_id);
create policy "unfollows: own list, add" on public.unfollows for insert to authenticated with check ((select auth.uid()) = follower_id);
create policy "unfollows: own list, update" on public.unfollows for update to authenticated using ((select auth.uid()) = follower_id) with check ((select auth.uid()) = follower_id);
create policy "unfollows: own list, remove" on public.unfollows for delete to authenticated using ((select auth.uid()) = follower_id);
create index if not exists unfollows_recent on public.unfollows (follower_id, unfollowed_at desc);
grant select, insert, update, delete on public.unfollows to authenticated;

-- the badge everyone can see: only the domain and the date, never the email address
create table if not exists public.work_verifications (
  member_id uuid primary key references public.profiles(id) on delete cascade,
  domain text not null check (domain ~ '^[a-z0-9.-]+\.[a-z]{2,}$'),
  verified_at timestamptz not null default now()
);
alter table public.work_verifications enable row level security;
create policy "work_verifications: anyone can see badges" on public.work_verifications for select to anon, authenticated using (true);
grant select on public.work_verifications to anon, authenticated;
-- no insert/update/delete policies: only the server (service role) writes here

-- the 6-digit codes we email; server only (RLS on, no policies, no grants)
create table if not exists public.work_email_codes (
  member_id uuid primary key references public.profiles(id) on delete cascade,
  email text not null,
  code_hash text not null,
  expires_at timestamptz not null,
  tries int not null default 0
);
alter table public.work_email_codes enable row level security;
revoke all on public.work_email_codes from anon, authenticated;
