import { getViewer } from "@/lib/hub";
import { pageMeta } from "@/lib/seo";
import { mapleLeft } from "@/lib/maple-server";
import { MapleProfile } from "@/components/maple/pages";
import { managerFacts } from "@/lib/maple-manager-server";
import { mapleSetup, type LaunchStep } from "@/lib/maple-manager";
import "@/styles/zip.css";
import "@/styles/zip-extra.css";

export const metadata = pageMeta({ title: "Maple, SMB Circle’s AI assistant", description: "Maple answers business questions in plain language, with sources, and points you to members and SMB Circle Advisors who can help.", path: "/maple" });

/** Update 46: Maple's profile page. */
export default async function MaplePage() {
  const { supabase, userId, profile } = await getViewer();
  let left = null;
  let setup: LaunchStep[] | null = null;
  let history = 0;
  if (userId) {
    const [l, c] = await Promise.all([
      mapleLeft(supabase),
      supabase.from("maple_messages").select("id", { count: "exact", head: true }).eq("user_id", userId),
    ]);
    left = l;
    // Round 3 (item 1): the setup checklist (fails quietly: the page still opens without it)
    if (profile) setup = await managerFacts(supabase, userId, profile as unknown as Parameters<typeof managerFacts>[2]).then(mapleSetup).catch(() => null);
    if (!c.error) history = c.count ?? 0;
    else {
      const o = await supabase.from("ai_asks").select("id", { count: "exact", head: true }).eq("user_id", userId);
      history = (o.count ?? 0) * 2;
    }
  }
  return (
    <div className="zip">
      <div className="wrap" style={{ paddingTop: 20, paddingBottom: 40 }}>
        <MapleProfile left={left} history={history} setup={setup} />
      </div>
    </div>
  );
}
