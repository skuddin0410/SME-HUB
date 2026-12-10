# SMB Circle emails and sign-in pages

- 128 ready-to-send HTML emails, with plain-text versions and a catalogue.
- 6 sign-in and password pages: sign up, confirm email, log in, forgot password, choose a new password, change password (logged in). They also include an expired-link state.
- A preview gallery that shows all of them.

## What's in this folder

| Path | What it is |
|---|---|
| `index.html` | Preview gallery. Open it to see every page and email on desktop, phone and in plain text (emails only), with subject, preview text, sender and variables. Buttons in the reset, verify and security emails open the matching page, so you can click through the whole password flow |
| `pages/` | The sign-in and password pages (`signup`, `verify`, `login`, `forgot`, `reset`, `change-password`), with `auth.css`, `auth.js`, `fonts.css`, `logo.png` and `logo@3x.png` (the SMB Circle logo). The dark “Preview” bar at the top of each page is for the preview only. Remove it |
| `templates/<id>.html` | **Production HTML** with Handlebars variables, for example `{{first_name}}` |
| `text/<id>.txt` | Plain-text version of each email. Send it as the `text/plain` part of a multipart email |
| `p/<id>.html`, `t/<id>.txt` | The same emails filled in with sample data (used by the gallery) |
| `emails.json` | Catalogue: id, category, name, **when to send**, sender, subject, preview text, type, variables, lists and list fields |
| `assets/` | `logo.png` (the SMB Circle logo from the brand kit, 264 × 65, shown at 132 × 32, 124 × 30 on phones and 120 × 29 in the footer), `logo@3x.png`, `smb-circle-logo-original.png` (the full-size logo as supplied) and the sample member photos used in previews |
| `build.py`, `lib.py`, `templates.py` | Source. Edit wording in `templates.py`, then run `python3 build.py` to rebuild everything |

## Sign-in and password pages: rules to keep

The pages show the design and behaviour. The checks in `auth.js` are for the preview only, so repeat every check on the server.

- **Sign up**
  - Fields: first name, last name, business name, work email, password and province.
  - Members must agree to the terms before they can join.
  - The newsletter box starts **unticked**. CASL needs express consent, so record the date, time and wording when someone ticks it.
  - Google and LinkedIn sign-up then ask only for business name and province.
  - After sign-up, send the `verify-email` email and show `verify`.
- **Confirm email**
  - 6-digit code that works for 60 minutes. Pasting the whole code fills all six boxes.
  - "Send a new code" waits 30 seconds between sends.
  - When the email is confirmed, send `welcome` and start the profile set-up.
- **Log in**
  - After 5 wrong passwords, pause log-ins for 15 minutes and send `account-locked`.
  - When someone logs in from a new device, ask for an emailed 6-digit code (`signin-code`). A ticked "trust this device" skips the code for 30 days. Also send `new-signin`.
  - "Keep me logged in" lasts 30 days.
- **Forgot password**
  - Always show the same "Check your email" message, so the page never reveals whether an account exists.
  - Send `password-reset` if the account exists, or `reset-no-account` if it doesn't.
  - Allow at most 5 requests per hour for each email address and each IP address.
- **Choose a new password**
  - Reset links work for 60 minutes and only once. After that, show the expired state (`reset.html?expired=1`).
  - Password rules: 8 or more characters, at least one number, upper and lower case or a symbol, not a common password, and not containing the email name. On the server, also check the password against a breached-password list (for example, Have I Been Pwned's k-anonymity API).
  - The "log out on all other devices" box is ticked by default.
  - Send `password-changed` when the password is saved.
- **Change password (logged in)**
  - The member must enter their current password first.
  - The page also shows active sessions (each with a Log out button), Google and LinkedIn links, and the email-code setting.
- Store passwords with a slow hash: Argon2id, or bcrypt with a cost of 12 or more.

## How to send

1. **Host the assets** on a public HTTPS URL, for example `https://smbcircle.com/email-assets/`, and pass it as `assets_url`. Use no trailing slash; the templates add `/logo.png`.
2. **Render with Handlebars** (works as-is in Postmark, SendGrid dynamic templates, Mailgun or `handlebars` in Node):
   - Plain variables use double braces: `{{first_name}}`.
   - Lists use `{{#each people}}…{{/each}}`. Each item needs the fields in the catalogue's `list_fields`, for example `name`, `role`, `why`, `photo_url` and `url`.
   - The review email's star row uses triple braces: `{{{stars_html}}}`. Send a string such as `★★★★★` or `★★★★<span style="color:#D4D4D8">★</span>`.
   - `welcome_faces` is a list of `{photo_url}` objects for 6 member photos.
3. **Variables every email uses:**
   - `hub_url`, `help_url`, `privacy_url`, `assets_url`, `first_name`
   - Notification and digest emails also use `preferences_url`, `unsubscribe_url` and `reason`.
4. **Send multipart**: the HTML from `templates/` plus the text from `text/`.
5. **Subject and preview text** are in `emails.json` and also contain variables.
6. **Avatars:** send square member photos at least 104 × 104 pixels (shown at 40 to 52 pixels).

## Senders to set up

Use these addresses. Set up SPF, DKIM and DMARC for smbcircle.com first.

| Sender | Used for |
|---|---|
| `SMB Circle <support@smbcircle.com>` | Welcome, community, network, digests, events. Reply-to: notifications@smbcircle.com |
| `SMB Circle Security <support@smbcircle.com>` | Password reset, password changed, new sign-in, email changed |
| `SMB Circle Billing <billing@smbcircle.com>` | Receipts, failed payments, renewals, cancellations |
| `SMB Circle Business <support@smbcircle.com>` | Business page reviews, approvals, quote requests, reviews |
| `SMB Circle Community Team <support@smbcircle.com>` | Group approvals, blog approvals, report outcomes, content removal, internal Hub team alerts |

## Rules

- **Types** (in `emails.json`):
  - **Security**, **Account** and **Billing** emails are always sent. They have no unsubscribe link.
  - **Notification**, **Digest** and **Business** emails must honour the member's email preferences. Their footer links to `preferences_url` and a one-click `unsubscribe_url`.
- **Canada's anti-spam law (CASL):** every email shows the sender's mailing address in the footer.
  - Digests and re-engagement emails count as commercial, so the unsubscribe link must work and requests must be honoured within 10 business days.
  - Add `List-Unsubscribe` and `List-Unsubscribe-Post: List-Unsubscribe=One-Click` headers to Notification, Digest and Business emails.
- **Frequency limits** (from the "trigger" column):
  - **New message:** send only if the message is still unread after 15 minutes.
  - **Post activity:** group activity into one email per hour at most.
  - **We miss you:** send after 30 days of no visits, at most once every 60 days.
  - **Digests:** send at 8 am in the member's own time zone.
- **Times:** show times in the member's time zone and include the zone name, for example "ET".
- **Prices:**
  - Show prices in Canadian dollars.
  - Show the tax line for the member's province (HST, GST or GST + PST/QST).
  - Put CanadianSME's GST/HST registration number on receipts. The preview shows "[Your GST/HST number]" as a placeholder.
- **Security emails** use the `device`, `location` and `ip` variables. Mask the last two parts of the IP address.

## Email client support

- Built with tables and inline styles, 600 px wide, with a phone layout below 620 px. Tested by rendering in Chrome at 680 px and 375 px.
- Outlook for Windows gets "bulletproof" VML buttons.
- Inter and Plus Jakarta Sans load where supported (Apple Mail, iOS). Other clients use Segoe UI, Helvetica or Arial.
- Light colour scheme declared. Gmail's dark mode may still invert colours; the design stays readable when that happens.
- Largest email is about 14 KB, well under Gmail's 102 KB clipping limit.
- Before launch, check the key emails (welcome, password reset, receipt, weekly digest) in Litmus or Email on Acid, especially Outlook 2016 to 2021 and Gmail on Android.

## To do before launch

- [ ] Put CanadianSME’s GST/HST number in the billing settings (`gst_no`). It prints on every receipt automatically. It’s on any CRA notice or past invoice.
- [ ] Set up the sender addresses with SPF, DKIM and DMARC.
- [ ] Connect every `*_url` variable to real links. Use signed, expiring links for reset, verify, export and one-click unsubscribe.
- [ ] Remove the dark Preview bar and the preview tips from the pages.

## Added Nov 22, 2026: 24 more emails

Activity (mentions, replies, followers, popular post, poll results), milestones (badges, connection milestones, anniversary), a day-3 and day-7 welcome series, group digests and organiser alerts, cancelled events and recordings, monthly business summaries, card-expiring and offer-ending reminders, two internal Hub team alerts, and two legal notices.

Rules for the new ones:
- Activity emails (mention, reply, follower) are grouped: at most one email an hour per type, followers once a day.
- Welcome day 3 and day 7 are skipped if the member has already done the steps they suggest, and stop if the member turns off tips.
- Hub team emails go only to staff accounts with the admin role, never to members.
- "Terms or privacy policy updated" must go out at least 30 days before the change takes effect.
- "Security incident notice" is sent only if there's a real risk of significant harm (PIPEDA rule). Have a lawyer approve the wording and report to the Office of the Privacy Commissioner first. Legal notices go to every member, even if they've turned off other emails.
- Set up notifications@smbcircle.com as an inbox; the legal emails point members to it.

## Conditional parts (added in the Nov 22 review)

Some emails show a block only when a true/false variable is set (`{{#if name}}…{{/if}}`):
- `founding_member`: true if this member is one of the first 500. Shows the Founding Member note in Welcome and Anniversary.
- `founding_open`: true while fewer than 500 members have joined. Shows the "first 500 get a badge" line in the member invitation. Hide the same line on the Sign up page once 500 is reached.

Business page limit: Free members can own 1 business page; Plus and Advisor members up to 3 (the number is set in Team → Business Profiles).

## Added Nov 22, 2026: 9 Courses emails

Course enrolment, course purchase receipt, new lesson open, pick up where you left off, assignment feedback ready, course completed, new assignment to grade (instructors), your course is live (instructors), and a publish request to the Hub team.

Rules:
- "Pick up where you left off" goes after 7 days without opening an unfinished course, at most twice per course, and stops when the course is finished.
- "New assignment to grade" is grouped into one email a day per instructor.
- The course receipt is a billing email (always sent) and needs the GST/HST number like the plan receipt.
- Refund policy used in the receipt (change it if you want a different one): full refund within 14 days if less than a quarter of the course is complete.

## Added Nov 22, 2026: profile reminders and Member Spotlight

The single "Finish your profile" email is replaced by 3 short reminders, each asking for one missing thing, plus a Member Spotlight email.

A profile is **ready** when it has all 5: a photo, a headline (role and business), a city, at least one "Can help with" tag and a business page. `ready_count` is how many of the 5 the member has.

| Email | When | Skip it if |
|---|---|---|
| `profile-photo` | Day 2 after joining | The member already has a photo |
| `profile-business` | Day 5 after joining | The member already has a business page (draft or published) |
| `profile-viewers` | Day 12 after joining | The profile is already ready |
| `spotlight-chosen` | When the Hub team chooses a Spotlight application | — |

Rules:
- Stop all profile reminders the moment the profile is ready. Never send more than these 3, and never more than one a day.
- They're digest emails, so members can turn them off.
- `profile-business`: set `has_draft` true if AI already drafted a business page from the member's website at sign-up (fill the `draft_*` variables); otherwise set `no_draft` true.
- `profile-viewers`: each `*_status` variable is either "✓ " plus the value, or "Not added yet". Send only if at least 2 members viewed the profile; otherwise skip it.
- `search_count` is the real number of Directory searches near the member's city that matched their category in the last 7 days. If it's under 2, leave out the first sentence rather than showing a tiny number.
- Sign up page: the new "Business website or Google listing" field is optional. After the member confirms their email, open the AI setup screen with the website already filled in. If they left it blank, show the 3 quick questions instead.

## Added Nov 23, 2026: Businesses for sale (4 emails)
- **sale-listing-live** goes to the seller when their listing is published.
- **sale-new-enquiry** goes to the seller when a buyer contacts them. It shows how the buyer will pay and when they want to buy.
- **sale-enquiry-sent** goes to the buyer as a confirmation, with safety tips.
- **sale-saved-update** goes to members who saved a listing when its price or status changes.
- Sender: SMB Circle Business <support@smbcircle.com>. Members can turn all four off.

## Billing emails: who gets what (Update 60)

Every payment or plan change sends one email to the member **and** one to the Hub team's billing inbox.

| What happens | Email to the member | Email to the Hub team |
|---|---|---|
| Member upgrades (Free to paid, or to a higher plan) | `upgrade-receipt` | `team-payment-received` and `team-plan-change` |
| A monthly or yearly plan renews and is paid | `renewal-receipt` | `team-payment-received` |
| Member buys a course | `course-receipt` | `team-payment-received` |
| Member moves to a lower paid plan (e.g. SME Advisor to Plus) | `plan-changed-down` | `team-plan-change` |
| Member cancels | `plan-cancelled` | `team-plan-change` |
| Paid plan ends and the account goes to Free | `plan-downgraded` | `team-plan-change` |
| A renewal payment is declined | `payment-failed` | `team-payment-failed` |
| 14 days before a yearly renewal | `renewal-reminder` | – |
| 30 days before the card expires | `card-expiring` | – |

- Send the Hub team emails to one address set in settings, `BILLING_TEAM_EMAIL` (start with `billing@smbcircle.com`). Don't hard-code it.
- Trigger them from the Stripe webhooks: `invoice.paid` (receipts and payment received), `invoice.payment_failed`, `customer.subscription.updated` (upgrade or lower plan) and `customer.subscription.deleted` (cancelled or moved to Free). Use the Stripe event id so a repeated webhook never sends the same email twice.
- Schedule a lower plan for the end of the paid period; the member keeps the higher plan until `change_date`.

## The footer on every email (Update 60)

Modelled on LinkedIn's email footer, left-aligned and small:

1. "This email was intended for {{full_name}} ({{headline}})." If the person has no account yet (`member-invite`, `reset-no-account`), it uses `{{recipient_email}}` instead.
2. "Learn why we included this." links to `{{why_url}}` (a Help Centre page about why members get each kind of email).
3. What kind of email it is, e.g. "You are receiving SMB Circle notification emails."
4. "Unsubscribe · Help". Security, Account, Billing and Legal emails show only Help, because they must always be sent.
5. The small SMB Circle logo.
6. The copyright, on two lines:
   ```
   © {{year}} SMB Circle, a trademark of Cmarketing Inc.
   6345 Dixie Rd, Unit 202, Mississauga, ON L5T 2E6, Canada.
   ```

New variables used on every email: `full_name`, `headline` (optional), `why_url`, `year`.

## SMB Circle rebrand (5 December 2026)

- New SMB Circle logo in the header and footer of every email and on the sign-in pages. Replace `logo.png` and `logo@3x.png` on your email-assets URL.
- Brand colours: navy `#0D1759` for headings, blue `#2F2CF9` for buttons, links and the top stripe, `#4A5072` for body text and `#F4F6FF` for the background. Red is no longer used, except in the password-strength meter.
- Buttons are rectangles with 6px corners, the same as the website.
- The name SME Hub is now SMB Circle in every subject line, preview text, body and footer, including the trademark line.
- Not changed: web addresses and email addresses still use smbcircle.com (for example notifications@smbcircle.com). Change these when the new domain is ready.

## 31 emails added (5 December 2026)

Added after an email review, to cover advisor applications, jobs, offers, grants, “no” outcomes, refunds, support, consent under CASL, security, and the SMB Circle name change. Their wording is in `templates_added.py`.

| Email | When to send |
|---|---|
| SME Hub is now SMB Circle (`rebrand-announcement`) | Once, to every member, about 2 weeks before the new name and logo go live. Send a short reminder on the day |
| Finish signing up (`signup-reminder`) | Once, 24 hours after someone signs up but hasn’t confirmed their email. Never sent again |
| Password found in a data leak (`password-leaked`) | When a member’s password matches a known data leak (checked at log-in or in the background) |
| Sign-in method changed (`signin-method-changed`) | When Google or LinkedIn sign-in is turned on or off, or email codes are switched off |
| Support request received (`support-received`) | Right after a member writes to support (form or support@ email) |
| Support replied (`support-replied`) | When the support team replies to a member’s request |
| Newsletter subscription confirmed (`newsletter-confirmed`) | When a member ticks the newsletter box at sign-up or turns it on in email settings. Keep this as your record of consent (CASL) |
| Still want our emails? (`consent-reminder`) | About 30 days before implied consent to marketing emails ends (CASL: usually 2 years after the last paid plan or inquiry). Only to members who never gave express consent |
| New answer to your question (`question-answered`) | When someone answers a question the member asked (in Ask an Advisor or any group) |
| Your year on SMB Circle (`year-in-review`) | Once a year, in mid-December, to members who were active that year |
| Group request declined (`group-request-declined`) | When a private group’s organiser declines the member’s request to join |
| Waitlist spot opened (`event-waitlist-spot`) | When a spot opens at a full event the member is waitlisted for |
| Advisor call reminder (`advisor-call-reminder`) | 24 hours before a booked advisor call (a matching version goes to the advisor) |
| Advisor call moved or cancelled (`advisor-call-changed`) | When the member or the advisor moves or cancels a booked call (both get it) |
| How was your advisor call? (`advisor-call-review`) | 1 hour after a booked advisor call ends |
| Advisor application received (`advisor-application-received`) | Right after someone applies to become an SME Advisor |
| Advisor application approved (`advisor-application-approved`) | When the team approves an SME Advisor application |
| Advisor application not approved (`advisor-application-declined`) | When the team can’t approve an SME Advisor application |
| Business page not approved (`business-not-approved`) | When the team can’t approve a business page |
| Business claim declined (`claim-declined`) | When the team can’t confirm a member’s claim to an existing business page |
| Job post is live (`job-post-live`) | When a member’s job post is published |
| New job applicant (`job-new-applicant`) | When someone applies to the member’s job post (at most one email an hour, grouped) |
| Job application sent (`job-application-sent`) | When a member applies to a job |
| Job post ending soon (`job-post-expiring`) | 3 days before a job post closes |
| Offer is live (`offer-live`) | When a member’s Offer post is published to all members |
| Offer claimed (`offer-claimed`) | When a member claims the member’s offer (at most one email an hour, grouped) |
| Refund issued (`refund-issued`) | When a refund is made to a member’s card (full or partial) |
| Maple question limit reached (`maple-limit-reached`) | When a Free member uses their last monthly question to Maple, the AI assistant |
| Plan limit reached (`plan-limit-reached`) | When a member hits a limit of their plan (for example, job posts or offers) |
| New grants for you (`grants-for-you`) | Weekly, only when there are new grants that match the member’s province, industry and size (member can turn off) |
| New advisor application (SMB Circle team) (`team-advisor-application`) | To the SMB Circle team when someone applies to be an SME Advisor |
