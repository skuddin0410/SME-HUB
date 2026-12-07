-- SMB Circle (6 Dec, SK): the community is now called SMB Circle (brand guidelines v4, December 2026).
-- Stored texts that still said "SME Hub". Records of the past are left as they were: the audit log (cms_events),
-- newsletter consent wording (what each member actually agreed to), lead history, import jobs and members' messages.
-- Safe to run again.

-- ---------- site copy kept in tables ----------
update help_topics set title = replace(title, 'SME Hub', 'SMB Circle'), description = replace(description, 'SME Hub', 'SMB Circle')
  where title like '%SME Hub%' or description like '%SME Hub%';
update help_articles set title = replace(title, 'SME Hub', 'SMB Circle'), summary = replace(summary, 'SME Hub', 'SMB Circle'), html = replace(html, 'SME Hub', 'SMB Circle')
  where title like '%SME Hub%' or summary like '%SME Hub%' or html like '%SME Hub%';
update help_videos set caption = replace(caption, 'SME Hub', 'SMB Circle') where caption like '%SME Hub%';
update hub_events set description = replace(description, 'SME Hub', 'SMB Circle'),
  agenda = (select array_agg(replace(a, 'SME Hub', 'SMB Circle') order by o) from unnest(agenda) with ordinality u(a, o))
  where description like '%SME Hub%' or array_to_string(agenda, '|') like '%SME Hub%';
update weekly_threads set sub = replace(sub, 'SME Hub', 'SMB Circle') where sub like '%SME Hub%';
-- the draft workflow templates (the team's own workflows are left alone)
update workflows set steps = replace(steps::text, 'SME Hub', 'SMB Circle')::jsonb
  where template_key is not null and steps::text like '%SME Hub%';
update mod_settings set email_subject = replace(email_subject, '[SME Hub]', '[SMB Circle]') where email_subject like '%[SME Hub]%';
alter table mod_settings alter column email_subject set default '[SMB Circle] {{user.name}} was suspended automatically';
update profiles set full_name = 'SMB Circle Admin' where full_name = 'SME Hub Admin';

-- ---------- safety: protect the new name as well as the old one ----------
update safety_config set names = array_append(names, 'SMB Circle') where not ('SMB Circle' = any (names));
alter table safety_config alter column names set default array['SMB Circle','SME Hub','CanadianSME','Support','Admin','Moderator','Official','Verification'];

-- ---------- database functions: the new name in messages, and the new web addresses trusted like smehub.ca ----------
-- Each function is re-created from its own current definition with only these words changed.
do $$
declare
  f record;
  src text;
  out text;
begin
  for f in
    select p.oid, pg_get_functiondef(p.oid) as def
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prokind = 'f'
      and (p.prosrc like '%SME Hub%' or p.prosrc like '%smehub%')
  loop
    src := f.def;
    out := src;
    -- look-alike web addresses: smbcircle is ours, and copies of it are flagged like copies of smehub
    out := replace(out, $r$'(^|\.)(smehub|canadiansme)\.ca$'$r$, $r$'(^|\.)(smehub\.ca|smbcircle\.ca|smbcircle\.com|canadiansme\.ca)$'$r$);
    out := replace(out, $r$if f ~ '(smehub|sme-hub)' then return 'Look-alike of SME Hub'; end if;$r$,
      $r$if f ~ '(smbcircle|smb-circle)' then return 'Look-alike of SMB Circle'; end if;
  if f ~ '(smehub|sme-hub)' then return 'Look-alike of SMB Circle'; end if;$r$);
    -- the team's own verified addresses
    out := replace(out, $r$('canadiansme.ca', 'smehub.ca')$r$, $r$('canadiansme.ca', 'smehub.ca', 'smbcircle.ca', 'smbcircle.com')$r$);
    out := replace(out, 'Please post on smehub.ca or in the SME Hub app', 'Please post on the SMB Circle website or app');
    out := replace(out, 'SME Hub', 'SMB Circle');
    if out <> src then
      execute out;
    end if;
  end loop;
end $$;
