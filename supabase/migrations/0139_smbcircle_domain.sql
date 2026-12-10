-- SMB Circle moves to smbcircle.com (10 Dec 2026).
-- 1. The suspended-account message names the inbox the team reads, notifications@smbcircle.com.
-- 2. The Help Centre articles (our own copy, seeded from supabase/seed/help_centre.sql) use the new addresses and links.
-- Members' own words (messages, profiles) are not touched.

do $$
declare
  f regprocedure;
  def text;
  neu text;
begin
  foreach f in array array['public.safety_check(text, uuid, text)'::regprocedure, 'public.safety_connections()'::regprocedure] loop
    select pg_get_functiondef(f) into def;
    neu := replace(def, 'Email support@smehub.ca if you think', 'Email notifications@smbcircle.com if you think');
    if neu <> def then execute neu; else raise notice '%: the suspended line was not found, left as it is', f; end if;
  end loop;
end $$;

update help_articles
set html = regexp_replace(regexp_replace(replace(html, 'billing@smehub.ca', 'billing@smbcircle.com'), '[a-z]+@smehub\.ca', 'notifications@smbcircle.com', 'g'), 'smehub\.ca(?!/wp-content)', 'smbcircle.com', 'g')
where html ~ 'smehub\.ca';
-- body_text is generated from html, so it follows on its own
