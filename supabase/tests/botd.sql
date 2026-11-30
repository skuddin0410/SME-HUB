-- Update 72: Business of the Day (migration 0099). Run by run-botd.sh after every migration. Prints PASS or FAIL.
\set ON_ERROR_STOP on
\set QUIET on
\pset tuples_only on
\pset format unaligned
create schema t;
create function t.expect_denied(label text, stmt text) returns text language plpgsql as $$
begin
  execute stmt;
  return 'FAIL  ' || label || ' (was allowed)';
exception when others then
  return 'PASS  ' || label;
end $$;
create function t.expect(label text, ok boolean) returns text language sql as $$
  select case when ok then 'PASS  ' else 'FAIL  ' end || label $$;
grant usage on schema t to anon, authenticated;

alter table profiles alter column avatar_url set default 'https://kjxbjqcmtjopamxyojzs.supabase.co/storage/v1/object/public/media/t/p.jpg', alter column headline set default 'Owner, Test Co';
insert into auth.users (id, email) values
 ('00000000-0000-0000-0000-0000000000a1','ann@x.ca'), ('00000000-0000-0000-0000-0000000000b1','ben@x.ca'),
 ('00000000-0000-0000-0000-0000000000c1','cat@x.ca'), ('00000000-0000-0000-0000-0000000000d1','dan@x.ca');
update profiles set role = 'admin' where id = '00000000-0000-0000-0000-0000000000d1';
update profiles set plan = 'plus' where id = '00000000-0000-0000-0000-0000000000a1';
-- the team's sample businesses are made by the server; here the test inserts them directly
alter table companies disable trigger user;
insert into companies (id, owner_id, slug, name, category, description, city, province, logo_url, status) values
 ('00000000-0000-0000-0000-00000000c0a1', '00000000-0000-0000-0000-0000000000a1', 'ann-bakery', 'Ann Bakery', 'Food & Drink', 'Small-batch bread and cakes for local cafes.', 'Toronto', 'ON', 'https://kjxbjqcmtjopamxyojzs.supabase.co/storage/v1/object/public/media/t/a.png', 'published'),
 ('00000000-0000-0000-0000-00000000c0b1', '00000000-0000-0000-0000-0000000000b1', 'ben-legal', 'Ben Legal', 'Legal', 'Contracts and leases for small businesses.', 'Calgary', 'AB', 'https://kjxbjqcmtjopamxyojzs.supabase.co/storage/v1/object/public/media/t/b.png', 'published'),
 -- not ready: no logo; draft; waiting to be claimed
 ('00000000-0000-0000-0000-00000000c0c1', '00000000-0000-0000-0000-0000000000c1', 'cat-nologo', 'Cat No Logo', 'Retail', 'A shop with no logo yet, so not featured.', 'Halifax', 'NS', null, 'published'),
 ('00000000-0000-0000-0000-00000000c0c2', '00000000-0000-0000-0000-0000000000c1', 'cat-draft', 'Cat Draft', 'Retail', 'A draft page that nobody can see yet.', 'Halifax', 'NS', 'https://kjxbjqcmtjopamxyojzs.supabase.co/storage/v1/object/public/media/t/c.png', 'draft');
alter table companies enable trigger user;

-- 1. automatic choice: a ready business; the paid owner's first
set role anon;
select t.expect('visitors see an automatic Business of the Day: a ready business, paid owner first', (select business_of_the_day()->>'id' = '00000000-0000-0000-0000-00000000c0a1'));
select t.expect('the card has the name, link, logo and city', (select b->>'slug' = 'ann-bakery' and b->>'name' = 'Ann Bakery' and b->>'logo_url' like '%/a.png' and b->>'city' = 'Toronto' and b->>'about' like 'Small-batch%' from business_of_the_day() b));
select t.expect('the day keeps its business, and it is recorded', (select count(*) = 1 from business_of_day where company_id = '00000000-0000-0000-0000-00000000c0a1' and picked_by is null) and (select business_of_the_day()->>'id' = '00000000-0000-0000-0000-00000000c0a1'));
select t.expect_denied('visitors cannot pick the business', $$insert into business_of_day (day, company_id) values (motd_today() + 1, '00000000-0000-0000-0000-00000000c0b1')$$);
select t.expect_denied('visitors cannot run the automatic choice directly', $$select botd_auto(motd_today())$$);
reset role;

-- 2. members cannot pick; the team can
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
select t.expect_denied('members cannot pick their own business', $$insert into business_of_day (day, company_id, picked_by) values (motd_today() + 1, '00000000-0000-0000-0000-00000000c0b1', auth.uid())$$);
select t.expect_denied('members cannot claim the email', $$select botd_claim_email(motd_today())$$);
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000d1';
insert into business_of_day (day, company_id, picked_by) values (motd_today() + 1, '00000000-0000-0000-0000-00000000c0b1', auth.uid());
select t.expect('the team picks a business for a date', (select count(*) = 1 from business_of_day where day = motd_today() + 1 and picked_by = auth.uid()));
reset role;

-- 3. a picked business that is unpublished is replaced automatically
update business_of_day set company_id = '00000000-0000-0000-0000-00000000c0b1', picked_by = '00000000-0000-0000-0000-0000000000d1' where day = motd_today();
update companies set status = 'draft' where id = '00000000-0000-0000-0000-00000000c0b1';
set role anon;
select t.expect('an unpublished pick is replaced by a ready business', (select business_of_the_day()->>'id' = '00000000-0000-0000-0000-00000000c0a1'));
reset role;
update companies set status = 'published' where id = '00000000-0000-0000-0000-00000000c0b1';

-- 4. a suspended owner's business is not featured
delete from business_of_day;
update profiles set status = 'suspended' where id = '00000000-0000-0000-0000-0000000000a1';
set role anon;
select t.expect('a suspended owner''s business is skipped', (select business_of_the_day()->>'id' = '00000000-0000-0000-0000-00000000c0b1'));
reset role;
update profiles set status = 'active' where id = '00000000-0000-0000-0000-0000000000a1';

-- 5. not the same person as today's Entrepreneur of the Day
delete from business_of_day;
insert into member_of_day (day, member_id) values (motd_today(), '00000000-0000-0000-0000-0000000000a1');
set role anon;
select t.expect('the business is not owned by today''s Entrepreneur of the Day', (select business_of_the_day()->>'id' = '00000000-0000-0000-0000-00000000c0b1'));
reset role;
delete from member_of_day;

-- 6. nobody comes round again within 90 days
delete from business_of_day;
insert into business_of_day (day, company_id) values (motd_today() - 30, '00000000-0000-0000-0000-00000000c0a1'), (motd_today() - 60, '00000000-0000-0000-0000-00000000c0b1');
set role anon;
select t.expect('no business is featured again within 90 days', business_of_the_day() is null);
reset role;

-- 7. the email is claimed once a day
delete from business_of_day;
select business_of_the_day();
select t.expect('the owner''s email is claimed once', (select botd_claim_email(motd_today()) is not null) and (select botd_claim_email(motd_today()) is null));
