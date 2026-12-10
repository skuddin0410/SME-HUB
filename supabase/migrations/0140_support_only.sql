-- One email address for now (10 Dec 2026): support@smbcircle.com sends and receives everything.
-- The suspended-account message and the Help Centre copy point to it instead of notifications@ / billing@.

do $$
declare
  f regprocedure;
  def text;
  neu text;
begin
  foreach f in array array['public.safety_check(text, uuid, text)'::regprocedure, 'public.safety_connections()'::regprocedure] loop
    select pg_get_functiondef(f) into def;
    neu := replace(def, 'Email notifications@smbcircle.com if you think', 'Email support@smbcircle.com if you think');
    if neu <> def then execute neu; else raise notice '%: the suspended line was not found, left as it is', f; end if;
  end loop;
end $$;

update help_articles
set html = regexp_replace(html, '(notifications|billing)@smbcircle\.com', 'support@smbcircle.com', 'g')
where html ~ '(notifications|billing)@smbcircle\.com';
