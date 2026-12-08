import Link from "next/link";
import { requireCms } from "@/lib/cms";
import { Card, PageHeader } from "@/components/cms/ui";
import { CMS_SETTINGS } from "@/lib/cms-settings";

export const metadata = { title: "Settings" };

/** Every setting the Hub team can change, in one place. Each opens the same screen as the hub's team area. */
export default async function CmsSettings() {
  const { supabase } = await requireCms();
  const { data } = await supabase.from("hub_settings").select("key, updated_at");
  const saved = new Map(((data ?? []) as { key: string; updated_at: string | null }[]).map((r) => [r.key, r.updated_at]));
  return (
    <>
      <PageHeader title="Settings" description="Everything the SMB Circle team can change. Every save is recorded in the Audit log with who made it and when." />
      {CMS_SETTINGS.map((g) => (
        <section key={g.title} className="flex flex-col gap-3">
          <h2 className="px-1 text-[0.8125rem] font-semibold uppercase tracking-wider text-zinc-500">{g.title}</h2>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {g.items.map((i) => (
              <Link key={i.slug} href={`/cms/settings/${i.slug}`} className="block rounded-2xl focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600">
                <Card>
                  <p className="font-semibold text-zinc-900">{i.title}</p>
                  <p className="text-[0.8438rem] text-zinc-500">{i.text}</p>
                  {i.key && (
                    <p className="text-[0.75rem] text-zinc-400">
                      {saved.get(i.key) ? `Last saved ${new Date(saved.get(i.key)!).toLocaleString("en-CA", { timeZone: "America/Toronto", dateStyle: "medium", timeStyle: "short" })}` : "Using the defaults"}
                    </p>
                  )}
                </Card>
              </Link>
            ))}
          </div>
        </section>
      ))}
    </>
  );
}
