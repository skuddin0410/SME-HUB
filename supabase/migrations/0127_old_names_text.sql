-- Dec 9 (SK): the old-names report. Stored help text, notes and database messages that still said "the Hub", "Hub team",
-- "Ask the Hub AI" or "SME Advisor". Web addresses, email inboxes (smehub.ca), the Terms and other legal wording,
-- and the #smehub / #askthehub hashtags are NOT touched here: they wait for the final domain and sign-off.
-- Records of the past (the audit log) are left as they were.

create or replace function pg_temp.newname(t text) returns text language sql immutable as $f$
  select
    regexp_replace(
    regexp_replace(
    regexp_replace(
    regexp_replace(
    regexp_replace(
    regexp_replace(
    regexp_replace(
    regexp_replace(t,
      'Ask the Hub AI', 'Ask Maple', 'g'),
      '([Tt])he Hub (moderation|team)', '\1he SMB Circle \2', 'g'),
      'Hub team', 'SMB Circle team', 'g'),
      'SME Advisor', 'SMB Circle Advisor', 'g'),
      'All Hub members', 'All SMB Circle members', 'g'),
      '(you and) the Hub (agree)', '\1 SMB Circle \2', 'g'),
      'the Hub (has checked)', 'SMB Circle \1', 'g'),
      '(on|in|from|by|to|of|through|across) the Hub([ ,.;:?)<])', '\1 SMB Circle\2', 'g')
$f$;

update help_articles set
  title = pg_temp.newname(title), summary = pg_temp.newname(summary),
  html = pg_temp.newname(html)
where title ~ 'Hub|SME Adv' or summary ~ 'Hub|SME Adv' or html ~ 'Hub|SME Adv';
update help_topics set description = pg_temp.newname(description) where description ~ 'Hub|SME Adv';
update help_videos set title = pg_temp.newname(title), caption = pg_temp.newname(caption) where coalesce(title, '') ~ 'Hub|SME Adv' or coalesce(caption, '') ~ 'Hub|SME Adv';
update weekly_threads set sub = pg_temp.newname(sub) where sub ~ 'SME Adv|Hub';
update lead_events set body = replace(body, 'on SME Hub', 'on SMB Circle') where body like '%on SME Hub%';

-- help page addresses without the old name (the old addresses redirect: see next.config.ts)
do $$
declare r record;
begin
  for r in select * from (values ('what-is-smb-hub', 'what-is-smb-circle'), ('ask-hub-ai', 'ask-maple')) v(old_id, new_id) loop
    if exists (select 1 from help_articles where id = r.old_id) and not exists (select 1 from help_articles where id = r.new_id) then
      insert into help_articles (id, topic, title, summary, tags, popular, html, position, updated_on) select r.new_id, topic, title, summary, tags, popular, html, position, updated_on from help_articles where id = r.old_id;
      update help_videos set article_id = r.new_id where article_id = r.old_id;
      update help_feedback set article_id = r.new_id where article_id = r.old_id;
      delete from help_articles where id = r.old_id;
    end if;
  end loop;
  update help_articles set
    html = replace(replace(replace(replace(html, '#/a/what-is-smb-hub', '#/a/what-is-smb-circle'), '/help/what-is-smb-hub', '/help/what-is-smb-circle'), '#/a/ask-hub-ai', '#/a/ask-maple'), '/help/ask-hub-ai', '/help/ask-maple')
  where html ~ '(what-is-smb-hub|ask-hub-ai)';
end $$;

-- database messages (notifications, safety texts): each function is re-created from its own current definition, only these words changed
do $$
declare f record; out text;
begin
  for f in
    select p.oid, pg_get_functiondef(p.oid) as def
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prokind = 'f'
      and (p.prosrc like '%SME Advisor%' or p.prosrc like '%the Hub%' or p.prosrc like '%Hub team%' or p.prosrc like '%Hub AI%')
  loop
    out := pg_temp.newname(f.def);
    if out <> f.def then execute out; end if;
  end loop;
end $$;
