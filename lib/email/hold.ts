/**
 * Bulk company import: the team creates owners' accounts and business pages first, then shares each owner's set-up
 * link themselves. Until the owner has used it (signed in for the first time), the Hub sends them no email at all:
 * no Business or Entrepreneur of the Day, job, event or any other automatic email. Checked where member emails are
 * looked up (people() and memberEmail()), so it covers every email sent to a member.
 */
type UserLike = { app_metadata?: Record<string, unknown> | null; last_sign_in_at?: string | null } | null | undefined;

export function heldForImport(user: UserLike): boolean {
  return !!user?.app_metadata?.imported_by_job && !user.last_sign_in_at;
}
