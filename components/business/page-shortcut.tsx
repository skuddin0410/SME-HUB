import Link from "next/link";
import type { SupabaseClient } from "@supabase/supabase-js";
import { bizChecks, type BizCheck } from "@/lib/business-complete";
import { Ic } from "@/components/zip/ic";
import { BizPicker } from "@/components/business/page-picker";

/**
 * Round 5 (item 3): the member's Business Page is one click from the profile card. The card shows which business
 * (logo and name) and "View Business Page"; with more than one business, a small selector; while the page isn't
 * finished, "Finish Business Page" and the steps left. My Businesses stays the place to manage everything.
 */
export type ShortcutBiz = { id: string; slug: string; name: string; logo: string | null; status: string; role: string; left: BizCheck[] };

const COLS = "id, slug, name, status, logo_url, cover_url, about, hours, appointments, social, website";

export async function myBusinessPages(supabase: SupabaseClient, userId: string): Promise<ShortcutBiz[]> {
  const { data, error } = await supabase
    .from("business_team")
    .select(`role, company:companies!inner(${COLS})`)
    .eq("user_id", userId)
    .neq("company.status", "deleted")
    .limit(12);
  if (error) return [];
  type Co = { id: string; slug: string; name: string; status: string; logo_url: string | null; cover_url: string | null; about: string | null; hours: Record<string, unknown[]> | null; appointments: boolean | null; social: Record<string, string> | null; website: string | null };
  const rows = ((data ?? []) as unknown as { role: string; company: Co }[]).sort((a, b) => (a.role === "owner" ? 0 : 1) - (b.role === "owner" ? 0 : 1) || (a.company.status === "published" ? 0 : 1) - (b.company.status === "published" ? 0 : 1));
  const first = rows[0];
  // the steps left are worked out for the first (main) page only, so the card stays quick
  let left: BizCheck[] = [];
  if (first && ["owner", "manager"].includes(first.role)) {
    const c = first.company;
    const [services, photos, posts, priv] = await Promise.all([
      supabase.from("business_services").select("id", { count: "exact", head: true }).eq("company_id", c.id),
      supabase.from("business_photos").select("id", { count: "exact", head: true }).eq("company_id", c.id),
      supabase.from("posts").select("id", { count: "exact", head: true }).eq("business_id", c.id),
      supabase.from("business_private").select("email, phone").eq("company_id", c.id).maybeSingle(),
    ]);
    const p = (priv.data ?? {}) as { email?: string; phone?: string };
    left = bizChecks({ logo_url: c.logo_url, cover_url: c.cover_url, about: c.about, hours: c.hours, appointments: c.appointments, services: services.count ?? 0, photos: photos.count ?? 0, website: c.website, phone: p.phone ?? null, email: p.email ?? null, social: c.social, updates: posts.count ?? 0 }).filter((x) => !x.ok);
  }
  return rows.map((r, i) => ({ id: r.company.id, slug: r.company.slug, name: r.company.name, logo: r.company.logo_url, status: r.company.status, role: r.role, left: i === 0 ? left : [] }));
}

const live = (b: ShortcutBiz) => b.status === "published";

export function BusinessPageShortcut({ list }: { list: ShortcutBiz[] }) {
  if (!list.length) {
    return (
      <Link className="pbizadd" href="/businesses/new"><Ic n="store" s={14} />Add your Business Page</Link>
    );
  }
  const b = list[0];
  // a page that isn't published yet, or is missing more than two of the 9 steps, asks to be finished
  const finish = !live(b) || b.left.length > 2;
  const steps = b.left.slice(0, 3);
  return (
    <div className="pbiz" aria-label="Your Business Page">
      <div className="pbizrow">
        <span className="pbizlogo" aria-hidden="true">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {b.logo ? <img src={b.logo} alt="" /> : b.name.charAt(0).toUpperCase()}
        </span>
        <span className="pbizname">
          <small>Business Page</small>
          <b>{b.name}</b>
        </span>
      </div>
      <div className="pbizgo">
        {list.length > 1 ? (
            <BizPicker list={list.map((x) => ({ slug: x.slug, name: x.name, logo: x.logo, live: live(x) }))} />
          ) : finish ? (
            <Link className="btn sm pbizbtn finish" href={`/businesses/mine/${b.slug}`}><Ic n="store" s={13} />Finish Business Page</Link>
          ) : (
            <Link className="btn sm pbizbtn" href={`/businesses/${b.slug}`}><Ic n="store" s={13} />View Business Page</Link>
          )}
      </div>
      {list.length === 1 && finish && steps.length > 0 && (
        <div className="pbizleft">
          <span className="small">{b.left.length} {b.left.length === 1 ? "step" : "steps"} left{!live(b) ? " before it goes live" : ""}:</span>
          <ul>{steps.map((s) => <li key={s.key}><Link href={`/businesses/mine/${b.slug}?tab=${s.tab}`}>{s.label}</Link></li>)}</ul>
        </div>
      )}
      {list.length === 1 && finish && live(b) && <Link className="pbizview small" href={`/businesses/${b.slug}`}>View the public page</Link>}
    </div>
  );
}
