-- Dec 9 (SK): CMS Phase 4a.
-- 1. Undo after delete: deleting a post, comment, business page or review in the CMS moves it to cms_trash first.
--    It disappears at once (for members and the team), "Undo" puts it back, and it is removed for good after 30 days.
-- 2. A single comment can be hidden instead of deleted (the author still sees it, as with hidden posts).

alter table posts add column if not exists deleted_at timestamptz;
alter table comments add column if not exists hidden_at timestamptz, add column if not exists deleted_at timestamptz;

create table if not exists cms_trash (
  id uuid primary key default gen_random_uuid(),
  batch uuid not null,
  entity text not null check (entity in ('post', 'comment', 'company', 'review')),
  entity_id text not null,
  label text not null default '',
  prev jsonb not null default '{}',
  deleted_by uuid references profiles(id) on delete set null,
  deleted_at timestamptz not null default now(),
  restored_at timestamptz
);
create index if not exists cms_trash_batch_idx on cms_trash (batch);
create index if not exists cms_trash_deleted_at_idx on cms_trash (deleted_at) where restored_at is null;
create index if not exists cms_trash_deleted_by_idx on cms_trash (deleted_by) where deleted_by is not null;
alter table cms_trash enable row level security;
drop policy if exists "cms trash team reads" on cms_trash;
create policy "cms trash team reads" on cms_trash for select to authenticated using (is_staff());

-- deleted posts and comments are gone for everyone, the team included, until restored
drop policy if exists "not deleted" on posts;
create policy "not deleted" on posts as restrictive for select using (deleted_at is null);
drop policy if exists "not deleted or hidden" on comments;
create policy "not deleted or hidden" on comments as restrictive for select
  using (deleted_at is null and (hidden_at is null or author_id = (select auth.uid()) or is_staff()));

/** Move items to the trash. Returns the batch id that "Undo" restores. Review ids are "company_id:author_id". */
create or replace function public.cms_trash_items(p_entity text, p_ids text[]) returns uuid
language plpgsql security definer set search_path = public as $$
declare b uuid := gen_random_uuid(); x text; n int := 0;
begin
  perform cms_require_staff();
  if p_entity not in ('post', 'comment', 'company', 'review') then raise exception 'Nothing to delete.'; end if;
  foreach x in array p_ids loop
    if p_entity = 'post' then
      insert into cms_trash (batch, entity, entity_id, label, prev, deleted_by)
        select b, 'post', id::text, left(coalesce(nullif(body, ''), 'Post'), 80), jsonb_build_object('hidden_at', hidden_at), auth.uid()
          from posts where id = x::uuid and deleted_at is null;
      if found then update posts set deleted_at = now(), hidden_at = coalesce(hidden_at, now()) where id = x::uuid; n := n + 1; end if;
    elsif p_entity = 'comment' then
      insert into cms_trash (batch, entity, entity_id, label, deleted_by)
        select b, 'comment', id::text, left(body, 80), auth.uid() from comments where id = x::uuid and deleted_at is null;
      if found then update comments set deleted_at = now() where id = x::uuid; n := n + 1; end if;
    elsif p_entity = 'company' then
      insert into cms_trash (batch, entity, entity_id, label, prev, deleted_by)
        select b, 'company', id::text, name, jsonb_build_object('status', status), auth.uid() from companies where id = x::uuid and status <> 'deleted';
      if found then update companies set status = 'deleted' where id = x::uuid; n := n + 1; end if;
    else
      insert into cms_trash (batch, entity, entity_id, label, prev, deleted_by)
        select b, 'review', x, left(coalesce(body, ''), 80), jsonb_build_object('status', status), auth.uid()
          from company_reviews where company_id = split_part(x, ':', 1)::uuid and author_id = split_part(x, ':', 2)::uuid and status <> 'hidden';
      if found then
        update company_reviews set status = 'hidden' where company_id = split_part(x, ':', 1)::uuid and author_id = split_part(x, ':', 2)::uuid;
        n := n + 1;
      end if;
    end if;
  end loop;
  if n = 0 then raise exception 'Nothing changed. It may already be deleted.'; end if;
  return b;
end $$;

/** Undo: put back everything deleted in one batch, as it was. Returns how many came back. */
create or replace function public.cms_restore_batch(p_batch uuid) returns integer
language plpgsql security definer set search_path = public as $$
declare t record; n int := 0;
begin
  perform cms_require_staff();
  for t in select * from cms_trash where batch = p_batch and restored_at is null loop
    if t.entity = 'post' then
      update posts set deleted_at = null, hidden_at = (t.prev ->> 'hidden_at')::timestamptz where id = t.entity_id::uuid;
    elsif t.entity = 'comment' then
      update comments set deleted_at = null where id = t.entity_id::uuid;
    elsif t.entity = 'company' then
      update companies set status = coalesce(t.prev ->> 'status', 'draft') where id = t.entity_id::uuid and status = 'deleted';
    else
      update company_reviews set status = coalesce(t.prev ->> 'status', 'published')
       where company_id = split_part(t.entity_id, ':', 1)::uuid and author_id = split_part(t.entity_id, ':', 2)::uuid;
    end if;
    update cms_trash set restored_at = now() where id = t.id;
    n := n + 1;
  end loop;
  return n;
end $$;

/** Hide or show one comment, or many. */
create or replace function public.cms_hide_comments(p_ids uuid[], p_hide boolean) returns integer
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  perform cms_require_staff();
  update comments set hidden_at = case when p_hide then coalesce(hidden_at, now()) end where id = any (p_ids) and deleted_at is null;
  get diagnostics n = row_count;
  return n;
end $$;

/** After 30 days the trash is emptied: posts and comments are removed for good; business pages and reviews stay hidden. */
create or replace function public.cms_purge_trash() returns integer
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  delete from posts where deleted_at < now() - interval '30 days';
  delete from comments where deleted_at < now() - interval '30 days';
  delete from cms_trash where restored_at is null and deleted_at < now() - interval '30 days';
  get diagnostics n = row_count;
  delete from cms_trash where restored_at < now() - interval '30 days';
  return n;
end $$;

revoke all on function public.cms_trash_items(text, text[]), public.cms_restore_batch(uuid), public.cms_hide_comments(uuid[], boolean), public.cms_purge_trash() from public, anon;
-- the daily job runs the purge as the database owner; nobody signed in can
revoke all on function public.cms_purge_trash() from authenticated, service_role;
grant execute on function public.cms_trash_items(text, text[]), public.cms_restore_batch(uuid), public.cms_hide_comments(uuid[], boolean) to authenticated;

-- empty the trash once a day (only where pg_cron is installed: the live database, not the test one)
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'cms-purge-trash';
    perform cron.schedule('cms-purge-trash', '17 7 * * *', 'select public.cms_purge_trash()');
  end if;
end $$;
