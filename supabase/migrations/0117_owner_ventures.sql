-- Dec 3 (SK): a business's owner sees it under "Businesses I run" on their profile.
-- Businesses added by the team (CMS "Add a business", a bulk import, an approved claim) or by a member put the owner
-- on the business's team, but "Businesses I run" (profile_ventures) stayed empty, so Edit profile asked the owner to
-- add their business again. Now, whenever someone becomes a business's owner, it is added to their list, linked to
-- the business page (once; never twice). Their first business becomes their main one. Members can still edit or
-- remove the line; removing it is not undone. Existing owners are filled in once at the end.
-- Safe to run more than once.

create or replace function venture_add_owner(p_user uuid, p_company uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  c record;
  site text;
begin
  select id, name, city, website, logo_url, status into c from companies where id = p_company;
  if c.id is null or c.status = 'deleted' or btrim(coalesce(c.name, '')) = '' then return; end if;
  if exists (select 1 from profile_ventures where user_id = p_user and company_id = p_company) then return; end if;
  if (select count(*) from profile_ventures where user_id = p_user) >= 12 then return; end if;
  site := nullif(btrim(coalesce(c.website, '')), '');
  if site is not null and site !~* '^https?://' then site := 'https://' || site; end if;
  if site is not null and (char_length(site) > 200 or site ~ '\s') then site := null; end if;
  insert into profile_ventures (user_id, company_id, name, role, city, website, logo_url, is_main, sort)
  values (
    p_user, p_company, left(btrim(c.name), 120), 'Owner',
    nullif(left(btrim(coalesce(c.city, '')), 80), ''),
    site,
    case when c.logo_url ~* '^https://' and char_length(c.logo_url) <= 500 then c.logo_url end,
    not exists (select 1 from profile_ventures where user_id = p_user and is_main),
    0
  );
exception when others then
  -- a business page must never fail to save because of the profile list
  raise warning 'venture_add_owner: % (user %, company %)', sqlerrm, p_user, p_company;
end $$;
revoke execute on function venture_add_owner(uuid, uuid) from public, anon, authenticated;

create or replace function business_team_owner_venture() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.role = 'owner' and (tg_op = 'INSERT' or old.role is distinct from 'owner' or old.user_id is distinct from new.user_id) then
    perform venture_add_owner(new.user_id, new.company_id);
  end if;
  return null;
end $$;
revoke execute on function business_team_owner_venture() from public, anon, authenticated;

drop trigger if exists business_team_owner_venture on business_team;
create trigger business_team_owner_venture after insert or update of role, user_id on business_team
  for each row execute function business_team_owner_venture();

-- existing owners: their businesses, once (only the team runs this)
create or replace function venture_backfill_owners() returns integer
language plpgsql security definer set search_path = public as $$
declare r record; n integer := 0;
begin
  for r in
    select t.user_id, t.company_id from business_team t join companies c on c.id = t.company_id
    where t.role = 'owner' and c.status <> 'deleted'
      and not exists (select 1 from profile_ventures v where v.user_id = t.user_id and v.company_id = t.company_id)
    order by c.created_at
  loop
    perform venture_add_owner(r.user_id, r.company_id); n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function venture_backfill_owners() from public, anon, authenticated;

select venture_backfill_owners();
