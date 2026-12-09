import { AUTHOR_FIELDS, requireUser, type Author } from "@/lib/hub";
import { MessagingApp, type BizThread, type Msg } from "@/components/messages-client";
import "@/styles/bizmsg.css";
import "@/styles/zip.css";
import "@/styles/zip-extra.css";

export const metadata = { title: "Messaging", robots: { index: false } };

type Conn = { requester_id: string; requester: Author; addressee: Author };
type Row = Msg & { sender: Author; recipient: Author };

export default async function MessagesPage({ searchParams }: { searchParams: Promise<{ with?: string; text?: string; biz?: string; show?: string }> }) {
  const { with: withParam, text = "", biz: bizParam, show } = await searchParams;
  const { supabase, userId, profile } = await requireUser();

  const [recent, conns, safety, inquiries] = await Promise.all([
    supabase
      .from("messages")
      .select(
        `id, sender_id, recipient_id, body, created_at, read_at, file_path, file_name, file_size, file_type, sender:profiles!messages_sender_id_fkey(${AUTHOR_FIELDS}), recipient:profiles!messages_recipient_id_fkey(${AUTHOR_FIELDS})`,
      )
      .order("created_at", { ascending: false })
      .limit(500),
    supabase
      .from("connections")
      .select(
        `requester_id, requester:profiles!connections_requester_id_fkey(${AUTHOR_FIELDS}), addressee:profiles!connections_addressee_id_fkey(${AUTHOR_FIELDS})`,
      )
      .eq("status", "accepted"),
    supabase.from("safety_config").select("words").eq("id", 1).maybeSingle(),
    // Dec 3 (SK): business conversations, for the person who wrote and for the business's owner and team (RLS: biz_can inbox)
    supabase
      .from("business_inquiries")
      .select(
        `id, kind, status, last_at, sender_id, company:companies!business_inquiries_company_id_fkey(id, name, slug, logo_url), customer:profiles!business_inquiries_sender_id_fkey(${AUTHOR_FIELDS}), messages:business_inquiry_messages(id, body, as_business, author_id, created_at, file_path, file_name, file_size, file_type)`,
      )
      .order("last_at", { ascending: false })
      .limit(100),
  ]);
  const rows = (recent.data ?? []) as unknown as Row[];

  // everyone the viewer can talk to: current connections plus anyone already in the inbox
  const people = new Map<string, Author>();
  for (const c of (conns.data ?? []) as unknown as Conn[]) {
    const other = c.requester_id === userId ? c.addressee : c.requester;
    people.set(other.id, other);
  }
  for (const r of rows) {
    const other = r.sender_id === userId ? r.recipient : r.sender;
    if (other && !people.has(other.id)) people.set(other.id, other);
  }
  type BizRow = Omit<BizThread, "mine"> & { sender_id: string };
  const biz: BizThread[] = ((inquiries.data ?? []) as unknown as BizRow[])
    .filter((b) => b.company && b.customer)
    .map(({ sender_id, ...b }) => ({ ...b, mine: sender_id === userId, messages: [...(b.messages ?? [])].sort((x, y) => x.created_at.localeCompare(y.created_at)) }));
  const startBiz = bizParam && biz.some((b) => b.id === bizParam) ? bizParam : null;
  const messages: Msg[] = rows.map(({ id, sender_id, recipient_id, body, created_at, read_at, file_path, file_name, file_size, file_type }) => ({ id, sender_id, recipient_id, body, created_at, read_at, file_path, file_name, file_size, file_type }));
  const startWith = withParam && people.has(withParam) ? withParam : null;
  // CMS Phase 6b: which of these people are on the SMB Circle team (checked here, on the server)
  const others = [...people.keys()];
  const { data: teamRows } = others.length ? await supabase.rpc("team_ids", { p_ids: others.slice(0, 500) }) : { data: [] };
  const teamIds = ((teamRows ?? []) as (string | { team_ids: string })[]).map((x) => (typeof x === "string" ? x : x.team_ids));
  const me: Author = {
    id: userId,
    full_name: profile?.full_name ?? "You",
    headline: profile?.headline ?? "",
    avatar_url: profile?.avatar_url ?? null,
    member_type: profile?.member_type ?? "owner",
  };

  return (
    <div className="zip">
      <div className="wrap" style={{ paddingTop: 20, paddingBottom: 40 }}>
        <div className="pagehead">
          <h1>Messages</h1>
          <p className="muted">Private conversations with your connections, and messages to and from businesses.</p>
        </div>
        <MessagingApp me={me} people={[...people.values()]} initialMessages={messages} startWith={startBiz ? `b:${startBiz}` : startWith} prefill={text} initialBiz={biz} startFilter={show === "business" ? "business" : undefined} teamIds={teamIds} scamWords={((safety.data as { words?: string[] } | null)?.words) ?? []} />
      </div>
    </div>
  );
}
