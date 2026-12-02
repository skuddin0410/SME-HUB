-- Update 79: business pages in the Groups layout, with the team on the page.
-- 1. Each team member can have a job title ("Marketing Manager") and can be shown or hidden on the public page.
-- 2. business_team_public(): who to show on a business page (name, photo, title, role). It works for visitors too,
--    but only for published pages (the team and the Hub team also see drafts), only for members marked "shown",
--    and never for suspended members or members who have paused their account. It returns no emails or anything private.
-- 3. business_team_profile(): the owner sets anyone's title and "show on page"; a member can set their own.
-- Safe to run more than once.

alter table business_team add column if not exists title text;
alter table business_team drop constraint if exists business_team_title_len;
alter table business_team add constraint business_team_title_len check (title is null or char_length(title) between 1 and 60);
alter table business_team add column if not exists shown boolean not null default true;

create or replace function public.business_team_public(cid uuid)
returns table (user_id uuid, full_name text, avatar_url text, headline text, role text, title text)
language sql stable security definer set search_path = public as $$
  select t.user_id, p.full_name, p.avatar_url, p.headline, t.role, t.title
    from business_team t
    join profiles p on p.id = t.user_id
    join companies c on c.id = t.company_id
   where t.company_id = cid
     and t.shown
     and p.status = 'active'
     and not exists (select 1 from member_settings s where s.member_id = t.user_id and s.paused_at is not null)
     and (c.status = 'published' or is_team(cid) or is_staff())
   order by case t.role when 'owner' then 0 when 'manager' then 1 when 'editor' then 2 else 3 end, t.added_at
   limit 24
$$;
revoke execute on function public.business_team_public(uuid) from public;
grant execute on function public.business_team_public(uuid) to anon, authenticated;

create or replace function public.business_team_profile(cid uuid, uid uuid, p_title text, p_shown boolean)
returns void
language plpgsql security definer set search_path = public as $$
declare t text := nullif(btrim(regexp_replace(coalesce(p_title, ''), '[[:cntrl:]]', ' ', 'g')), '');
begin
  if auth.uid() is null or not (biz_can(cid, 'team') or uid = auth.uid()) then
    raise exception 'Only the owner can change the team.' using errcode = '42501';
  end if;
  if t is not null and char_length(t) > 60 then raise exception 'Job titles can be up to 60 characters.'; end if;
  update business_team set title = t, shown = coalesce(p_shown, shown) where company_id = cid and user_id = uid;
  if not found then raise exception 'That person is not on this team.'; end if;
end $$;
revoke execute on function public.business_team_profile(uuid, uuid, text, boolean) from public, anon;
grant execute on function public.business_team_profile(uuid, uuid, text, boolean) to authenticated;

-- The owner's row can't be removed or have its role changed (that only happens through a claim), but the owner may
-- now change their own job title and whether they show on the page.
create or replace function business_team_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare owner uuid;
begin
  if auth.uid() is null then return coalesce(new, old); end if;
  select owner_id into owner from companies where id = coalesce(old.company_id, new.company_id);
  if tg_op in ('UPDATE', 'DELETE') and old.user_id = owner then
    if tg_op = 'DELETE' and not exists (select 1 from companies where id = old.company_id) then return old; end if; -- the company itself is going
    if tg_op = 'UPDATE' and new.company_id = old.company_id and new.user_id = old.user_id and new.role = old.role and new.added_at = old.added_at then
      return new; -- only the title or "shown" changed
    end if;
    if not is_staff() then raise exception 'the owner cannot be removed or changed'; end if;
  end if;
  if tg_op = 'INSERT' and (select count(*) from business_team where company_id = new.company_id) >= 25 then raise exception 'a business team can have up to 25 people'; end if;
  return coalesce(new, old);
end $$;
revoke execute on function business_team_guard() from public, anon, authenticated;
