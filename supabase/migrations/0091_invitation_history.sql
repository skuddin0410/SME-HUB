-- Update 64 (review item 15): a fuller history of connection invitations.
-- Pending invitations live in `connections`; when one ends it is logged here as accepted, declined or withdrawn,
-- so the member who sent it can see what happened. One reminder per invitation, after 7 days.

alter table connections add column if not exists reminded_at timestamptz;

create table if not exists invitation_log (
  requester_id uuid not null references profiles (id) on delete cascade,
  addressee_id uuid not null references profiles (id) on delete cascade,
  outcome text not null check (outcome in ('accepted', 'declined', 'withdrawn')),
  sent_at timestamptz not null,
  ended_at timestamptz not null default now(),
  primary key (requester_id, addressee_id, ended_at)
);
alter table invitation_log enable row level security;
create policy "invitation_log: the sender reads their own" on invitation_log for select to authenticated using ((select auth.uid()) = requester_id);
grant select on invitation_log to authenticated;
create index if not exists invitation_log_recent on invitation_log (requester_id, ended_at desc);

create or replace function log_invitation_end() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and old.status = 'pending' and new.status = 'accepted' then
    insert into invitation_log (requester_id, addressee_id, outcome, sent_at) values (new.requester_id, new.addressee_id, 'accepted', old.created_at);
  elsif tg_op = 'DELETE' and old.status = 'pending' then
    insert into invitation_log (requester_id, addressee_id, outcome, sent_at)
    values (old.requester_id, old.addressee_id, case when auth.uid() = old.requester_id then 'withdrawn' else 'declined' end, old.created_at);
  end if;
  return null;
end $$;
revoke execute on function log_invitation_end() from public, anon, authenticated;
drop trigger if exists connections_log_end on connections;
create trigger connections_log_end after update or delete on connections for each row execute function log_invitation_end();

-- "Remind": once per invitation, at least 7 days after it was sent; the other member gets the request again
create or replace function remind_invitation(p_addressee uuid) returns text
language plpgsql security definer set search_path = public as $$
declare c connections;
begin
  select * into c from connections where requester_id = auth.uid() and addressee_id = p_addressee and status = 'pending';
  if c.requester_id is null then return 'none'; end if;
  if c.reminded_at is not null then return 'already'; end if;
  if c.created_at > now() - interval '7 days' then return 'early'; end if;
  update connections set reminded_at = now() where requester_id = c.requester_id and addressee_id = c.addressee_id;
  insert into notifications (user_id, actor_id, type) values (c.addressee_id, c.requester_id, 'connection_request');
  return 'ok';
end $$;
revoke execute on function remind_invitation(uuid) from public, anon;
grant execute on function remind_invitation(uuid) to authenticated;
