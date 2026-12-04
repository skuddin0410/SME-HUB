-- Dec 4 (SK): files in messages (migration 0122). Run by run-message-files.sh.
\set ON_ERROR_STOP on
\set QUIET on
\pset tuples_only on
\pset format unaligned
create schema t;
create function t.expect(label text, ok boolean) returns text language sql as $$ select case when ok then 'PASS  ' else 'FAIL  ' end || label $$;
create function t.expect_ok(label text, stmt text) returns text language plpgsql as $$
begin execute stmt; return 'PASS  ' || label; exception when others then return 'FAIL  ' || label || ' (' || sqlerrm || ')'; end $$;
create function t.expect_err(label text, stmt text, msg text) returns text language plpgsql as $$
begin execute stmt; return 'FAIL  ' || label || ' (no error)'; exception when others then return case when sqlerrm ilike '%' || msg || '%' then 'PASS  ' else 'FAIL  ' end || label || ' (' || sqlerrm || ')'; end $$;
create function t.del(p text) returns int language plpgsql as $$ declare n int; begin execute format('delete from storage.objects where name like %L', p); get diagnostics n = row_count; return n; end $$;
grant usage on schema t to anon, authenticated;
grant select, insert, delete on storage.objects to authenticated;
grant usage on schema storage to authenticated;
-- Ann and Bob are connected; Cy is not part of their conversation
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1','ann@x.ca'), ('00000000-0000-0000-0000-0000000000b1','bob@x.ca'), ('00000000-0000-0000-0000-0000000000c1','cy@x.ca');
insert into connections (requester_id, addressee_id, status) values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', 'accepted');
-- files already in the bucket (the size and kind come from storage, not from the browser)
insert into storage.objects (bucket_id, name, metadata) values
  ('message-files', '00000000-0000-0000-0000-0000000000a1/msg-11111111-1111-4111-8111-111111111111.pdf', '{"size": 120000, "mimetype": "application/pdf"}'),
  ('message-files', '00000000-0000-0000-0000-0000000000a1/msg-22222222-2222-4222-8222-222222222222.png', '{"size": 90000, "mimetype": "image/png"}'),
  ('message-files', '00000000-0000-0000-0000-0000000000b1/msg-33333333-3333-4333-8333-333333333333.pdf', '{"size": 1000, "mimetype": "application/pdf"}'),
  ('message-files', '00000000-0000-0000-0000-0000000000a1/msg-44444444-4444-4444-8444-444444444444.pdf', '{"size": 30000000, "mimetype": "application/pdf"}');

set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select t.expect_ok('a member can send a file with no words', $$insert into messages (sender_id, recipient_id, body, file_path, file_name, file_size, file_type)
  values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', '', '00000000-0000-0000-0000-0000000000a1/msg-11111111-1111-4111-8111-111111111111.pdf', 'Quote / Dec.pdf', 1, 'text/html')$$);
reset role;
select t.expect('size and kind come from storage; a slash in the name becomes a dash', (select file_size = 120000 and file_type = 'application/pdf' and file_name = 'Quote - Dec.pdf' from messages where file_path like '%1111.pdf'));
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select t.expect_err('the same file cannot be sent twice', $$insert into messages (sender_id, recipient_id, body, file_path, file_name) values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', 'again', '00000000-0000-0000-0000-0000000000a1/msg-11111111-1111-4111-8111-111111111111.pdf', 'x.pdf')$$, 'cannot be used');
select t.expect_err('another member''s upload cannot be sent', $$insert into messages (sender_id, recipient_id, body, file_path, file_name) values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', 'hi', '00000000-0000-0000-0000-0000000000b1/msg-33333333-3333-4333-8333-333333333333.pdf', 'x.pdf')$$, 'cannot be used');
select t.expect_err('a file that never uploaded cannot be sent', $$insert into messages (sender_id, recipient_id, body, file_path, file_name) values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', 'hi', '00000000-0000-0000-0000-0000000000a1/msg-55555555-5555-4555-8555-555555555555.pdf', 'x.pdf')$$, 'did not finish');
select t.expect_err('a file over 25 MB cannot be sent', $$insert into messages (sender_id, recipient_id, body, file_path, file_name) values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', 'hi', '00000000-0000-0000-0000-0000000000a1/msg-44444444-4444-4444-8444-444444444444.pdf', 'x.pdf')$$, '25 MB');
select t.expect_err('an empty message with no file is still refused', $$insert into messages (sender_id, recipient_id, body) values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', '  ')$$, 'body_or_file');
select t.expect('the sender can open the file', (select count(*) = 1 from storage.objects where name like '%1111.pdf'));
reset role;

set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
select t.expect('the person it was sent to can open the file', (select count(*) = 1 from storage.objects where name like '%1111.pdf'));
select t.expect('but not the sender''s other, unsent uploads', (select count(*) = 0 from storage.objects where name like '%2222.png'));
update messages set read_at = now(), file_path = null, file_name = 'changed' where file_path like '%1111.pdf';
reset role;
select t.expect('marking read cannot change the file', (select read_at is not null and file_path like '%1111.pdf' and file_name = 'Quote - Dec.pdf' from messages where file_path like '%1111.pdf'));

set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';
select t.expect('someone outside the conversation cannot open it', (select count(*) = 0 from storage.objects where bucket_id = 'message-files'));
reset role;

set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select t.expect('a sent file cannot be deleted from storage', t.del('%1111.pdf') = 0);
select t.expect('an unsent upload can be removed', t.del('%2222.png') = 1);
reset role;

-- a business conversation: Ann writes to Bob's business; Bob replies as the business with a PDF quote
insert into companies (id, owner_id, slug, name, status) values ('00000000-0000-0000-0000-00000000c0c0', '00000000-0000-0000-0000-0000000000b1', 'bob-co', 'Bob Co', 'published');
insert into business_team (company_id, user_id, role) values ('00000000-0000-0000-0000-00000000c0c0', '00000000-0000-0000-0000-0000000000b1', 'owner') on conflict do nothing;
insert into business_inquiries (id, company_id, sender_id, kind) values ('00000000-0000-0000-0000-0000000e0001', '00000000-0000-0000-0000-00000000c0c0', '00000000-0000-0000-0000-0000000000a1', 'quote');
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';
select t.expect_ok('the business can reply with a file', $$insert into business_inquiry_messages (inquiry_id, author_id, body, file_path, file_name) values ('00000000-0000-0000-0000-0000000e0001', '00000000-0000-0000-0000-0000000000b1', '', '00000000-0000-0000-0000-0000000000b1/msg-33333333-3333-4333-8333-333333333333.pdf', 'Quote.pdf')$$);
reset role;
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
select t.expect('the member who asked can open the quote', (select count(*) = 1 from storage.objects where name like '%3333.pdf'));
reset role;
set role authenticated; set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';
select t.expect('nobody else can open the quote', (select count(*) = 0 from storage.objects where name like '%3333.pdf'));
reset role;
select t.expect('members cannot call the file check themselves', not has_function_privilege('authenticated', 'message_file_check(uuid, text, text)', 'execute'));
