import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Dec 3 (SK): "Message business" goes to Messages. One conversation per business: a second message continues the open one,
 * and the sender lands on it in Messages (/messages?biz=<id>), where the business's owner and team see it too.
 */
const COMPANY = "11111111-1111-4111-8111-111111111111";
const ME = "22222222-2222-4222-8222-222222222222";
const OPEN = "33333333-3333-4333-8333-333333333333";

const s = vi.hoisted(() => ({
  inquiries: [] as { id: string; company_id: string; sender_id: string; status: string; last_at: string }[],
  messages: [] as { inquiry_id: string; author_id: string; body: string }[],
  insertError: null as string | null,
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: (to: string) => { throw new Error(`REDIRECT ${to}`); }, notFound: () => { throw new Error("NOT_FOUND"); } }));

function table(name: string) {
  const filters: [string, string, unknown][] = [];
  let inserted: Record<string, unknown> | null = null;
  const q = {
    select: () => q,
    eq: (k: string, v: unknown) => (filters.push(["eq", k, v]), q),
    neq: (k: string, v: unknown) => (filters.push(["neq", k, v]), q),
    order: () => q,
    limit: () => q,
    insert: (row: Record<string, unknown>) => {
      inserted = row;
      return q;
    },
    maybeSingle: async () => {
      const rows = s.inquiries.filter((r) => filters.every(([op, k, v]) => (op === "eq" ? (r as Record<string, unknown>)[k] === v : (r as Record<string, unknown>)[k] !== v)));
      return { data: rows[0] ?? null, error: null };
    },
    single: async () => {
      if (s.insertError) return { data: null, error: { message: s.insertError } };
      if (name === "business_inquiries") {
        const row = { id: "44444444-4444-4444-8444-444444444444", status: "open", last_at: "", ...(inserted as object) } as (typeof s.inquiries)[number];
        s.inquiries.push(row);
        return { data: { id: row.id }, error: null };
      }
      s.messages.push(inserted as (typeof s.messages)[number]);
      return { data: { id: "m1", created_at: "2026-12-03T00:00:00Z" }, error: null };
    },
    then: (ok: (v: { error: { message: string } | null }) => unknown) => {
      if (inserted && name === "business_inquiry_messages") {
        if (s.insertError) return Promise.resolve({ error: { message: s.insertError } }).then(ok);
        s.messages.push(inserted as (typeof s.messages)[number]);
      }
      return Promise.resolve({ error: null }).then(ok);
    },
  };
  return q;
}

vi.mock("@/lib/hub", () => ({
  requireUser: async () => ({ supabase: { from: table }, userId: ME, profile: { id: ME } }),
  requireStaff: async () => { throw new Error("not used"); },
  slugify: (x: string) => x,
}));

const form = (body: string, kind = "message") => {
  const f = new FormData();
  f.set("company_id", COMPANY);
  f.set("body", body);
  f.set("kind", kind);
  return f;
};

beforeEach(() => {
  s.inquiries = [];
  s.messages = [];
  s.insertError = null;
});

describe("Message business goes to Messages", () => {
  it("the first message starts a conversation and opens it in Messages", async () => {
    const { sendInquiry } = await import("@/app/(hub)/business-actions");
    await expect(sendInquiry({}, form("Hello, do you cater weddings?"))).rejects.toThrow("REDIRECT /messages?biz=44444444-4444-4444-8444-444444444444");
    expect(s.inquiries).toHaveLength(1);
    expect(s.messages).toEqual([{ inquiry_id: "44444444-4444-4444-8444-444444444444", author_id: ME, body: "Hello, do you cater weddings?" }]);
  });

  it("a second message continues the open conversation with that business", async () => {
    s.inquiries.push({ id: OPEN, company_id: COMPANY, sender_id: ME, status: "answered", last_at: "" });
    const { sendInquiry } = await import("@/app/(hub)/business-actions");
    await expect(sendInquiry({}, form("One more question"))).rejects.toThrow(`REDIRECT /messages?biz=${OPEN}`);
    expect(s.inquiries).toHaveLength(1);
    expect(s.messages[0]).toMatchObject({ inquiry_id: OPEN, body: "One more question" });
  });

  it("a closed conversation isn't reused: a new one starts", async () => {
    s.inquiries.push({ id: OPEN, company_id: COMPANY, sender_id: ME, status: "closed", last_at: "" });
    const { sendInquiry } = await import("@/app/(hub)/business-actions");
    await expect(sendInquiry({}, form("Back again"))).rejects.toThrow("REDIRECT /messages?biz=44444444");
    expect(s.inquiries).toHaveLength(2);
  });

  it("an empty message is refused and nothing is sent", async () => {
    const { sendInquiry } = await import("@/app/(hub)/business-actions");
    expect(await sendInquiry({}, form("   "))).toEqual({ error: "Write your message first." });
    expect(s.inquiries).toEqual([]);
  });

  it("a reply in Messages to a closed conversation says it's closed", async () => {
    const { sendBizMessage } = await import("@/app/(hub)/business-actions");
    s.insertError = "this conversation is closed";
    expect(await sendBizMessage(OPEN, "hello")).toEqual({ error: "This conversation is closed." });
    s.insertError = null;
    expect(await sendBizMessage(OPEN, "hello")).toEqual({ id: "m1", created_at: "2026-12-03T00:00:00Z" });
    expect(await sendBizMessage(OPEN, "  ")).toEqual({ error: "Write your message first." });
  });
});
