-- CMS Phase 6c (Dec 9, SK): group tools in the CMS.
--   * groups.cover_url: an uploaded cover photo (the picture presets in "cover" stay as the fallback)
--   * a "group" notification, for people added to a group, invited, moved or made owner
--   * the team adds a member straight away (cms_add_group_member)
--   * invitations by email (cms_group_invite_emails): members get an invitation in SMB Circle, anyone else is kept in
--     group_email_invites and joins the group when they sign up with that address
--   * the team moves posts to another group (cms_move_posts) and admins transfer ownership (cms_transfer_group)

-- ---------- cover photo ----------
alter table groups add column if not exists cover_url text not null default '';
alter table groups drop constraint if exists groups_cover_url;
alter table groups add constraint groups_cover_url check (
  cover_url = '' or cover_url ~ '^https://[^\s<>"]+/storage/v1/object/public/media/[0-9a-f-]{36}/cover-[0-9a-f-]{36}\.jpg$'
);

-- ---------- the "group" notification ----------
alter table notifications drop constraint if exists notifications_type_check;
alter table notifications add constraint notifications_type_check check (type in (
  'like', 'comment', 'connection_request', 'connection_accepted', 'course_feedback', 'course_submission', 'sale_enquiry',
  'deadline', 'match_booked', 'advisor_booking', 'advisor_cancel', 'lead', 'event', 'consult', 'group_question',
  'post_type', 'thread', 'repost', 'mention', 'workflow', 'recognition', 'group'));

create or replace function group_notify(p_user uuid, p_actor uuid, p_note text, p_slug text) returns void
language sql security definer set search_path = public as $$
  insert into notifications (user_id, actor_id, type, note, href)
  select p_user, coalesce(p_actor, p_user), 'group', left(p_note, 200), '/groups/' || p_slug
  where p_slug ~ '^[A-Za-z0-9_-]+$';
$$;
revoke execute on function group_notify(uuid, uuid, text, text) from public, anon, authenticated;

-- ---------- the team invites members (any member, not only their connections) ----------
drop policy if exists "team invites members" on group_invites;
create policy "team invites members" on group_invites for insert to authenticated
  with check (invited_by = (select auth.uid()) and is_staff());

-- ---------- add a member straight away ----------
create or replace function cms_add_group_member(p_group uuid, p_user uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare g groups;
begin
  if not is_staff() then raise exception 'Only the team can add members.' using errcode = '42501'; end if;
  select * into g from groups where id = p_group;
  if g.id is null then raise exception 'This group could not be found.'; end if;
  if not exists (select 1 from profiles where id = p_user and status = 'active') then
    raise exception 'That member could not be found, or their account is not active.';
  end if;
  insert into group_members (group_id, user_id, role) values (p_group, p_user, 'member') on conflict do nothing;
  if not found then return false; end if;
  delete from group_join_requests where group_id = p_group and user_id = p_user and status = 'pending';
  perform group_notify(p_user, auth.uid(), 'You were added to ' || g.name, g.slug);
  return true;
end $$;
revoke execute on function cms_add_group_member(uuid, uuid) from public, anon;
grant execute on function cms_add_group_member(uuid, uuid) to authenticated;

-- ---------- invitations by email ----------
create table if not exists group_email_invites (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references groups (id) on delete cascade,
  email text not null check (email = lower(btrim(email)) and email ~ '^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$' and char_length(email) <= 254),
  invited_by uuid references profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  sent_at timestamptz not null default now(),
  unique (group_id, email)
);
create index if not exists group_email_invites_email on group_email_invites (email);
create index if not exists group_email_invites_by on group_email_invites (invited_by);
alter table group_email_invites enable row level security;
drop policy if exists "team reads email invites" on group_email_invites;
create policy "team reads email invites" on group_email_invites for select to authenticated using (is_staff());
drop policy if exists "team cancels email invites" on group_email_invites;
create policy "team cancels email invites" on group_email_invites for delete to authenticated using (is_staff());
drop policy if exists "team resends email invites" on group_email_invites;
create policy "team resends email invites" on group_email_invites for update to authenticated using (is_staff()) with check (is_staff());
grant select, update (sent_at), delete on group_email_invites to authenticated;

-- One call for a list of addresses: a member is invited inside SMB Circle (or skipped when already in the group);
-- anyone else is kept by email. Returns the addresses that need an email from the app.
create or replace function cms_group_invite_emails(p_group uuid, p_emails text[]) returns jsonb
language plpgsql security definer set search_path = public, auth as $$
declare g groups; e text; uid uuid; invited int := 0; already int := 0; out_new text[] := '{}'; out_again text[] := '{}';
begin
  if not is_staff() then raise exception 'Only the team can send invitations.' using errcode = '42501'; end if;
  select * into g from groups where id = p_group;
  if g.id is null then raise exception 'This group could not be found.'; end if;
  if g.status <> 'active' then raise exception 'Only an active group takes invitations.'; end if;
  if coalesce(array_length(p_emails, 1), 0) > 50 then raise exception 'Send up to 50 invitations at a time.'; end if;
  foreach e in array coalesce(p_emails, '{}') loop
    e := lower(btrim(e));
    continue when e !~ '^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$';
    select u.id into uid from auth.users u join profiles p on p.id = u.id where lower(u.email) = e limit 1;
    if uid is not null then
      if exists (select 1 from group_members where group_id = p_group and user_id = uid) then
        already := already + 1;
      else
        insert into group_invites (group_id, user_id, invited_by) values (p_group, uid, auth.uid()) on conflict do nothing;
        if found then perform group_notify(uid, auth.uid(), 'You are invited to join ' || g.name, g.slug); end if;
        invited := invited + 1;
      end if;
    else
      insert into group_email_invites (group_id, email, invited_by) values (p_group, e, auth.uid()) on conflict (group_id, email) do nothing;
      if found then out_new := out_new || e; else out_again := out_again || e; end if;
    end if;
  end loop;
  return jsonb_build_object('invited', invited, 'already', already, 'emailed', to_jsonb(out_new), 'pending', to_jsonb(out_again));
end $$;
revoke execute on function cms_group_invite_emails(uuid, text[]) from public, anon;
grant execute on function cms_group_invite_emails(uuid, text[]) to authenticated;

-- someone who signs up with an invited address joins those groups
create or replace function join_groups_by_email() returns trigger
language plpgsql security definer set search_path = public, auth as $$
declare addr text; r record;
begin
  select lower(email) into addr from auth.users where id = new.id;
  if addr is null then return new; end if;
  for r in select i.id, i.group_id, i.invited_by, g.name, g.slug from group_email_invites i join groups g on g.id = i.group_id
           where i.email = addr and g.status = 'active' loop
    insert into group_members (group_id, user_id, role) values (r.group_id, new.id, 'member') on conflict do nothing;
    perform group_notify(new.id, case when exists (select 1 from profiles where id = r.invited_by) then r.invited_by end, 'You joined ' || r.name || ', as you were invited', r.slug);
    delete from group_email_invites where id = r.id;
  end loop;
  return new;
end $$;
drop trigger if exists join_groups_by_email on profiles;
create trigger join_groups_by_email after insert on profiles for each row execute function join_groups_by_email();

-- ---------- move posts to another group ----------
-- post_rules keeps a post in its group on every edit; cms_move_posts sets app.move_group for its own update only
create or replace function post_rules() returns trigger
language plpgsql set search_path = public as $$
declare staff boolean := auth.uid() is not null and is_staff();
begin
  if tg_op = 'INSERT' then
    if auth.uid() is not null and not staff then new.created_at := now(); end if;
    new.edited_at := null; new.profile_pinned := false; new.comments_closed := coalesce(new.comments_closed, false);
    if new.scheduled_at is not null then
      if new.scheduled_at < app_now() + interval '1 minute' or new.scheduled_at > app_now() + interval '90 days' then
        raise exception 'schedule a post between 1 minute and 90 days from now';
      end if;
      new.status := 'scheduled';
    else
      new.status := 'published';
    end if;
    if new.quoted_post_id is not null and not exists (select 1 from posts where id = new.quoted_post_id and status = 'published') then
      raise exception 'that post is not available to quote';
    end if;
    return new;
  end if;

  -- updates: some things never change (the group only through cms_move_posts)
  new.author_id := old.author_id; new.created_at := old.created_at; new.quoted_post_id := old.quoted_post_id;
  if not (staff and current_setting('app.move_group', true) = '1') then new.group_id := old.group_id; end if;
  if auth.uid() is null or staff then return new; end if;

  if old.status = 'scheduled' then
    if new.scheduled_at is null then
      new.status := 'published'; new.created_at := app_now();
    else
      if new.scheduled_at < app_now() + interval '1 minute' or new.scheduled_at > app_now() + interval '90 days' then
        raise exception 'schedule a post between 1 minute and 90 days from now';
      end if;
      new.status := 'scheduled';
    end if;
    new.profile_pinned := false;
  else
    new.status := 'published'; new.scheduled_at := old.scheduled_at;
    if (new.body, new.title, new.cover_url, new.image_url, new.kind) is distinct from (old.body, old.title, old.cover_url, old.image_url, old.kind) then
      if app_now() - old.created_at > edit_window() then raise exception 'the edit window has closed'; end if;
      new.edited_at := app_now();
    end if;
  end if;
  return new;
end $$;

create or replace function cms_move_posts(p_ids uuid[], p_to uuid) returns int
language plpgsql security definer set search_path = public as $$
declare g groups; n int; r record;
begin
  if not is_staff() then raise exception 'Only the team can move posts.' using errcode = '42501'; end if;
  select * into g from groups where id = p_to;
  if g.id is null then raise exception 'That group could not be found.'; end if;
  if g.status <> 'active' then raise exception 'Posts can only move to an active group.'; end if;
  if coalesce(array_length(p_ids, 1), 0) > 200 then raise exception 'Move up to 200 posts at a time.'; end if;
  for r in select distinct author_id from posts where id = any (p_ids) and group_id is distinct from p_to and author_id <> auth.uid() loop
    perform group_notify(r.author_id, auth.uid(), 'Your post was moved to ' || g.name, g.slug);
  end loop;
  perform set_config('app.move_group', '1', true);
  update posts set group_id = p_to where id = any (p_ids) and group_id is distinct from p_to;
  get diagnostics n = row_count;
  perform set_config('app.move_group', '', true);
  return n;
end $$;
revoke execute on function cms_move_posts(uuid[], uuid) from public, anon;
grant execute on function cms_move_posts(uuid[], uuid) to authenticated;

-- ---------- transfer ownership (admins only) ----------
-- The new owner becomes the group admin; the old owner stays in the group as a moderator.
create or replace function cms_transfer_group(p_group uuid, p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare g groups;
begin
  if not is_admin() then raise exception 'Only an admin can transfer a group.' using errcode = '42501'; end if;
  select * into g from groups where id = p_group for update;
  if g.id is null then raise exception 'This group could not be found.'; end if;
  if g.created_by = p_user then raise exception 'That member already owns this group.'; end if;
  if not exists (select 1 from group_members m join profiles p on p.id = m.user_id where m.group_id = p_group and m.user_id = p_user and p.status = 'active') then
    raise exception 'The new owner must be an active member of the group.';
  end if;
  update groups set created_by = p_user where id = p_group;
  update group_members set role = 'admin' where group_id = p_group and user_id = p_user;
  update group_members set role = 'moderator' where group_id = p_group and user_id = g.created_by;
  perform group_notify(p_user, auth.uid(), 'You are now the owner of ' || g.name, g.slug);
  if g.created_by is not null then
    perform group_notify(g.created_by, auth.uid(), 'You handed ' || g.name || ' to a new owner. You stay on as a moderator', g.slug);
  end if;
end $$;
revoke execute on function cms_transfer_group(uuid, uuid) from public, anon;
grant execute on function cms_transfer_group(uuid, uuid) to authenticated;
