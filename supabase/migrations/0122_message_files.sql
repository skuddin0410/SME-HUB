-- Dec 4 (SK): files in messages. Members (and business conversations, both sides) can send a PDF, a photo, an
-- Office file, a CSV or a text file, up to 25 MB, one per message, with or without words.
-- Files live in a private bucket. Only the two people in a conversation (or a business conversation's writer and
-- the business's team) can open one, through a link that lasts 5 minutes. The database checks every file: it must
-- be the sender's own upload, of an allowed kind, and not already used in another message.

-- 1. The bucket: private, 25 MB, only these kinds (no web pages, scripts, SVG or archives)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('message-files', 'message-files', false, 26214400, array[
  'application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/gif',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'text/csv', 'text/plain'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- 2. The columns: one file per message
alter table messages add column if not exists file_path text, add column if not exists file_name text,
  add column if not exists file_size bigint, add column if not exists file_type text;
alter table business_inquiry_messages add column if not exists file_path text, add column if not exists file_name text,
  add column if not exists file_size bigint, add column if not exists file_type text;
create unique index if not exists messages_file_path_key on messages (file_path) where file_path is not null;
create unique index if not exists inquiry_messages_file_path_key on business_inquiry_messages (file_path) where file_path is not null;

-- a message is words, a file, or both
alter table messages drop constraint if exists messages_body_check;
alter table messages drop constraint if exists messages_body_or_file;
alter table messages add constraint messages_body_or_file check (char_length(body) <= 4000 and (char_length(btrim(body)) > 0 or file_path is not null));
alter table business_inquiry_messages drop constraint if exists business_inquiry_messages_body_check;
alter table business_inquiry_messages drop constraint if exists inquiry_messages_body_or_file;
alter table business_inquiry_messages add constraint inquiry_messages_body_or_file check (char_length(body) <= 2000 and (char_length(btrim(body)) > 0 or file_path is not null));

-- 3. Checking a file as it is sent: the sender's own upload, still in the bucket, an allowed kind, used once.
--    The size and kind come from the storage record, not from the browser.
create or replace function message_file_check(p_author uuid, p_path text, p_name text, out size bigint, out kind text, out name text)
language plpgsql stable security definer set search_path = public as $$
declare meta jsonb;
begin
  if p_path !~ ('^' || p_author::text || '/msg-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(pdf|jpg|jpeg|png|webp|gif|docx|xlsx|pptx|csv|txt)$') then
    raise exception 'that file cannot be used';
  end if;
  select o.metadata into meta from storage.objects o where o.bucket_id = 'message-files' and o.name = p_path;
  if not found then raise exception 'that file did not finish uploading'; end if;
  if exists (select 1 from messages where file_path = p_path) or exists (select 1 from business_inquiry_messages where file_path = p_path) then
    raise exception 'that file cannot be used';
  end if;
  size := nullif(coalesce(meta ->> 'size', meta ->> 'contentLength'), '')::bigint;
  kind := coalesce(meta ->> 'mimetype', '');
  if size is null or size > 26214400 then raise exception 'files can be up to 25 MB'; end if;
  if kind not in ('application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/gif',
                  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
                  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                  'application/vnd.openxmlformats-officedocument.presentationml.presentation', 'text/csv', 'text/plain') then
    raise exception 'that kind of file cannot be sent';
  end if;
  -- the name shown in the chat: no folders or control characters, up to 200 characters
  name := left(btrim(regexp_replace(regexp_replace(coalesce(p_name, ''), '[[:cntrl:]]', '', 'g'), '[\\/]+', '-', 'g')), 200);
  if name = '' then name := 'file.' || substring(p_path from '\.([a-z]+)$'); end if;
end $$;
revoke execute on function message_file_check(uuid, text, text) from public, anon, authenticated;

create or replace function messages_file_rules() returns trigger
language plpgsql security definer set search_path = public as $$
declare c record;
begin
  if new.file_path is null then
    new.file_name := null; new.file_size := null; new.file_type := null;
    return new;
  end if;
  select * into c from message_file_check(new.sender_id, new.file_path, new.file_name);
  new.file_size := c.size; new.file_type := c.kind; new.file_name := c.name;
  return new;
end $$;
revoke execute on function messages_file_rules() from public, anon, authenticated;
drop trigger if exists a_messages_file_rules on messages;
-- "a_" so it runs before the safety checks (which keep a copy of the message when they hold it)
create trigger a_messages_file_rules before insert on messages for each row execute function messages_file_rules();

create or replace function inquiry_messages_file_rules() returns trigger
language plpgsql security definer set search_path = public as $$
declare c record;
begin
  if new.file_path is null then
    new.file_name := null; new.file_size := null; new.file_type := null;
    return new;
  end if;
  select * into c from message_file_check(new.author_id, new.file_path, new.file_name);
  new.file_size := c.size; new.file_type := c.kind; new.file_name := c.name;
  return new;
end $$;
revoke execute on function inquiry_messages_file_rules() from public, anon, authenticated;
drop trigger if exists a_inquiry_messages_file_rules on business_inquiry_messages;
create trigger a_inquiry_messages_file_rules before insert on business_inquiry_messages for each row execute function inquiry_messages_file_rules();

-- only read_at may change after sending (now the file too)
create or replace function protect_message_fields() returns trigger
language plpgsql as $$
begin
  new.body := old.body;
  new.sender_id := old.sender_id;
  new.recipient_id := old.recipient_id;
  new.created_at := old.created_at;
  new.file_path := old.file_path; new.file_name := old.file_name; new.file_size := old.file_size; new.file_type := old.file_type;
  return new;
end $$;

-- 4. Who can open a file: the uploader, or someone who can read the message it was sent in
--    (the messages tables' own rules decide that: the two people, or the business conversation's people)
drop policy if exists "message files upload to own folder" on storage.objects;
create policy "message files upload to own folder" on storage.objects for insert to authenticated
  with check (bucket_id = 'message-files' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "message files delete own unsent" on storage.objects;
create policy "message files delete own unsent" on storage.objects for delete to authenticated
  using (bucket_id = 'message-files' and (storage.foldername(name))[1] = auth.uid()::text
         and not exists (select 1 from public.messages m where m.file_path = storage.objects.name)
         and not exists (select 1 from public.business_inquiry_messages m where m.file_path = storage.objects.name));
drop policy if exists "message files read in the conversation" on storage.objects;
create policy "message files read in the conversation" on storage.objects for select to authenticated
  using (bucket_id = 'message-files' and (
    (storage.foldername(name))[1] = auth.uid()::text
    or exists (select 1 from public.messages m where m.file_path = storage.objects.name)
    or exists (select 1 from public.business_inquiry_messages m where m.file_path = storage.objects.name)
  ));
