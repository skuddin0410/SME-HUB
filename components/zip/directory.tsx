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
import { hits, MEMBER_TABS, provinceOf, type MemberTab } from "@/lib/members-match";
import "@/styles/members-v3.css";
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

/**
 * Dec 7 (SK): SMB Circle's own Members page (it replaces the layout copied from Hivebrite): the map large at the top,
 * referral tabs (Can help me, I can help, Near me, Everyone), tick-box Province and Profile type filters with counts,
 * and one row per member showing what they can help with and what they are looking for.
 */
export async function Directory({ searchParams, base }: { searchParams: Record<string, string | string[] | undefined>; base: string }) {
  // Speed (speed card, 2 Dec): the settings and the viewer are asked for together
  const [ps, { supabase, userId, profile }] = await Promise.all([getHubSettings("profiles"), getViewer()]);
  const q = one(searchParams.q).slice(0, 80);
  const province = one(searchParams.province);
  const type = one(searchParams.type);
  const sortRaw = one(searchParams.sort);
  const sort = sortRaw === "name" ? "name" : sortRaw === "match" && userId ? "match" : "active";
  const showRaw = one(searchParams.show);
  const show: MemberTab = userId && MEMBER_TABS.some(([k]) => k === showRaw) ? (showRaw as MemberTab) : "all";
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
    // Dec 7: province and profile type are applied below, so each tick box can show how many members it has
    p_type: null,
    p_province: null,
    p_help: help || null,
    p_avail: (AVAILABILITY as readonly string[]).includes(avail) ? avail : null,
    p_limit: 300,
    p_offset: 0,
  };
  // Speed: the member list, the hidden members, the viewer's links and their connections don't depend on each other,
  // so they are asked for in one round instead of one after another
  const [first, hidden, links, network, mine] = await Promise.all([
    supabase.rpc("member_directory", args),
    // Update 33: members who turned off "Show me in the member directory", or who paused their profile
    supabase.rpc("hidden_member_ids"),
    getLinks(),
    // "Your network, live": the member's connections, to count how many of them are online
    userId
      ? supabase.from("connections").select("requester_id, addressee_id").eq("status", "accepted").or(`requester_id.eq.${userId},addressee_id.eq.${userId}`).limit(1000)
          .then(({ data }) => ((data ?? []) as { requester_id: string; addressee_id: string }[]).map((c) => (c.requester_id === userId ? c.addressee_id : c.requester_id)))
      : Promise.resolve([] as string[]),
    // Dec 7: what the viewer offers and needs, for the Can help me and I can help tabs
    userId
      ? supabase.from("profile_details").select("helps_with, needs").eq("user_id", userId).maybeSingle()
          .then(({ data }) => (data as { helps_with: string[] | null; needs: string[] | null } | null) ?? null)
      : Promise.resolve(null),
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

  // Dec 7: counts for the tick boxes come from everyone who matches the other filters
  const myHelps = mine?.helps_with ?? [];
  const myNeeds = mine?.needs ?? [];
  const myProv = provinceOf(profile?.location);
  const provCount = new Map<string, number>();
  const typeCount = new Map<string, number>();
  for (const r of rows) {
    const p = provinceOf(r.location);
    if (p) provCount.set(p, (provCount.get(p) ?? 0) + 1);
    if (r.profile_type) typeCount.set(r.profile_type, (typeCount.get(r.profile_type) ?? 0) + 1);
  }
  if ((PROVINCES as readonly string[]).includes(province)) rows = rows.filter((r) => provinceOf(r.location) === province);
  if (type in PROFILE_TYPES) rows = rows.filter((r) => r.profile_type === type);
  const tabOk = (r: Row, t: MemberTab) =>
    t === "helpme" ? hits(r.helps_with ?? [], myNeeds).length > 0 : t === "ihelp" ? hits(r.needs ?? [], myHelps).length > 0 : t === "near" ? !!myProv && provinceOf(r.location) === myProv : true;
  const tabCounts = Object.fromEntries(MEMBER_TABS.map(([k]) => [k, rows.filter((r) => tabOk(r, k)).length])) as Record<MemberTab, number>;
  rows = rows.filter((r) => tabOk(r, show));

  const members: DirMember[] = rows.map((r) => {
    const a = activity(r.last_active);
    // Update 65 (review item 14): trust signals: verified work email and how complete the profile is
    const complete = Math.round((([r.avatar_url, r.headline, r.location, (r.helps_with ?? []).length > 0, mm.has(r.id)] as unknown[]).filter(Boolean).length / 5) * 100);
    return { id: r.id, name: r.full_name, headline: r.headline, city: r.location, avatar: r.avatar_url, type: r.profile_type, recs: r.recommended_by ?? 0, active: a.label, today: a.today, helps: r.helps_with ?? [], needs: r.needs ?? [], verified: vf.get(r.id) ?? null, complete, referrals: !!mm.get(r.id)?.open_referrals, founding: r.founding_number != null, canHelpMe: userId ? hits(r.helps_with ?? [], myNeeds) : [], iCanHelp: userId ? hits(r.needs ?? [], myHelps) : [] };
  });
  if (sort === "match") {
    const score = (m: DirMember) => (m.canHelpMe?.length ?? 0) * 2 + (m.iCanHelp?.length ?? 0);
    members.sort((x, y) => score(y) - score(x) || x.name.localeCompare(y.name));
  } else if (sort === "active") {
    const rank = (m: DirMember) => (m.today ? 0 : m.active === "Active this week" ? 1 : m.active === "Active this month" ? 2 : 3);
    members.sort((x, y) => rank(x) - rank(y) || x.name.localeCompare(y.name));
  } else members.sort((x, y) => x.name.localeCompare(y.name));

  // the finer filters (Update 65) stay, folded under "More filters"; Open to referrals is a tick box of its own
  const nf = (plan ? 1 : 0) + (founding ? 1 : 0) + (help ? 1 : 0) + (avail ? 1 : 0) + (industry ? 1 : 0) + (stage ? 1 : 0) + (way ? 1 : 0) + (needs ? 1 : 0) + (meet ? 1 : 0);
  const filtered = nf > 0 || refer || q || province || type;
  const cur: Record<string, string> = { q, province, type, sort: sortRaw, show: show === "all" ? "" : show, plan, help, avail, founding: founding ? "1" : "", industry, stage, way, needs, meet, refer: refer ? "1" : "" };
  const link = (patch: Record<string, string>) => {
    const qs = new URLSearchParams(Object.entries({ ...cur, ...patch }).filter(([, v]) => v) as [string, string][]).toString();
    return qs ? `${base}?${qs}` : base;
  };
  const Tick = ({ on, href, label, n }: { on: boolean; href: string; label: string; n?: number }) => (
    <Link className="v3tick" role="checkbox" aria-checked={on} href={href} scroll={false}>
      <span className="v3box" aria-hidden="true">{on ? "✓" : ""}</span><span className="grow">{label}</span>{n !== undefined && <span className="v3cnt">{n}</span>}
    </Link>
  );
  const provs = [...provCount.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const typeLabel = (t: string) => TYPES[t]?.[0] ?? PROFILE_TYPES[t as keyof typeof PROFILE_TYPES] ?? t;

  const filters = (
    <>
      <LiveForm className="stack" role="search">
        <label className="sr" htmlFor="pq">Search members</label>
        <input id="pq" name="q" className="field" type="search" placeholder="Name, business or skill" defaultValue={q} />
        {Object.entries(cur).filter(([k, v]) => k !== "q" && v).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      </LiveForm>
      <details className="v3fold" open>
        <summary>Filters{filtered ? " (on)" : ""}</summary>
        <div className="v3fgs">
          {provs.length > 0 && (
            <div className="v3fg"><h2>Province</h2>
              {provs.map(([p, n]) => <Tick key={p} on={province === p} href={link({ province: province === p ? "" : p })} label={PNAME[p] ?? p} n={n} />)}
            </div>
          )}
          {typeCount.size > 0 && (
            <div className="v3fg"><h2>Profile type</h2>
              {[...typeCount.entries()].map(([t, n]) => <Tick key={t} on={type === t} href={link({ type: type === t ? "" : t })} label={typeLabel(t)} n={n} />)}
            </div>
          )}
          <div className="v3fg"><h2>More</h2>
            <Tick on={refer} href={link({ refer: refer ? "" : "1" })} label="Open to referrals" />
          </div>
          <details className="v3more" open={nf > 0 || one(searchParams.more) === "1"}>
            <summary>More filters{nf ? ` (${nf})` : ""}</summary>
            <form className="stack" action={base} style={{ gap: 10 }}>
              {Object.entries(cur).filter(([k, v]) => ["q", "province", "type", "sort", "show", "refer"].includes(k) && v).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
              <label className="stack small" style={{ gap: 4, fontWeight: 600 }}>Can help with<input name="help" className="field" defaultValue={help} placeholder="For example, Wholesale" /></label>
              <label className="stack small" style={{ gap: 4, fontWeight: 600 }}>Looking for<input name="needs" className="field" defaultValue={needs} placeholder="For example, suppliers" /></label>
              <label className="stack small" style={{ gap: 4, fontWeight: 600 }}>Wants to meet<input name="meet" className="field" defaultValue={meet} placeholder="For example, marketing directors" /></label>
              <label className="stack small" style={{ gap: 4, fontWeight: 600 }}>Availability
                <select name="avail" className="field" defaultValue={avail}><option value="">Any time</option>{AVAILABILITY.map((a) => <option key={a} value={a}>{a}</option>)}</select>
              </label>
              <label className="stack small" style={{ gap: 4, fontWeight: 600 }}>Industry
                <select name="industry" className="field" defaultValue={industry}><option value="">Any industry</option>{INDUSTRIES.map((x) => <option key={x} value={x}>{x}</option>)}</select>
              </label>
              <label className="stack small" style={{ gap: 4, fontWeight: 600 }}>Business stage
                <select name="stage" className="field" defaultValue={stage}><option value="">Any stage</option>{STAGES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
              </label>
              <label className="stack small" style={{ gap: 4, fontWeight: 600 }}>Offers
                <select name="way" className="field" defaultValue={way}><option value="">Anything</option>{WAYS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
              </label>
              <label className="stack small" style={{ gap: 4, fontWeight: 600 }}>Membership
                <select name="plan" className="field" defaultValue={plan}><option value="">Everyone</option><option value="advisor">SMB Circle Advisors</option><option value="plus">Plus members</option><option value="free">Free members</option></select>
              </label>
              <label className="small" style={{ display: "flex", gap: 8, alignItems: "center", cursor: "pointer" }}><input type="checkbox" name="founding" value="1" defaultChecked={founding} />Founding Members only</label>
              <button type="submit" className="btn sm" style={{ alignSelf: "flex-start" }}>Apply</button>
            </form>
          </details>
        </div>
      </details>
      {filtered && <Link href={show === "all" ? base : `${base}?show=${show}`} className="linkbtn small" style={{ color: "var(--link)", fontWeight: 600 }}>Clear filters</Link>}
    </>
  );

  const why =
    show === "helpme" ? <p className="v3why">Members whose skills match what you said you need: <b>{myNeeds.join(", ") || "nothing yet"}</b>. <Link href="/profile/edit">Edit</Link></p>
    : show === "ihelp" ? <p className="v3why">Members looking for what you offer: <b>{myHelps.join(", ") || "nothing yet"}</b>. <Link href="/profile/edit">Edit</Link></p>
    : show === "near" ? <p className="v3why">Members in <b>{PNAME[myProv] ?? "your province"}</b>.</p>
    : null;

  return (
    <div className="zip">
      <div className="wrap v3mp">
        {userId && <ReadyBanner kind="people" />}
        <header className="v3mph">
          <div><h1>Members</h1><p>Find owners who can help your business, and owners you can help.</p></div>
          {userId && <div className="row" style={{ gap: 8, flexWrap: "wrap" }}><LiveTowerButton network={network} /><Link className="btn sm ghost" href="/matches"><Ic n="spark" s={14} />AI matchmaking</Link></div>}
        </header>
        <DirectoryBody
          members={members}
          signedIn={!!userId}
          links={Object.fromEntries(links)}
          following={follows}
          filters={filters}
          tabs={userId ? (
            <nav className="v3tabs" aria-label="Show members">
              {MEMBER_TABS.map(([k, l]) => <Link key={k} className="v3tab" aria-current={show === k ? "page" : undefined} href={link({ show: k === "all" ? "" : k })} scroll={false}>{l}<span>{tabCounts[k]}</span></Link>)}
            </nav>
          ) : null}
          why={why}
          sortMatch={!!userId}
          invite={!!userId}
          rules={{ dview: String(ps.dview), dswitch: !!ps.dswitch, dcard: ps.dcard as Record<string, boolean>, dname: String(ps.dname), invites: !!ps.invites }}
        />
      </div>
    </div>
  );
}
