import Link from "next/link";
import { Crumbs } from "@/components/zip/crumbs";
import { requireUser } from "@/lib/hub";
import { ZipAv } from "@/components/zip/bits";
import { UnfollowedButtons } from "@/components/zip/unfollowed-client";
import "@/styles/zip.css";
import "@/styles/zip-extra.css";

export const metadata = { title: "People you unfollowed", robots: { index: false } };
export const dynamic = "force-dynamic";

/** Update 61: Settings › People you unfollowed. Only you see this list; the people on it are not told. */
export default async function UnfollowedPage() {
  const { supabase, userId } = await requireUser();
  const { data, error } = await supabase
    .from("unfollows")
    .select("followee_id, unfollowed_at, who:profiles!unfollows_followee_id_fkey(full_name, headline, avatar_url)")
    .eq("follower_id", userId)
    .order("unfollowed_at", { ascending: false })
    .limit(200);
  const rows = (data ?? []) as unknown as { followee_id: string; unfollowed_at: string; who: { full_name: string; headline: string; avatar_url: string | null } | null }[];
  const when = (d: string) => new Date(d).toLocaleDateString("en-CA", { month: "long", day: "numeric", year: "numeric" });
  return (
    <div className="zip">
      <div className="wrap" style={{ paddingTop: 20, paddingBottom: 40, maxWidth: 720 }}>
        <div className="pagehead">
          <Crumbs items={[["Settings and privacy", "/settings?s=contact"], ["People you unfollowed"]]} />
          <h1>People you unfollowed</h1>
          <p className="muted">Their posts no longer show in your feed. Only you can see this list, and they were not told.</p>
        </div>
        <div className="card">
          {error ? <p className="muted">This list is almost ready. Please check back soon.</p> : rows.length ? (
            <div className="list">
              {rows.map((r) => (
                <div className="row" key={r.followee_id}>
                  <ZipAv name={r.who?.full_name || "M"} src={r.who?.avatar_url} />
                  <div className="stack grow" style={{ minWidth: 0 }}>
                    <Link href={`/members/${r.followee_id}`} style={{ color: "inherit", textDecoration: "none" }}><strong>{r.who?.full_name || "Member"}</strong></Link>
                    <span className="muted small">{[r.who?.headline, `Unfollowed ${when(r.unfollowed_at)}`].filter(Boolean).join(" · ")}</span>
                  </div>
                  <UnfollowedButtons id={r.followee_id} name={r.who?.full_name || "this member"} />
                </div>
              ))}
            </div>
          ) : <p className="muted">You haven’t unfollowed anyone.</p>}
        </div>
        <p className="muted small" style={{ marginTop: 12 }}>To unfollow someone, open their profile and select Following.</p>
      </div>
    </div>
  );
}
