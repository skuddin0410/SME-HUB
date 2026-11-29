-- CMS content screens: the Hub team can add, edit and remove Help Centre content and the weekly threads.
-- (Events, grants, courses, for-sale, Pavilion and member blogs already have team rules; jobs change through
-- job_set_status. Every team change is recorded in the Audit log by 0086.)

create policy "help articles team manage" on help_articles for all to authenticated using (is_staff()) with check (is_staff());
create policy "help topics team manage" on help_topics for all to authenticated using (is_staff()) with check (is_staff());
create policy "help videos team manage" on help_videos for all to authenticated using (is_staff()) with check (is_staff());
create policy "weekly threads team edit" on weekly_threads for update to authenticated using (is_staff()) with check (is_staff());
create policy "weekly threads team remove" on weekly_threads for delete to authenticated using (is_staff());

-- an article's id and a topic's id are part of its web address
alter table help_articles drop constraint if exists help_articles_id_check;
alter table help_articles add constraint help_articles_id_check check (id ~ '^[a-z0-9][a-z0-9-]{1,80}$') not valid;
alter table help_topics drop constraint if exists help_topics_id_check;
alter table help_topics add constraint help_topics_id_check check (id ~ '^[a-z0-9][a-z0-9-]{1,40}$') not valid;
