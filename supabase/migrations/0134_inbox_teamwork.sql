-- CMS Phase 6b (Dec 9, SK): Inbox teamwork.
--   * assign a contact message, a held item or a report to a team member ("Mine", "Unassigned")
--   * each contact message keeps its history: assigned, notes, replies sent, handled
--   * saved replies the whole team uses
--   * team_ids(): which of some members are on the team (a member's inbox shows "From the SMB Circle team"
--     instead of the scam warning on their messages)
-- Safe to run more than once.

-- ---------- assigning ----------
alter table contact_messages add column if not exists assigned_to uuid references profiles (id) on delete set null;
alter table contact_messages add column if not exists assigned_at timestamptz;
create index if not exists contact_messages_assigned_idx on contact_messages (assigned_to) where assigned_to is not null;

alter table held_items add column if not exists assigned_to uuid references profiles (id) on delete set null;
alter table held_items add column if not exists assigned_at timestamptz;
create index if not exists held_items_assigned_idx on held_items (assigned_to) where assigned_to is not null;
-- the team may set only who has it (decisions still go through the team's own functions)
drop policy if exists "team assigns held items" on held_items;
create policy "team assigns held items" on held_items for update to authenticated using (is_staff()) with check (is_staff());
grant update (assigned_to, assigned_at) on held_items to authenticated;

alter table reports add column if not exists assigned_to uuid references profiles (id) on delete set null;
alter table reports add column if not exists assigned_at timestamptz;
create index if not exists reports_assigned_idx on reports (assigned_to) where assigned_to is not null;

-- only team members can be given an item
create or replace function inbox_assignee_ok() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.assigned_to is distinct from old.assigned_to then
    if new.assigned_to is not null and not exists (select 1 from team_roles where user_id = new.assigned_to) then
      raise exception 'Only someone on the team can be given this.' using errcode = 'P0001';
    end if;
    new.assigned_at := case when new.assigned_to is null then null else now() end;
  end if;
  return new;
end $$;
drop trigger if exists contact_assignee_ok on contact_messages;
create trigger contact_assignee_ok before update of assigned_to on contact_messages for each row execute function inbox_assignee_ok();
drop trigger if exists held_assignee_ok on held_items;
create trigger held_assignee_ok before update of assigned_to on held_items for each row execute function inbox_assignee_ok();
drop trigger if exists reports_assignee_ok on reports;
create trigger reports_assignee_ok before update of assigned_to on reports for each row execute function inbox_assignee_ok();

-- ---------- a contact message's history ----------
create table if not exists contact_events (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references contact_messages (id) on delete cascade,
  actor_id uuid references profiles (id) on delete set null,
  kind text not null check (kind in ('assign', 'note', 'reply', 'handled', 'reopened')),
  body text not null default '' check (char_length(body) <= 8000),
  created_at timestamptz not null default now()
);
create index if not exists contact_events_message_idx on contact_events (message_id, created_at);
create index if not exists contact_events_actor_idx on contact_events (actor_id) where actor_id is not null;
alter table contact_events enable row level security;
drop policy if exists "team reads contact history" on contact_events;
create policy "team reads contact history" on contact_events for select to authenticated using (is_staff());
drop policy if exists "team adds to contact history" on contact_events;
create policy "team adds to contact history" on contact_events for insert to authenticated with check (is_staff() and actor_id = (select auth.uid()));
revoke all on contact_events from anon, authenticated;
grant select, insert on contact_events to authenticated;

-- ---------- saved replies ----------
create table if not exists saved_replies (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 1 and 80),
  topic text not null default '' check (char_length(topic) <= 40),
  body text not null check (char_length(btrim(body)) between 1 and 4000),
  uses int not null default 0,
  created_by uuid references profiles (id) on delete set null,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index if not exists saved_replies_created_by_idx on saved_replies (created_by) where created_by is not null;
alter table saved_replies enable row level security;
drop policy if exists "team uses saved replies" on saved_replies;
create policy "team uses saved replies" on saved_replies for all to authenticated using (is_staff()) with check (is_staff());
revoke all on saved_replies from anon, authenticated;
grant select, insert, update, delete on saved_replies to authenticated;

insert into saved_replies (title, topic, body)
select * from (values
  ('Sign-in code didn''t arrive', 'account', E'Hi {first name},\n\nSorry about that. Sign-in codes can take up to 2 minutes, and some work email filters hold them. Try "Send a new code" once, then check your Promotions, Updates or spam folder. If it still doesn''t arrive, reply to this email and we''ll sign you in another way.\n\n{my first name}, SMB Circle team'),
  ('Charged twice / refund', 'plans', E'Hi {first name},\n\nThanks for letting us know, and sorry for the trouble. We''re checking the payments on your account now. If you were charged twice, we''ll refund the extra charge to the same card; it usually shows in 5 to 10 business days.\n\n{my first name}, SMB Circle team'),
  ('Add or change a business listing', 'listing', E'Hi {first name},\n\nYou can add or change your business page any time: open your profile, choose "My businesses", then "Edit page". Changes to a published page show straight away. If you''d like us to make the change for you, reply with the details.\n\n{my first name}, SMB Circle team'),
  ('Sponsorship: thanks, we''ll be in touch', 'partner', E'Hi {first name},\n\nThank you for your interest in partnering with CanadianSME and SMB Circle. We''ve passed your message to our partnerships team, and someone will be in touch within two business days.\n\n{my first name}, SMB Circle team'),
  ('Press: who to contact', 'press', E'Hi {first name},\n\nThanks for reaching out. For media and press questions, please write to info@canadiansme.ca with your outlet, deadline and questions, and our team will reply as soon as they can.\n\n{my first name}, SMB Circle team')
) as v (title, topic, body)
where not exists (select 1 from saved_replies);

-- counts how often a saved reply is used (the list shows the most used first)
create or replace function public.saved_reply_used(p_id uuid) returns void
language sql security invoker set search_path = public as $$
  update saved_replies set uses = uses + 1 where id = p_id;
$$;
revoke execute on function public.saved_reply_used(uuid) from public, anon;
grant execute on function public.saved_reply_used(uuid) to authenticated;

-- ---------- which senders are on the team ----------
create or replace function public.team_ids(p_ids uuid[]) returns setof uuid
language sql stable security definer set search_path = public as $$
  select user_id from team_roles where user_id = any (p_ids[1:500]);
$$;
revoke execute on function public.team_ids(uuid[]) from public, anon;
grant execute on function public.team_ids(uuid[]) to authenticated;
