-- Dec 3 (SK): deleting a member who had a pending connection invitation failed ("That did not work" in the CMS).
-- Deleting the member also deletes the pending invitation, and log_invitation_end() (0091) then logged it as
-- "declined", pointing at the member being deleted, which the foreign key refuses, so the whole delete was undone.
-- Now the history is only written while both members still exist. Everything else is as in 0091.
create or replace function log_invitation_end() returns trigger
language plpgsql security definer set search_path = public as $$
declare r uuid := coalesce(new.requester_id, old.requester_id); a uuid := coalesce(new.addressee_id, old.addressee_id);
begin
  -- one of the two members is being deleted: nothing to keep a history for
  if not exists (select 1 from profiles where id = r) or not exists (select 1 from profiles where id = a) then
    return null;
  end if;
  if tg_op = 'UPDATE' and old.status = 'pending' and new.status = 'accepted' then
    insert into invitation_log (requester_id, addressee_id, outcome, sent_at) values (new.requester_id, new.addressee_id, 'accepted', old.created_at);
  elsif tg_op = 'DELETE' and old.status = 'pending' then
    insert into invitation_log (requester_id, addressee_id, outcome, sent_at)
    values (old.requester_id, old.addressee_id, case when auth.uid() = old.requester_id then 'withdrawn' else 'declined' end, old.created_at);
  end if;
  return null;
end $$;
revoke execute on function log_invitation_end() from public, anon, authenticated;
