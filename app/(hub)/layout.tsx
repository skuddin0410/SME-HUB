import Link from "next/link";
import { suspendText } from "@/lib/cms-members";
import { ViewTracker } from "@/components/zip/view-tracker";
import { SelectEnhancer } from "@/components/zip/select-enhancer";
import { TaskToastHost } from "@/components/task-toast";
import { AUTHOR_FIELDS, getViewer, type Author } from "@/lib/hub";
import { redirect } from "next/navigation";
import { needsFinishMeta } from "@/lib/auth/needs-finish";
import { CONTACT, EVENTS } from "@/lib/site";
import { ZipHeader } from "@/components/zip/header";
import { NavPending } from "@/components/nav-pending";
import { ToastHost } from "@/components/toast";
import { RemovedNote } from "@/components/removed-note";
import { StaleActionWatch } from "@/components/stale-action-watch";
import { SafetyHost } from "@/components/safety/host";
import { CookieButton, CookieHost } from "@/components/policies/client";
import { safetyCfg } from "@/lib/safety/server";
import "@/styles/zip.css";
import "@/styles/zip-extra.css";
import "@/styles/profile-completion.css";
import "@/styles/get-started.css";
import "@/styles/post-box.css";
import "@/styles/post-box-extra.css";
import "@/styles/motd.css";
import "@/styles/motd-extra.css";
import "@/styles/footer.css";
import "@/styles/round2.css";
import "@/styles/round3.css";
import "@/styles/province.css";
import "@/styles/tools.css";
import "@/styles/grants.css";
import "@/styles/province-extra.css";
import "@/styles/u16-25.css";
import "@/styles/u26-29.css";
import "@/styles/u41-48.css";
import "@/styles/u75.css";
import "@/styles/u76.css";
import "@/styles/u77.css";
import "@/styles/u78-motion.css";
import "@/styles/u83.css";
import "@/styles/u84.css";
import "@/styles/smb-circle.css"; // SMB Circle brand: keep last so it wins
import { HideOn } from "@/components/hide-on";
import { Ic } from "@/components/zip/ic";
import { StayWarm } from "@/components/stay-warm";
import { Presence } from "@/components/presence";
import { MessagingDock, type DockThread } from "@/components/messaging-dock";
import { ReadyProvider } from "@/components/ready/provider";
import { getMyReady } from "@/lib/ready";
import { MapleProvider } from "@/components/maple/provider";
import { LiveProvider } from "@/components/live";
import { MapleDockPanel, MapleTab } from "@/components/maple/dock";
import { MapleCompanion } from "@/components/maple/companion";
import { mapleOn } from "@/lib/maple-ready";
import { ContentWarningHost } from "@/components/safety/content-warning";
import { managerCfg } from "@/lib/maple-manager-server";
import { mapleSettings } from "@/lib/maple-server";
import { ExitMotion } from "@/components/exit-motion";
import { SpeedReport } from "@/components/speed-report";
import { PrefetchIntent } from "@/components/prefetch-intent";

export const dynamic = "force-dynamic";

// Update 74: the footer's links, in two groups
const FOOTER_HUB = [
  ["Home", "/feed"],
  ["About us", "/about"],
  ["How SMB Circle works", "/how-smb-circle-works"],
  ["Members", "/members"],
  ["Groups", "/groups"],
  ["Membership plans", "/membership-plans"],
];
const FOOTER_HELP = [
  ["Help", "/help"],
  ["Contact us", "/contact"],
  ["All policies", "/policies"],
  ["Community guidelines", "/policies/community-guidelines"],
  ["Terms and conditions", "/policies/terms"],
  ["Privacy policy", "/policies/privacy-policy"],
  ["Accessibility", "/policies/accessibility"],
];

function shortAgo(iso: string) {
  const s = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 3600) return `${Math.max(1, Math.floor(s / 60))}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 604800) return `${Math.floor(s / 86400)}d ago`;
  return `${Math.floor(s / 604800)}w ago`;
}

/** Shell shared by every hub page: top navigation, footer, mobile tab bar. */
export default async function HubShell({ children }: { children: React.ReactNode }) {
  const { supabase, userId, profile, isStaff, claims } = await getViewer();
  // Dec 30: a Google, LinkedIn or Apple account that hasn't finished "Finish your profile" can't use the Hub yet.
  // The access token can lag a minute behind a just-finished profile, so the account itself is asked before sending anyone back.
  if (userId && needsFinishMeta(claims?.app_metadata, claims?.user_metadata)) {
    const { data: fresh } = await supabase.auth.getUser();
    if (fresh.user && needsFinishMeta(fresh.user.app_metadata, fresh.user.user_metadata)) redirect("/auth/finish");
  }

  const none = Promise.resolve({ count: 0 });
  const mapleLive = await mapleOn(); // CMS review R1: Maple only once its service is set up
  const [unread, requests, inbox, recentMsgs, ready, maple, bizOpen] = await Promise.all([
    userId
      ? supabase.from("notifications").select("id", { count: "exact", head: true }).eq("user_id", userId).is("read_at", null)
      : none,
    userId
      ? supabase
          .from("connections")
          .select("requester_id", { count: "exact", head: true })
          .eq("addressee_id", userId)
          .eq("status", "pending")
      : none,
    userId
      ? supabase.from("messages").select("id", { count: "exact", head: true }).eq("recipient_id", userId).is("read_at", null)
      : none,
    userId
      ? supabase
          .from("messages")
          .select(
            `id, sender_id, recipient_id, body, created_at, read_at, sender:profiles!messages_sender_id_fkey(${AUTHOR_FIELDS}), recipient:profiles!messages_recipient_id_fkey(${AUTHOR_FIELDS})`,
          )
          .order("created_at", { ascending: false })
          .limit(60)
      : Promise.resolve({ data: [] }),
    getMyReady(),
    userId ? mapleSettings(supabase, userId) : Promise.resolve(null),
    // Dec 3 (SK): business conversations waiting for a reply from a business this member answers for (RLS: biz_can inbox)
    userId
      ? supabase.from("business_inquiries").select("id", { count: "exact", head: true }).eq("status", "open").neq("sender_id", userId)
      : none,
  ]);
  const msgCount = (inbox.count ?? 0) + (bizOpen.count ?? 0);

  // one row per conversation for the messaging pop-up, newest first
  type MsgRow = { sender_id: string; recipient_id: string; body: string; created_at: string; read_at: string | null; sender: Author; recipient: Author };
  const threadMap = new Map<string, DockThread>();
  for (const m of (recentMsgs.data ?? []) as unknown as MsgRow[]) {
    const other = m.sender_id === userId ? m.recipient : m.sender;
    if (!other) continue;
    const t = threadMap.get(other.id) ?? { id: other.id, name: other.full_name, avatar_url: other.avatar_url, last: m.body, ago: shortAgo(m.created_at), unread: 0 };
    if (m.recipient_id === userId && !m.read_at) t.unread += 1;
    threadMap.set(other.id, t);
  }
  const threads = [...threadMap.values()].slice(0, 8);

  // profile completion: the member's five checks, and whether the AI set-up should open by itself (a new member, not ready, no draft yet)
  let signupSite = "";
  let autoOpen = false;
  if (ready && profile && ready.count < 5 && Date.now() - new Date(profile.created_at).getTime() < 30 * 86_400_000) {
    const [claims, drafts] = await Promise.all([
      supabase.auth.getClaims(),
      supabase.from("profile_drafts").select("id", { count: "exact", head: true }).eq("member_id", userId!),
    ]);
    signupSite = String((claims.data?.claims?.user_metadata as { website?: string } | undefined)?.website ?? "").slice(0, 300);
    autoOpen = (drafts.count ?? 0) === 0;
  }
  // Update 75: in a new member's first week, Maple's welcome greets them first and offers the AI set-up itself
  let mapleFirst = false;
  if (mapleLive && autoOpen && profile && maple?.on !== false && Date.now() - new Date(profile.created_at).getTime() < 7 * 86_400_000) {
    const mc = await managerCfg(supabase).catch(() => null);
    mapleFirst = !!mc?.on && !!mc.welcome;
  }

  // Update 57: the bell opens /notifications, so the header no longer needs the latest notes (only the unread count)

  const shell = (
    <div className="min-h-screen">
      <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[60] focus:rounded-full focus:bg-blue-600 focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white">
        Skip to content
      </a>
      <NavPending
        header={
          <>
      <div className="zip" style={{ display: "contents" }}>
      <ZipHeader
        me={profile ? { id: profile.id, full_name: profile.full_name, avatar_url: profile.avatar_url, headline: profile.headline, plan: (profile as { plan?: string | null }).plan ?? null } : null}
        isStaff={isStaff}
        requests={requests.count ?? 0}
        messages={msgCount}
        unread={unread.count ?? 0}
      />
      </div>

      {profile?.status === "suspended" && (
        <p className="bg-rose-600 px-3 py-2 text-center text-sm text-white">
          Your account is suspended. You can browse, but you cannot post or comment.
          {/* Dec 9 (SK): the reason and note the team chose in the CMS */}
          {suspendText((profile as { suspend_reason?: string | null }).suspend_reason, (profile as { suspend_note?: string | null }).suspend_note) && (
            <span className="block pt-0.5 opacity-95">
              Reason: {suspendText((profile as { suspend_reason?: string | null }).suspend_reason, (profile as { suspend_note?: string | null }).suspend_note)}
            </span>
          )}
        </p>
      )}

          </>
        }
      >
        {children}
      </NavPending>
      <ToastHost />
      <RemovedNote />
      <TaskToastHost />
      <SelectEnhancer />
      <ViewTracker />
      <ExitMotion />
      <SpeedReport />
      <PrefetchIntent />
      <StaleActionWatch />
      <SafetyHost leave={(await safetyCfg()).leave} member={!!userId} />
      <CookieHost member={!!userId} />
      <StayWarm />
      <Presence userId={userId} />

      <HideOn paths={["/feed"]}>
        <div className="zip" style={{ display: "contents" }}>
        {/* Update 74: a dark navy footer with a red Canadian line on top */}
        <footer className="big sitefooter">
          <div className="wrap fgrid">
            <div className="fbrand">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className="lgfull" src="/brand/smb-circle-logo-on-dark.png" alt="SMB Circle" width={234} height={60} />
              <p>A place for small business owners and entrepreneurs to connect and trade experience, tools and advice, from financing to expansion.</p>
              {!userId && <Link className="fjoin" href="/auth/sign-up">Join free</Link>}
            </div>
            <nav aria-label="SMB Circle">
              <h3>SMB Circle</h3>
              {FOOTER_HUB.map(([label, href]) => (
                <Link key={href} href={href}>{label}</Link>
              ))}
            </nav>
            <nav aria-label="Help and policies">
              <h3>Help and policies</h3>
              {FOOTER_HELP.map(([label, href]) => (
                <Link key={href} href={href}>{label}</Link>
              ))}
              <CookieButton />
            </nav>
            <nav aria-label="CanadianSME Events">
              <h3>CanadianSME Events</h3>
              {EVENTS.map((e) => (
                <a key={e.href} href={e.href} target="_blank" rel="noreferrer">
                  {e.label}<span className="sr-only"> (opens in a new tab)</span>
                </a>
              ))}
            </nav>
            <div className="fcontact">
              <h3>Contact</h3>
              <span className="fline"><Ic n="pin" s={15} />{CONTACT.address}</span>
              {CONTACT.phones.map((p) => (
                <a key={p} className="fline" href={`tel:${p.replace(/\s/g, "")}`}><Ic n="phone" s={15} />{p}</a>
              ))}
              {CONTACT.emails.map((e) => (
                <a key={e} className="fline" href={`mailto:${e}`}><Ic n="mail" s={15} />{e}</a>
              ))}
            </div>
          </div>
          <div className="wrap"><div className="fbar">
            <span>© {new Date().getFullYear()} Cmarketing Inc. All rights reserved. SMB Circle is part of CanadianSME.</span>
            <span className="fca">
              <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path fill="#E11D2E" d="M12 1.5l1.7 3.6 2-1-.7 4.3 2.8-2.4.7 1.8 3-.6-1.1 3.2 1.7 1-4.6 3.8.5 1.6-4.6-.6.1 4.4h-1.6l.1-4.4-4.6.6.5-1.6L3 12.4l1.7-1-1.1-3.2 3 .6.7-1.8 2.8 2.4-.7-4.3 2 1z" /></svg>
              Made in Canada for Canadian small businesses
            </span>
          </div></div>
        </footer>
        </div>
      </HideOn>

      {/* room for the Messaging bar at the end of the page; under the footer it takes the footer's colour (footer.css) */}
      {profile && userId && <div aria-hidden className="dockspace hidden h-12 md:block" />}
      {profile && userId && <MessagingDock me={{ id: profile.id, full_name: profile.full_name, avatar_url: profile.avatar_url }} threads={threads} unread={inbox.count ?? 0} />}
      <MapleDockPanel />
      <MapleTab />
      <MapleCompanion />
      <ContentWarningHost me={userId && profile ? userId : null} />
    </div>
  );
  // Updates 46 to 48: Maple, the AI assistant, on every page
  const withMaple = !mapleLive ? shell : (
    <MapleProvider
      member={!!(userId && profile)}
      first={(profile?.full_name ?? "").trim().split(/\s+/)[0] ?? ""}
      isNew={!!profile && Date.now() - new Date(profile.created_at).getTime() < 7 * 86_400_000}
      plan={(["plus", "advisor"] as const).find((x) => x === (profile as { plan?: string } | null)?.plan) ?? "free"}
      settings={maple}
    >
      {shell}
    </MapleProvider>
  );
  // live updates: the bell, Messaging, requests and post counts change as they happen (migration 0082)
  const live = <LiveProvider me={userId && profile ? userId : null}>{withMaple}</LiveProvider>;
  return ready ? <ReadyProvider me={ready} website={signupSite} autoOpen={autoOpen} mapleFirst={mapleFirst}>{live}</ReadyProvider> : live;
}
