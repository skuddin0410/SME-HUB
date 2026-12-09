-- CMS review, Phase R1 (Dec 10, SK): launch safety.
--   * demo reviews follow the "Demo accounts on the site" switch, like every other demo content (they also leave the
--     ratings, which are counted from what the viewer can see)
--   * the single scam word "password" becomes requests for one, so a post that teaches password managers goes through
--   * a held post's reason says how long the member had been here when they posted, instead of "New member (day 2)"
--   * cms_demo_inventory() and cms_demo_handover(): the Launch clean-up page

-- ---------- demo reviews ----------
drop policy if exists "demo hidden" on company_reviews;
create policy "demo hidden" on company_reviews as restrictive for select
  using (demo_shown() or author_id = (select auth.uid()) or not is_demo_user(author_id));

-- ---------- scam words ----------
update safety_config set words = (
  select array_agg(distinct w) from unnest(array_remove(words, 'password') || array[
    'send me your password', 'send your password', 'share your password', 'tell me your password',
    'confirm your password', 'your password and', 'your login details'
  ]::text[]) w
) where id = 1 and 'password' = any (words);
alter table safety_config alter column words set default array[
  'send me your password', 'send your password', 'share your password', 'tell me your password', 'confirm your password',
  'your password and', 'your login details', 'one-time code', '6-digit code', 'gift card', 'bitcoin', 'crypto',
  'wire the money', 'e-transfer deposit', 'verify your account', 'account will be closed', 'WhatsApp me', 'Telegram'];

-- the reason line (the rest of safety_check is unchanged, so only that expression is rewritten)
do $$
declare def text; neu text;
begin
  select pg_get_functiondef('public.safety_check(text, uuid, text)'::regprocedure) into def;
  neu := replace(def, $q$('New member (day ' || day_n || ')')$q$,
    $q$(case when day_n <= 1 then 'New member: joined the same day' when day_n = 2 then 'New member: joined 1 day before posting' else 'New member: joined ' || (day_n - 1) || ' days before posting' end)$q$);
  if neu <> def then execute neu; else raise notice 'safety_check: the reason line was not found, left as it is'; end if;
end $$;

-- ---------- the Launch clean-up page ----------
create or replace function cms_demo_inventory() returns jsonb
language sql stable security definer set search_path = public as $$
  with d as (select id from profiles where is_sample)
  select case when not is_admin() then null else jsonb_build_object(
    'accounts', (select count(*) from d),
    'groups', (select count(*) from groups where created_by in (select id from d) or is_sample),
    'group_real_posts', (select count(*) from posts p join groups g on g.id = p.group_id
                         where (g.created_by in (select id from d) or g.is_sample) and p.author_id not in (select id from d)),
    'reviews', (select count(*) from company_reviews where author_id in (select id from d)),
    'sale', (select count(*) from sale_listings where seller_id in (select id from d)),
    'businesses', (select count(*) from companies where owner_id in (select id from d) and status <> 'deleted'),
    'courses', (select count(*) from courses where is_sample),
    'picks', (select count(*) from member_of_day where member_id in (select id from d))
             + (select count(*) from business_of_day where company_id in (select id from companies where owner_id in (select id from d))),
    'posts', (select count(*) from posts where author_id in (select id from d)) + (select count(*) from comments where author_id in (select id from d))
  ) end;
$$;
revoke execute on function cms_demo_inventory() from public, anon;
grant execute on function cms_demo_inventory() to authenticated;

-- Before the demo accounts are deleted: their groups move to a real owner (so real members' posts in them stay),
-- and stop counting as demo content.
create or replace function cms_demo_handover(p_owner uuid) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not is_admin() then raise exception 'Only an admin can do that.' using errcode = '42501'; end if;
  if not exists (select 1 from profiles where id = p_owner and status = 'active' and not is_sample) then
    raise exception 'Choose a real, active account to own the groups.';
  end if;
  with g as (
    update groups set created_by = p_owner, is_sample = false
    where created_by in (select id from profiles where is_sample) or is_sample
    returning id
  ), m as (
    insert into group_members (group_id, user_id, role) select id, p_owner, 'admin' from g
    on conflict (group_id, user_id) do update set role = 'admin'
    returning group_id
  )
  select count(*) into n from m;
  return n;
end $$;
revoke execute on function cms_demo_handover(uuid) from public, anon;
grant execute on function cms_demo_handover(uuid) to authenticated;
