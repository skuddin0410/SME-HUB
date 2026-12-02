-- Dec 3 (SK): deleting a member with a pending connection invitation (migration 0116). Run by run-invitation-log.sh.
\set ON_ERROR_STOP on
\set QUIET on
\pset tuples_only on
\pset format unaligned
create schema t;
create function t.expect(label text, ok boolean) returns text language sql as $$ select case when ok then 'PASS  ' else 'FAIL  ' end || label $$;
create function t.expect_ok(label text, stmt text) returns text language plpgsql as $$
begin execute stmt; return 'PASS  ' || label; exception when others then return 'FAIL  ' || label || ' (' || sqlerrm || ')'; end $$;
grant usage on schema t to anon, authenticated;
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1','ann@x.ca'), ('00000000-0000-0000-0000-0000000000b1','bob@x.ca'),
  ('00000000-0000-0000-0000-0000000000c1','cy@x.ca'), ('00000000-0000-0000-0000-0000000000d1','di@x.ca');
-- Ann invited Bob and Cy; Di invited Ann; all pending
insert into connections (requester_id, addressee_id, status) values
  ('00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-0000000000b1','pending'),
  ('00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-0000000000c1','pending'),
  ('00000000-0000-0000-0000-0000000000d1','00000000-0000-0000-0000-0000000000a1','pending');

-- the normal history still works: Cy declines Ann's invitation
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';
delete from connections where requester_id = '00000000-0000-0000-0000-0000000000a1' and addressee_id = '00000000-0000-0000-0000-0000000000c1';
reset role;
select t.expect('a declined invitation is still logged for the sender', (select count(*) = 1 from invitation_log where requester_id = '00000000-0000-0000-0000-0000000000a1' and addressee_id = '00000000-0000-0000-0000-0000000000c1' and outcome = 'declined'));

-- the team deletes Bob, who has a pending invitation from Ann: this used to fail
select t.expect_ok('a member invited by someone can be deleted', $$delete from auth.users where id = '00000000-0000-0000-0000-0000000000b1'$$);
select t.expect('Bob is gone', (select count(*) = 0 from profiles where id = '00000000-0000-0000-0000-0000000000b1'));
select t.expect('no history row points at a deleted member', (select count(*) = 0 from invitation_log where addressee_id = '00000000-0000-0000-0000-0000000000b1'));

-- the team deletes Ann, who sent one pending invitation and received another
select t.expect_ok('a member who sent and received invitations can be deleted', $$delete from auth.users where id = '00000000-0000-0000-0000-0000000000a1'$$);
select t.expect('Ann is gone, with her invitations', (select count(*) = 0 from connections where '00000000-0000-0000-0000-0000000000a1' in (requester_id, addressee_id)));
select t.expect('Di keeps her account', (select count(*) = 1 from profiles where id = '00000000-0000-0000-0000-0000000000d1'));
