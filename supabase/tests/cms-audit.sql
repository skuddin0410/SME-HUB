-- CMS audit tests (0086): every team change to someone else's data or the Hub's settings is logged once.
-- Run with supabase/tests/run-cms-audit.sh. Each check prints PASS or FAIL.
\set ON_ERROR_STOP on
\set QUIET on
\pset tuples_only on
\pset format unaligned

create schema t;
create function t.expect(label text, ok boolean) returns text language sql as $$
  select case when coalesce(ok, false) then 'PASS  ' else 'FAIL  ' end || label $$;
grant usage on schema t to anon, authenticated;
grant execute on all functions in schema t to anon, authenticated;

insert into auth.users (id, email, created_at) values
 ('00000000-0000-0000-0000-0000000000a1', 'admin@x.ca', now()),
 ('00000000-0000-0000-0000-0000000000b1', 'member@x.ca', now());
insert into team_roles (user_id, role) values ('00000000-0000-0000-0000-0000000000a1', 'admin');
insert into posts (id, author_id, body) values
 ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000b1', 'A member post'),
 ('00000000-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-0000000000a1', 'The admin''s own post'),
 ('00000000-0000-0000-0000-0000000000f3', '00000000-0000-0000-0000-0000000000b1', 'Another member post');
create temp view audit_rows as select * from cms_events where source = 'cms';
grant select on audit_rows to authenticated;

-- a member changing their own post is not an admin action
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
update posts set body = 'Edited by the member' where id = '00000000-0000-0000-0000-0000000000f1';
reset role;
select t.expect('a member''s own change is not in the audit log', (select count(*) = 0 from audit_rows));

-- the admin's own post is their activity, not an admin action
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
update posts set body = 'Admin edits their own post' where id = '00000000-0000-0000-0000-0000000000f2';
reset role;
select t.expect('an admin''s own post edit is not in the audit log', (select count(*) = 0 from audit_rows));

-- the admin changes the Hub's settings
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
insert into hub_settings (key, value) values ('feed', '{"polls": false}') on conflict (key) do update set value = excluded.value;
reset role;
select t.expect('a settings change is logged with who and which page', (select count(*) = 1 from audit_rows where entity = 'hub_settings' and entity_id = 'feed' and actor_id = '00000000-0000-0000-0000-0000000000a1'));

-- the admin edits and removes a member's post
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
update posts set pinned_at = now() where id = '00000000-0000-0000-0000-0000000000f1';
delete from posts where id = '00000000-0000-0000-0000-0000000000f3';
reset role;
select t.expect('editing a member''s post is logged with what changed', (select count(*) = 1 from audit_rows where entity = 'posts' and action = 'update' and entity_id = '00000000-0000-0000-0000-0000000000f1' and data -> 'changed' ? 'pinned_at'));
select t.expect('removing a member''s post is logged', (select count(*) = 1 from audit_rows where entity = 'posts' and action = 'delete' and entity_id = '00000000-0000-0000-0000-0000000000f3'));

-- a named CMS entry for the same change hides the automatic one on the Audit log page
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select cms_log('post.pin', 'posts', '00000000-0000-0000-0000-0000000000f1', '{}');
select t.expect('the Audit log shows the named entry once, not twice', (select count(*) = 1 and bool_and(action = 'post.pin') from cms_audit where entity = 'posts' and entity_id = '00000000-0000-0000-0000-0000000000f1'));
select t.expect('the removal (no named entry) still shows', (select count(*) = 1 from cms_audit where entity = 'posts' and action = 'delete'));
reset role;

-- members cannot read the audit log
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
select t.expect('members cannot read the audit log', (select count(*) = 0 from cms_audit));
reset role;

-- secrets are never copied
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
insert into hub_settings (key, value) values ('groups', '{"on": true}') on conflict (key) do update set value = excluded.value;
reset role;
select t.expect('no secret-looking fields in any entry', (select count(*) = 0 from cms_events where data::text ~* '"[a-z_]*(password|secret|token)[a-z_]*"\s*:'));

-- deleting an account logs one entry, not one per post, comment and like it had
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select cms_delete_account('00000000-0000-0000-0000-0000000000b1');
select t.expect('deleting an account is one Audit log entry', (select count(*) = 1 from cms_audit where action = 'member.delete')
  and (select count(*) = 0 from cms_events where source = 'cms' and entity = 'posts' and action = 'delete' and entity_id = '00000000-0000-0000-0000-0000000000f1'));
reset role;
