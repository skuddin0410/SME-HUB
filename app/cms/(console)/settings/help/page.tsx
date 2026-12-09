// The same page as the hub's team area (/helpsettings), shown inside the CMS: one screen, one set of rules, one save.
import HubPage from "@/app/(hub)/(full)/helpsettings/page";
import { requireCms } from "@/lib/cms";
export const metadata = { title: "Help Centre settings" };

/** CMS Phase 6a: this team page belongs to the "admin" part of the CMS (see lib/cms-roles.ts). */
export default async function CmsSettingsPage(props: { params: Promise<Record<string, string>>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireCms("admin");
  const Page = HubPage as unknown as React.ComponentType<typeof props>;
  return <Page {...props} />;
}
