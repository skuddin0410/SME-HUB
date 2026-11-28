-- Update 56: "Businesses I run" on member profiles.
-- A member lists every business they founded or run, with their role and years, even when the business has no
-- SME Hub business page. A line can point to the business page (company_id) or just carry a name and website.
-- One line can be the member's main business (shown beside their name). At most 12 lines per member.
-- Safe to run more than once.

create table if not exists profile_ventures (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references profiles (id) on delete cascade,
  company_id  uuid references companies (id) on delete set null,
  name        text not null check (char_length(btrim(name)) between 1 and 120),
  role        text not null check (char_length(btrim(role)) between 1 and 60),
  city        text check (city is null or char_length(city) <= 80),
  start_year  smallint check (start_year is null or start_year between 1900 and 2100),
  end_year    smallint check (end_year is null or end_year between 1900 and 2100),
  website     text check (website is null or (char_length(website) <= 200 and website ~* '^https?://')),
  logo_url    text check (logo_url is null or (char_length(logo_url) <= 500 and logo_url ~* '^https://')),
  blurb       text check (blurb is null or char_length(blurb) <= 120),
  is_main     boolean not null default false,
  sort        smallint not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint profile_ventures_years check (end_year is null or start_year is null or end_year >= start_year)
);

create index if not exists profile_ventures_user on profile_ventures (user_id, sort);
create index if not exists profile_ventures_company on profile_ventures (company_id) where company_id is not null;
-- only one main business per member
create unique index if not exists profile_ventures_one_main on profile_ventures (user_id) where is_main;

alter table profile_ventures enable row level security;

-- Like a business page, this is public: anyone who can see the profile sees the businesses on it.
drop policy if exists "ventures are public" on profile_ventures;
create policy "ventures are public" on profile_ventures for select to anon, authenticated using (true);

drop policy if exists "members add their own ventures" on profile_ventures;
create policy "members add their own ventures" on profile_ventures for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "members change their own ventures" on profile_ventures;
create policy "members change their own ventures" on profile_ventures for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

drop policy if exists "members remove their own ventures" on profile_ventures;
create policy "members remove their own ventures" on profile_ventures for delete to authenticated
  using ((select auth.uid()) = user_id);

-- At most 12 per member, and a business page can only be linked by someone on its team
create or replace function profile_ventures_check() returns trigger
language plpgsql security invoker set search_path = public as $$
begin
  if tg_op = 'INSERT' and (select count(*) from profile_ventures where user_id = new.user_id) >= 12 then
    raise exception 'You can list up to 12 businesses.' using errcode = 'P0001';
  end if;
  if new.company_id is not null
     and (tg_op = 'INSERT' or new.company_id is distinct from old.company_id)
     and not exists (select 1 from companies c where c.id = new.company_id and c.owner_id = new.user_id)
     and not exists (select 1 from business_team t where t.company_id = new.company_id and t.user_id = new.user_id) then
    raise exception 'You can only link a business page you own or manage.' using errcode = 'P0001';
  end if;
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists profile_ventures_check on profile_ventures;
create trigger profile_ventures_check before insert or update on profile_ventures
  for each row execute function profile_ventures_check();

grant select on profile_ventures to anon, authenticated;
grant insert, update, delete on profile_ventures to authenticated;
