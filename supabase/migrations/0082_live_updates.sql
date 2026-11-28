-- Live updates: the bell, Messaging, connection requests and post counts change the moment something happens,
-- without a refresh. Uses Supabase Realtime "broadcast from the database" on private channels:
--   member:<member id>  only that member can listen (their notifications, messages and requests)
--   post:<post id>      only members who can see the post can listen (its reaction and comment counts)
-- A live message never blocks the write that caused it: if Realtime fails, the change is still saved.
-- Safe to run more than once.

-- ---------- who may listen to which channel ----------
do $do$
begin
  if to_regclass('realtime.messages') is null then
    raise notice 'Realtime is not installed here: live channels skipped';
    return;
  end if;
  execute 'drop policy if exists "SME Hub live channels" on realtime.messages';
  execute $p$
    create policy "SME Hub live channels" on realtime.messages for select to authenticated using (
      realtime.messages.extension = 'broadcast'
      and (
        (select realtime.topic()) = 'member:' || (select auth.uid())::text
        or (
          (select realtime.topic()) like 'post:%'
          -- the posts table's own rules decide who can see the post (blocked, hidden, private groups)
          and exists (select 1 from public.posts p where p.id::text = substr((select realtime.topic()), 6))
        )
      )
    )
  $p$;
end
$do$;

-- ---------- one helper that sends, and never fails the write ----------
create or replace function live_send(p_topic text, p_event text, p_payload jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform realtime.send(p_payload, p_event, p_topic, true);
exception when others then
  -- Realtime is down or not installed: the change is saved anyway, and shows on the next page load
  null;
end $$;
revoke execute on function live_send(text, text, jsonb) from public, anon, authenticated;

-- ---------- notifications: the bell ----------
create or replace function live_notifications() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  who text;
begin
  if tg_op = 'INSERT' then
    select p.full_name into who from public.profiles p where p.id = new.actor_id;
    perform public.live_send('member:' || new.user_id, 'note', jsonb_build_object(
      'id', new.id, 'type', new.type, 'actor', coalesce(who, ''), 'note', to_jsonb(new) ->> 'note',
      'href', to_jsonb(new) ->> 'href', 'post_id', new.post_id));
    return new;
  end if;
  -- read on another device, or removed: the count goes down here too
  perform public.live_send('member:' || coalesce(new.user_id, old.user_id), 'note_change', '{}'::jsonb);
  return coalesce(new, old);
end $$;
revoke execute on function live_notifications() from public, anon, authenticated;
drop trigger if exists live_notifications on notifications;
create trigger live_notifications after insert or update of read_at or delete on notifications
  for each row execute function live_notifications();

-- ---------- messages: Messaging and its count ----------
create or replace function live_messages() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  who text;
begin
  if tg_op = 'INSERT' then
    select p.full_name into who from public.profiles p where p.id = new.sender_id;
    perform public.live_send('member:' || new.recipient_id, 'message', jsonb_build_object(
      'id', new.id, 'from', new.sender_id, 'name', coalesce(who, ''), 'body', left(new.body, 140)));
    return new;
  end if;
  perform public.live_send('member:' || coalesce(new.recipient_id, old.recipient_id), 'message_change', '{}'::jsonb);
  return coalesce(new, old);
end $$;
revoke execute on function live_messages() from public, anon, authenticated;
drop trigger if exists live_messages on messages;
create trigger live_messages after insert or update of read_at or delete on messages
  for each row execute function live_messages();

-- ---------- connections: requests on the Network badge ----------
create or replace function live_connections() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  r record := coalesce(new, old);
begin
  perform public.live_send('member:' || r.addressee_id, 'request_change', jsonb_build_object('status', case when tg_op = 'DELETE' then 'removed' else r.status end));
  perform public.live_send('member:' || r.requester_id, 'request_change', jsonb_build_object('status', case when tg_op = 'DELETE' then 'removed' else r.status end));
  return r;
end $$;
revoke execute on function live_connections() from public, anon, authenticated;
drop trigger if exists live_connections on connections;
create trigger live_connections after insert or update of status or delete on connections
  for each row execute function live_connections();

-- ---------- posts: reaction and comment counts ----------
create or replace function live_post_counts() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  pid uuid := coalesce(new.post_id, old.post_id);
  tally jsonb;
  talk integer;
begin
  select coalesce(jsonb_object_agg(k.kind, k.n), '{}'::jsonb) into tally
    from (select r.kind, count(*) as n from public.reactions r where r.post_id = pid group by r.kind) k;
  select count(*) into talk from public.comments c where c.post_id = pid;
  perform public.live_send('post:' || pid, 'counts', jsonb_build_object('post_id', pid, 'counts', tally, 'comments', talk, 'kind', tg_table_name));
  return coalesce(new, old);
end $$;
revoke execute on function live_post_counts() from public, anon, authenticated;
drop trigger if exists live_post_counts on reactions;
create trigger live_post_counts after insert or update of kind or delete on reactions
  for each row execute function live_post_counts();
drop trigger if exists live_post_counts on comments;
create trigger live_post_counts after insert or delete on comments
  for each row execute function live_post_counts();
