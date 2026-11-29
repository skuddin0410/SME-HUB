-- Update 49, sent from the website's server: a phone notification goes out the moment it is queued.
-- When rows are added to push_queue, the database calls the website's /api/cron/push (the address and its
-- CRON_SECRET come from cron_targets, which only the database reads). The existing every-10-minutes
-- cron_targets job calls the same address too, so anything that failed is retried.
-- The call is queued by pg_net and sent after the change is saved; it never slows or blocks the save.
-- Safe to run more than once.

create or replace function push_kick() returns trigger
language plpgsql security definer set search_path = public as $$
declare t record;
begin
  for t in select url, secret from cron_targets where url like '%/api/cron/push' loop
    perform net.http_post(
      url := t.url,
      headers := jsonb_build_object('Authorization', 'Bearer ' || t.secret, 'Content-Type', 'application/json'),
      body := '{}'::jsonb,
      timeout_milliseconds := 25000);
  end loop;
  return null;
exception when others then
  -- pg_net missing or busy: the 10-minute job sends it instead
  return null;
end $$;
revoke all on function push_kick() from public, anon, authenticated;

-- once per statement, so many notifications saved together make one call
drop trigger if exists push_kick on push_queue;
create trigger push_kick after insert on push_queue for each statement execute function push_kick();
