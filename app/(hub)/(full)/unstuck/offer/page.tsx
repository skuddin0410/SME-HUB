import Link from "next/link";
import { requireUser } from "@/lib/hub";
import { NO_HOURS, type Hours, type TopicKey } from "@/lib/unstuck";
import { OfferForm } from "@/components/unstuck/offer-form";
import { Crumbs } from "@/components/zip/crumbs";

export const metadata = { title: "Offer owner calls · Get unstuck", robots: { index: false } };

/** Update 77: an owner offers a few short calls a week on topics they have been through. */
export default async function OfferPage() {
  const { supabase, userId } = await requireUser();
  const { data } = await supabase.from("peer_offers").select("active, topics, been, pitch, len, per_week, hours, link").eq("user_id", userId).maybeSingle();
  const o = data as { active: boolean; topics: TopicKey[]; been: string; pitch: string; len: number; per_week: number; hours: Hours; link: string } | null;
  return (
    <div className="zip">
      <div className="wrap guwrap" style={{ paddingTop: 20, paddingBottom: 40 }}>
        <div className="pagehead">
          <Crumbs items={[["Get unstuck", "/unstuck"], ["Offer owner calls"]]} />
          <h1>Offer owner calls</h1>
          <p className="muted">Share what you&rsquo;ve learned with owners who are stuck where you once were. You choose the topics, the hours and how many calls a week. Free, on your own meeting link.</p>
        </div>
        <OfferForm initial={{
          active: o?.active ?? false, topics: o?.topics ?? [], been: o?.been ?? "", pitch: o?.pitch ?? "", len: o?.len ?? 20,
          perWeek: o?.per_week ?? 3, hours: o?.hours ?? NO_HOURS, link: o?.link ?? "",
        }} />
        <p className="small muted">You get a notice for each booking and can cancel any call from <Link href="/unstuck/calls">My calls</Link>. Your meeting link is shown only to the member who booked.</p>
      </div>
    </div>
  );
}
