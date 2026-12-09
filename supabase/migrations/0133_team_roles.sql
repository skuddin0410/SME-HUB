-- CMS Phase 6a (Dec 9, SK): team roles. Admin, Moderator, Editor.
--   * team_roles takes 'editor'; profiles.role mirrors the team role exactly (it used to show only 'admin', so a
--     moderator looked like a plain member and couldn't open the CMS)
--   * SMB Circle's settings (hub_settings) can be changed by admins only
--   * cms_team(): the Team page's list, with emails (admins only)
-- Which CMS pages and actions each role may use is decided in the app (lib/cms-roles.ts).
-- Safe to run more than once.

do $$
declare c record;
begin
  for c in select conname from pg_constraint where conrelid = 'public.team_roles'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%role%' loop
    execute format('alter table public.team_roles drop constraint %I', c.conname);
  end loop;
  for c in select conname from pg_constraint where conrelid = 'public.profiles'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%role = ANY%' loop
    execute format('alter table public.profiles drop constraint %I', c.conname);
  end loop;
end $$;
alter table team_roles add constraint team_roles_role_check check (role in ('admin', 'moderator', 'editor'));
alter table profiles add constraint profiles_role_check check (role in ('member', 'admin', 'moderator', 'editor'));

-- profiles.role (the old CMS path) -> team_roles
create or replace function sync_role_to_team() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.role in ('admin', 'moderator', 'editor') then
    insert into team_roles (user_id, role, granted_by) values (new.id, new.role, auth.uid())
      on conflict (user_id) do update set role = excluded.role where team_roles.role <> excluded.role;
  elsif tg_op = 'UPDATE' and old.role <> 'member' then
    delete from team_roles where user_id = new.id;
  end if;
  return null;
end $$;

-- team_roles -> profiles.role, exactly
create or replace function sync_team_to_role() returns trigger
language plpgsql security definer set search_path = public as $$
declare uid uuid := coalesce(new.user_id, old.user_id);
        want text := case when tg_op <> 'DELETE' then new.role else 'member' end;
begin
  update profiles set role = want where id = uid and role <> want;
  return null;
end $$;

-- the mirror, once
update profiles p set role = t.role from team_roles t where t.user_id = p.id and p.role <> t.role;
update profiles p set role = 'member' where p.role <> 'member' and not exists (select 1 from team_roles t where t.user_id = p.id);

-- settings: admins only
drop policy if exists "staff add settings" on hub_settings;
create policy "staff add settings" on hub_settings for insert to authenticated
  with check (is_admin() and (updated_by is null or updated_by = (select auth.uid())));
drop policy if exists "staff change settings" on hub_settings;
create policy "staff change settings" on hub_settings for update to authenticated
  using (is_admin()) with check (is_admin() and (updated_by is null or updated_by = (select auth.uid())));

-- the Team page
create or replace function public.cms_team()
returns table (user_id uuid, full_name text, avatar_url text, headline text, email text, role text, granted_at timestamptz, last_sign_in_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then
    raise exception 'Only admins can see the team list.' using errcode = '42501';
  end if;
  return query
    select t.user_id, coalesce(p.full_name, ''), p.avatar_url, coalesce(p.headline, ''), coalesce(u.email, '')::text, t.role, t.granted_at, u.last_sign_in_at
    from team_roles t
    left join profiles p on p.id = t.user_id
    left join auth.users u on u.id = t.user_id
    order by case t.role when 'admin' then 0 when 'moderator' then 1 else 2 end, p.full_name;
end $$;
revoke execute on function public.cms_team() from public, anon;
grant execute on function public.cms_team() to authenticated;
