import { redirect } from "next/navigation";
import { getViewer, type Profile } from "@/lib/hub";
import { canUse, deniedText, type Area, type TeamRole } from "@/lib/cms-roles";
import { FLASH_PARAM } from "@/lib/cms-flash";

export * from "@/lib/cms-format";

/**
 * The CMS (cms.smbhub.ca, served from app/cms). It reads and writes the hub's own Supabase tables
 * with the signed-in admin's session, so the database's security rules decide what it can do and
 * nothing here needs a service key.
 */

/**
 * The team only. Visitors and members are sent to the CMS sign-in. CMS Phase 6a: `area` says which part of the CMS
 * this page or action belongs to; leaving it out means admins only, so anything not marked stays locked. Someone whose
 * role doesn't include the area is sent to the overview with a plain message.
 */
export async function requireCms(area: Area = "admin") {
  const viewer = await getViewer();
  if (!viewer.userId) redirect("/cms/login");
  if (!viewer.isStaff) redirect("/cms/login?denied=1");
  const role = viewer.profile?.role as TeamRole;
  if (!canUse(role, area)) redirect(`/cms?${FLASH_PARAM}=${encodeURIComponent(deniedText(role))}`);
  return { ...viewer, userId: viewer.userId, profile: viewer.profile as Profile, role };
}

