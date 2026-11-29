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

-- ---------- Update 65: requests, vouching, reactions (0089) ----------
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
insert into member_requests (member_id, title, category) values ('00000000-0000-0000-0000-0000000000a1', 'Packaging suppliers', 'suppliers'), ('00000000-0000-0000-0000-0000000000a1', 'A bookkeeper', 'advice'), ('00000000-0000-0000-0000-0000000000a1', 'Funding leads', 'funding');
select t.expect_denied('at most 3 open requests', $q$insert into member_requests (member_id, title, category) values ('00000000-0000-0000-0000-0000000000a1', 'A fourth one', 'other')$q$);
select t.expect_denied('cannot add a request for someone else', $q$insert into member_requests (member_id, title, category) values ('00000000-0000-0000-0000-0000000000b1', 'Not mine', 'other')$q$);
insert into member_matching (member_id, ways, open_referrals) values ('00000000-0000-0000-0000-0000000000a1', array['referrals', 'media'], true);
select t.expect_denied('only the listed ways of helping', $q$update member_matching set ways = array['hacking'] where member_id = '00000000-0000-0000-0000-0000000000a1'$q$);
reset role;
insert into recommendations (id, author_id, subject_id, relationship, body) values ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000a1', 'colleague', 'A bold builder and a genuine leader in the community.');
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
select t.expect('the author cannot vouch for their own recommendation', vouch_recommendation('00000000-0000-0000-0000-0000000000e1', 'colleague', '') = 'self');
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';
select t.expect('a stranger cannot vouch', vouch_recommendation('00000000-0000-0000-0000-0000000000e1', 'client', '') = 'not_allowed');
reset role; insert into work_verifications (member_id, domain) values ('00000000-0000-0000-0000-0000000000c1', 'shop.ca'); set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';
select t.expect('a verified member can vouch', vouch_recommendation('00000000-0000-0000-0000-0000000000e1', 'client', 'Great to work with') = 'ok');
select vouch_recommendation('00000000-0000-0000-0000-0000000000e1', 'client', 'again') \g /dev/null
select t.expect('only once per person', (select count(*) = 1 from recommendation_vouches));
select t.expect_denied('vouches can only be written through the check', $q$insert into recommendation_vouches (recommendation_id, voucher_id, relationship) values ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000d1', 'client')$q$);
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
select t.expect('only the subject can pin a recommendation', pin_recommendation('00000000-0000-0000-0000-0000000000e1', true) = 'none');
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select t.expect('the subject pins it', pin_recommendation('00000000-0000-0000-0000-0000000000e1', true) = 'ok');
reset role;
select t.expect('heart and funny reactions are gone from the allowed list', (select pg_get_constraintdef(oid) from pg_constraint where conname = 'reactions_kind_check') not like '%love%');

-- ---------- Update 66: Spotlight nominations and the Featured badge (0090) ----------
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
insert into spotlight_nominations (nominator_id, nominee_id, reason) values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', 'Runs a great logistics business');
select t.expect_denied('cannot nominate yourself', $q$insert into spotlight_nominations (nominator_id, nominee_id, reason) values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a1', 'I am great at this')$q$);
select t.expect_denied('one open nomination per person', $q$insert into spotlight_nominations (nominator_id, nominee_id, reason) values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', 'Second time asking')$q$);
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
select t.expect('nominees and others cannot read nominations', (select count(*) = 0 from spotlight_nominations));
reset role;
insert into spotlight_applications (member_id, answers, consent_wording, status) values ('00000000-0000-0000-0000-0000000000c1', '{"q1":"x"}', 'ok', 'published');
set role anon;
select t.expect('the Featured badge shows only for published Spotlights', (select array_agg(x) from featured_members(array['00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a1']::uuid[]) x) = array['00000000-0000-0000-0000-0000000000c1']::uuid[]);
reset role;

-- ---------- Update 64: story order and pin (0088) ----------
insert into stories (id, author_id, published_at) values ('00000000-0000-0000-0000-00000000f001', '00000000-0000-0000-0000-0000000000a1', now() - interval '3 hours'), ('00000000-0000-0000-0000-00000000f002', '00000000-0000-0000-0000-0000000000a1', now() - interval '2 hours'), ('00000000-0000-0000-0000-00000000f003', '00000000-0000-0000-0000-0000000000b1', now());
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select t.expect('pin your own story', story_arrange('00000000-0000-0000-0000-00000000f002', 'pin') = 'ok');
select t.expect('move a story earlier', story_arrange('00000000-0000-0000-0000-00000000f002', 'up') = 'ok');
select t.expect('cannot arrange someone else''s story', story_arrange('00000000-0000-0000-0000-00000000f003', 'pin') = 'none');
reset role;
select t.expect('the moved story now comes first', (select id from stories where author_id = '00000000-0000-0000-0000-0000000000a1' order by sort limit 1) = '00000000-0000-0000-0000-00000000f002');
