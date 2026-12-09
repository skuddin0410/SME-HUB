-- Dec 9 (SK): CMS Phase 3, the help article editor.
-- 1. Articles are Draft or Published; members and visitors only see published ones.
-- 2. An article's web address can be changed in the CMS; the old address keeps working (help_redirects),
--    and links to it inside other articles are updated.

-- ---------- 1. draft and published ----------
alter table help_articles add column if not exists status text not null default 'published';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'help_articles_status_check') then
    alter table help_articles add constraint help_articles_status_check check (status in ('draft', 'published'));
  end if;
end $$;

drop policy if exists "help_articles_read" on help_articles;
create policy "help_articles_read" on help_articles for select using (status = 'published' or is_staff());

-- ---------- 2. old web addresses ----------
create table if not exists help_redirects (
  old_id text primary key,
  new_id text not null references help_articles(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists help_redirects_new_id_idx on help_redirects (new_id);
alter table help_redirects enable row level security;
drop policy if exists "help redirects read" on help_redirects;
create policy "help redirects read" on help_redirects for select using (true);
drop policy if exists "help redirects team" on help_redirects;
create policy "help redirects team" on help_redirects for all to authenticated using (is_staff()) with check (is_staff());

-- the two addresses renamed in 0127 redirect here too (next.config.ts has them as well)
insert into help_redirects (old_id, new_id)
select v.o, v.n from (values ('what-is-smb-hub', 'what-is-smb-circle'), ('ask-hub-ai', 'ask-maple')) v(o, n)
where exists (select 1 from help_articles where id = v.n)
on conflict (old_id) do nothing;

/** Change an article's address: copy to the new id, move its videos, votes and redirects, fix links, drop the old row. */
create or replace function public.cms_rename_help_article(p_old text, p_new text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform cms_require_staff();
  p_new := lower(trim(p_new));
  if p_new !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or length(p_new) > 80 then
    raise exception 'Use lowercase letters, numbers and dashes only, e.g. about-smb-circle.';
  end if;
  if p_new = p_old then return; end if;
  if not exists (select 1 from help_articles where id = p_old) then raise exception 'This article could not be found.'; end if;
  if exists (select 1 from help_articles where id = p_new) or exists (select 1 from help_topics where id = p_new) then
    raise exception 'Another help page already uses that address.';
  end if;

  insert into help_articles (id, topic, title, summary, tags, popular, html, position, updated_on, status)
  select p_new, topic, title, summary, tags, popular, html, position, updated_on, status from help_articles where id = p_old;
  update help_videos set article_id = p_new where article_id = p_old;
  update help_feedback set article_id = p_new where article_id = p_old;
  delete from help_redirects where old_id = p_new;                -- moving back to an old address
  update help_redirects set new_id = p_new where new_id = p_old;  -- older addresses follow along
  insert into help_redirects (old_id, new_id) values (p_old, p_new) on conflict (old_id) do update set new_id = excluded.new_id;
  update help_articles set html = replace(replace(html, '#/a/' || p_old || '"', '#/a/' || p_new || '"'), '/help/' || p_old || '"', '/help/' || p_new || '"')
   where id <> p_old and (strpos(html, '#/a/' || p_old || '"') > 0 or strpos(html, '/help/' || p_old || '"') > 0);
  delete from help_articles where id = p_old;
end $$;
revoke all on function public.cms_rename_help_article(text, text) from public, anon;
grant execute on function public.cms_rename_help_article(text, text) to authenticated;
