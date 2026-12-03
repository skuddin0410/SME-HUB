-- Dec 3 (SK): a business's owner sees it under "Businesses I run" on their profile (migration 0117). Run by run-owner-ventures.sh.
\set ON_ERROR_STOP on
\set QUIET on
\pset tuples_only on
\pset format unaligned
create schema t;
create function t.expect(label text, ok boolean) returns text language sql as $$ select case when ok then 'PASS  ' else 'FAIL  ' end || label $$;
grant usage on schema t to anon, authenticated;
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1','ann@x.ca'), ('00000000-0000-0000-0000-0000000000b1','bob@x.ca');

-- the team adds a business for Ann (CMS "Add a business" or an import): she becomes its owner
insert into companies (id, owner_id, slug, name, status, city, province, website, logo_url) values
  ('00000000-0000-0000-0000-00000000c0a1', '00000000-0000-0000-0000-0000000000a1', 'ann-co', 'Ann Co', 'published', 'Toronto', 'ON', 'annco.ca', 'https://kjxbjqcmtjopamxyojzs.supabase.co/storage/v1/object/public/media/t/ann.png');
select t.expect('the owner gets the business under Businesses I run', (select count(*) = 1 from profile_ventures where user_id = '00000000-0000-0000-0000-0000000000a1' and company_id = '00000000-0000-0000-0000-00000000c0a1'));
select t.expect('it carries the name, role, city and website', (select name = 'Ann Co' and role = 'Owner' and city = 'Toronto' and website = 'https://annco.ca' and logo_url like 'https://%' from profile_ventures where company_id = '00000000-0000-0000-0000-00000000c0a1'));
select t.expect('her first business is her main business', (select is_main from profile_ventures where company_id = '00000000-0000-0000-0000-00000000c0a1'));

-- a second business: listed too, but the first stays main
insert into companies (id, owner_id, slug, name, status) values ('00000000-0000-0000-0000-00000000c0a2', '00000000-0000-0000-0000-0000000000a1', 'ann-two', 'Ann Two', 'draft');
select t.expect('a second business is listed', (select count(*) = 2 from profile_ventures where user_id = '00000000-0000-0000-0000-0000000000a1'));
select t.expect('the first business stays main', (select count(*) = 1 from profile_ventures where user_id = '00000000-0000-0000-0000-0000000000a1' and is_main));

-- a team member who is not the owner is not added
insert into business_team (company_id, user_id, role) values ('00000000-0000-0000-0000-00000000c0a1', '00000000-0000-0000-0000-0000000000b1', 'manager');
select t.expect('a manager is not added to Businesses I run', (select count(*) = 0 from profile_ventures where user_id = '00000000-0000-0000-0000-0000000000b1'));

-- the owner already listed it herself: no second line
delete from business_team where company_id = '00000000-0000-0000-0000-00000000c0a2';
insert into business_team (company_id, user_id, role) values ('00000000-0000-0000-0000-00000000c0a2', '00000000-0000-0000-0000-0000000000a1', 'owner');
select t.expect('no duplicate line for the same business', (select count(*) = 1 from profile_ventures where company_id = '00000000-0000-0000-0000-00000000c0a2'));

-- the backfill: an owner from before this change gets their business once
delete from profile_ventures where user_id = '00000000-0000-0000-0000-0000000000a1';
select venture_backfill_owners();
select t.expect('the backfill lists existing owners'' businesses', (select count(*) = 2 from profile_ventures where user_id = '00000000-0000-0000-0000-0000000000a1'));
select venture_backfill_owners();
select t.expect('running the backfill again adds nothing', (select count(*) = 2 from profile_ventures where user_id = '00000000-0000-0000-0000-0000000000a1'));
select t.expect('members cannot run the backfill', not has_function_privilege('authenticated', 'venture_backfill_owners()', 'execute'));
