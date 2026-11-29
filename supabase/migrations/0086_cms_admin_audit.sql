-- CMS audit log: every change a Hub team member makes to someone else's data or to the Hub's settings is recorded,
-- whichever screen it came from (the CMS, the team pages on the hub such as Feed settings or Moderation, or a
-- team-only function). The CMS's own named entries (cms_log, e.g. "member.suspend") stay; the automatic entry for the
-- same change is folded into it on the Audit log page (cms_audit view), so nothing shows twice.
--
-- Rules:
--  * only signed-in team members (is_staff()); members, cron jobs and the server's own key are not admin actions
--  * the team member's own things (their posts, likes, profile, follows …) are their activity, not an admin action:
--    a row whose owner column is the team member is skipped
--  * rows removed or changed as a side effect (cascades, other triggers) are skipped: the change that caused them is
--    logged. A statement-level trigger notes which table the team member's own statement is on (cms.top); rows of any
--    other table changed during that statement are side effects
--  * private and noisy tables (messages, sign-in security, page views, queues, billing) are not attached
--  * long text is shortened and anything that looks like a secret is never copied

create or replace function cms_admin_track() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  rec jsonb;
  old_rec jsonb;
  key text;
  changed jsonb := '{}';
  owner_keys text[] := array['user_id','member_id','author_id','owner_id','host_id','sender_id','requester_id','reporter_id',
    'blocker_id','follower_id','seller_id','buyer_id','applicant_id','referrer_id','searcher_id','viewer_id','actor_id',
    'editor_id','invited_by','posted_by','advisor_id'];
  k text;
begin
  if uid is null or pg_trigger_depth() > 1 or coalesce(current_setting('cms.top', true), '') <> tg_table_name or not is_staff() then
    return null;
  end if;
  rec := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;

  -- the team member's own things
  if tg_table_name = 'profiles' and rec ->> 'id' = uid::text then return null; end if;
  foreach k in array owner_keys loop
    if rec ->> k = uid::text then return null; end if;
  end loop;

  -- never copy secrets or search vectors; keep text short
  select coalesce(jsonb_object_agg(e.key,
           case when jsonb_typeof(e.value) = 'string' and length(e.value #>> '{}') > 280 then to_jsonb(left(e.value #>> '{}', 280) || '…')
                else e.value end), '{}')
    into rec
    from jsonb_each(rec) e
   where e.key <> 'fts' and e.key !~* '(password|secret|token|hash|api_key|private_key|otp|code_verifier)';

  key := coalesce(rec ->> 'id', rec ->> 'key',
    case tg_table_name
      when 'group_members' then (rec ->> 'group_id') || ':' || (rec ->> 'user_id')
      when 'group_invites' then (rec ->> 'group_id') || ':' || (rec ->> 'user_id')
      when 'company_reviews' then (rec ->> 'company_id') || ':' || (rec ->> 'author_id')
      when 'connections' then (rec ->> 'requester_id') || ':' || (rec ->> 'addressee_id')
      when 'team_roles' then rec ->> 'user_id'
      when 'member_settings' then rec ->> 'member_id'
      else coalesce(rec ->> 'member_id', rec ->> 'user_id', rec ->> 'slug')
    end);

  if tg_op = 'UPDATE' then
    old_rec := to_jsonb(old) - 'fts';
    select coalesce(jsonb_object_agg(n.key, jsonb_build_object('from', o.value, 'to', n.value)), '{}')
      into changed
      from jsonb_each(to_jsonb(new) - 'fts') n
      join jsonb_each(old_rec) o on o.key = n.key
     where n.value is distinct from o.value
       and n.key !~* '(password|secret|token|hash|api_key|private_key|otp|code_verifier|updated_at|updated_by)';
    if changed = '{}' then return null; end if;
    -- long text: just say it was edited
    select coalesce(jsonb_object_agg(c.key,
             case when length(coalesce(c.value -> 'from' #>> '{}', '')) > 280 or length(coalesce(c.value -> 'to' #>> '{}', '')) > 280
                  then '"edited"'::jsonb else c.value end), '{}')
      into changed from jsonb_each(changed) c;
    rec := jsonb_build_object('auto', true, 'changed', changed, 'row', rec);
  else
    rec := jsonb_build_object('auto', true, 'row', rec);
  end if;

  insert into cms_events (source, actor_id, action, entity, entity_id, data)
  values ('cms', uid, lower(tg_op), tg_table_name, left(key, 120), rec);
  return null;
end $$;
revoke execute on function cms_admin_track() from public, anon, authenticated;

-- Which table the outermost statement is on. Cascades and trigger-made changes run as nested statements (deeper), so
-- they never change it; it is cleared when the outermost statement ends.
create or replace function cms_audit_mark() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if pg_trigger_depth() = 1 then
    perform set_config('cms.top', case when tg_when = 'BEFORE' then tg_table_name else '' end, true);
  end if;
  return null;
end $$;
revoke execute on function cms_audit_mark() from public, anon, authenticated;

-- attach to every table except the private, personal-only and noisy ones
do $$
declare t text;
begin
  for t in
    select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind = 'r'
       and c.relname <> all (array[
         'cms_events', 'messages', 'maple_messages', 'maple_usage', 'ai_asks', 'hub_ai_use', 'grant_ai_use',
         'rate_hits', 'login_attempts', 'signin_challenges', 'trusted_devices', 'user_security', 'push_devices', 'push_queue',
         'keep_warm', 'link_cache', 'mail_sent', 'cron_targets', 'founding_counter', 'welcome_emails', 'signup_log',
         'profile_views', 'business_page_views', 'sale_views', 'story_seen', 'directory_searches', 'business_card_stats',
         'deadline_sent', 'event_reminders_sent', 'course_mail_log', 'post_edits', 'mod_log',
         'billing_customers', 'billing_details', 'billing_events', 'store_purchases', 'subscriptions',
         'lesson_progress', 'quiz_attempts', 'poll_votes', 'reactions', 'story_likes', 'thread_votes', 'saved_posts',
         'saved_courses', 'event_saves', 'grant_saves', 'job_saves', 'sale_saves', 'article_marks', 'notifications'])
  loop
    execute format('drop trigger if exists cms_admin_track on %I', t);
    execute format('drop trigger if exists cms_audit_mark_start on %I', t);
    execute format('drop trigger if exists cms_audit_mark_end on %I', t);
    execute format('create trigger cms_audit_mark_start before insert or update or delete on %I for each statement execute function cms_audit_mark()', t);
    execute format('create trigger cms_audit_mark_end after insert or update or delete on %I for each statement execute function cms_audit_mark()', t);
    execute format('create trigger cms_admin_track after insert or update or delete on %I for each row execute function cms_admin_track()', t);
  end loop;
end $$;

-- Audit log page: team actions, with an automatic entry hidden when a named CMS entry already describes the same change
create or replace view cms_audit with (security_invoker = true) as
select e.*
  from cms_events e
 where e.source = 'cms'
   and not (
     coalesce(e.data ->> 'auto', '') = 'true'
     and exists (
       select 1 from cms_events x
        where x.source = 'cms' and x.actor_id = e.actor_id and x.entity = e.entity and x.entity_id = e.entity_id
          and coalesce(x.data ->> 'auto', '') <> 'true'
          and x.at between e.at - interval '30 seconds' and e.at + interval '30 seconds'));

create index if not exists cms_events_audit on cms_events (source, actor_id, entity, entity_id, at);
grant select on cms_audit to authenticated;

-- the kinds of record that appear in the Audit log, for its "What" filter
create or replace function cms_audit_entities() returns table (entity text)
language sql stable security invoker set search_path = public as $$
  select distinct e.entity from cms_events e where e.source = 'cms' order by 1;
$$;
revoke execute on function cms_audit_entities() from public, anon;
grant execute on function cms_audit_entities() to authenticated;
