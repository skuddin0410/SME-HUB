-- No automated posting or bulk copying through the database API (migration 0100). Run by run-hub-guard.sh.
-- Each caller is played the way the Supabase API would set it up: role, JWT claims and request headers.
\set ON_ERROR_STOP on
\set QUIET on
\pset tuples_only on
\pset format unaligned
create schema t;
grant usage on schema t to anon, authenticated;
create function t.err(stmt text) returns text language plpgsql as $$
begin
  execute stmt;
  return 'ok';
exception when others then
  return sqlerrm;
end $$;
create function t.expect(label text, ok boolean) returns text language sql as $$
  select case when ok then 'PASS  ' else 'FAIL  ' end || label $$;
grant execute on all functions in schema t to anon, authenticated;
insert into auth.users (id, email, created_at) values ('00000000-0000-0000-0000-0000000000a1', 'ann@x.ca', now() - interval '60 days'),
  ('00000000-0000-0000-0000-0000000000d1', 'dan@x.ca', now() - interval '60 days');
update profiles set role = 'admin' where id = '00000000-0000-0000-0000-0000000000d1';
create function t.as_user(uid text, hdrs jsonb) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', case when uid = '' then '{"role":"anon"}' else json_build_object('role','authenticated','sub',uid)::text end, false);
  perform set_config('request.jwt.claim.sub', uid, false);
  perform set_config('request.headers', hdrs::text, false);
end $$;
create function t.as_inside() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '', false);
  perform set_config('request.jwt.claim.sub', '', false);
  perform set_config('request.headers', '', false);
end $$;
select hub_set_server_key(encode(sha256(convert_to('k-test-1', 'UTF8')), 'hex'));
\set SERVER '{"x-hub-server":"k-test-1"}'
\set SCRIPT '{"user-agent":"curl"}'
\set ROWS '[{"route":"/feed","metric":"NAV","value":300,"mobile":false},{"route":"/feed","metric":"NAV","value":500,"mobile":true},{"route":"/feed","metric":"BAD","value":1},{"route":"/feed","metric":"LCP","value":-4}]'

select t.as_user('', :'SCRIPT'); set role anon;
select t.expect('a script cannot write timings', speed_log(:'ROWS', false) = 0);
select t.expect('visitors cannot read the table', t.err('select count(*) from speed_samples') like '%permission denied%' or t.err('select count(*) from speed_samples') = 'ok' and (select count(*) from speed_samples) = 0);
reset role; select t.as_user('', :'SERVER'); set role anon;
select t.expect('the website server saves only the good timings', speed_log(:'ROWS', false) = 2);
reset role; select t.as_user('00000000-0000-0000-0000-0000000000a1', :'SERVER'); set role authenticated;
select t.expect('a member cannot see the speed summary', t.err('select * from speed_summary(7)') like 'Only the SMB Circle team%');
reset role; select t.as_user('00000000-0000-0000-0000-0000000000d1', :'SERVER'); set role authenticated;
select t.expect('the team sees the middle time per page', (select p50 = 400 and n = 2 from speed_summary(7) where route = '/feed' and metric = 'NAV'));
reset role; select t.as_inside();
