import { Crumbs } from "@/components/zip/crumbs";
import { ReadyBanner } from "@/components/ready/card";
import { getHubSettings } from "@/lib/zip/settings-load";
import Link from "next/link";
import { getLinks, getViewer } from "@/lib/hub";
import { Ic } from "@/components/zip/ic";
import { LiveForm } from "@/components/zip/live-form";
import { LiveTowerButton } from "@/components/zip/live-tower";
import { DirectoryBody, type DirMember } from "@/components/zip/directory-client";
import { TYPES } from "@/lib/zip/types";
import { AVAILABILITY, INDUSTRIES, PROFILE_TYPES, PROVINCES } from "@/lib/profile-extra";
import { STAGES, WAYS } from "@/lib/matching";
import "@/styles/zip.css";
import "@/styles/zip-extra.css";

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const PNAME: Record<string, string> = { AB: "Alberta", BC: "British Columbia", MB: "Manitoba", NB: "New Brunswick", NL: "Newfoundland and Labrador", NS: "Nova Scotia", NT: "Northwest Territories", NU: "Nunavut", ON: "Ontario", PE: "Prince Edward Island", QC: "Quebec", SK: "Saskatchewan", YT: "Yukon" };

type Row = {
  id: string; full_name: string; headline: string; location: string; avatar_url: string | null; profile_type: string; member_type?: string;
  founding_number: number | null; helps_with: string[]; needs?: string[]; recommended_by?: number; last_active?: string | null;
};

function activity(at: string | null | undefined): { label: string; today: boolean } {
  if (!at) return { label: "", today: false };
  const days = (Date.now() - new Date(at).getTime()) / 86_400_000;
  if (days < 1) return { label: "Active today", today: true };
  if (days < 7) return { label: "Active this week", today: false };
  if (days < 31) return { label: "Active this month", today: false };
  return { label: "Active earlier", today: false };
}

/** The guide's "Member directory": search and filters on the left, cards below, the map and the chosen member on the right. */
export async function Directory({ searchParams, base }: { searchParams: Record<string, string | string[] | undefined>; base: string }) {
  // Speed (speed card, 2 Dec): the settings and the viewer are asked for together
  const [ps, { supabase, userId }] = await Promise.all([getHubSettings("profiles"), getViewer()]);
  const q = one(searchParams.q).slice(0, 80);
  const province = one(searchParams.province);
  const type = one(searchParams.type);
  const sort = one(searchParams.sort) === "name" ? "name" : "active";
  const plan = one(searchParams.plan);
  const help = one(searchParams.help).trim().slice(0, 60);
  const avail = one(searchParams.avail);
  const founding = one(searchParams.founding) === "1";
  // Update 65 (review item 14): finer member filters
  const industry = one(searchParams.industry);
  const stage = one(searchParams.stage);
  const way = one(searchParams.way);
  const needs = one(searchParams.needs).trim().slice(0, 60).toLowerCase();
  const meet = one(searchParams.meet).trim().slice(0, 60).toLowerCase();
  const refer = one(searchParams.refer) === "1";

  const args = {
    q,
    p_type: type in PROFILE_TYPES ? type : null,
    p_province: (PROVINCES as readonly string[]).includes(province) ? province : null,
    p_help: help || null,
    p_avail: (AVAILABILITY as readonly string[]).includes(avail) ? avail : null,
    p_limit: 100,
    p_offset: 0,
  };
  // Speed: the member list, the hidden members, the viewer's links and their connections don't depend on each other,
  // so they are asked for in one round instead of one after another
  const [first, hidden, links, network] = await Promise.all([
    supabase.rpc("member_directory", args),
    // Update 33: members who turned off "Show me in the member directory", or who paused their profile
    supabase.rpc("hidden_member_ids"),
    getLinks(),
    // "Your network, live": the member's connections, to count how many of them are online
    userId
      ? supabase.from("connections").select("requester_id, addressee_id").eq("status", "accepted").or(`requester_id.eq.${userId},addressee_id.eq.${userId}`).limit(1000)
          .then(({ data }) => ((data ?? []) as { requester_id: string; addressee_id: string }[]).map((c) => (c.requester_id === userId ? c.addressee_id : c.requester_id)))
      : Promise.resolve([] as string[]),
  ]);
  // member_directory adds each card's extra lines; until that migration is applied the older search still fills the cards
  let res = first;
  if (res.error) res = await supabase.rpc("search_members", args);
  let rows = ((res.data ?? []) as Row[]).filter((r) => r.id !== userId);
  if (!res.error && rows.length && rows[0].member_type === undefined) {
    const t = await supabase.from("profiles").select("id, member_type").in("id", rows.map((r) => r.id));
    const tier = new Map((t.data ?? []).map((x) => [x.id as string, x.member_type as string]));
    rows = rows.map((r) => ({ ...r, member_type: tier.get(r.id) ?? "owner" }));
  }
  if (!hidden.error && Array.isArray(hidden.data) && hidden.data.length) {
    const h = new Set((hidden.data as (string | { hidden_member_ids: string })[]).map((x) => (typeof x === "string" ? x : x.hidden_member_ids)));
    rows = rows.filter((r) => !h.has(r.id));
  }
  if (plan === "advisor") rows = rows.filter((r) => r.member_type === "advisor");
  else if (plan === "plus") rows = rows.filter((r) => r.member_type === "plus" || r.member_type === "elite");
  else if (plan === "free") rows = rows.filter((r) => r.member_type === "owner");
  if (founding) rows = rows.filter((r) => r.founding_number != null);
  if (needs) rows = rows.filter((r) => (r.needs ?? []).some((n) => n.toLowerCase().includes(needs)));
  // matching answers, industry (through the privacy-aware details read) and the verified badge, for filters and trust signals
  const ids = rows.map((r) => r.id);
  // (the viewer's follows are asked for in the same round; the list is only ever narrowed after this)
  const [mmRes, wvRes, pdRes, follows] = ids.length
    ? await Promise.all([
        supabase.from("member_matching").select("member_id, ways, want_to_meet, stage, open_referrals").in("member_id", ids),
        supabase.from("work_verifications").select("member_id, domain").in("member_id", ids),
        industry ? supabase.rpc("get_profile_details", { p_ids: ids }) : Promise.resolve({ data: null, error: null }),
        userId
          ? supabase.from("follows").select("followee_id").eq("follower_id", userId).in("followee_id", ids).then(({ data }) => (data ?? []).map((f) => f.followee_id as string))
          : Promise.resolve([] as string[]),
      ])
    : [{ data: [], error: null }, { data: [], error: null }, { data: null, error: null }, [] as string[]];
  const mm = new Map(((mmRes.error ? [] : mmRes.data ?? []) as { member_id: string; ways: string[]; want_to_meet: string; stage: string | null; open_referrals: boolean }[]).map((m) => [m.member_id, m]));
  const vf = new Map(((wvRes.error ? [] : wvRes.data ?? []) as { member_id: string; domain: string }[]).map((w) => [w.member_id, w.domain]));
  if (stage) rows = rows.filter((r) => mm.get(r.id)?.stage === stage);
  if (way) rows = rows.filter((r) => mm.get(r.id)?.ways.includes(way));
  if (meet) rows = rows.filter((r) => (mm.get(r.id)?.want_to_meet ?? "").toLowerCase().includes(meet));
  if (refer) rows = rows.filter((r) => mm.get(r.id)?.open_referrals);
  if (industry && !pdRes.error) {
    const ind = new Map(((pdRes.data ?? []) as { user_id: string; core?: { industry?: string } }[]).map((d) => [d.user_id, d.core?.industry ?? ""]));
    rows = rows.filter((r) => ind.get(r.id) === industry);
  }

  const members: DirMember[] = rows.map((r) => {
    const a = activity(r.last_active);
    // Update 65 (review item 14): trust signals: verified work email and how complete the profile is
    const complete = Math.round((([r.avatar_url, r.headline, r.location, (r.helps_with ?? []).length > 0, mm.has(r.id)] as unknown[]).filter(Boolean).length / 5) * 100);
    return { id: r.id, name: r.full_name, headline: r.headline, city: r.location, avatar: r.avatar_url, type: r.profile_type, recs: r.recommended_by ?? 0, active: a.label, today: a.today, helps: r.helps_with ?? [], needs: r.needs ?? [], verified: vf.get(r.id) ?? null, complete, referrals: !!mm.get(r.id)?.open_referrals };
  });
  if (sort === "active") {
    const rank = (m: DirMember) => (m.today ? 0 : m.active === "Active this week" ? 1 : m.active === "Active this month" ? 2 : 3);
    members.sort((x, y) => rank(x) - rank(y) || x.name.localeCompare(y.name));
  } else members.sort((x, y) => x.name.localeCompare(y.name));

  const nf = (plan ? 1 : 0) + (founding ? 1 : 0) + (help ? 1 : 0) + (avail ? 1 : 0) + (industry ? 1 : 0) + (stage ? 1 : 0) + (way ? 1 : 0) + (needs ? 1 : 0) + (meet ? 1 : 0) + (refer ? 1 : 0);
  const filtered = nf > 0 || q || province || type;

  const form = (
    <LiveForm className="stack" role="search">
      <div className="stack" style={{ gap: 14 }}>
        <input type="hidden" name="sort" value={sort} />
        <div className="dirtools">
          <label className="sr" htmlFor="pq">Search members</label>
          <input id="pq" name="q" className="field" type="search" placeholder="Name, business or skill, such as payroll" defaultValue={q} />
          <label className="sr" htmlFor="prov">Location</label>
          <select id="prov" name="province" className="field" style={{ flex: "0 1 170px" }} defaultValue={province}>
            <option value="">All of Canada</option>
            {PROVINCES.map((p) => <option key={p} value={p}>{PNAME[p] ?? p}</option>)}
          </select>
          <label className="sr" htmlFor="ptype">Profile type</label>
          <select id="ptype" name="type" className="field" style={{ flex: "0 1 170px" }} defaultValue={type}>
            <option value="">All types</option>
            {Object.keys(PROFILE_TYPES).map((t) => <option key={t} value={t}>{TYPES[t]?.[0] ?? PROFILE_TYPES[t as keyof typeof PROFILE_TYPES]}</option>)}
          </select>
          <button type="submit" className="chip" aria-pressed={nf > 0} name="more" value="1"><Ic n="filter" s={14} />Profile search{nf ? ` (${nf})` : ""}</button>
        </div>
        {(one(searchParams.more) === "1" || nf > 0) && (
          <div className="dirfilters">
            <div className="row" style={{ flexWrap: "wrap" }}>
              <label className="stack small" style={{ gap: 4, flex: "1 1 200px", fontWeight: 600 }}>Can help with
                <input name="help" className="field" defaultValue={help} placeholder="For example, Wholesale" />
              </label>
              <label className="stack small" style={{ gap: 4, flex: "1 1 200px", fontWeight: 600 }}>Availability
                <select name="avail" className="field" defaultValue={avail}>
                  <option value="">Any time</option>
                  {AVAILABILITY.map((a) => <option key={a} value={a}>{a}</option>)}
                </select>
              </label>
            </div>
            <div className="row" style={{ flexWrap: "wrap" }}>
              <label className="stack small" style={{ gap: 4, flex: "1 1 180px", fontWeight: 600 }}>Industry
                <select name="industry" className="field" defaultValue={industry}>
                  <option value="">Any industry</option>
                  {INDUSTRIES.map((x) => <option key={x} value={x}>{x}</option>)}
                </select>
              </label>
              <label className="stack small" style={{ gap: 4, flex: "1 1 180px", fontWeight: 600 }}>Business stage
                <select name="stage" className="field" defaultValue={stage}>
                  <option value="">Any stage</option>
                  {STAGES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </select>
              </label>
              <label className="stack small" style={{ gap: 4, flex: "1 1 180px", fontWeight: 600 }}>Offers
                <select name="way" className="field" defaultValue={way}>
                  <option value="">Anything</option>
                  {WAYS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </select>
              </label>
            </div>
            <div className="row" style={{ flexWrap: "wrap" }}>
              <label className="stack small" style={{ gap: 4, flex: "1 1 200px", fontWeight: 600 }}>Needs
                <input name="needs" className="field" defaultValue={needs} placeholder="For example, suppliers" />
              </label>
              <label className="stack small" style={{ gap: 4, flex: "1 1 200px", fontWeight: 600 }}>Wants to meet
                <input name="meet" className="field" defaultValue={meet} placeholder="For example, marketing directors" />
              </label>
              <label className="chip" style={{ cursor: "pointer", alignSelf: "flex-end" }}>
                <input type="checkbox" name="refer" value="1" defaultChecked={refer} style={{ marginRight: 6 }} />Open to referrals
              </label>
            </div>
            <div className="stack" style={{ gap: 6 }}>
              <span className="small"><strong>Membership</strong></span>
              <div className="chips">
                {[["", "Everyone"], ["advisor", "SME Advisors"], ["plus", "Plus members"], ["free", "Free members"]].map(([v, l]) => (
                  <Link key={v} href={`${base}?${new URLSearchParams({ q, province, type, sort, help, avail, ...(v ? { plan: v } : {}), ...(founding ? { founding: "1" } : {}), more: "1" })}`} className="chip" aria-current={plan === v ? "true" : undefined}>{l}</Link>
                ))}
              </div>
            </div>
            <div className="row" style={{ flexWrap: "wrap" }}>
              <label className="chip" style={{ cursor: "pointer" }}>
                <input type="checkbox" name="founding" value="1" defaultChecked={founding} style={{ marginRight: 6 }} />Founding Members only
              </label>
              <input type="hidden" name="plan" value={plan} />
              <button type="submit" className="btn sm">Apply</button>
              {filtered && <Link href={base} className="linkbtn">Clear all</Link>}
            </div>
          </div>
        )}
      </div>
    </LiveForm>
  );

  return (
    <div className="zip">
      <div className="wrap" style={{ paddingTop: 20, paddingBottom: 40 }}>
        {userId && <ReadyBanner kind="people" />}
        <div className="dirhead">
          <Crumbs items={[["Network", "/network"], ["Member directory"]]} />
          <h1>Member directory</h1>
          <p className="muted" style={{ fontSize: 15 }}>Find the right owner by name, skill or place, then connect in one click.</p>
          {userId && <LiveTowerButton network={network} />}
        </div>
        <DirectoryBody members={members} signedIn={!!userId} links={Object.fromEntries(links)} following={follows} form={form} invite={!!userId} rules={{ dview: String(ps.dview), dswitch: !!ps.dswitch, dcard: ps.dcard as Record<string, boolean>, dname: String(ps.dname), invites: !!ps.invites }} />
      </div>
    </div>
  );
}
