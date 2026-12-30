-- The Canada-Ontario Job Grant ended on March 31, 2026. Ontario replaced it with the Ontario Job Grant (guidelines from May 1, 2026).
-- The id stays "cojg" so members' saved programs and links keep working. "checked" stays empty until the team has checked it.
update grant_programs set
  name = 'Ontario Job Grant',
  amount = 'Up to $10,000 per person trained; up to $15,000 for some new hires',
  deadline = 'Open all year',
  checked = '',
  who = array['Ontario employer', 'Funding is approved before the training starts'],
  how = array['Choose the training and who will take it', 'Apply and wait for approval', 'Start the training after you are approved'],
  url = 'https://www.ontario.ca/page/ontario-job-grant'
where id = 'cojg' and name = 'Canada-Ontario Job Grant';
