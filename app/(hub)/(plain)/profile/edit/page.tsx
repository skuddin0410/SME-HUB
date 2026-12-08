import { customFields } from "@/lib/zip/profile-fields";
import { getHubSettings } from "@/lib/zip/settings-load";
import { redirect } from "next/navigation";
import Link from "next/link";
import { requireUser } from "@/lib/hub";
import { ProfileForm } from "@/components/hub-client";
import { DetailsForm } from "@/components/profile-extras";
import { loadOwnDetails } from "@/lib/profile-data";
import { HeaderRow } from "@/components/zip/header-editor";
import type { MemberHeader } from "@/lib/header";
import "@/styles/u31-40.css";
import "@/styles/ventures.css";
import { VenturesEditor } from "@/components/ventures-editor";
import { VENTURE_FIELDS, type Venture } from "@/lib/ventures";
import { MatchingForm, RequestsEditor } from "@/components/matching-editor";
import { EMPTY_MATCHING, type Matching, type MemberRequest } from "@/lib/matching";
export const metadata = { title: "Edit profile", robots: { index: false } };

export default async function EditProfilePage() {
  const { profile, supabase, userId } = await requireUser();
  if (!profile) redirect("/feed");
  const details = await loadOwnDetails(supabase, userId);
  const type = (profile as unknown as { profile_type?: string }).profile_type ?? "owner";
  // Update 39: the header row (hidden until migration 0069 adds the header columns)
  const hd = await supabase.from("profiles").select("header_url, header_src, header_crop, header_colour").eq("id", userId).maybeSingle();
  const header = hd.error ? null : ((hd.data ?? {}) as MemberHeader);
  // Update 56: "Businesses I run" (hidden until migration 0085 adds the table), and the business pages this member can link
  const [vr, own, team] = await Promise.all([
    supabase.from("profile_ventures").select(VENTURE_FIELDS).eq("user_id", userId).limit(12),
    supabase.from("companies").select("id, name, slug").eq("owner_id", userId).neq("status", "deleted").limit(20),
    supabase.from("business_team").select("company:companies(id, name, slug, status)").eq("user_id", userId).limit(20),
  ]);
  // Update 65 (review item 1): matching answers and active requests (hidden until migration 0094 is applied)
  const [mm, mr] = await Promise.all([
    supabase.from("member_matching").select("who_i_help, ways, want_to_meet, service_area, languages, connect_by, stage, open_referrals").eq("member_id", userId).maybeSingle(),
    supabase.from("member_requests").select("id, title, category, location, needed_by, status, created_at").eq("member_id", userId).eq("status", "open").order("created_at", { ascending: false }),
  ]);
  const matching = mm.error ? null : ({ ...EMPTY_MATCHING, ...((mm.data ?? {}) as Partial<Matching>) } as Matching);
  const requests = mr.error ? [] : ((mr.data ?? []) as MemberRequest[]);
  const ventures = vr.error ? null : ((vr.data ?? []) as unknown as Venture[]);
  const pageMap = new Map<string, { id: string; name: string; slug: string }>();
  for (const c of (own.data ?? []) as { id: string; name: string; slug: string }[]) pageMap.set(c.id, c);
  for (const t of (team.data ?? []) as unknown as { company: { id: string; name: string; slug: string; status: string } | null }[]) if (t.company && t.company.status !== "deleted") pageMap.set(t.company.id, t.company);
  return (
    <>
      <section className="panel p-6">
        <h1 className="mb-5 text-2xl font-bold">Edit profile</h1>
        {header && (
          <div className="zip" style={{ marginBottom: 18, background: "transparent" }}>
            <HeaderRow me={{ name: profile.full_name || "Member", headline: profile.headline ?? null, avatar: profile.avatar_url ?? null }} current={header} />
          </div>
        )}
        <ProfileForm profile={profile} />
      </section>
      {ventures && (
        <section className="panel mt-3 p-6" id="businesses">
          <h2 className="mb-1 text-xl font-semibold">Businesses I run</h2>
          <p className="mb-4 text-sm text-muted-foreground">
            List every business you founded or run, even ones without an SMB Circle page. They show on your profile; your main business also shows beside your name.
          </p>
          <VenturesEditor initial={ventures} pages={[...pageMap.values()]} city={profile.location ?? ""} />
        </section>
      )}
      {matching && (
        <>
          {/* Update 65 (review item 1): the parts of a profile that power search, referrals and introductions */}
          <nav className="panel mt-3 flex flex-wrap gap-2 p-3 text-sm" aria-label="Profile parts">
            {[["#help", "How you can help"], ["#looking", "What you’re looking for"], ["#availability", "Availability"], ["#details", "Business details"], ["#details", "Social links"]].map(([h, l]) => (
              <a key={l} href={h} className="rounded-full border px-3 py-1 font-semibold hover:bg-muted">{l}</a>
            ))}
          </nav>
          <section className="panel mt-3 p-6">
            <h2 className="mb-1 text-xl font-semibold">Help, needs and connecting</h2>
            <p className="mb-5 text-sm text-muted-foreground">Members find you by these answers in search and the directory, and SMB Circle uses them to suggest introductions and referrals.</p>
            <MatchingForm initial={matching} />
          </section>
          <section className="panel mt-3 p-6" id="requests">
            <h2 className="mb-1 text-xl font-semibold">Active requests</h2>
            <p className="mb-4 text-sm text-muted-foreground">Shown on your profile so members can help. Up to 3 at a time; mark one as fulfilled when you’ve found it.</p>
            <RequestsEditor initial={requests} />
          </section>
        </>
      )}
      <section className="panel mt-3 p-6 scroll-mt-24" id="details">
        <h2 className="mb-1 text-xl font-semibold">{matching ? "Business details and social links" : "How you can help"}</h2>
        <p className="mb-5 text-sm text-muted-foreground">
          This is what members search for in the directory. You choose who sees each part in <Link href="/settings" className="font-semibold text-primary hover:underline">privacy settings</Link>.
        </p>
        <DetailsForm details={details} profileType={type} nets={(await getHubSettings("profiles")).nets as Record<string, boolean>} extra={customFields((await getHubSettings("profiles")).fields).filter((f) => !f.lock)} />
      </section>
    </>
  );
}
