# Member Recognition (Update 86, 5 December 2026)

Members earn **one point each time a different member likes one of their posts or comments**. Points add up to
**9 levels** the team can rename and re-tune. Levels can trigger **rewards through Workflows**.

## Where things are

| Who | Screen | Path |
| --- | --- | --- |
| Members | Recognition section (level, points, progress, badges) | Profile → About tab |
| Members | My rewards: points history with the post or comment that earned each, badges, perks, discount codes, hide ranking | `/rewards` (left menu → My rewards) |
| Members | Top Contributors: last 7 days, last 30 days, all time; your own rank | `/leaderboard` (left menu → Top Contributors) |
| Members | Level pill beside the author's name | Feed posts and comments |
| Members | Like button on comments | Under each comment |
| Team | Settings, levels (preview then save), adjust or reverse points, import earlier likes, discounts | Admin → Automation → Member Recognition (`/cms/recognition`) |
| Team | Reward workflows: trigger “A member reaches a recognition level”, audience “level at least”, steps Award points, Thank-you, Event invite, Course access, Discount | Admin → Automation → Workflows |

## Rules (enforced in the database, migration 0125)

- One point per liker per post or comment, ever. Unlike and like again: no second point. Self-likes and automated accounts give nothing.
- The ledger keeps every point with its reason; the team can add a bonus or reverse an award once, with a reason the member sees.
- Changing levels recounts everyone quietly: no notices, and rewards already given are never repeated.
- Each level is reached once: the notice and the `level_reached` workflow fire the first time only.
- Hiding your ranking removes you from Top Contributors; My rewards still works.
- Discount codes and perks are only visible to the member who earned them.
- Importing earlier likes uses their original dates (so a 45-day-old like counts for “All time” only) and sends nothing.

## Draft templates (left as drafts)

- **First Contributor Milestone**: when a member reaches level 3 (Contributor), send a thank-you and an invitation to an exclusive event (choose the event first).
- **Course Graduate**: when a learner completes a course, give the course's badge.

## Tests

`supabase/tests/run-recognition.sh` (40 checks, including Priya going from 24 to 25 points and reaching Contributor once) and
`tests/unit/recognition.test.ts`.
