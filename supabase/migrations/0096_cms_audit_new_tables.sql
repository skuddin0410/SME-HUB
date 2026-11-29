-- Tables added after 0086 (Updates 59 to 66: unfollows, work verifications, invitation history, business reactions,
-- vouches, help requests, spotlight nominations …) get the same Audit log triggers. The attaching lives in a function
-- so a later migration can call it again after adding tables.
create or replace function cms_audit_attach() returns void
language plpgsql security definer set search_path = public as $$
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
         'saved_courses', 'event_saves', 'grant_saves', 'job_saves', 'sale_saves', 'article_marks', 'notifications',
         'work_email_codes'])
  loop
    execute format('drop trigger if exists cms_admin_track on %I', t);
    execute format('drop trigger if exists cms_audit_mark_start on %I', t);
    execute format('drop trigger if exists cms_audit_mark_end on %I', t);
    execute format('create trigger cms_audit_mark_start before insert or update or delete on %I for each statement execute function cms_audit_mark()', t);
    execute format('create trigger cms_audit_mark_end after insert or update or delete on %I for each statement execute function cms_audit_mark()', t);
    execute format('create trigger cms_admin_track after insert or update or delete on %I for each row execute function cms_admin_track()', t);
  end loop;
end $$;
revoke execute on function cms_audit_attach() from public, anon, authenticated;

select cms_audit_attach();
