# Workflows (Update 85, 5 December 2026)

Admin → Workflows (`/cms/workflows`) lets the CanadianSME team automate routine community work without code. Unlike the
old Automations screen, which only saved designs, these workflows actually run.

## Where things are

| Screen | Path |
| --- | --- |
| Workflows list, templates, New workflow | `/cms/workflows` |
| One workflow: start, only if, then do this, summary, Test, Run now, recent runs | `/cms/workflows/<id>` |
| Run history by member, business or event, with Retry | `/cms/workflows/history` |
| Sender account and channels | `/cms/workflows/settings` |
| Confirm show exhibitors (starts the exhibitor workflow), replay, set the show's group | `/cms/exhibitors` |
| Tick who attended an event | `/cms/attendance` |

## How it runs

Everything runs in the database (migration `0124_workflows.sql`):

- **Events** (member joined, tag added, exhibitor confirmed, event registration, course completed, attendance
  confirmed, post reported by N members) are recorded in `wf_events` and start a run in `wf_runs` for every active
  workflow listening for them. A run is unique per workflow and key, so a **replayed event never starts a second run**.
- **Delays** are stored as a wake time on the run. `wf_tick()` picks up whatever is due. pg_cron calls it every
  minute, and `/api/cron/workflows` (every 10 minutes via `cron_targets`) calls it too as a backup. Delays survive a
  server restart. "Wait until" steps follow the event: moving an event moves the reminder.
- After every wait the person's **eligibility is checked again** (the audience, then any "Only if" step).
- Each send is recorded in `wf_sends` per run and step, so a **retried job never sends twice**. A failed run can be
  retried from the step that failed; earlier steps are not repeated.
- Every step writes a plain-English line to `wf_step_log`, for example "Ella Bakes’s profile is complete".
- **Company workflows**: an exhibitor is one business with one designated contact (`show_exhibitors.contact_id`,
  else the owner), so a team of four gets one set of instructions.

States: Draft, Active, Paused (runs wait), Archived (waiting runs stop). Workflows can be duplicated. **Test** shows
what each step would do for one person using today's data, without contacting anyone or changing access. **Run now**
shows the count, sample names, message and access changes before a live bulk run.

## Starter templates (saved as drafts)

Exhibitor onboarding · Event countdown and follow-up · Member re-engagement · Course milestone · Membership renewal ·
Moderation follow-up. Designs saved on the old Automations screen are copied in as drafts (`workflows.legacy` keeps
the original). Scheduled posts stay on the Automations screen.

## Setup still needed

1. **Sender account**: in `/cms/workflows/settings`, enter the email of the team account messages come from (for
   example the SMB Circle Team account). Until then, message steps fail with that reason and can be retried.
2. **Email**: email steps are queued in `wf_outbox` and sent by `/api/cron/workflows` through Resend. Switch on
   "Send email steps" once `RESEND_API_KEY` is set. Until then they are skipped and logged.
3. **Cron backup**: add the route to `cron_targets`, like the other scheduled jobs:
   `insert into cron_targets values ('https://smehub.ca/api/cron/workflows', '<CRON_SECRET>');`
4. **Shows**: set each show's exhibitor group on `/cms/exhibitors`, and a badge name on courses that give one.

No AI provider is needed for any of these steps. Push notifications use the existing `push_queue` and respect each
member's phone settings.

## Tests

`supabase/tests/run-workflows.sh` (38 checks, in CI): the two-exhibitor journey (group access, one welcome each, no
copy for teammates, only the incomplete business gets the reminder, replay sends nothing), retry from the failed step,
the event countdown (moved event, cancelled registration, no replay), re-engagement (opt-out, cooldown), course badge
once, moderation threshold by distinct members, renewal rechecked at delivery, the bulk-run preview, and permissions.
