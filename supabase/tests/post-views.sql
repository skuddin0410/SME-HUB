-- Dec 4 (SK): post view counts (migration 0120). Run by run-post-views.sh.
\set ON_ERROR_STOP on
\set QUIET on
\pset tuples_only on
\pset format unaligned
create schema t;
create function t.expect(label text, ok boolean) returns text language sql as $$ select case when ok then 'PASS  ' else 'FAIL  ' end || label $$;
grant usage on schema t to anon, authenticated;
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1','ann@x.ca'), ('00000000-0000-0000-0000-0000000000b1','bob@x.ca');
insert into posts (id, author_id, body, visibility) values
  ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000a1', 'Ann''s post', 'public'),
  ('00000000-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-0000000000a1', 'Hidden', 'public');
update posts set hidden_at = now() where id = '00000000-0000-0000-0000-0000000000f2';

set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
select t.expect('a member''s view is counted', record_post_views(array['00000000-0000-0000-0000-0000000000f1']::uuid[]) = 1);
select t.expect('the same member again today adds nothing', record_post_views(array['00000000-0000-0000-0000-0000000000f1']::uuid[]) = 0);
select t.expect('hidden posts are not counted', record_post_views(array['00000000-0000-0000-0000-0000000000f2']::uuid[]) = 0);
select t.expect('members cannot read the view log', not has_table_privilege('authenticated', 'post_views', 'select'));
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select t.expect('the author''s own view is not counted', record_post_views(array['00000000-0000-0000-0000-0000000000f1']::uuid[]) = 0);
update posts set view_count = 9999 where id = '00000000-0000-0000-0000-0000000000f1';
reset role;
select t.expect('the post shows 1 view, and the author could not change it', (select view_count = 1 from posts where id = '00000000-0000-0000-0000-0000000000f1'));
-- a new day counts again
update post_views set day = day - 1;
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
select t.expect('the next day counts again', record_post_views(array['00000000-0000-0000-0000-0000000000f1']::uuid[]) = 1);
reset role;
select t.expect('visitors who are not signed in cannot record views', not has_function_privilege('anon', 'record_post_views(uuid[])', 'execute'));
