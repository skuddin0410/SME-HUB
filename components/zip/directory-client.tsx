"use client";

import { toast } from "@/components/toast";
import { AnimatedList } from "@/components/zip/animated-list";

import { displayName } from "@/lib/zip/profile-rules";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, useTransition } from "react";
import { requestConnection, removeConnection } from "@/app/(hub)/actions";
import { toggleFollow } from "@/app/(hub)/network-actions";
import type { LinkState } from "@/lib/hub";
import { Ic } from "@/components/zip/ic";
import { useReady } from "@/components/ready/provider";
import { ZipAv } from "@/components/zip/bits";
import { TypeBadge } from "@/components/zip/type-badge";
import { MemberMap } from "@/components/zip/member-map";

export type DirMember = {
  id: string;
  name: string;
  headline: string;
  city: string;
  avatar: string | null;
  type: string;
  recs: number;
  active: string;
  today: boolean;
  helps: string[];
  needs: string[];
  /** Update 65 (review item 14): trust signals */
  verified?: string | null;
  complete?: number;
  referrals?: boolean;
  /** Dec 7: Founding Member, and what matches the viewer (their skills I need; their needs I offer) */
  founding?: boolean;
  canHelpMe?: string[];
  iCanHelp?: string[];
};

/** Verified work email, profile completeness and "open to referrals" on every card. */
function Trust({ m }: { m: DirMember }) {
  if (!m.verified && m.complete === undefined && !m.referrals) return null;
  return (
    <span className="dirtrust">
      {m.verified && <span className="tag vf" title={`Verified work email at ${m.verified}`}><Ic n="check" s={11} />Verified</span>}
      {m.complete !== undefined && m.complete >= 60 && <span className="tag">Profile {m.complete}%</span>}
      {m.referrals && <span className="tag" style={{ background: "#DCFCE7", color: "#14532D" }}>Open to referrals</span>}
    </span>
  );
}

const TypeTag = ({ type }: { type: string }) => <TypeBadge type={type} />;

/**
 * Dec 7 (SK): the Members page layout from the version 3 preview. The map sits large at the top with the chosen member
 * beside it; tapping a pin or a member's city chooses them. Below: the tabs, the filters on the left and one row per member.
 */
export function DirectoryBody({ members: all, signedIn, links, following, filters, tabs, why, sortMatch, invite, rules }: {
  members: DirMember[]; signedIn: boolean; links: Record<string, LinkState>; following: string[];
  filters: React.ReactNode; tabs: React.ReactNode; why: React.ReactNode; sortMatch: boolean; invite: boolean;
  /** what the team chose on Profile settings: card fields, name style, invite button */
  rules?: { dview: string; dswitch: boolean; dcard: Record<string, boolean>; dname: string; invites: boolean };
}) {
  const card = { online: true, type: true, last: true, ...rules?.dcard };
  const members = all.map((m) => ({ ...m, name: displayName(m.name, rules?.dname ?? "full") }));
  const [selId, setSelId] = useState<string | null>(null);
  const sel = members.find((m) => m.id === selId) ?? members[0] ?? null;
  const province = useSearchParams().get("province") ?? "";
  const show = (id: string) => {
    setSelId(id);
    document.getElementById("v3map")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <>
      <section className="v3mapwrap" id="v3map" aria-label="Where members are">
        <div className="dirmap mpmap">
          {/* Update 25: the real map of Canada; its pins follow the tab and filters */}
          <MemberMap members={members} sel={sel} onPick={setSelId} province={province} />
          {sel ? <Pop m={sel} signedIn={signedIn} link={links[sel.id] ?? "none"} following={following.includes(sel.id)} key={sel.id} /> : <div className="pop"><span className="muted small">No members to show here yet.</span></div>}
        </div>
      </section>
      {tabs}
      {why}
      <div className="v3mpgrid">
        <aside className="v3filters" aria-label="Filters">{filters}</aside>
        <section className="v3list" aria-label="Members">
          <div className="v3lh">
            <b>{members.length} member{members.length === 1 ? "" : "s"}</b>
            <span className="row" style={{ gap: 10, alignItems: "center" }}>
              <SortSelect match={sortMatch} />
              {invite && rules?.invites !== false && <Link href="/network/connections" className="btn sm ghost"><Ic n="users" s={15} />Invite</Link>}
            </span>
          </div>
          {members.length === 0 ? (
            <div className="card">
              <p style={{ margin: 0 }}>No members match. Try another tab or clear the filters.</p>
              <Link href="?" className="btn sm ghost" style={{ alignSelf: "flex-start" }}>Show everyone</Link>
            </div>
          ) : (
            <AnimatedList className="v3list">
              {members.map((m) => {
                const mine = m.canHelpMe ?? [];
                const theirs = m.iCanHelp ?? [];
                return (
                  <article key={m.id} className={`v3row${sel?.id === m.id ? " v3sel" : ""}`}>
                    <span className="avwrap"><ZipAv name={m.name} src={m.avatar} size="l" />{card.online && m.today && <i className="ondot sm" />}</span>
                    <div className="v3main">
                      <div className="v3top">
                        <Link href={`/members/${m.id}`} className="namebtn">{m.name}</Link>
                        {card.type && <TypeTag type={m.type} />}
                        {m.founding && <span className="v3fm">Founding member</span>}
                      </div>
                      <div className="v3meta">
                        {m.headline}{m.headline && m.city ? " · " : ""}
                        {m.city && <button type="button" className="v3city" onClick={() => show(m.id)} title="Show on the map"><Ic n="pin" s={12} />{m.city}</button>}
                        {card.last && m.active && <> · <span className={m.today ? "v3on" : undefined}>{m.active}</span></>}
                      </div>
                      {m.helps.length > 0 && (
                        <div className="v3hw"><span className="v3lab">Can help with</span>{m.helps.map((x) => <span key={x} className={`v3chip${mine.includes(x) ? " hit" : ""}`}>{x}</span>)}</div>
                      )}
                      {m.needs.length > 0 && <div className="v3nd"><span className="v3lab">Looking for</span>{m.needs.join(", ")}</div>}
                    </div>
                    <div className="v3side">
                      {mine.length > 0 ? <span className="v3match">✓ Can help you with {mine.join(", ")}</span>
                        : theirs.length > 0 ? <span className="v3match you">You can help with {theirs.join(", ")}</span> : null}
                      {m.recs > 0 && <span className="recby"><Ic n="spark" s={13} />Recommended by {m.recs}</span>}
                      <Trust m={m} />
                      <div className="v3btns">
                        <ConnectButton id={m.id} signedIn={signedIn} link={links[m.id] ?? "none"} />
                        <Link href={signedIn ? `/messages?with=${m.id}` : "/auth/sign-up"} className="btn sm ghost">Message</Link>
                      </div>
                    </div>
                  </article>
                );
              })}
            </AnimatedList>
          )}
        </section>
      </div>
    </>
  );
}

function SortSelect({ match }: { match: boolean }) {
  const router = useRouter();
  const sp = useSearchParams();
  return (
    <>
      <label htmlFor="psort" className="small" style={{ fontWeight: 600 }}>Sort by</label>
      <select id="psort" className="field" style={{ width: "auto", borderRadius: 999 }} value={sp.get("sort") === "name" ? "name" : match && sp.get("sort") === "match" ? "match" : "active"}
        onChange={(e) => { const next = new URLSearchParams(sp.toString()); next.set("sort", e.target.value); router.push(`?${next.toString()}`, { scroll: false }); }}>
        <option value="active">Recently active</option>
        <option value="name">Name, A to Z</option>
        {match && <option value="match">Best match for me</option>}
      </select>
    </>
  );
}

/** Connect (or Pending / Respond / Connected), used in the map panel and on every member row. */
function ConnectButton({ id, signedIn, link, ghost = false }: { id: string; signedIn: boolean; link: LinkState; ghost?: boolean }) {
  const router = useRouter();
  const ready = useReady();
  const [state, setState] = useState<LinkState>(link);
  const [, start] = useTransition();
  const cls = ghost ? "btn sm ghost" : "btn sm";
  if (state === "connected") return <span className="btn sm ghost" aria-disabled="true">Connected</span>;
  return (
    <button type="button" className={cls} onClick={() => {
      if (!signedIn) { router.push("/auth/sign-up"); return; }
      const run = () => {
        const before = state;
        const next: LinkState = state === "sent" ? "none" : "sent";
        setState(next);
        start(async () => { try { const r = await (before === "sent" ? removeConnection(id) : requestConnection(id)); if (r && "error" in r && r.error) { setState(before); toast(r.error); } } catch { setState(before); } });
      };
      if (ready && state !== "sent") ready.gate("connect", run); else run();
    }}>
      <Ic n="users" s={14} />{state === "sent" ? "Pending" : state === "received" ? "Respond" : "Connect"}
    </button>
  );
}

function Pop({ m, signedIn, link, following }: { m: DirMember; signedIn: boolean; link: LinkState; following: boolean }) {
  const router = useRouter();
  const [follows, setFollows] = useState(following);
  const [, start] = useTransition();
  const gate = (fn: () => void) => (signedIn ? fn() : router.push("/auth/sign-up"));
  return (
    <div className="pop">
      <div className="row" style={{ alignItems: "flex-start" }}>
        <ZipAv name={m.name} src={m.avatar} size="l" />
        <div className="stack grow">
          <Link href={`/members/${m.id}`} className="namebtn">{m.name}</Link>
          <span className="muted small">{m.today && <span className="actdot" />}{m.active ? `${m.active} · ` : ""}{m.city}</span>
          <span className="small">{m.headline}</span>
        </div>
        <TypeTag type={m.type} />
      </div>
      {m.helps.length > 0 && <div className="small"><strong>Can help with:</strong> {m.helps.join(", ")}</div>}
      {m.needs.length > 0 && <div className="small"><strong>Looking for:</strong> {m.needs.join(", ")}</div>}
      <div className="row" style={{ flexWrap: "wrap" }}>
        <Link href={signedIn ? `/messages?with=${m.id}` : "/auth/sign-up"} className="btn sm"><Ic n="msg" s={14} />Send message</Link>
        <ConnectButton id={m.id} signedIn={signedIn} link={link} ghost />
        <button type="button" className="btn sm ghost" aria-pressed={follows} onClick={() => gate(() => {
          const before = follows;
          setFollows(!before);
          start(async () => { try { await toggleFollow(m.id, before); } catch { setFollows(before); } });
        })}>
          <Ic n="flag" s={14} />{follows ? "Following" : "Follow"}
        </button>
        <Link href={`/members/${m.id}`} className="btn sm ghost">View profile</Link>
      </div>
    </div>
  );
}
