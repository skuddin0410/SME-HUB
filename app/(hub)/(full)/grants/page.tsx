import Link from "next/link";
import { Ic } from "@/components/zip/ic";
import { GfNav, GfNote, GfTrust, GfWrap, GfTag } from "@/components/grants/bits";
import { FindFunding, GfProvider } from "@/components/grants/client";
import { getGrantMe, getGrants } from "@/lib/grants-server";
import { PROV_NAMES, rankMatches } from "@/lib/grants";
import { GfMatches } from "@/components/grants/matches";
import { pageMeta } from "@/lib/seo";
import "@/styles/tools.css";
import "@/styles/grants.css";
import { MapleStrip } from "@/components/maple/dock";

export const dynamic = "force-dynamic";
export const metadata = pageMeta({ title: "Grant Finder: funding for Canadian small businesses", description: "Grants, loans, tax credits and wage subsidies from federal, provincial and territorial programs, in one search. Free for every SMB Circle member.", path: "/grants" });

/** Update 15: Find funding. Everyone can search; members also see their matches. */
export default async function Page() {
  const [all, me] = await Promise.all([getGrants(), getGrantMe()]);
  const based = me ? [me.industry, me.team && `${me.team} staff`, me.prov ? PROV_NAMES[me.prov] : "Add your city and province"].filter(Boolean).join(" · ") : "";
  return (
    <GfWrap>
      <MapleStrip page="grants" />
      <GfProvider signedIn={!!me} saved={(me?.saves ?? []).map((s) => s.program_id)}>
        <div className="tlpage gfpage">
          <GfNav on="grants" />
          <FindFunding all={all} prov={me?.prov ?? null} shown={me ? rankMatches(all, { prov: me.prov, industry: me.industry, team: me.team }, me.hidden).slice(0, 6).map((x) => x.p.id) : []}>
            <GfNote all={all} />
            {me ? (
              <GfMatches all={all} me={{ prov: me.prov, industry: me.industry, team: me.team }} hidden={me.hidden} alerts={me.alerts} based={based} />
            ) : (
              <section className="card gfmatch">
                <div className="gflock" style={{ marginTop: 0 }}><Ic n="spark" s={18} /><div><h3>See the programs that match your business</h3><p>Join SMB Circle free to get your matches, save programs, track applications and get reminders before deadlines.</p></div><Link className="btn" href="/auth/sign-up?next=/grants">Join free</Link></div>
              </section>
            )}
          </FindFunding>
          <GfTrust />
        </div>
      </GfProvider>
    </GfWrap>
  );
}
