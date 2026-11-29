-- Update 60: "Learn why we included this" in every email footer opens this Help Centre article (/help/why-emails).
insert into help_articles (id, topic, title, summary, tags, popular, html, position, updated_on)
select $h$why-emails$h$, $h$messages$h$, $h$Why we email you$h$,
  $h$The kinds of email SME Hub sends, which ones always arrive, and how to turn the others off.$h$,
  $h$email unsubscribe notifications why footer$h$, false, $h$<p>SME Hub sends a few kinds of email. Each email says at the bottom which kind it is.</p>
<h3>Emails we always send</h3>
<ul><li><b>Account security</b>: sign-in codes, password resets, new sign-ins and email changes. They protect your account.</li><li><b>Account</b>: things you started, such as a booking, a registration or a job application.</li><li><b>Billing</b>: receipts, renewals, plan changes and payment problems. Keep them for your records.</li><li><b>Required notices</b>: changes to the Terms or Privacy Policy. They aren't marketing.</li></ul>
<h3>Emails you can turn off</h3>
<ul><li><b>Notifications</b>: messages you haven't read, connection requests, mentions, comments and reminders.</li><li><b>Digests</b>: the weekly summary and similar round-ups.</li><li><b>Business page emails</b>: reviews, enquiries and updates for a business page you manage.</li></ul>
<p>To choose which of these you get, open <b>Settings › Notifications</b>, or use <b>Unsubscribe</b> at the bottom of the email.</p>
<h3>Invitations</h3>
<p>If a member invited you, we send that invitation once. We won't email you again unless you join. Use <b>Don't send me invitations</b> in that email to stop future invitations.</p>
<h3>Something looks wrong?</h3>
<p>If you got an email you didn't expect, for example a sign-in you don't recognise, change your password and contact <a href="mailto:support@smehub.ca">support@smehub.ca</a>.</p>$h$, 40, current_date
where exists (select 1 from help_topics where id = 'messages') -- the Help Centre is loaded (supabase/seed/help_centre.sql)
on conflict (id) do update set title = excluded.title, summary = excluded.summary, tags = excluded.tags, html = excluded.html, updated_on = excluded.updated_on;
