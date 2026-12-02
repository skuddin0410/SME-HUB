-- Speed phase 4 (migration 0112): cached hashtag counts never include a post the reader couldn't see.
-- Also: post_extras (read once) gives exactly the same answers as before. Run by run-hashtag-stats.sh.
\set ON_ERROR_STOP on
\set QUIET on
\pset tuples_only on
\pset format unaligned
create schema t;
grant usage on schema t to anon, authenticated;
create function t.expect(label text, ok boolean) returns text language sql as $$
  select case when ok then 'PASS  ' else 'FAIL  ' end || label $$;
grant execute on all functions in schema t to anon, authenticated;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1', 'ann@x.ca'), ('00000000-0000-0000-0000-0000000000b1', 'bob@x.ca');
alter table posts disable trigger user; alter table comments disable trigger user; alter table groups disable trigger user;
insert into groups (id, slug, name, is_private, created_by) values ('00000000-0000-0000-0000-00000000aa01', 'secret', 'Secret', true, '00000000-0000-0000-0000-0000000000a1');
insert into posts (id, author_id, body, visibility, group_id) values
  ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000a1', 'Open day #bakery #toronto', 'public', null),
  ('00000000-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-0000000000b1', 'Members only #bakery #pricing', 'members', null),
  ('00000000-0000-0000-0000-0000000000f3', '00000000-0000-0000-0000-0000000000a1', 'Friends only #secretplan', 'connections', null),
  ('00000000-0000-0000-0000-0000000000f4', '00000000-0000-0000-0000-0000000000a1', 'In a private group #hiddengroup', 'members', '00000000-0000-0000-0000-00000000aa01');
insert into comments (post_id, author_id, body) values ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000b1', 'Love it #bakery #fromcomment');
alter table posts enable trigger user; alter table comments enable trigger user; alter table groups enable trigger user;
select hashtag_stats_refresh() > 0;

create function t.tags(wc boolean) returns text language sql as $$ select string_agg(tag || ':' || uses, ' ' order by tag) from hashtag_usage_fast(wc) $$;
grant execute on function t.tags(boolean) to anon, authenticated;

-- a visitor: public posts only
set request.jwt.claims = '{"role":"anon"}'; set request.jwt.claim.sub = ''; set role anon;
select t.expect('a visitor sees tags from public posts only', t.tags(false) = 'bakery:1 toronto:1');
select t.expect('with comments counted, a visitor also sees comment tags on public posts', t.tags(true) = 'bakery:2 fromcomment:1 toronto:1');
reset role;
-- a member: public and members-only posts; never connections-only or private-group posts
set request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-0000-0000-0000000000b1"}'; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1'; set role authenticated;
select t.expect('a member sees tags from public and members-only posts', t.tags(false) = 'bakery:2 pricing:1 toronto:1');
select t.expect('connections-only and private-group tags are never in the shared counts', position('secretplan' in coalesce(t.tags(true), '')) = 0 and position('hiddengroup' in coalesce(t.tags(true), '')) = 0);
select t.expect('the counts match the live count for what everyone can read',
  (select string_agg(tag || ':' || uses, ' ' order by tag) from hashtag_usage(false) where tag in ('bakery', 'pricing', 'toronto')) = t.tags(false));
select t.expect('members cannot rebuild the counts themselves', (select count(*) from pg_proc where proname = 'hashtag_stats_refresh' and has_function_privilege('authenticated', oid, 'execute')) = 0);
reset role;

-- post_extras: the faster version answers exactly as the one it replaces (0010), for a member and for a visitor
create function t.post_extras_old(ids uuid[])
returns table (post_id uuid, kinds text[], my_kind text, reposts int, reposted boolean, counts jsonb, saved boolean)
language sql stable set search_path = public as $$
  select p.id,
    coalesce((select array_agg(distinct r.kind) from reactions r where r.post_id = p.id), '{}'),
    (select r.kind from reactions r where r.post_id = p.id and r.user_id = auth.uid()),
    (select count(*)::int from reposts s where s.post_id = p.id),
    exists (select 1 from reposts s where s.post_id = p.id and s.user_id = auth.uid()),
    coalesce((select jsonb_object_agg(k.kind, k.n) from (select r.kind, count(*)::int as n from reactions r where r.post_id = p.id group by r.kind) k), '{}'::jsonb),
    exists (select 1 from saved_posts v where v.post_id = p.id and v.user_id = auth.uid())
  from posts p where p.id = any (ids)
$$;
grant execute on function t.post_extras_old(uuid[]) to anon, authenticated;
alter table reactions disable trigger user; alter table reposts disable trigger user; alter table saved_posts disable trigger user;
insert into reactions (post_id, user_id, kind) values
  ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000a1', 'like'),
  ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000b1', 'insight'),
  ('00000000-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-0000000000b1', 'like'),
  ('00000000-0000-0000-0000-0000000000f3', '00000000-0000-0000-0000-0000000000a1', 'like'),
  ('00000000-0000-0000-0000-0000000000f4', '00000000-0000-0000-0000-0000000000a1', 'like');
insert into reposts (post_id, user_id) values ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000b1'), ('00000000-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-0000000000a1');
insert into saved_posts (post_id, user_id) values ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000b1');
alter table reactions enable trigger user; alter table reposts enable trigger user; alter table saved_posts enable trigger user;
\set IDS '{00000000-0000-0000-0000-0000000000f1,00000000-0000-0000-0000-0000000000f2,00000000-0000-0000-0000-0000000000f3,00000000-0000-0000-0000-0000000000f4,00000000-0000-0000-0000-0000000000ff}'
create function t.same(ids uuid[]) returns boolean language sql as $$
  select not exists ((select * from post_extras(ids) except select * from t.post_extras_old(ids))
                     union all (select * from t.post_extras_old(ids) except select * from post_extras(ids)))
$$;
grant execute on function t.same(uuid[]) to anon, authenticated;
set request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-0000-0000-0000000000b1"}'; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1'; set role authenticated;
select t.expect('post reactions: same answers as before for a member', t.same(:'IDS'::uuid[]));
select t.expect('post reactions: a member sees their own reaction, repost and bookmark', (select my_kind = 'insight' and reposted and saved and reposts = 1 and counts = '{"like": 1, "insight": 1}'::jsonb and kinds = '{insight,like}' from post_extras(:'IDS'::uuid[]) where post_id = '00000000-0000-0000-0000-0000000000f1'));
select t.expect('post reactions: nothing for posts the member cannot see', (select count(*) from post_extras(:'IDS'::uuid[]) where post_id in ('00000000-0000-0000-0000-0000000000f3', '00000000-0000-0000-0000-0000000000f4')) = 0);
reset role;
set request.jwt.claims = '{"role":"anon"}'; set request.jwt.claim.sub = ''; set role anon;
select t.expect('post reactions: same answers as before for a visitor', t.same(:'IDS'::uuid[]));
reset role;
