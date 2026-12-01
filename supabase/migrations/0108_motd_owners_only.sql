-- Entrepreneur of the Day is only for people who run a business: an owner, founder, CEO, president or proprietor.
-- A manager or other employee is never picked, automatically or by the team. The job title is the part of the
-- profile headline before the company ("Owner, Cedarline Office Solutions"); a headline with several roles
-- ("Sr. Media Relations, CanadianSME | Founder, She & Success") counts if any role is one of these.
-- Today's automatic pick is replaced if it no longer fits. Safe to run more than once.

create or replace function motd_is_leader(p_headline text) returns boolean
language sql immutable as $$
  select coalesce(p_headline, '') ~* '\m(owner|co-?owner|founder|co-?founder|ceo|chief executive( officer)?|president|proprietor)\M'
     and coalesce(p_headline, '') !~* '\m(vice[- ]president|vp)\M'
$$;

create or replace function motd_auto(p_day date) returns uuid
language sql stable security definer set search_path = public as $$
  select p.id from profiles p
  where p.ready_count = 5 and p.status = 'active' and motd_is_leader(p.headline)
    and not exists (select 1 from member_of_day x where x.member_id = p.id and x.day > p_day - 90 and x.day < p_day)
  order by p.is_sample,
           ((p.plan in ('plus', 'advisor'))::int
            + (exists (select 1 from posts q where q.author_id = p.id and q.created_at > now() - interval '7 days')
               or exists (select 1 from comments c where c.author_id = p.id and c.created_at > now() - interval '7 days'))::int) desc,
           md5(p.id::text || p_day::text)
  limit 1
$$;
revoke execute on function motd_auto(date) from public, anon, authenticated;

-- the team can't pick someone who doesn't run a business either
create or replace function member_of_day_leader() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not motd_is_leader((select headline from profiles where id = new.member_id)) then
    raise exception 'motd: Only owners, founders and CEOs can be Entrepreneur of the Day. This member''s headline doesn''t say they run a business.';
  end if;
  return new;
end $$;
revoke execute on function member_of_day_leader() from public, anon, authenticated;
drop trigger if exists member_of_day_leader on member_of_day;
create trigger member_of_day_leader before insert or update of member_id on member_of_day
  for each row execute function member_of_day_leader();

-- the day's member: an earlier automatic pick that no longer fits (a manager) is replaced
create or replace function member_of_the_day() returns jsonb
language plpgsql security definer set search_path = public as $$
declare d date := motd_today(); m uuid; r jsonb;
begin
  select x.member_id into m from member_of_day x join profiles p on p.id = x.member_id
   where x.day = d and p.status = 'active' and motd_is_leader(p.headline);
  if m is null then
    m := motd_auto(d);
    if m is null then return null; end if;
    insert into member_of_day (day, member_id) values (d, m)
    on conflict (day) do update set member_id = excluded.member_id, picked_by = null, emailed_at = null
      where not exists (select 1 from profiles p where p.id = member_of_day.member_id and p.status = 'active' and motd_is_leader(p.headline));
    select x.member_id into m from member_of_day x where x.day = d;
  end if;
  select jsonb_build_object(
           'id', p.id, 'full_name', p.full_name, 'headline', p.headline, 'location', p.location, 'avatar_url', p.avatar_url,
           'about', left(regexp_replace(split_part(coalesce(p.bio, ''), E'\n', 1), '\s+', ' ', 'g'), 160), 'day', d)
    into r from profiles p where p.id = m;
  return r;
end $$;
revoke execute on function member_of_the_day() from public;
grant execute on function member_of_the_day() to anon, authenticated;

-- days still to come that were planned with a non-owner are cleared, so they get a fitting member automatically
delete from member_of_day x using profiles p
 where p.id = x.member_id and x.day > motd_today() and not motd_is_leader(p.headline);
