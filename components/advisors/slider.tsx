import Link from "next/link";
import { getViewer } from "@/lib/hub";
import { ZipAv } from "@/components/zip/bits";
import { AdvisorTrack } from "@/components/advisors/slider-track";

type Row = {
  id: string; full_name: string | null; headline: string | null; avatar_url: string | null; location: string | null;
  advisor_profiles: { field: string | null; services: { name: string }[] | null } | { field: string | null; services: { name: string }[] | null }[] | null;
};

/** "Ask about wholesale and food retail": from the advisor's first two services, or their field. */
export function askAbout(field: string | null | undefined, services: { name: string }[] | null | undefined): string {
  const names = (services ?? []).map((s) => s.name?.trim()).filter(Boolean).slice(0, 2) as string[];
  if (names.length) return `Ask about ${names.map((n) => n.charAt(0).toLowerCase() + n.slice(1)).join(" and ")}`;
  return field ? `Ask about ${field.toLowerCase()}` : "Ask a question about your business";
}

/**
 * "Talk to an SMB Circle Advisor" (6 Dec, from the version 2 preview): a sideways row of advisors in the feed, after the
 * second post. Members on the SMB Circle Advisor plan only. Hidden when there are none.
 */
export async function AdvisorSlider() {
  const { supabase, userId } = await getViewer();
  const { data, error } = await supabase
    .from("profiles")
    .select("id, full_name, headline, avatar_url, location, advisor_profiles(field, services)")
    .eq("member_type", "advisor")
    .neq("id", userId ?? "00000000-0000-0000-0000-000000000000")
    .order("created_at", { ascending: true })
    .limit(12);
  if (error || !data?.length) return null;
  const list = (data as unknown as Row[]).map((r) => ({ ...r, ap: Array.isArray(r.advisor_profiles) ? r.advisor_profiles[0] ?? null : r.advisor_profiles }));
  return (
    <section className="card advslider" aria-labelledby="advslider-title">
      <AdvisorTrack
        head={
          <div className="stack grow" style={{ gap: 2, minWidth: 0 }}>
            <h2 id="advslider-title">Talk to an SMB Circle Advisor</h2>
            <span className="muted small">Accountants, lawyers and consultants who work with Canadian small businesses.</span>
          </div>
        }
      >
        {list.map((m) => {
          const name = m.full_name || "Advisor";
          return (
            <div key={m.id} className="advcard">
              <ZipAv name={name} src={m.avatar_url} size="l" />
              <Link className="namebtn advname" href={`/members/${m.id}`}>{name}</Link>
              {m.headline && <span className="muted small">{m.headline}</span>}
              {m.location && <span className="muted advcity">{m.location}</span>}
              <div className="chips"><span className="tag">SMB Circle Advisor</span></div>
              <span className="small advask">{askAbout(m.ap?.field, m.ap?.services)}</span>
              <Link className="btn sm" href={userId ? `/messages?with=${m.id}` : "/auth/sign-up"}>Ask a question</Link>
            </div>
          );
        })}
        <div className="advcard cta">
          <strong className="advname">Are you an expert who serves small businesses?</strong>
          <span className="muted small">Get the SMB Circle Advisor badge and reach owners across Canada.</span>
          <Link className="btn sm ghost" href="/membership-plans">Become an advisor</Link>
        </div>
      </AdvisorTrack>
      <Link className="small advall" href="/smb-advisor">See all advisors</Link>
    </section>
  );
}
