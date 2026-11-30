-- Update 72: Business of the Day, next to Entrepreneur of the Day in the left panel.
-- Works the same way: the Hub team can pick each day's business; a day with no pick is filled automatically the
-- first time it is shown, and the row keeps who was featured so no business comes round again within 90 days.
-- Safe to run more than once.

create table if not exists business_of_day (
  day date primary key,
  company_id uuid not null references companies (id) on delete cascade,
  picked_by uuid references profiles (id) on delete set null, -- null: chosen automatically
  emailed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists business_of_day_company on business_of_day (company_id, day desc);
alter table business_of_day enable row level security;

-- who is featured is public (visitors see the card); only the team chooses
drop policy if exists "business of the day readable" on business_of_day;
drop policy if exists "team picks business of the day" on business_of_day;
drop policy if exists "team changes business of the day" on business_of_day;
drop policy if exists "team removes business of the day" on business_of_day;
create policy "business of the day readable" on business_of_day for select to anon, authenticated using (true);
create policy "team picks business of the day" on business_of_day for insert to authenticated
  with check (is_staff() and picked_by = auth.uid() and emailed_at is null);
create policy "team changes business of the day" on business_of_day for update to authenticated
  using (is_staff()) with check (is_staff() and picked_by = auth.uid());
create policy "team removes business of the day" on business_of_day for delete to authenticated using (is_staff());
revoke all on business_of_day from anon, authenticated;
grant select on business_of_day to anon, authenticated;
grant insert, delete on business_of_day to authenticated;
grant update (company_id, picked_by) on business_of_day to authenticated;

-- a business that can be featured: published, owned (not waiting to be claimed), owner active,
-- with a logo, a short description, a category and a city
create or replace function botd_ready(c companies) returns boolean
language sql stable set search_path = public as $$
  select c.status = 'published' and not c.claimable and c.logo_url is not null
     and char_length(trim(c.description)) >= 20 and c.category <> '' and c.city <> ''
     and exists (select 1 from profiles p where p.id = c.owner_id and p.status = 'active')
$$;

-- the automatic choice for a day: a ready business not featured in the last 90 days, and not owned by today's
-- Entrepreneur of the Day (two different people get the spotlight); real businesses before sample ones, then those with
-- a cover photo, reviews and a paid owner first
create or replace function botd_auto(p_day date) returns uuid
language sql stable security definer set search_path = public as $$
  select c.id from companies c join profiles o on o.id = c.owner_id
  where botd_ready(c)
    and not exists (select 1 from business_of_day x where x.company_id = c.id and x.day > p_day - 90 and x.day < p_day)
    and not exists (select 1 from member_of_day m where m.day = p_day and m.member_id = c.owner_id)
  order by o.is_sample,
           ((c.cover_url is not null)::int
            + (exists (select 1 from company_reviews r where r.company_id = c.id and r.status = 'published'))::int
            + (o.plan in ('plus', 'advisor'))::int) desc,
           md5(c.id::text || p_day::text)
  limit 1
$$;

-- today's Business of the Day, for the card. Fills the day automatically when the team has not picked one,
-- or when the picked business has since been unpublished or its owner suspended.
create or replace function business_of_the_day() returns jsonb
language plpgsql security definer set search_path = public as $$
declare d date := motd_today(); b uuid; r jsonb;
begin
  select x.company_id into b from business_of_day x join companies c on c.id = x.company_id
   where x.day = d and c.status = 'published' and exists (select 1 from profiles p where p.id = c.owner_id and p.status = 'active');
  if b is null then
    b := botd_auto(d);
    if b is null then return null; end if;
    insert into business_of_day (day, company_id) values (d, b)
    on conflict (day) do update set company_id = excluded.company_id, picked_by = null, emailed_at = null
      where not exists (select 1 from companies c join profiles p on p.id = c.owner_id
                        where c.id = business_of_day.company_id and c.status = 'published' and p.status = 'active');
    select x.company_id into b from business_of_day x where x.day = d;
  end if;
  select jsonb_build_object(
           'id', c.id, 'slug', c.slug, 'name', c.name, 'category', c.category, 'sub', c.sub,
           'city', c.city, 'province', c.province, 'logo_url', c.logo_url, 'cover_url', c.cover_url, 'owner_id', c.owner_id,
           'about', left(regexp_replace(split_part(coalesce(nullif(c.description, ''), c.about, ''), E'\n', 1), '\s+', ' ', 'g'), 160),
           'rating', (select round(avg(r.rating), 1) from company_reviews r where r.company_id = c.id and r.status = 'published'),
           'reviews', (select count(*) from company_reviews r where r.company_id = c.id and r.status = 'published'),
           'day', d)
    into r from companies c where c.id = b;
  return r;
end $$;
revoke execute on function botd_auto(date), business_of_the_day() from public;
revoke execute on function botd_auto(date) from anon, authenticated;
grant execute on function business_of_the_day() to anon, authenticated;

-- the daily email to the featured business's owner ("Your business is today's Business of the Day"), sent once
create or replace function botd_claim_email(p_day date) returns uuid
language sql security definer set search_path = public as $$
  update business_of_day set emailed_at = now() where day = p_day and emailed_at is null returning company_id
$$;
revoke execute on function botd_claim_email(date) from public, anon, authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function business_of_the_day(), botd_claim_email(date) to service_role;
  end if;
end $$;

-- the new table gets the CMS Audit log triggers too (0096), where that migration has been run
do $$ begin
  if exists (select 1 from pg_proc where proname = 'cms_audit_attach') then perform cms_audit_attach(); end if;
end $$;
