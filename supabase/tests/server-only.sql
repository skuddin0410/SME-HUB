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
insert into auth.users (id, email, created_at) values ('00000000-0000-0000-0000-0000000000a1', 'ann@x.ca', now() - interval '60 days');
create function t.as_visitor(hdrs jsonb) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '{"role":"anon"}', false);
  perform set_config('request.jwt.claim.sub', '', false);
  perform set_config('request.headers', hdrs::text, false);
end $$;
create function t.as_inside() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '', false);
  perform set_config('request.headers', '', false);
end $$;
select hub_set_server_key(encode(sha256(convert_to('k-test-1', 'UTF8')), 'hex'));
\set SERVER '{"x-hub-server":"k-test-1"}'
\set SCRIPT '{"x-client-info":"supabase-js/2.119.2; runtime=node","user-agent":"curl"}'

-- a script with the public key: no lock-out, no account check, no rate spending, no briefing sign-up
select t.as_visitor(:'SCRIPT'); set role anon;
select login_failed('ann@x.ca') from generate_series(1, 6);
select t.expect('a script cannot see if an email has an account', (select has_account from login_failed('ann@x.ca')) = false);
select t.expect('a script cannot spend a rate limit', rate_hit('signup:1.2.3.4', 5, '1 hour') = false);
select t.expect('a script cannot add to the briefing list', briefing_subscribe('spam@x.ca') = false);
reset role; select t.as_inside();
select t.expect('the script left no failed sign-ins', (select count(*) from login_attempts) = 0);
select t.expect('the script left no rate tries', (select count(*) from rate_hits) = 0);
select t.expect('the script added no briefing email', (select count(*) from briefing_signups) = 0);

-- the website server: works as before
select t.as_visitor(:'SERVER'); set role anon;
select t.expect('server: a wrong password counts', (select remaining from login_failed('ann@x.ca')) = 4);
select t.expect('server: has_account still works', (select has_account from login_failed('ann@x.ca')) = true);
select login_failed('ann@x.ca') from generate_series(1, 3);
select t.expect('server: five wrong passwords lock the account', (select locked_until is not null from login_state('ann@x.ca')));
select t.expect('server: a rate limit allows the first try', rate_hit('signup:1.2.3.4', 1, '1 hour') = true);
select t.expect('server: and stops the second', rate_hit('signup:1.2.3.4', 1, '1 hour') = false);
select t.expect('server: briefing sign-up works', briefing_subscribe('reader@x.ca') = true);
reset role; select t.as_inside();
select t.expect('the helpers now have a fixed search path', (select count(*) from pg_proc where proname in ('cs_norm','motd_is_leader','toronto_week') and proconfig is null) = 0);
