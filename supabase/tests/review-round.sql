-- Updates 62 to 66 tests (colleague review). Each check prints PASS or FAIL.
-- Run with supabase/tests/run-review-round.sh (all migrations, then this file, on a throwaway local Postgres).
\set ON_ERROR_STOP on
\set QUIET on
\pset tuples_only on
\pset format unaligned

create schema t;
create function t.expect_denied(label text, stmt text) returns text language plpgsql as $$
begin execute stmt; return 'FAIL  ' || label || ' (was allowed)';
exception when others then return 'PASS  ' || label; end $$;
create function t.expect(label text, ok boolean) returns text language sql as $$
  select case when coalesce(ok, false) then 'PASS  ' else 'FAIL  ' end || label $$;
grant usage on schema t to anon, authenticated;
grant execute on all functions in schema t to anon, authenticated;

insert into auth.users (id, email, created_at) values
 ('00000000-0000-0000-0000-0000000000a1', 'sk@x.ca', now()), ('00000000-0000-0000-0000-0000000000b1', 'b@x.ca', now()),
 ('00000000-0000-0000-0000-0000000000c1', 'c@x.ca', now()), ('00000000-0000-0000-0000-0000000000d1', 'd@x.ca', now());
update profiles set full_name = 'Member ' || left(id::text, 4), headline = 'Owner', avatar_url = 'https://kjxbjqcmtjopamxyojzs.supabase.co/storage/v1/object/public/media/' || id || '/a.jpg';

-- ---------- Update 64: invitation history (0086) ----------
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
insert into connections (requester_id, addressee_id) values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1'), ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000c1'), ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000d1');
select t.expect('a reminder waits 7 days', remind_invitation('00000000-0000-0000-0000-0000000000b1') = 'early');
reset role; update connections set created_at = now() - interval '8 days'; set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select t.expect('remind after 7 days', remind_invitation('00000000-0000-0000-0000-0000000000b1') = 'ok');
select t.expect('only one reminder per invitation', remind_invitation('00000000-0000-0000-0000-0000000000b1') = 'already');
delete from connections where addressee_id = '00000000-0000-0000-0000-0000000000c1';
select t.expect('withdrawing is logged as withdrawn', (select outcome from invitation_log where addressee_id = '00000000-0000-0000-0000-0000000000c1') = 'withdrawn');
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000d1';
delete from connections where requester_id = '00000000-0000-0000-0000-0000000000a1' and addressee_id = '00000000-0000-0000-0000-0000000000d1';
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
update connections set status = 'accepted' where requester_id = '00000000-0000-0000-0000-0000000000a1' and addressee_id = '00000000-0000-0000-0000-0000000000b1';
select t.expect('someone else cannot read my invitation history', (select count(*) = 0 from invitation_log));
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select t.expect('declined and accepted are logged too', (select string_agg(outcome, ',' order by outcome) from invitation_log) = 'accepted,declined,withdrawn');
select t.expect_denied('members cannot write the history themselves', $q$insert into invitation_log (requester_id, addressee_id, outcome, sent_at) values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', 'accepted', now())$q$);
reset role;

-- ---------- Update 64: post-type alerts (0087) ----------
insert into member_settings (member_id, alert_hiring, alert_questions) values ('00000000-0000-0000-0000-0000000000b1', true, true), ('00000000-0000-0000-0000-0000000000c1', false, true)
  on conflict (member_id) do update set alert_hiring = excluded.alert_hiring, alert_questions = excluded.alert_questions;
insert into profile_details (user_id, core) values ('00000000-0000-0000-0000-0000000000a1', '{"industry":"Media"}'), ('00000000-0000-0000-0000-0000000000b1', '{"industry":"Media"}'), ('00000000-0000-0000-0000-0000000000c1', '{"industry":"Retail"}')
  on conflict (user_id) do update set core = excluded.core;
insert into posts (author_id, body, kind) values ('00000000-0000-0000-0000-0000000000a1', 'We are hiring a designer', 'hiring');
insert into posts (author_id, body, kind) values ('00000000-0000-0000-0000-0000000000a1', 'Which bank for a magazine?', 'question');
insert into posts (author_id, body, kind) values ('00000000-0000-0000-0000-0000000000a1', 'Just an update', 'update');
select t.expect('hiring alert reaches members who asked for it', (select count(*) = 1 from notifications where type = 'post_type' and note = 'New hiring post' and user_id = '00000000-0000-0000-0000-0000000000b1'));
select t.expect('question alert only in the same industry', (select count(*) = 1 from notifications where type = 'post_type' and note = 'New question in Media'));
select t.expect('updates and the author get no alerts', (select count(*) = 2 from notifications where type = 'post_type') and not exists (select 1 from notifications where type = 'post_type' and user_id = '00000000-0000-0000-0000-0000000000a1'));
