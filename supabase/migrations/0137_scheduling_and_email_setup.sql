-- CMS Phase 6e (Dec 10, SK): scheduling and automated emails.
--   * post_rules: a scheduled post is dated when it goes out (it kept the time it was written, so it landed far down
--     the feed)
--   * the website's workflow email sender joins the every-10-minutes jobs (it was never called, so workflow emails
--     were queued but never sent); cms_fix_email_job() adds it again after a domain move
--   * cms_email_setup(): every step of "Turn on automated emails" in one call, for the checklist

create or replace function post_rules() returns trigger
language plpgsql set search_path = public as $$
declare staff boolean := auth.uid() is not null and is_staff();
begin
  if tg_op = 'INSERT' then
    if auth.uid() is not null and not staff then new.created_at := now(); end if;
    new.edited_at := null; new.profile_pinned := false; new.comments_closed := coalesce(new.comments_closed, false);
    if new.scheduled_at is not null then
      if new.scheduled_at < app_now() + interval '1 minute' or new.scheduled_at > app_now() + interval '90 days' then
        raise exception 'schedule a post between 1 minute and 90 days from now';
      end if;
      new.status := 'scheduled';
    else
      new.status := 'published';
    end if;
    if new.quoted_post_id is not null and not exists (select 1 from posts where id = new.quoted_post_id and status = 'published') then
      raise exception 'that post is not available to quote';
    end if;
    return new;
  end if;

  -- updates: some things never change (the group only through cms_move_posts)
  new.author_id := old.author_id; new.created_at := old.created_at; new.quoted_post_id := old.quoted_post_id;
  if not (staff and current_setting('app.move_group', true) = '1') then new.group_id := old.group_id; end if;
  -- a scheduled post that goes out is dated when it goes out (the publishing job and the team's Publish now)
  if old.status = 'scheduled' and new.status = 'published' then new.created_at := app_now(); end if;
  if auth.uid() is null or staff then return new; end if;

  if old.status = 'scheduled' then
    if new.scheduled_at is null then
      new.status := 'published'; new.created_at := app_now();
    else
      if new.scheduled_at < app_now() + interval '1 minute' or new.scheduled_at > app_now() + interval '90 days' then
        raise exception 'schedule a post between 1 minute and 90 days from now';
      end if;
      new.status := 'scheduled';
    end if;
    new.profile_pinned := false;
  else
    new.status := 'published'; new.scheduled_at := old.scheduled_at;
    if (new.body, new.title, new.cover_url, new.image_url, new.kind) is distinct from (old.body, old.title, old.cover_url, old.image_url, old.kind) then
      if app_now() - old.created_at > edit_window() then raise exception 'the edit window has closed'; end if;
      new.edited_at := app_now();
    end if;
  end if;
  return new;
end $$;

-- ---------- the workflow email sender runs with the other jobs ----------
create or replace function cms_fix_email_job() returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not is_admin() then raise exception 'Only an admin can change the scheduled jobs.' using errcode = '42501'; end if;
  insert into cron_targets (url, secret)
  select regexp_replace(url, '/api/cron/[a-z-]+$', '/api/cron/workflows'), secret from cron_targets
  where url ~ '/api/cron/events$'
  on conflict (url) do nothing;
  return exists (select 1 from cron_targets where url ~ '/api/cron/workflows$');
end $$;
revoke execute on function cms_fix_email_job() from public, anon;
grant execute on function cms_fix_email_job() to authenticated;
select cms_fix_email_job();

create or replace function cms_email_setup() returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not is_staff() then null else jsonb_build_object(
    'job', exists (select 1 from cron_targets where url ~ '/api/cron/workflows$'),
    'jobs_known', exists (select 1 from cron_targets),
    'sender', (select sender_id from wf_settings where id = 1),
    'email_on', coalesce((select email_on from wf_settings where id = 1), false),
    'flows', (select coalesce(jsonb_agg(jsonb_build_object('id', w.id, 'name', w.name) order by w.name), '[]') from workflows w
              where w.status = 'active' and exists (select 1 from jsonb_array_elements(w.steps) s where s->>'k' = 'email')),
    'waiting', (select count(*) from wf_outbox where sent_at is null and error is null),
    'failed', (select count(*) from wf_outbox where error is not null),
    'last_sent', (select max(sent_at) from wf_outbox)
  ) end;
$$;
revoke execute on function cms_email_setup() from public, anon;
grant execute on function cms_email_setup() to authenticated;
