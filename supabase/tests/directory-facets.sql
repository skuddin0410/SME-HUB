-- Update 82: city counts in the directory filters (migration 0115). Run by run-directory-facets.sh. Prints PASS or FAIL.
\set ON_ERROR_STOP on
\set QUIET on
\pset tuples_only on
\pset format unaligned
create schema t;
create function t.expect(label text, ok boolean) returns text language sql as $$ select case when ok then 'PASS  ' else 'FAIL  ' end || label $$;
grant usage on schema t to anon, authenticated;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1','owner@x.ca');
insert into companies (id, owner_id, slug, name, status, city, province, category) values
  ('00000000-0000-0000-0000-00000000c0a1', '00000000-0000-0000-0000-0000000000a1', 'a-co', 'A Co', 'published', 'Toronto', 'ON', 'Legal'),
  ('00000000-0000-0000-0000-00000000c0a2', '00000000-0000-0000-0000-0000000000a1', 'b-co', 'B Co', 'published', 'Toronto', 'ON', 'Legal'),
  ('00000000-0000-0000-0000-00000000c0a3', '00000000-0000-0000-0000-0000000000a1', 'c-co', 'C Co', 'published', 'Calgary', 'AB', 'Legal'),
  ('00000000-0000-0000-0000-00000000c0a4', '00000000-0000-0000-0000-0000000000a1', 'd-co', 'D Co', 'draft', 'Halifax', 'NS', 'Legal');
set role anon;
select t.expect('each city has its count, biggest first', (select directory_facets()->'cities'->0 = '{"city":"Toronto","province":"ON","n":2}'::jsonb));
select t.expect('a city with only a draft page is not listed', (select not exists (select 1 from jsonb_array_elements(directory_facets()->'cities') e where e->>'city' = 'Halifax')));
select t.expect('the total still counts published pages only', (select (directory_facets()->>'total')::int = 3));
reset role;
