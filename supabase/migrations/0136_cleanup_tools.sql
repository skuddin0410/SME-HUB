-- CMS Phase 6d (Dec 9, SK): clean-up tools.
--   * companies.official: the "Official CanadianSME page" mark; only admins change it
--   * cms_business_checks(): what needs fixing on each page (city, province, website) and possible duplicates
--   * company_redirects: a merged page's old address keeps working
--   * cms_merge_preview / cms_merge_companies / cms_merge_members: move everything from one record to the other
--   * cms_member_duplicates(): members who may have signed up twice
--   * cms_restore_post_version(): put a post back as it was before an edit (the restore is kept in the history)

-- ---------- the official mark ----------
alter table companies add column if not exists official boolean not null default false;
create index if not exists companies_official on companies (id) where official;

create or replace function companies_official_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or is_admin() then return new; end if;
  if tg_op = 'INSERT' then new.official := false; return new; end if;
  if new.official is distinct from old.official then raise exception 'Only an admin can change the official mark.'; end if;
  return new;
end $$;
drop trigger if exists companies_official_guard on companies;
create trigger companies_official_guard before insert or update of official on companies
  for each row execute function companies_official_guard();

-- ---------- field checks and possible duplicates ----------
create or replace function company_dup_key(p_name text) returns text
language sql immutable set search_path = public as $$
  select nullif(regexp_replace(lower(coalesce(p_name, '')), '[^a-z0-9]', '', 'g'), '')
$$;
create or replace function company_site_key(p_site text) returns text
language sql immutable set search_path = public as $$
  select nullif(regexp_replace(regexp_replace(lower(btrim(coalesce(p_site, ''))), '^https?://(www\.)?', ''), '[/?#].*$', ''), '')
$$;

create or replace function cms_business_checks()
returns table (id uuid, issues text[], dup_key text, dup_count int)
language sql stable security definer set search_path = public as $$
  with c as (
    select c.id, c.city, c.province, c.website, company_dup_key(c.name) nk, company_site_key(c.website) sk
    from companies c where c.status <> 'deleted' and is_staff()
  ), byname as (select nk, count(*) n from c where nk is not null group by nk having count(*) > 1),
     bysite as (select sk, count(*) n from c where sk is not null group by sk having count(*) > 1)
  select c.id,
    array_remove(array[
      case when btrim(coalesce(c.city, '')) = '' then 'No city' end,
      case when coalesce(c.province, '') = '' then 'No province'
           when upper(c.province) <> all (array['AB','BC','MB','NB','NL','NS','NT','NU','ON','PE','QC','SK','YT']) then 'Province isn’t one of the 13' end,
      case when btrim(coalesce(c.website, '')) = '' then 'No website'
           when c.website !~* '^https://[^\s/]+\.[a-z]{2,}' then 'Website isn’t a proper https:// address' end
    ], null),
    coalesce(case when bn.nk is not null then 'name:' || c.nk end, case when bs.sk is not null then 'site:' || c.sk end),
    coalesce(bn.n, bs.n, 0)::int
  from c left join byname bn on bn.nk = c.nk left join bysite bs on bs.sk = c.sk;
$$;
revoke execute on function cms_business_checks() from public, anon;
grant execute on function cms_business_checks() to authenticated;

-- ---------- a merged page's old address ----------
create table if not exists company_redirects (
  old_slug text primary key,
  company_id uuid not null references companies (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists company_redirects_company on company_redirects (company_id);
alter table company_redirects enable row level security;
drop policy if exists "redirects readable" on company_redirects;
create policy "redirects readable" on company_redirects for select using (true);
grant select on company_redirects to anon, authenticated;

-- ---------- moving everything that points at one record to another ----------
-- Every single-column foreign key to p_table is moved from p_drop to p_keep. A row the kept record already has
-- (the same follower, the same group membership) would break a unique rule: that copy is removed instead.
-- Triggers that pin the moved column ("the author never changes") are paused for that table during the move.
create or replace function merge_refs(p_table regclass, p_keep uuid, p_drop uuid, p_skip text[] default '{}') returns int
language plpgsql security definer set search_path = public as $$
declare fk record; r record; t record; n int := 0; has boolean; paused text[];
begin
  for fk in
    select c.conrelid::regclass tbl, a.attname::text col
    from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
    where c.contype = 'f' and c.confrelid = p_table and array_length(c.conkey, 1) = 1
      and not (c.conrelid::regclass::text = any (p_skip))
    order by 1, 2
  loop
    execute format('select exists (select 1 from %s where %I = $1)', fk.tbl, fk.col) into has using p_drop;
    continue when not has;
    paused := '{}';
    for t in
      select tg.tgname from pg_trigger tg join pg_proc p on p.oid = tg.tgfoid
      where tg.tgrelid = fk.tbl and not tg.tgisinternal and tg.tgenabled <> 'D'
        and (p.prosrc ~ ('new\.' || fk.col || '\s*:=\s*old\.' || fk.col) or p.prosrc ~* ('is distinct from old\.' || fk.col))
    loop
      execute format('alter table %s disable trigger %I', fk.tbl, t.tgname);
      paused := paused || t.tgname::text;
    end loop;
    for r in execute format('select ctid from %s where %I = $1', fk.tbl, fk.col) using p_drop loop
      begin
        execute format('update %s set %I = $1 where ctid = $2', fk.tbl, fk.col) using p_keep, r.ctid;
        n := n + 1;
      exception when unique_violation or check_violation or exclusion_violation then
        execute format('delete from %s where ctid = $1', fk.tbl) using r.ctid;
      end;
    end loop;
    for i in 1 .. coalesce(array_length(paused, 1), 0) loop
      execute format('alter table %s enable trigger %I', fk.tbl, paused[i]);
    end loop;
  end loop;
  -- a row between the two records (a connection, a follow, a message to yourself) makes no sense once they're one
  for t in
    select c1.conrelid::regclass tbl, a1.attname::text c1, a2.attname::text c2
    from pg_constraint c1 join pg_attribute a1 on a1.attrelid = c1.conrelid and a1.attnum = c1.conkey[1]
    join pg_constraint c2 on c2.conrelid = c1.conrelid and c2.contype = 'f' and c2.confrelid = p_table and array_length(c2.conkey, 1) = 1 and c2.conkey[1] > c1.conkey[1]
    join pg_attribute a2 on a2.attrelid = c2.conrelid and a2.attnum = c2.conkey[1]
    where c1.contype = 'f' and c1.confrelid = p_table and array_length(c1.conkey, 1) = 1
      and not (c1.conrelid::regclass::text = any (p_skip))
  loop
    execute format('delete from %s where %I = $1 and %I = $1', t.tbl, t.c1, t.c2) using p_keep;
  end loop;
  return n;
end $$;
revoke execute on function merge_refs(regclass, uuid, uuid, text[]) from public, anon, authenticated;

-- what a merge would move: how many rows point at the record, by table
create or replace function cms_merge_preview(p_kind text, p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare fk record; n int; out jsonb := '{}'; tbl regclass;
begin
  if not is_staff() then raise exception 'Only the team can merge.' using errcode = '42501'; end if;
  tbl := case p_kind when 'company' then 'companies'::regclass when 'member' then 'profiles'::regclass end;
  if tbl is null then raise exception 'Unknown kind.'; end if;
  for fk in
    select c.conrelid::regclass::text tbl, a.attname::text col
    from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
    where c.contype = 'f' and c.confrelid = tbl and array_length(c.conkey, 1) = 1
  loop
    execute format('select count(*) from %s where %I = $1', fk.tbl, fk.col) into n using p_id;
    if n > 0 then out := out || jsonb_build_object(fk.tbl || '.' || fk.col, n); end if;
  end loop;
  return out;
end $$;
revoke execute on function cms_merge_preview(text, uuid) from public, anon;
grant execute on function cms_merge_preview(text, uuid) to authenticated;

create or replace function cms_merge_companies(p_keep uuid, p_drop uuid) returns int
language plpgsql security definer set search_path = public as $$
declare k companies; d companies; n int;
begin
  if not is_staff() then raise exception 'Only the team can merge business pages.' using errcode = '42501'; end if;
  if p_keep = p_drop then raise exception 'Choose two different pages.'; end if;
  select * into k from companies where id = p_keep for update;
  select * into d from companies where id = p_drop for update;
  if k.id is null or d.id is null or k.status = 'deleted' or d.status = 'deleted' then raise exception 'One of the pages could not be found.'; end if;
  n := merge_refs('companies', p_keep, p_drop);
  -- empty fields on the kept page are filled from the other one
  update companies set
    description = coalesce(nullif(k.description, ''), d.description),
    about = coalesce(nullif(k.about, ''), d.about),
    website = coalesce(nullif(k.website, ''), d.website),
    logo_url = coalesce(nullif(k.logo_url, ''), d.logo_url),
    cover_url = coalesce(nullif(k.cover_url, ''), d.cover_url),
    city = coalesce(nullif(k.city, ''), d.city),
    province = coalesce(nullif(k.province, ''), d.province),
    sub = coalesce(nullif(k.sub, ''), d.sub),
    booking_url = coalesce(nullif(k.booking_url, ''), d.booking_url),
    official = k.official or d.official
  where id = p_keep;
  insert into company_redirects (old_slug, company_id) values (d.slug, p_keep)
    on conflict (old_slug) do update set company_id = excluded.company_id;
  delete from companies where id = p_drop;
  return n;
end $$;
revoke execute on function cms_merge_companies(uuid, uuid) from public, anon;
grant execute on function cms_merge_companies(uuid, uuid) to authenticated;

-- Admins only. Account settings, billing, sign-in helpers and team roles stay with the closed account.
create or replace function cms_merge_members(p_keep uuid, p_drop uuid) returns int
language plpgsql security definer set search_path = public as $$
declare k profiles; d profiles; n int;
begin
  if not is_admin() then raise exception 'Only an admin can merge member accounts.' using errcode = '42501'; end if;
  if p_keep = p_drop then raise exception 'Choose two different accounts.'; end if;
  if p_drop = auth.uid() then raise exception 'You can’t close your own account this way.'; end if;
  select * into k from profiles where id = p_keep for update;
  select * into d from profiles where id = p_drop for update;
  if k.id is null or d.id is null then raise exception 'One of the accounts could not be found.'; end if;
  if k.status <> 'active' then raise exception 'Keep an active account.'; end if;
  if exists (select 1 from team_roles where user_id = p_drop) then raise exception 'The account you close is on the team. Remove its team role first.'; end if;
  n := merge_refs('profiles', p_keep, p_drop, array[
    'team_roles', 'billing_customers', 'billing_details', 'billing_events', 'subscriptions', 'store_purchases',
    'member_settings', 'profile_details', 'profile_drafts', 'match_prefs', 'push_devices', 'push_queue',
    'advisor_gcal', 'advisor_zoom', 'advisor_profiles', 'consult_settings', 'work_email_codes', 'work_verifications',
    'email_opt_out', 'handle_redirects', 'link_trust', 'profiles']);
  update profiles set status = 'suspended', suspend_reason = 'Other', suspend_note = left('Merged into ' || coalesce(k.full_name, 'another account'), 300),
    suspended_at = now(), suspended_by = auth.uid()
  where id = p_drop;
  return n;
end $$;
revoke execute on function cms_merge_members(uuid, uuid) from public, anon;
grant execute on function cms_merge_members(uuid, uuid) to authenticated;

create or replace function cms_member_duplicates()
returns table (id uuid, full_name text, email text, status text, created_at timestamptz, last_sign_in_at timestamptz, dup_key text)
language sql stable security definer set search_path = public, auth as $$
  with p as (
    select p.id, p.full_name, p.status, p.created_at, lower(regexp_replace(btrim(coalesce(p.full_name, '')), '\s+', ' ', 'g')) k
    from profiles p where is_admin() and coalesce(p.is_sample, false) = false
  )
  select p.id, p.full_name, u.email::text, p.status, p.created_at, u.last_sign_in_at, p.k
  from p join auth.users u on u.id = p.id
  where p.k <> '' and p.status = 'active' and p.k in (select k from p where status = 'active' group by k having count(*) > 1)
  order by p.k, p.created_at;
$$;
revoke execute on function cms_member_duplicates() from public, anon;
grant execute on function cms_member_duplicates() to authenticated;

-- ---------- restore a post to an earlier version ----------
create or replace function cms_restore_post_version(p_edit uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare e post_edits; p posts;
begin
  if not is_staff() then raise exception 'Only the team can restore a post.' using errcode = '42501'; end if;
  select * into e from post_edits where id = p_edit;
  if e.id is null then raise exception 'That version could not be found.'; end if;
  select * into p from posts where id = e.post_id for update;
  if p.id is null then raise exception 'That post could not be found.'; end if;
  insert into post_edits (post_id, editor_id, old_kind, old_title, old_body, old_images, old_pdf_name, old_pdf_path)
  values (p.id, auth.uid(), p.kind, p.title, p.body, p.images, p.pdf_name, p.pdf_path);
  update posts set kind = coalesce(e.old_kind, kind), title = coalesce(e.old_title, title), body = coalesce(e.old_body, body),
    images = coalesce(e.old_images, images), pdf_name = e.old_pdf_name, pdf_path = e.old_pdf_path
  where id = p.id;
  return p.id;
end $$;
revoke execute on function cms_restore_post_version(uuid) from public, anon;
grant execute on function cms_restore_post_version(uuid) to authenticated;
