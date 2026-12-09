-- CMS Phase 5a (Dec 9, SK): events made and run in the CMS.
--   * hub_events.cover_url: an uploaded cover photo (the picture presets in "img" stay as the fallback)
--   * event_speakers: the people on stage, members or guests, in order
--   * the team can set an event's meeting link and cancel someone's registration
--   * cms_duplicate_event: "Duplicate for next month" (a draft copy, one month later in the event's own time zone)
-- Safe to run more than once.

-- ---------- cover photo ----------
alter table hub_events add column if not exists cover_url text not null default '';
alter table hub_events drop constraint if exists hub_events_cover_url;
alter table hub_events add constraint hub_events_cover_url check (
  cover_url = '' or cover_url ~ '^https://[^\s<>"]+/storage/v1/object/public/media/[0-9a-f-]{36}/cover-[0-9a-f-]{36}\.jpg$'
);

-- ---------- speakers ----------
create table if not exists event_speakers (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references hub_events (id) on delete cascade,
  user_id uuid references profiles (id) on delete set null, -- a member; null for a guest
  name text not null check (char_length(btrim(name)) between 1 and 100),
  title text not null default '' check (char_length(title) <= 120),
  position int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists event_speakers_event_idx on event_speakers (event_id, position);
create index if not exists event_speakers_user_idx on event_speakers (user_id) where user_id is not null;
alter table event_speakers enable row level security;
-- whoever can see the event can see its speakers (hub_events' own rules decide: published, the host or the team)
drop policy if exists "speakers: read with the event" on event_speakers;
create policy "speakers: read with the event" on event_speakers for select
  using (exists (select 1 from hub_events e where e.id = event_id));
drop policy if exists "speakers: the team or the host" on event_speakers;
create policy "speakers: the team or the host" on event_speakers for all to authenticated
  using (is_staff() or exists (select 1 from hub_events e where e.id = event_id and e.host_id = (select auth.uid())))
  with check (is_staff() or exists (select 1 from hub_events e where e.id = event_id and e.host_id = (select auth.uid())));
revoke all on event_speakers from anon;
grant select on event_speakers to anon, authenticated;
grant insert, update, delete on event_speakers to authenticated;

-- ---------- the team sets meeting links and cancels registrations ----------
drop policy if exists "team manages link" on hub_event_private;
create policy "team manages link" on hub_event_private for all to authenticated using (is_staff()) with check (is_staff());
drop policy if exists "team removes registrations" on event_rsvps;
create policy "team removes registrations" on event_rsvps for delete to authenticated using (is_staff());

-- ---------- Duplicate for next month ----------
create or replace function public.cms_duplicate_event(p_event uuid) returns uuid
language plpgsql security invoker set search_path = public as $$
declare
  e hub_events;
  zone text;
  j jsonb;
  new_id uuid := gen_random_uuid();
begin
  if not is_staff() then
    raise exception 'Only the SMB Circle team can do this.' using errcode = '42501';
  end if;
  select * into e from hub_events where id = p_event;
  if not found then
    raise exception 'That event no longer exists.' using errcode = 'P0001';
  end if;
  zone := case e.tz when 'PT' then 'America/Vancouver' when 'MT' then 'America/Edmonton' when 'CT' then 'America/Winnipeg'
                    when 'AT' then 'America/Halifax' else 'America/Toronto' end;
  -- same local clock time one month later (daylight saving time is handled by the zone)
  j := to_jsonb(e) || jsonb_build_object(
    'id', new_id,
    'slug', left(regexp_replace(e.slug, '-[a-z0-9]{5}$', ''), 70) || '-' || substr(md5(new_id::text), 1, 5),
    'status', 'draft',
    'starts_at', case when e.starts_at is null then null else ((e.starts_at at time zone zone) + interval '1 month') at time zone zone end,
    'ends_at', case when e.ends_at is null then null else ((e.ends_at at time zone zone) + interval '1 month') at time zone zone end,
    'cancelled_at', null,
    'replay_url', null,
    'when_label', '',
    'created_at', now(),
    'updated_at', now()
  );
  insert into hub_events select (jsonb_populate_record(null::hub_events, j)).*;
  insert into event_speakers (event_id, user_id, name, title, position)
    select new_id, user_id, name, title, position from event_speakers where event_id = p_event;
  return new_id;
end $$;
revoke execute on function public.cms_duplicate_event(uuid) from public, anon;
grant execute on function public.cms_duplicate_event(uuid) to authenticated;

-- ---------- registrations for the CMS (with emails, which live with the sign-in) ----------
create or replace function public.cms_event_registrations(p_event uuid)
returns table (user_id uuid, full_name text, email text, headline text, registered_at timestamptz, checked_in_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_staff() then
    raise exception 'Only the SMB Circle team can do this.' using errcode = '42501';
  end if;
  return query
    select r.user_id, coalesce(p.full_name, ''), coalesce(u.email, '')::text, coalesce(p.headline, ''), r.created_at, a.confirmed_at
    from event_rsvps r
    left join profiles p on p.id = r.user_id
    left join auth.users u on u.id = r.user_id
    left join event_attendance a on a.event_id = r.event_id and a.user_id = r.user_id
    where r.event_id = p_event
    order by r.created_at;
end $$;
revoke execute on function public.cms_event_registrations(uuid) from public, anon;
grant execute on function public.cms_event_registrations(uuid) to authenticated;
