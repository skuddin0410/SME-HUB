-- Stories (Nov 29): photos and videos up to 500 MB, videos up to 1 minute.
-- The Stories settings page already offers 60 seconds; it now also offers 250 MB and 500 MB.

-- the stories bucket accepts files up to 500 MB (was 100 MB)
update storage.buckets set file_size_limit = 524288000 where id = 'stories';

-- the team's saved choices: 500 MB and 60 seconds (other saved choices stay as they are)
insert into hub_settings (key, value) values ('stories', '{"maxMB": "500", "maxVid": "60"}'::jsonb)
on conflict (key) do update set value = hub_settings.value || '{"maxMB": "500", "maxVid": "60"}'::jsonb;
