// The same page as the hub's team area (/team/contact), shown inside the CMS: one screen, one set of rules, one save.
import HubPage from "@/app/(hub)/(full)/team/contact/page";
import { requireCms } from "@/lib/cms";
export const metadata = { title: "Contact messages" };

/** CMS Phase 6a: this team page belongs to the "inbox" part of the CMS (see lib/cms-roles.ts). */
export default async function CmsSettingsPage(props: { params: Promise<Record<string, string>>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireCms("inbox");
  const Page = HubPage as unknown as React.ComponentType<typeof props>;
  return <Page {...props} />;
}
