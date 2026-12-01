-- Bulk company import (migration 0101). Run by run-bulk-import.sh after every migration. Prints PASS or FAIL.
\set ON_ERROR_STOP on
\set QUIET on
\pset tuples_only on
\pset format unaligned
create schema t;
create function t.err(stmt text) returns text language plpgsql as $$
begin
  execute stmt;
  return 'ok';
exception when others then
  return sqlerrm;
end $$;
create function t.expect(label text, ok boolean) returns text language sql as $$
  select case when coalesce(ok, false) then 'PASS  ' else 'FAIL  ' end || label $$;

-- the team: two admins and a moderator; a member; owner accounts as the import makes them (no password)
insert into auth.users (id, email) values
 ('00000000-0000-0000-0000-0000000000a1', 'admin@x.ca'), ('00000000-0000-0000-0000-0000000000a2', 'admin2@x.ca'),
 ('00000000-0000-0000-0000-0000000000c1', 'mod@x.ca'), ('00000000-0000-0000-0000-0000000000b1', 'member@x.ca');
insert into team_roles (user_id, role) values ('00000000-0000-0000-0000-0000000000a1', 'admin'), ('00000000-0000-0000-0000-0000000000a2', 'admin'),
 ('00000000-0000-0000-0000-0000000000c1', 'moderator');
insert into auth.users (id, email) select ('00000000-0000-0000-0000-0000000001' || lpad(g::text, 2, '0'))::uuid, 'owner' || g || '@x.ca' from generate_series(1, 40) g;

-- a staged job; each row: {"owner": n, "data": {...overrides}, "logo": url}
create function t.job(p_id uuid, p_by uuid, p_status text, p_rows jsonb, p_draft boolean default false) returns uuid language plpgsql as $$
declare r jsonb; i int := 0;
begin
  insert into import_jobs (id, created_by, file_name, file_sha256, row_count, draft, status)
  values (p_id, p_by, 't.xlsx', repeat('a', 64), jsonb_array_length(p_rows), p_draft, p_status);
  for r in select * from jsonb_array_elements(p_rows) loop
    i := i + 1;
    insert into import_rows (job_id, row_no, data, user_id, logo_url)
    values (p_id, i + 1,
      jsonb_build_object('name', 'Company ' || (r ->> 'owner'), 'ownerFirst', 'Pat', 'ownerLast', 'Lee' || (r ->> 'owner'), 'ownerEmail', 'owner' || (r ->> 'owner') || '@x.ca',
        'ownerTitle', 'Founder', 'category', 'Food & Drink', 'sub', '', 'kind', 'storefront', 'description', 'Fresh bread and cakes for the neighbourhood.',
        'about', '', 'city', 'Toronto', 'province', 'ON', 'street', '1 King St', 'postal', 'M5H 1A1', 'showAddress', true, 'bizEmail', 'hi@x.ca',
        'showEmail', false, 'phone', '4165550134', 'showPhone', true, 'website', 'https://x.ca', 'bookingUrl', '', 'serviceArea', '',
        'instagram', '', 'facebook', '', 'linkedin', '') || coalesce(r -> 'data', '{}'),
      ('00000000-0000-0000-0000-0000000001' || lpad(r ->> 'owner', 2, '0'))::uuid,
      r ->> 'logo');
  end loop;
  return p_id;
end $$;
create function t.as(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', p_user::text, false);
  perform set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', p_user)::text, false);
end $$;
grant usage on schema t to anon, authenticated, service_role;
grant execute on all functions in schema t to anon, authenticated, service_role;

\set ADMIN '00000000-0000-0000-0000-0000000000a1'
\set ADMIN2 '00000000-0000-0000-0000-0000000000a2'
\set MOD '00000000-0000-0000-0000-0000000000c1'
\set MEMBER '00000000-0000-0000-0000-0000000000b1'
select t.job('00000000-0000-0000-0000-00000000d001', :'ADMIN', 'importing',
  '[{"owner":"01"},{"owner":"02","data":{"name":"Maple Bakery","ownerTitle":"Head baker","city":"Hamilton"}},{"owner":"03","data":{"name":"Maple Bakery","city":"Hamilton","province":"QC"}}]') is not null;
select t.job('00000000-0000-0000-0000-00000000d002', :'ADMIN', 'checked', '[{"owner":"04"}]') is not null;
select t.job('00000000-0000-0000-0000-00000000d003', :'ADMIN2', 'importing', '[{"owner":"05"}]') is not null;
select t.job('00000000-0000-0000-0000-00000000d004', :'ADMIN', 'importing',
  '[{"owner":"06","data":{"name":"New"}},{"owner":"07","data":{"name":"Category"}},{"owner":"08","data":{"name":"Mine"}},{"owner":"09","data":{"name":"City"}}]') is not null;
select t.job('00000000-0000-0000-0000-00000000d005', :'ADMIN', 'importing',
  '[{"owner":"10"},{"owner":"11","logo":"https://evil.example/logo.png"}]') is not null;
select t.job('00000000-0000-0000-0000-00000000d006', :'ADMIN', 'importing',
  '[{"owner":"12"},{"owner":"13","data":{"sub":"Plumbers"}}]') is not null;
select t.job('00000000-0000-0000-0000-00000000d007', :'ADMIN', 'importing',
  '[{"owner":"14","data":{"province":"BC"}},{"owner":"15","data":{"province":"AB"}},{"owner":"16","data":{"province":"MB"}},{"owner":"17","data":{"province":"SK"}},{"owner":"18","data":{"province":"NS"}},{"owner":"19","data":{"province":"NB"}},{"owner":"20","data":{"province":"PE"}},{"owner":"21","data":{"province":"NL"}},{"owner":"22","data":{"province":"YT"}},{"owner":"23","data":{"province":"NT"}},{"owner":"24","data":{"province":"NU"}},{"owner":"25","data":{"province":"QC"}}]') is not null;
select t.job('00000000-0000-0000-0000-00000000d008', :'ADMIN', 'importing', '[{"owner":"26","data":{"sub":"Bakeries"}}]', true) is not null;

-- 1. who may run it
select t.as(:'MEMBER'); set role authenticated;
select t.expect('a member can''t run the conflict check', t.err($$select * from cms_import_conflicts(array['a@x.ca'], '[]')$$) like '%not allowed%');
select t.expect('a member can''t run an import', t.err($$select cms_import_companies('00000000-0000-0000-0000-00000000d001')$$) like '%not allowed%');
select t.expect('members can''t read import jobs or rows', (select count(*) from import_jobs) = 0 and (select count(*) from import_rows) = 0);
reset role; select t.as(:'MOD'); set role authenticated;
select t.expect('a moderator can''t run the conflict check', t.err($$select * from cms_import_conflicts(array['a@x.ca'], '[]')$$) like '%not allowed%');
select t.expect('a moderator can''t run an import', t.err($$select cms_import_companies('00000000-0000-0000-0000-00000000d001')$$) like '%not allowed%');
select t.expect('moderators can''t read import jobs', (select count(*) from import_jobs) = 0);
reset role; select set_config('request.jwt.claims', '{"role":"anon"}', false); select set_config('request.jwt.claim.sub', '', false); set role anon;
select t.expect('visitors can''t read import jobs or rows', t.err('select count(*) from import_jobs') like '%permission denied%' and t.err('select count(*) from import_rows') like '%permission denied%');
reset role;

-- 2. the conflict check
select t.as(:'ADMIN'); set role authenticated;
select t.expect('the conflict check finds an email that already has an account', exists (select 1 from cms_import_conflicts(array['member@x.ca', 'new@x.ca'], '[]') where kind = 'email' and value = 'member@x.ca'));
select t.expect('the conflict check doesn''t flag a new email', not exists (select 1 from cms_import_conflicts(array['new@x.ca'], '[]') where kind = 'email'));
select t.expect('an admin can''t run another admin''s job', t.err($$select cms_import_companies('00000000-0000-0000-0000-00000000d003')$$) like '%not ready or belongs to someone else%');
select t.expect('an admin can''t run a job that isn''t importing', t.err($$select cms_import_companies('00000000-0000-0000-0000-00000000d002')$$) like '%not ready or belongs to someone else%');

-- 3. the happy path
select t.expect('3 rows make 3 companies', (select cms_import_companies('00000000-0000-0000-0000-00000000d001')) = 3);
reset role;
select t.expect('3 companies, 3 private-detail rows and exactly 3 owner team rows',
  (select count(*) from companies c join import_rows r on r.company_id = c.id where r.job_id = '00000000-0000-0000-0000-00000000d001') = 3
  and (select count(*) from business_private p join import_rows r on r.company_id = p.company_id where r.job_id = '00000000-0000-0000-0000-00000000d001') = 3
  and (select count(*) from business_team b join import_rows r on r.company_id = b.company_id and r.user_id = b.user_id and b.role = 'owner' where r.job_id = '00000000-0000-0000-0000-00000000d001') = 3
  and (select count(*) from business_team b join import_rows r on r.company_id = b.company_id where r.job_id = '00000000-0000-0000-0000-00000000d001') = 3);
select t.expect('pages are published, owned by the new account, with the phone saved as +1 and 10 digits',
  (select bool_and(c.status = 'published' and c.owner_id = r.user_id and not c.claimable and p.phone = '+14165550134' and p.street = '1 King St')
   from import_rows r join companies c on c.id = r.company_id join business_private p on p.company_id = c.id where r.job_id = '00000000-0000-0000-0000-00000000d001'));
select t.expect('profiles get full name, headline and city',
  (select full_name = 'Pat Lee02' and headline = 'Head baker' and location = 'Hamilton' from profiles where id = '00000000-0000-0000-0000-000000000102'));
select t.expect('import rows get company_id and status created', (select bool_and(company_id is not null and status = 'created') from import_rows where job_id = '00000000-0000-0000-0000-00000000d001'));
select t.expect('two rows named Maple Bakery get slugs maple-bakery and maple-bakery-2',
  (select array_agg(c.slug order by r.row_no) from import_rows r join companies c on c.id = r.company_id where r.job_id = '00000000-0000-0000-0000-00000000d001' and c.name = 'Maple Bakery') = array['maple-bakery', 'maple-bakery-2']);
select t.expect('running it again makes no second set of pages (a retried finish)',
  (select cms_import_companies('00000000-0000-0000-0000-00000000d001')) = 0
  and (select count(*) from companies where owner_id in (select user_id from import_rows where job_id = '00000000-0000-0000-0000-00000000d001')) = 3);
select t.expect('the import is written to the audit log with the admin as the actor',
  exists (select 1 from cms_events e where e.actor_id = '00000000-0000-0000-0000-0000000000a1' and e.source = 'cms' and e.entity = 'companies'));

-- 4. words the site uses for its own pages are never a business address
select t.as(:'ADMIN'); set role authenticated;
select cms_import_companies('00000000-0000-0000-0000-00000000d004') = 4;
reset role;
select t.expect('New, Category, Mine and City get new-2, category-2, mine-2 and city-2',
  (select array_agg(c.slug order by r.row_no) from import_rows r join companies c on c.id = r.company_id where r.job_id = '00000000-0000-0000-0000-00000000d004') = array['new-2', 'category-2', 'mine-2', 'city-2']);

-- 5. one bad row: nothing is saved, and the error names the row
select t.as(:'ADMIN'); set role authenticated;
select t.expect('a logo from outside the Hub''s storage stops the import and names row 3',
  t.err($$select cms_import_companies('00000000-0000-0000-0000-00000000d005')$$) like 'Row 3:%');
select t.expect('a subcategory not on the list stops the import and names row 3',
  t.err($$select cms_import_companies('00000000-0000-0000-0000-00000000d006')$$) like 'Row 3:%');
reset role;
select t.expect('neither failed job left a company behind (row 2 was rolled back too)',
  not exists (select 1 from companies where owner_id in ('00000000-0000-0000-0000-000000000110', '00000000-0000-0000-0000-000000000111', '00000000-0000-0000-0000-000000000112', '00000000-0000-0000-0000-000000000113')));

-- 6. time zones from the province; drafts; a listed subcategory
select t.as(:'ADMIN'); set role authenticated;
select cms_import_companies('00000000-0000-0000-0000-00000000d007') = 12;
select cms_import_companies('00000000-0000-0000-0000-00000000d008') = 1;
reset role;
select t.expect('each province gets its time zone',
  (select jsonb_object_agg(c.province, c.tz) from import_rows r join companies c on c.id = r.company_id where r.job_id = '00000000-0000-0000-0000-00000000d007')
  = '{"BC":"America/Vancouver","AB":"America/Edmonton","MB":"America/Winnipeg","SK":"America/Regina","NS":"America/Halifax","NB":"America/Halifax","PE":"America/Halifax","NL":"America/St_Johns","YT":"America/Whitehorse","NT":"America/Yellowknife","NU":"America/Iqaluit","QC":"America/Toronto"}'::jsonb);
select t.expect('a draft job makes draft pages, with a listed subcategory',
  (select c.status = 'draft' and c.sub = 'Bakeries' from import_rows r join companies c on c.id = r.company_id where r.job_id = '00000000-0000-0000-0000-00000000d008'));

-- 7. the audit log keeps jobs but not the row data (names and emails)
select t.expect('import_jobs is in the audit log; import_rows is not',
  exists (select 1 from pg_trigger where tgname = 'cms_admin_track' and tgrelid = 'public.import_jobs'::regclass)
  and not exists (select 1 from pg_trigger where tgname = 'cms_admin_track' and tgrelid = 'public.import_rows'::regclass));

-- 8. set-up links (server only)
set role service_role;
select t.expect('a new link expires in 14 days',
  setup_link_new('00000000-0000-0000-0000-000000000101', repeat('1', 64), '00000000-0000-0000-0000-00000000d001', :'ADMIN') between now() + interval '13 days 23 hours' and now() + interval '14 days 1 minute');
select t.expect('peek shows the owner and that the link is good',
  (select ok and email = 'owner1@x.ca' and full_name = 'Pat Lee01' from setup_link_peek(repeat('1', 64))));
select t.expect('a link works once', setup_link_use(repeat('1', 64)) = '00000000-0000-0000-0000-000000000101');
select t.expect('a second use returns nothing', setup_link_use(repeat('1', 64)) is null);
select t.expect('peek of a used link says it isn''t good', (select not ok from setup_link_peek(repeat('1', 64))));
select setup_link_unuse(repeat('1', 64));
select t.expect('a released link can be used again (after a failed password save)', setup_link_use(repeat('1', 64)) = '00000000-0000-0000-0000-000000000101');
select setup_link_new('00000000-0000-0000-0000-000000000101', repeat('2', 64), null, :'ADMIN') is not null;
select setup_link_new('00000000-0000-0000-0000-000000000101', repeat('3', 64), null, :'ADMIN') is not null;
select t.expect('a new link replaces an unused one but keeps a used one',
  (select array_agg(token_hash order by token_hash) from owner_setup_links where user_id = '00000000-0000-0000-0000-000000000101') = array[repeat('1', 64), repeat('3', 64)]);
reset role;
update owner_setup_links set expires_at = now() - interval '1 minute' where token_hash = repeat('3', 64);
set role service_role;
select t.expect('an expired link returns nothing', setup_link_use(repeat('3', 64)) is null);
reset role;
select t.as(:'MEMBER'); set role authenticated;
select t.expect('members can''t make, peek or use links', t.err($$select setup_link_new('00000000-0000-0000-0000-0000000000b1', repeat('4', 64), null, null)$$) like '%permission denied%'
  and t.err($$select * from setup_link_peek(repeat('1', 64))$$) like '%permission denied%' and t.err($$select setup_link_use(repeat('1', 64))$$) like '%permission denied%');
select t.expect('members can''t read the links table', t.err('select count(*) from owner_setup_links') like '%permission denied%');
select t.expect('members can''t read set-up status', t.err($$select * from cms_setup_status(array['00000000-0000-0000-0000-000000000101'::uuid])$$) like '%not allowed%');
reset role; select t.as(:'ADMIN'); set role authenticated;
select t.expect('admins see each owner''s set-up state',
  (select jsonb_object_agg(user_id, state) from cms_setup_status(array['00000000-0000-0000-0000-000000000101'::uuid, '00000000-0000-0000-0000-000000000102'::uuid]))
  = '{"00000000-0000-0000-0000-000000000101":"done"}'::jsonb);
reset role;

-- 9. housekeeping (service role)
update import_jobs set status = 'importing', started_at = now() - interval '2 hours' where id = '00000000-0000-0000-0000-00000000d003';
update import_jobs set created_at = now() - interval '91 days' where id = '00000000-0000-0000-0000-00000000d002';
set role service_role;
select t.expect('jobs left importing for over an hour are found', (select array_agg(j) from import_stale_jobs() j) = array['00000000-0000-0000-0000-00000000d003'::uuid]);
select t.expect('row data of jobs over 90 days old is cleared', import_clear_old_rows() = 1);
reset role;
select t.expect('the cleared row keeps its ids and status', (select data is null and user_id is not null from import_rows where job_id = '00000000-0000-0000-0000-00000000d002'));
select t.as(:'MEMBER'); set role authenticated;
select t.expect('members can''t run the housekeeping', t.err('select import_stale_jobs()') like '%permission denied%' and t.err('select import_clear_old_rows()') like '%permission denied%');
reset role;
