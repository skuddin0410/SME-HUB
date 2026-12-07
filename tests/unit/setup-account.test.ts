import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const TOKEN = "A".repeat(20) + "b".repeat(20) + "_-9"; // 43 base64url characters
const HASH = createHash("sha256").update(TOKEN).digest("hex");
const UID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const EXPIRED = "This link has expired or was already used. Ask the SMB Circle team for a new one.";

const s = vi.hoisted(() => ({
  link: { used: false, expired: false } as { used: boolean; expired: boolean } | null,
  calls: [] as { name: string; args: Record<string, unknown> }[],
  updates: [] as Record<string, unknown>[],
  failPassword: false,
  signedIn: null as string | null,
  hits: new Map<string, number>(),
  finishArgs: null as null | { input: Record<string, unknown> },
  meta: { first_name: "Priya", last_name: "Raman", full_name: "Priya Raman", business_name: "Maple Bakery", province: "Ontario", website: "https://maplebakery.ca" } as Record<string, unknown>,
}));

vi.mock("@/lib/supabase/service", () => ({
  serviceClient: () => ({
    rpc: async (name: string, args: Record<string, unknown>) => {
      s.calls.push({ name, args });
      const mine = args.p_hash === HASH && s.link;
      if (name === "setup_link_peek") return { data: mine ? [{ user_id: UID, email: "priya@maplebakery.ca", full_name: "Priya Raman", ok: !s.link!.used && !s.link!.expired }] : [], error: null };
      if (name === "setup_link_use") {
        if (!mine || s.link!.used || s.link!.expired) return { data: null, error: null };
        s.link!.used = true;
        return { data: UID, error: null };
      }
      if (name === "setup_link_unuse") { if (mine) s.link!.used = false; return { data: null, error: null }; }
      return { data: null, error: { message: "unknown" } };
    },
    auth: {
      admin: {
        getUserById: async () => ({ data: { user: { id: UID, email: "priya@maplebakery.ca", user_metadata: { ...s.meta }, last_sign_in_at: s.signedIn } }, error: null }),
        updateUserById: async (_id: string, attrs: Record<string, unknown>) => {
          if (attrs.password && s.failPassword) return { data: null, error: { message: "boom" } };
          s.updates.push(attrs);
          if (attrs.user_metadata) s.meta = attrs.user_metadata as Record<string, unknown>;
          return { data: {}, error: null };
        },
      },
    },
  }),
}));
vi.mock("@/lib/auth/password", async (orig) => ({ ...(await orig<typeof import("@/lib/auth/password")>()), isBreached: async () => false }));
vi.mock("@/lib/auth/finish", () => ({
  TERMS_WORDING: "terms",
  NEWSLETTER_WORDING: "news",
  finishFor: async (_db: unknown, userId: string, input: Record<string, unknown>, saveMeta: (d: Record<string, string>) => Promise<boolean>) => {
    expect(userId).toBe(UID);
    s.finishArgs = { input };
    const ok = await saveMeta({ terms_at: "2026-11-30T12:00:00.000Z", terms_wording: "terms", ...(input.newsletter ? { newsletter: "true" } : {}) });
    return ok ? { ok: true } : { ok: false, form: "no" };
  },
}));

const rate = async (key: string, max: number) => {
  const n = (s.hits.get(key) ?? 0) + 1;
  s.hits.set(key, n);
  return n <= max;
};
const setup = () => import("@/lib/auth/setup");
const good = { token: TOKEN, password: "Bakery-ovens-2026", confirm: "Bakery-ovens-2026", terms: true, newsletter: false };

beforeEach(() => {
  s.link = { used: false, expired: false };
  s.calls = [];
  s.updates = [];
  s.failPassword = false;
  s.signedIn = null;
  s.hits = new Map();
  s.finishArgs = null;
  s.meta = { first_name: "Priya", last_name: "Raman", full_name: "Priya Raman", business_name: "Maple Bakery", province: "Ontario", website: "https://maplebakery.ca" };
});

describe("set-up links for imported owners", () => {
  it('a bad, used or expired token shows "This link has expired or was already used. Ask the SMB Circle team for a new one." and no form', async () => {
    const { peekSetup, setUpFor } = await setup();
    expect(await peekSetup("short")).toEqual({ ok: false, error: EXPIRED });
    expect(await peekSetup("Z".repeat(43))).toEqual({ ok: false, error: EXPIRED });
    expect(await peekSetup(TOKEN)).toEqual({ ok: true, first: "Priya", email: "priya@maplebakery.ca", needsProvince: false });
    s.link = { used: true, expired: false };
    expect(await peekSetup(TOKEN)).toEqual({ ok: false, error: EXPIRED });
    expect(await setUpFor(good, "1.2.3.4", rate)).toEqual({ ok: false, error: EXPIRED });
    s.link = { used: false, expired: true };
    expect(await setUpFor(good, "1.2.3.4", rate)).toEqual({ ok: false, error: EXPIRED });
    expect(s.updates).toEqual([]);
  });

  it("a set-up link stops working once the owner has logged in another way (password reset or Google)", async () => {
    const { peekSetup, setUpFor } = await setup();
    s.signedIn = "2026-12-01T09:00:00Z";
    expect(await peekSetup(TOKEN)).toEqual({ ok: false, error: EXPIRED });
    expect(await setUpFor(good, "ip", rate)).toEqual({ ok: false, error: EXPIRED });
    expect(s.calls.map((c) => c.name)).not.toContain("setup_link_use");
    expect(s.updates).toEqual([]);
  });

  it("a weak password, a mismatch or no Terms tick are refused without using the link", async () => {
    const { setUpFor } = await setup();
    expect(await setUpFor({ ...good, password: "short", confirm: "short" }, "ip", rate)).toEqual({ ok: false, error: "Choose a stronger password. Follow the tips below.", field: "password" });
    expect(await setUpFor({ ...good, confirm: "Bakery-ovens-2025" }, "ip", rate)).toEqual({ ok: false, error: "The passwords don’t match.", field: "confirm" });
    expect(await setUpFor({ ...good, terms: false }, "ip", rate)).toEqual({ ok: false, error: "Please tick the box to agree to the Terms and Community guidelines.", field: "terms" });
    expect(s.calls.map((c) => c.name)).not.toContain("setup_link_use");
    expect(s.link!.used).toBe(false);
  });

  it("a good submit uses the link once, sets the password with the service key, saves terms_at/terms_wording (and the newsletter consent only when ticked) through finishFor, and returns the email", async () => {
    const { setUpFor } = await setup();
    expect(await setUpFor(good, "ip", rate)).toEqual({ ok: true, email: "priya@maplebakery.ca" });
    expect(s.calls.filter((c) => c.name === "setup_link_use")).toEqual([{ name: "setup_link_use", args: { p_hash: HASH } }]);
    expect(s.updates.find((u) => u.password)).toEqual({ password: "Bakery-ovens-2026" });
    expect(s.finishArgs?.input).toEqual({ first: "Priya", last: "Raman", business: "Maple Bakery", website: "https://maplebakery.ca", province: "Ontario", terms: true, newsletter: false });
    expect(s.meta).toMatchObject({ first_name: "Priya", business_name: "Maple Bakery", terms_wording: "terms", terms_at: "2026-11-30T12:00:00.000Z" });
    expect(s.meta.newsletter).toBeUndefined();
    // the link is now used
    expect(await setUpFor(good, "ip", rate)).toEqual({ ok: false, error: EXPIRED });

    s.link = { used: false, expired: false };
    await setUpFor({ ...good, newsletter: true }, "ip", rate);
    expect(s.meta.newsletter).toBe("true");
    // the token itself is never sent to the database
    expect(JSON.stringify(s.calls)).not.toContain(TOKEN);
  });

  it("an owner whose details hold a province code (ON) is saved with the full name finishFor expects (Ontario)", async () => {
    const { setUpFor } = await setup();
    s.meta = { ...s.meta, province: "ON" };
    expect(await setUpFor(good, "ip", rate)).toEqual({ ok: true, email: "priya@maplebakery.ca" });
    expect(s.finishArgs?.input.province).toBe("Ontario");
  });

  it("an owner added without a province (CMS Add a business) is asked for one; the link isn't used until they choose", async () => {
    const { peekSetup, setUpFor } = await setup();
    s.meta = { ...s.meta, province: "" };
    expect(await peekSetup(TOKEN)).toMatchObject({ ok: true, needsProvince: true });
    expect(await setUpFor(good, "1.2.3.4", rate)).toEqual({ ok: false, error: "Choose your province or territory.", field: "province" });
    expect(s.link!.used).toBe(false);
    expect(s.calls.some((c) => c.name === "setup_link_use")).toBe(false);
    const res = await setUpFor({ ...good, province: "Quebec" }, "1.2.3.4", rate);
    expect(res).toEqual({ ok: true, email: "priya@maplebakery.ca" });
    expect(s.finishArgs?.input.province).toBe("Quebec");
  });

  it("an owner who already has a province isn't asked, and a province sent anyway doesn't replace it", async () => {
    const { peekSetup, setUpFor } = await setup();
    expect(await peekSetup(TOKEN)).toMatchObject({ ok: true, needsProvince: false });
    await setUpFor({ ...good, province: "Yukon" }, "1.2.3.4", rate);
    expect(s.finishArgs?.input.province).toBe("Ontario");
  });

  it("if setting the password fails, the link is released (setup_link_unuse) so it can be tried again", async () => {
    const { setUpFor } = await setup();
    s.failPassword = true;
    expect(await setUpFor(good, "ip", rate)).toEqual({ ok: false, error: "We couldn’t save your password. Try again in a minute.", field: "password" });
    expect(s.calls.map((c) => c.name)).toContain("setup_link_unuse");
    expect(s.link!.used).toBe(false);
    s.failPassword = false;
    expect(await setUpFor(good, "ip", rate)).toEqual({ ok: true, email: "priya@maplebakery.ca" });
  });

  it("the 21st try from one address in an hour is refused", async () => {
    const { setUpFor } = await setup();
    for (let i = 0; i < 20; i++) await setUpFor({ ...good, terms: false }, "5.6.7.8", rate);
    expect(await setUpFor(good, "5.6.7.8", rate)).toEqual({ ok: false, error: "Too many tries. Wait an hour, then try again." });
    expect(s.link!.used).toBe(false);
    expect(s.hits.has("setup:5.6.7.8")).toBe(true);
  });
});
