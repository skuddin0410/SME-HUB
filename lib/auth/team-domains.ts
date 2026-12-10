/**
 * Update 78: the SMB Circle team's own email domains. Someone signing up with one of these may use "CanadianSME" or
 * "SMB Circle" in their business name. It's safe because the account only opens after they type the code we email to
 * that address, so only someone with a mailbox at the domain can finish. People's own names stay protected.
 * Keep in step with safety_team_email() in migration 0112.
 */
export const TEAM_DOMAINS = ["canadiansme.ca", "smbcircle.com"];

export function isTeamEmail(email: string | null | undefined): boolean {
  const d = String(email ?? "").trim().toLowerCase().split("@")[1] ?? "";
  return TEAM_DOMAINS.includes(d);
}
