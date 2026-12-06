import Link from "next/link";
import { ChevronRight, MessageSquareText } from "lucide-react";
import { AUTHOR_FIELDS, requireUser, type Author } from "@/lib/hub";
import { AvatarImg } from "@/components/hub-client";
import { ConnectButton, Invitations, Suggestions, type Person } from "@/components/network-client";
import { GroupsCard, SocialCard } from "@/components/rails";
import { IntroAnswer } from "@/components/profile-extras";
import { InviteActions } from "@/components/zip/invite-actions";

export const metadata = { title: "My connections", robots: { index: false } };

type Row = { requester_id: string; addressee_id: string; status: "pending" | "accepted"; created_at: string; reminded_at?: string | null; requester: Author; addressee: Author };
type Ended = { addressee_id: string; outcome: "accepted" | "declined" | "withdrawn"; sent_at: string; ended_at: string; addressee: Author | null };
const day = (d: string) => new Date(d).toLocaleDateString("en-CA", { month: "short", day: "numeric", year: "numeric" });
const OUTCOME: Record<Ended["outcome"], [string, string]> = { accepted: ["Accepted", "bg-emerald-100 text-emerald-800"], declined: ["Declined", "bg-rose-100 text-rose-800"], withdrawn: ["Withdrawn", "bg-zinc-200 text-zinc-700"] };

export default async function NetworkPage() {
  const { supabase, userId, profile } = await requireUser();
  const [linksRes, peopleRes, groupsRes] = await Promise.all([
    supabase
      .from("connections")
      .select(
        `requester_id, addressee_id, status, created_at, reminded_at, requester:profiles!connections_requester_id_fkey(${AUTHOR_FIELDS}), addressee:profiles!connections_addressee_id_fkey(${AUTHOR_FIELDS})`,
      )
      .order("created_at", { ascending: false }),
    supabase.from("profiles").select(`${AUTHOR_FIELDS}, location`).neq("id", userId).order("created_at", { ascending: false }).limit(60),
    supabase.from("group_members").select("group_id", { count: "exact", head: true }).eq("user_id", userId),
  ]);
  const rows = (linksRes.data ?? []) as unknown as Row[];
  // people asking me to introduce them to one of my connections
  const introRows = (
    await supabase
      .from("intro_requests")
      .select("id, note, requester:profiles!intro_requests_requester_id_fkey(id, full_name), target:profiles!intro_requests_target_id_fkey(id, full_name)")
      .eq("via_id", userId)
      .eq("status", "pending")
      .order("created_at", { ascending: false })
  ).data as unknown as { id: string; note: string; requester: { id: string; full_name: string }; target: { id: string; full_name: string } }[] | null;
  const incoming = rows.filter((r) => r.status === "pending" && r.addressee_id === userId).map((r) => r.requester);
  const sentRows = rows.filter((r) => r.status === "pending" && r.requester_id === userId);
  const sent = sentRows.map((r) => r.addressee);
  // Update 64 (review item 15): invitations that ended in the last 90 days (empty until migration 0091 is applied)
  const endedRes = await supabase
    .from("invitation_log")
    .select(`addressee_id, outcome, sent_at, ended_at, addressee:profiles!invitation_log_addressee_id_fkey(${AUTHOR_FIELDS})`)
    .eq("requester_id", userId)
    .gte("ended_at", new Date(Date.now() - 90 * 86_400_000).toISOString())
    .order("ended_at", { ascending: false })
    .limit(50);
  const ended = (endedRes.error ? [] : (endedRes.data ?? [])) as unknown as Ended[];
  const pendingIds = new Set(sentRows.map((r) => r.addressee_id));
  const connected = rows.filter((r) => r.status === "accepted").map((r) => (r.requester_id === userId ? r.addressee : r.requester));

  const linked = new Set(rows.map((r) => (r.requester_id === userId ? r.addressee_id : r.requester_id)));
  const everyone = ((peopleRes.data ?? []) as Person[]).filter((p) => !linked.has(p.id));
  const city = profile?.location?.split(",")[0]?.trim();
  const nearby = city ? everyone.filter((p) => p.location?.toLowerCase().includes(city.toLowerCase())) : [];
  const nearbyIds = new Set(nearby.map((p) => p.id));
  const others = everyone.filter((p) => !nearbyIds.has(p.id));

  const stat = "flex-1 rounded px-2 py-1 transition-colors hover:bg-muted";
  const manage = "flex items-center justify-between rounded px-3 py-2 text-sm font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground";

  return (
    <div className="hubw grid items-start gap-6 py-6 lg:grid-cols-[20rem_minmax(0,1fr)]">
      <aside className="rail hidden space-y-2 lg:block">
        <section className="panel p-4">
          <h1 className="text-xl font-semibold">Network overview</h1>
          <div className="mt-3 flex gap-1">
            <a href="#sent" className={stat}>
              <span className="block text-2xl font-normal">{sent.length}</span>
              <span className="text-xs font-semibold">Invites sent</span>
            </a>
            <a href="#connections" className={stat}>
              <span className="block text-2xl font-normal">{connected.length}</span>
              <span className="text-xs font-semibold">Connections</span>
            </a>
            <Link href="/groups" className={stat}>
              <span className="block text-2xl font-normal">{groupsRes.count ?? 0}</span>
              <span className="text-xs font-semibold">Groups</span>
            </Link>
          </div>
        </section>
        <section className="panel py-2">
          {[
            ["Find members", "/members"],
            ["Messages", "/messages"],
            ["Explore businesses", "/businesses"],
          ].map(([label, href]) => (
            <Link key={href} href={href} className={manage}>
              {label}
              <ChevronRight className="h-4 w-4" />
            </Link>
          ))}
        </section>
        <GroupsCard />
        <SocialCard />
      </aside>

      <main className="flex min-w-0 flex-col gap-2">
        <Invitations people={incoming} />

        {(introRows ?? []).length > 0 && (
          <section className="panel" aria-labelledby="intros">
            <h2 id="intros" className="px-4 py-3 text-base font-semibold">Introduction requests ({introRows!.length})</h2>
            {introRows!.map((r) => (
              <div key={r.id} className="flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3">
                <p className="min-w-0 text-sm">
                  <Link href={`/members/${r.requester.id}`} className="font-semibold hover:underline">{r.requester.full_name}</Link> would like to meet{" "}
                  <Link href={`/members/${r.target.id}`} className="font-semibold hover:underline">{r.target.full_name}</Link>.
                  <span className="mt-1 block text-muted-foreground">{r.note}</span>
                </p>
                <IntroAnswer id={r.id} />
              </div>
            ))}
          </section>
        )}

        {nearby.length > 0 && <Suggestions title={`People you may know in ${city}`} people={nearby} signedIn visible={4} />}
        <Suggestions title={nearby.length ? "More people on SMB Circle" : "People you may know"} people={others} signedIn />

        {(sent.length > 0 || ended.length > 0) && (
          <section id="sent" className="panel scroll-mt-24">
            <h2 className="px-4 py-3 text-base font-semibold">Invitations you sent ({sent.length} pending)</h2>
            {sentRows.map((r) => {
              const p = r.addressee;
              return (
                <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3">
                  <Link href={`/members/${p.id}`} className="flex min-w-0 items-center gap-3">
                    <AvatarImg person={p} size={48} />
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold hover:underline">{p.full_name}</span>
                      <span className="block truncate text-xs text-muted-foreground">Sent {day(r.created_at)}{p.headline ? ` · ${p.headline}` : ""}</span>
                    </span>
                  </Link>
                  <InviteActions id={p.id} name={p.full_name.split(" ")[0] || "them"} canRemind={Date.parse(r.created_at) < Date.now() - 7 * 86_400_000} reminded={!!r.reminded_at} />
                </div>
              );
            })}
            {ended.filter((e) => e.addressee && !pendingIds.has(e.addressee_id)).map((e) => (
              <div key={`${e.addressee_id}-${e.ended_at}`} className="flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3 opacity-90">
                <Link href={`/members/${e.addressee_id}`} className="flex min-w-0 items-center gap-3">
                  <AvatarImg person={e.addressee!} size={48} />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold hover:underline">{e.addressee!.full_name}</span>
                    <span className="block truncate text-xs text-muted-foreground">Sent {day(e.sent_at)} · {OUTCOME[e.outcome][0].toLowerCase()} {day(e.ended_at)}</span>
                  </span>
                </Link>
                <span className="flex items-center gap-2">
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${OUTCOME[e.outcome][1]}`}>{OUTCOME[e.outcome][0]}</span>
                  {e.outcome === "accepted" && <Link href={`/messages?with=${e.addressee_id}`} className="text-xs font-semibold text-blue-700 hover:underline">Message</Link>}
                  {e.outcome === "withdrawn" && !linked.has(e.addressee_id) && <ConnectButton otherId={e.addressee_id} initial="none" signedIn />}
                </span>
              </div>
            ))}
            <p className="border-t px-4 py-2 text-xs text-muted-foreground">One reminder per invitation, 7 days after you send it. You can’t send a second invitation to someone while one is pending.</p>
          </section>
        )}

        <section id="connections" className="panel scroll-mt-24">
          <h2 className="px-4 py-3 text-base font-semibold">Your connections ({connected.length})</h2>
          {connected.length === 0 && (
            <p className="border-t px-4 py-8 text-center text-sm text-muted-foreground">
              No connections yet. Press Connect on anyone above and they will get an invitation.
            </p>
          )}
          {connected.map((p) => (
            <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3 transition-colors hover:bg-muted/50">
              <Link href={`/members/${p.id}`} className="flex min-w-0 items-center gap-3">
                <AvatarImg person={p} size={56} />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold hover:underline">{p.full_name}</span>
                  <span className="block truncate text-xs text-muted-foreground">{p.headline}</span>
                </span>
              </Link>
              <Link
                href={`/messages?with=${p.id}`}
                className="press inline-flex items-center gap-1.5 rounded-xl border border-primary px-4 py-1.5 text-sm font-semibold text-primary transition-colors hover:bg-primary/10"
              >
                <MessageSquareText className="h-4 w-4" />
                Message
              </Link>
            </div>
          ))}
        </section>
      </main>
    </div>
  );
}
