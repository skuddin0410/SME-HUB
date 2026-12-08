import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeDb } from "./fixtures/fake-supabase";
import { goodRow, makeWorkbook } from "./fixtures/xlsx";

const LISTS = {
  categories: ["Food & Drink", "Finance, Accounting & Insurance", "Retail & Shops"],
  specialities: { "Food & Drink": ["Bakeries", "Cafés and coffee shops"], "Finance, Accounting & Insurance": ["Bookkeeping"], "Retail & Shops": ["Gift shops"] },
};
const ADMIN = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const PUBLIC = "https://kjxbjqcmtjopamxyojzs.supabase.co/storage/v1/object/public/media/";

type User = { id: string; email: string; user_metadata: Record<string, unknown>; app_metadata: Record<string, unknown>; last_sign_in_at: string | null; password?: string };
const state = vi.hoisted(() => ({
  db: null as unknown as FakeDb,
  service: null as unknown,
  role: "admin" as "admin" | "moderator",
  users: new Map<string, User>(),
  created: [] as Record<string, unknown>[],
  deleted: [] as string[],
  removed: [] as string[],
  failEmail: "" as string,
  copying: 0,
  mostCopying: 0,
  uploaded: [] as string[],
}));

const site = vi.hoisted(() => ({ calls: [] as string[], fail: null as string | null }));
vi.mock("@/lib/site-autofill", () => ({
  autofillFromSite: async (raw: string) => {
    site.calls.push(raw);
    if (site.fail) throw new Error(site.fail);
    return { fields: { instagram: "https://www.instagram.com/maplebakeryto", phone: "416-555-0134" }, usedAi: false, site: "maplebakery.ca" };
  },
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/cms", () => ({
  requireCms: async () => ({ supabase: state.db.client(), userId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", profile: { full_name: "Ryan Admin" } }),
}));
vi.mock("@/lib/business-server", () => ({ getBusinessSettings: async () => ({ categories: ["Food & Drink", "Finance, Accounting & Insurance", "Retail & Shops"] }) }));
vi.mock("@/lib/supabase/service", () => ({ serviceClient: () => state.service }));
vi.mock("@/lib/import/images", () => ({
  probeImage: async (url: string) => ({ url }),
  probeAll: async (links: string[]) => new Map(links.map((l) => [l, { url: l }])),
  copyImage: async (admin: { storage: { from: (b: string) => { upload: (p: string, b: Buffer, o: object) => Promise<unknown>; getPublicUrl: (p: string) => { data: { publicUrl: string } } } } }, _url: string, path: string) => {
    state.copying++;
    state.mostCopying = Math.max(state.mostCopying, state.copying);
    await new Promise((r) => setTimeout(r, 2));
    state.copying--;
    await admin.storage.from("media").upload(path, Buffer.from("png"), {});
    return { url: admin.storage.from("media").getPublicUrl(path).data.publicUrl };
  },
}));

const actions = () => import("@/app/cms/(console)/businesses/import/actions");

function setup() {
  const db = new FakeDb();
  state.db = db;
  state.role = "admin";
  state.users = new Map();
  state.created = [];
  state.deleted = [];
  state.removed = [];
  state.failEmail = "";
  state.copying = 0;
  state.mostCopying = 0;
  state.uploaded = [];
  const hits = new Map<string, number>();
  db.tables.specialities = Object.entries(LISTS.specialities).flatMap(([industry, names]) => names.map((name) => ({ industry, name, sort: 0 })));
  db.rpcs = {
    is_admin: () => ({ data: state.role === "admin" }),
    rate_hit: (a) => {
      const n = (hits.get(String(a.p_key)) ?? 0) + 1;
      hits.set(String(a.p_key), n);
      return { data: n <= Number(a.p_max) };
    },
    cms_import_conflicts: () => ({ data: [] }),
    cms_log: () => ({ data: null }),
    cms_setup_status: () => ({ data: [] }),
    cms_import_companies: (a, d) => {
      const rows = d.table("import_rows").filter((r) => r.job_id === a.p_job);
      for (const r of rows) {
        const id = crypto.randomUUID();
        const name = (r.data as { name: string }).name;
        d.table("companies").push({ id, slug: name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""), owner_id: r.user_id });
        Object.assign(r, { company_id: id, status: "created" });
      }
      return { data: rows.length };
    },
    setup_link_new: (a, d) => {
      d.table("owner_setup_links").push({ token_hash: a.p_hash, user_id: a.p_user, job_id: a.p_job });
      return { data: "2026-12-14T12:00:00.000Z" };
    },
    import_stale_jobs: (_a, d) => ({ data: d.table("import_jobs").filter((j) => j.status === "importing" && String(j.started_at) < new Date(Date.now() - 3600e3).toISOString()).map((j) => j.id) }),
    import_clear_old_rows: () => ({ data: 0 }),
  };
  const storage = {
    from: () => ({
      upload: async (path: string) => { state.uploaded.push(path); return { error: null }; },
      list: async (folder: string) => ({ data: state.uploaded.filter((p) => p.startsWith(`${folder}/`)).map((p) => ({ name: p.slice(folder.length + 1) })), error: null }),
      remove: async (paths: string[]) => { state.removed.push(...paths); return { data: paths.map((name) => ({ name })), error: null }; },
      getPublicUrl: (p: string) => ({ data: { publicUrl: PUBLIC + p } }),
    }),
  };
  state.service = {
    rpc: db.client().rpc,
    from: db.client().from,
    storage,
    auth: {
      admin: {
        createUser: async (o: { email: string; user_metadata: Record<string, unknown>; app_metadata: Record<string, unknown> }) => {
          state.created.push(o);
          await new Promise((r) => setTimeout(r, 1)); // a network call: other requests run meanwhile
          if (o.email === state.failEmail || [...state.users.values()].some((u) => u.email === o.email)) return { data: { user: null }, error: { message: "A user with this email address has already been registered" } };
          const u: User = { id: crypto.randomUUID(), email: o.email, user_metadata: o.user_metadata, app_metadata: o.app_metadata, last_sign_in_at: null };
          state.users.set(u.id, u);
          return { data: { user: u }, error: null };
        },
        getUserById: async (id: string) => {
          const u = state.users.get(id);
          return u ? { data: { user: u }, error: null } : { data: { user: null }, error: { message: "User not found" } };
        },
        deleteUser: async (id: string) => { state.deleted.push(id); state.users.delete(id); return { data: {}, error: null }; },
      },
    },
  };
  return db;
}

async function form(rows: Record<string, unknown>[], name = "companies.xlsx") {
  const buf = await makeWorkbook(rows);
  const f = new FormData();
  f.set("file", new File([new Uint8Array(buf)], name));
  return { f, buf };
}

async function staged(n: number, over: (i: number) => Record<string, unknown> = () => ({})) {
  const { checkImport } = await actions();
  const { f } = await form(Array.from({ length: n }, (_, i) => goodRow(i + 1, over(i + 1))));
  const res = await checkImport(f);
  expect(res.issues.filter((i) => i.level === "error")).toEqual([]);
  return res.jobId!;
}

beforeEach(() => { setup(); });
afterEach(() => { vi.restoreAllMocks(); });

describe("bulk import server actions", () => {
  it("a moderator calling any action gets Admins only", async () => {
    const a = await actions();
    state.role = "moderator";
    const { f } = await form([goodRow(1)]);
    const id = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    for (const call of [() => a.checkImport(f), () => a.startImport(id), () => a.runImportChunk(id), () => a.finishImport(id), () => a.cancelImport(id), () => a.newOwnerLink(ADMIN)]) {
      await expect(call()).rejects.toThrow("Admins only");
    }
    expect(state.db.table("import_jobs")).toEqual([]);
  });

  it("checkImport stages rows only when there are no errors, and saves the file's SHA-256", async () => {
    const { checkImport } = await actions();
    const bad = await form([goodRow(1), goodRow(2, { ownerEmail: "not-an-email" })]);
    const r1 = await checkImport(bad.f);
    expect(r1.jobId).toBeNull();
    expect(r1.issues.some((i) => i.level === "error" && i.rowNo === 3)).toBe(true);
    expect(state.db.table("import_jobs")).toEqual([]);
    expect(state.db.table("import_rows")).toEqual([]);

    const good = await form([goodRow(1), goodRow(2)]);
    const r2 = await checkImport(good.f);
    expect(r2.jobId).toMatch(/^[0-9a-f-]{36}$/);
    expect(r2.records).toBe(2);
    const job = state.db.table("import_jobs")[0];
    expect(job).toMatchObject({ status: "checked", file_sha256: createHash("sha256").update(good.buf).digest("hex"), row_count: 2, created_by: ADMIN, created_by_name: "Ryan Admin", draft: false });
    expect(state.db.table("import_rows").map((r) => [r.row_no, (r.data as { ownerEmail: string }).ownerEmail])).toEqual([[2, "priya1@maplebakery.ca"], [3, "priya2@maplebakery.ca"]]);
  });

  it("an email that already has an account, or the same company in the same city, is an error; the same name elsewhere is a warning", async () => {
    const { checkImport } = await actions();
    state.db.rpcs.cms_import_conflicts = () => ({ data: [
      { kind: "email", value: "priya1@maplebakery.ca", detail: null },
      { kind: "company_elsewhere", value: "maplebakery2", detail: "Maple Bakery 2, Ottawa" },
    ] });
    const r = await checkImport((await form([goodRow(1), goodRow(2)])).f);
    expect(r.jobId).toBeNull();
    expect(r.issues).toContainEqual({ rowNo: 2, column: "ownerEmail", level: "error", message: "This email already has an account on SMB Circle." });
    expect(r.issues).toContainEqual({ rowNo: 3, column: "name", level: "warning", message: "A company with this name is already on SMB Circle: Maple Bakery 2, Ottawa. Check it isn't the same one." });
  });

  it("a file hash seen on a done job returns seenBefore", async () => {
    const { checkImport } = await actions();
    const { f, buf } = await form([goodRow(1)]);
    state.db.table("import_jobs").push({ id: "old", status: "done", file_sha256: createHash("sha256").update(buf).digest("hex"), created_at: "2026-11-29T15:00:00.000Z", created_by_name: "Ryan" });
    expect((await checkImport(f)).seenBefore).toEqual({ at: "2026-11-29T15:00:00.000Z", by: "Ryan" });
  });

  it("the 11th check in an hour is refused", async () => {
    const { checkImport } = await actions();
    const { f } = await form([goodRow(1)]);
    for (let i = 0; i < 10; i++) expect((await checkImport(f)).fileError).toBeUndefined();
    const r = await checkImport(f);
    expect(r).toMatchObject({ jobId: null, fileError: "You've checked 10 files in the last hour. Try again later." });
  });

  it('startImport twice at once: one ok, one "This import has already started"', async () => {
    const { startImport } = await actions();
    const id = await staged(1);
    const both = await Promise.all([startImport(id), startImport(id)]);
    expect(both).toContainEqual({ ok: true });
    expect(both).toContainEqual({ error: "This import has already started." });
    expect(state.db.table("import_jobs")[0].status).toBe("importing");
  });

  it("startImport refuses a job over 30 minutes old", async () => {
    const { startImport } = await actions();
    const id = await staged(1);
    state.db.table("import_jobs")[0].created_at = new Date(Date.now() - 31 * 60e3).toISOString();
    expect(await startImport(id)).toEqual({ error: "This check is more than 30 minutes old. Upload the file again." });
  });

  it("startImport re-checks conflicts and stops on an email that signed up a moment ago", async () => {
    const { startImport } = await actions();
    const id = await staged(2);
    state.db.rpcs.cms_import_conflicts = () => ({ data: [{ kind: "email", value: "priya2@maplebakery.ca", detail: null }] });
    expect(await startImport(id)).toEqual({ error: "Row 3: this email signed up a moment ago. Check the file again." });
    expect(state.db.table("import_jobs")[0].status).toBe("rolled_back");
    expect(state.created).toEqual([]);
  });

  it("runImportChunk creates at most 10 users with email_confirm true, no password and user_metadata first_name, last_name, full_name, business_name, province, website, and saves user_id right after each", async () => {
    const { startImport, runImportChunk } = await actions();
    const id = await staged(12);
    expect(await startImport(id)).toEqual({ ok: true });
    const create = (state.service as { auth: { admin: { createUser: (o: never) => Promise<unknown> } } }).auth.admin;
    const real = create.createUser;
    create.createUser = async (o: never) => {
      // every account made before this one already has its user_id saved
      expect(state.db.table("import_rows").filter((r) => r.user_id).length).toBe(state.created.length);
      return real(o);
    };
    expect(await runImportChunk(id)).toEqual({ status: "running", left: 2 });
    expect(state.created).toHaveLength(10);
    const first = state.created[0] as Record<string, unknown>;
    expect(first).toEqual({
      email: "priya1@maplebakery.ca",
      email_confirm: true,
      user_metadata: { first_name: "Priya", last_name: "Raman", full_name: "Priya Raman", business_name: "Maple Bakery 1", province: "Ontario", website: "https://maplebakery.ca" },
      app_metadata: { imported_by_job: id },
    });
    expect("password" in first).toBe(false);
    expect(await runImportChunk(id)).toEqual({ status: "accounts_done" });
    expect(state.created).toHaveLength(12);
    expect(state.db.table("import_rows").every((r) => typeof r.user_id === "string")).toBe(true);
  });

  it("a createUser failure on row 2 deletes row 1's user, uploads no pictures, and marks the job rolled_back", async () => {
    const { startImport, runImportChunk } = await actions();
    const id = await staged(2, () => ({ logoUrl: "https://cdn.example/logo.png" }));
    await startImport(id);
    state.failEmail = "priya2@maplebakery.ca";
    const res = await runImportChunk(id);
    expect(res).toEqual({ status: "rolled_back", reason: "Row 3: this email signed up a moment ago." });
    const firstUser = state.created.length && [...state.deleted];
    expect(firstUser).toHaveLength(1);
    expect(state.users.size).toBe(0);
    // pictures are copied only once every account in the chunk exists, so none was uploaded
    expect(state.uploaded).toEqual([]);
    expect(state.removed).toEqual([]);
    expect(state.db.table("import_jobs")[0]).toMatchObject({ status: "rolled_back", error: "Row 3: this email signed up a moment ago." });
  });

  it("two runImportChunk calls at once make each account only once and don't undo the import", async () => {
    const { startImport, runImportChunk, finishImport } = await actions();
    const id = await staged(3);
    await startImport(id);
    const both = await Promise.all([runImportChunk(id), runImportChunk(id)]);
    expect(both.map((b) => b.status)).not.toContain("rolled_back");
    for (;;) if ((await runImportChunk(id)).status === "accounts_done") break;
    expect(state.created).toHaveLength(3);
    expect(state.users.size).toBe(3);
    expect((await finishImport(id)).status).toBe("done");
  });

  it("two finishImport calls at once make the pages and links once; the second says it's already finishing", async () => {
    const { startImport, runImportChunk, finishImport } = await actions();
    const id = await staged(2);
    await startImport(id);
    await runImportChunk(id);
    const slow = state.db.rpcs.cms_import_companies;
    state.db.rpcs.cms_import_companies = async (a, d) => { await new Promise((r) => setTimeout(r, 5)); return slow(a, d); };
    const both = await Promise.allSettled([finishImport(id), finishImport(id)]);
    expect(both.filter((b) => b.status === "fulfilled" && b.value.status === "done")).toHaveLength(1);
    const other = both.find((b) => b.status === "rejected") as PromiseRejectedResult;
    expect(String(other.reason.message)).toBe("This import is already finishing. Wait a moment, then reload the page.");
    expect(state.db.table("companies")).toHaveLength(2);
    expect(state.db.table("owner_setup_links")).toHaveLength(2);
  });

  it("finishImport on a finished import returns its rows without links, so new links can be made", async () => {
    const { startImport, runImportChunk, finishImport } = await actions();
    const id = await staged(2);
    await startImport(id);
    await runImportChunk(id);
    await finishImport(id);
    const again = await finishImport(id);
    if (again.status !== "done") throw new Error(again.reason);
    expect(again.signIns.map((s) => [s.rowNo, s.company, s.link, typeof s.userId])).toEqual([[2, "Maple Bakery 1", null, "string"], [3, "Maple Bakery 2", null, "string"]]);
    expect(await runImportChunk(id)).toEqual({ status: "accounts_done" });
    expect(state.db.table("owner_setup_links")).toHaveLength(2);
  });

  it("a chunk copies its pictures at the same time, not one after another", async () => {
    const { startImport, runImportChunk } = await actions();
    const id = await staged(4, () => ({ logoUrl: "https://cdn.example/logo.png", coverUrl: "https://cdn.example/cover.png" }));
    await startImport(id);
    expect(await runImportChunk(id)).toEqual({ status: "accounts_done" });
    expect(state.mostCopying).toBeGreaterThan(1);
    const rows = state.db.table("import_rows");
    expect(rows.every((r) => String(r.logo_url).endsWith("-logo.png") && String(r.cover_url).endsWith("-cover.png"))).toBe(true);
  });

  it("undo also removes pictures that were uploaded but not yet saved on their row", async () => {
    const { startImport, runImportChunk, cancelImport } = await actions();
    const id = await staged(1);
    await startImport(id);
    await runImportChunk(id);
    state.uploaded.push(`companies/${id}/2-logo.png`); // a server call that died between upload and save
    await cancelImport(id);
    expect(state.removed).toEqual([`companies/${id}/2-logo.png`]);
  });

  it("cancelImport undoes a half-done job and leaves no users or files", async () => {
    const { startImport, runImportChunk, cancelImport } = await actions();
    const id = await staged(12, () => ({ logoUrl: "https://cdn.example/logo.png" }));
    await startImport(id);
    await runImportChunk(id);
    expect(await cancelImport(id)).toEqual({ ok: true });
    expect(state.users.size).toBe(0);
    expect(state.removed).toHaveLength(10);
    expect(state.db.table("import_jobs")[0].status).toBe("rolled_back");
  });

  it("finishImport returns one link per row, the database receives only the token hash, and no token appears in any database write or console call", async () => {
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => {}));
    const { startImport, runImportChunk, finishImport } = await actions();
    const id = await staged(2);
    await startImport(id);
    await runImportChunk(id);
    const res = await finishImport(id);
    if (res.status !== "done") throw new Error(res.reason);
    expect(res.signIns).toHaveLength(2);
    const tokens = res.signIns.map((s) => {
      expect(s.link).toMatch(/^https:\/\/[^/]+\/auth\/setup\?t=[A-Za-z0-9_-]{43}$/);
      return s.link!.split("t=")[1];
    });
    expect(res.signIns[0]).toMatchObject({ rowNo: 2, company: "Maple Bakery 1", companySlug: "maple-bakery-1", owner: "Priya Raman", email: "priya1@maplebakery.ca", expiresAt: "2026-12-14T12:00:00.000Z" });
    expect(state.db.table("owner_setup_links").map((l) => l.token_hash)).toEqual(tokens.map((t) => createHash("sha256").update(t).digest("hex")));
    const everything = JSON.stringify([state.db.writes, state.db.rpcCalls, state.db.tables]) + JSON.stringify(spies.map((s) => s.mock.calls));
    for (const t of tokens) expect(everything).not.toContain(t);
    expect(state.db.table("import_jobs")[0].status).toBe("done");
    expect(state.db.table("import_rows").map((r) => r.status)).toEqual(["linked", "linked"]);
    expect(state.db.rpcCalls.find((c) => c.name === "cms_log")?.args).toMatchObject({ p_action: "business.bulk_import", p_entity: "import_jobs", p_entity_id: id, p_data: { rows: 2 } });
  });

  it("finishImport undoes everything when the pages fail", async () => {
    const { startImport, runImportChunk, finishImport } = await actions();
    const id = await staged(2);
    await startImport(id);
    await runImportChunk(id);
    state.db.rpcs.cms_import_companies = () => ({ error: { message: "Row 3: new row violates check constraint" } });
    expect(await finishImport(id)).toEqual({ status: "rolled_back", reason: "Row 3: new row violates check constraint" });
    expect(state.users.size).toBe(0);
    expect(state.db.table("owner_setup_links")).toEqual([]);
  });

  it("newOwnerLink refuses an owner who has already set up their account", async () => {
    const { newOwnerLink } = await actions();
    const u: User = { id: crypto.randomUUID(), email: "x@y.ca", user_metadata: {}, app_metadata: { imported_by_job: "j" }, last_sign_in_at: null };
    state.users.set(u.id, u);
    state.db.rpcs.cms_setup_status = (a) => ({ data: (a.p_users as string[]).map((id) => ({ user_id: id, state: "done", expires_at: "2026-12-14T12:00:00.000Z" })) });
    await expect(newOwnerLink(u.id)).rejects.toThrow("This owner has already set up their account. They can reset their own password.");
    expect(state.db.table("owner_setup_links")).toEqual([]);
  });

  it("newOwnerLink works only for an imported owner who has never signed in", async () => {
    const { newOwnerLink } = await actions();
    const make = (app: Record<string, unknown>, signedIn: string | null) => {
      const u: User = { id: crypto.randomUUID(), email: "x@y.ca", user_metadata: {}, app_metadata: app, last_sign_in_at: signedIn };
      state.users.set(u.id, u);
      return u.id;
    };
    await expect(newOwnerLink(make({}, null))).rejects.toThrow("Set-up links are only for owners added by an import.");
    await expect(newOwnerLink(make({ imported_by_job: "j" }, "2026-12-01T00:00:00Z"))).rejects.toThrow("This member has already signed in, so they can reset their own password.");
    const ok = await newOwnerLink(make({ imported_by_job: "j" }, null));
    expect(ok.link).toMatch(/\/auth\/setup\?t=[A-Za-z0-9_-]{43}$/);
    expect(ok.expiresAt).toBe("2026-12-14T12:00:00.000Z");
  });
});

describe("daily import cleanup route", () => {
  it("the cleanup route undoes import_stale_jobs() and clears old row data, and needs Bearer CRON_SECRET", async () => {
    const { startImport, runImportChunk } = await actions();
    const id = await staged(2);
    await startImport(id);
    await runImportChunk(id);
    state.db.table("import_jobs")[0].started_at = new Date(Date.now() - 2 * 3600e3).toISOString();
    vi.stubEnv("CRON_SECRET", "s3cret");
    const { GET } = await import("@/app/api/cron/import-cleanup/route");
    expect((await GET(new Request("https://x/api/cron/import-cleanup"))).status).toBe(401);
    expect((await GET(new Request("https://x/api/cron/import-cleanup", { headers: { authorization: "Bearer wrong" } }))).status).toBe(401);
    const res = await GET(new Request("https://x/api/cron/import-cleanup", { headers: { authorization: "Bearer s3cret" } }));
    expect(await res.json()).toEqual({ undone: 1, cleared: 0 });
    expect(state.users.size).toBe(0);
    expect(state.db.table("import_jobs")[0].status).toBe("rolled_back");
    expect(state.db.rpcCalls.map((c) => c.name)).toContain("import_clear_old_rows");
    vi.unstubAllEnvs();
  });
});

describe("CMS Add a business (one business by hand)", () => {
  const add = () => import("@/app/cms/(console)/businesses/new/actions");
  const fd = (over: Record<string, string> = {}) => {
    const f = new FormData();
    const base: Record<string, string> = {
      name: "Maple Bakery", category: "Food & Drink", sub: "Bakeries", kind: "Storefront", description: "Small-batch sourdough, pastries and office catering in Toronto.",
      city: "Toronto", province: "ON", website: "maplebakery.ca", ownerFirst: "Priya", ownerLast: "Raman", ownerEmail: "Priya@MapleBakery.ca", ownerTitle: "Founder", ...over,
    };
    for (const [k, v] of Object.entries(base)) f.set(k, v);
    return f;
  };

  it("a moderator gets Admins only and nothing is made", async () => {
    const { addBusiness } = await add();
    state.role = "moderator";
    await expect(addBusiness({}, fd())).rejects.toThrow("Admins only");
    expect(state.db.table("import_jobs")).toEqual([]);
    expect(state.created).toEqual([]);
  });

  it("missing or wrong fields come back per field, with the typed values, and nothing is made", async () => {
    const { addBusiness } = await add();
    const res = await addBusiness({}, fd({ name: "", ownerEmail: "not-an-email", description: "Too short", province: "XX" }));
    if (res.done) throw new Error("should not add");
    expect(Object.keys(res.errors ?? {}).sort()).toEqual(["name", "ownerEmail", "province"]);
    expect(res.values?.ownerEmail).toBe("not-an-email");
    expect(state.db.table("import_jobs")).toEqual([]);
    expect(state.created).toEqual([]);
  });

  it("only the business name and the owner's name and email are needed; a short description is fine", async () => {
    const { addBusiness } = await add();
    const f = new FormData();
    for (const [k, v] of Object.entries({ name: "Quick Add Co", ownerFirst: "Sam", ownerLast: "Lee", ownerEmail: "sam@quickadd.ca", description: "Short", category: "", city: "", province: "" })) f.set(k, v);
    const res = await addBusiness({}, f);
    if (!res.done) throw new Error(JSON.stringify(res));
    expect(res).toMatchObject({ name: "Quick Add Co", owner: "Sam Lee", draft: true });
    expect(state.created).toHaveLength(1);
  });

  it("an owner email that already has an account is an error on the email field", async () => {
    const { addBusiness } = await add();
    state.db.rpcs.cms_import_conflicts = () => ({ data: [{ kind: "email", value: "priya@maplebakery.ca", detail: null }] });
    const res = await addBusiness({}, fd());
    if (res.done) throw new Error("should not add");
    expect(res.errors?.ownerEmail).toBe("This email already has an account on SMB Circle.");
    expect(state.created).toEqual([]);
  });

  it("a warning (same name elsewhere) asks first, and Add anyway goes ahead", async () => {
    const { addBusiness } = await add();
    state.db.rpcs.cms_import_conflicts = () => ({ data: [{ kind: "company_elsewhere", value: "maplebakery", detail: "Maple Bakery, Ottawa" }] });
    const first = await addBusiness({}, fd());
    if (first.done) throw new Error("should ask first");
    expect(first.warnings?.[0]).toContain("Maple Bakery, Ottawa");
    expect(state.created).toEqual([]);
    const f = fd();
    f.set("ack", "1");
    const second = await addBusiness({}, f);
    expect(second.done).toBe(true);
  });

  it("saves its row as row 2, as the database requires (import_rows.row_no is 2 to 100)", async () => {
    const { addBusiness } = await add();
    const res = await addBusiness({}, fd());
    expect(res.done).toBe(true);
    const rows = state.db.table("import_rows");
    expect(rows).toHaveLength(1);
    expect(Number(rows[0].row_no)).toBeGreaterThanOrEqual(2);
    expect(Number(rows[0].row_no)).toBeLessThanOrEqual(100);
  });

  it("adds one business as a draft: one account with no password, the page, and a one-time link stored only as a hash", async () => {
    const { addBusiness } = await add();
    const res = await addBusiness({}, fd());
    if (!res.done) throw new Error(JSON.stringify(res));
    expect(res).toMatchObject({ name: "Maple Bakery", slug: "maple-bakery", owner: "Priya Raman", email: "priya@maplebakery.ca", draft: true });
    expect(res.companyId).toMatch(/^[0-9a-f-]{36}$/);
    expect(state.created).toHaveLength(1);
    expect(state.created[0]).toMatchObject({ email: "priya@maplebakery.ca", email_confirm: true });
    expect("password" in state.created[0]).toBe(false);
    const job = state.db.table("import_jobs")[0];
    expect(job).toMatchObject({ file_name: "Added by hand", row_count: 1, draft: true, status: "done", created_by: ADMIN });
    const token = res.link!.split("t=")[1];
    expect(state.db.table("owner_setup_links").map((l) => l.token_hash)).toEqual([createHash("sha256").update(token).digest("hex")]);
    expect(JSON.stringify([state.db.writes, state.db.rpcCalls])).not.toContain(token);
    expect(state.db.rpcCalls.some((c) => c.name === "cms_log" && c.args.p_action === "business.manual_add")).toBe(true);
  });

  it("Published adds the page as published", async () => {
    const { addBusiness } = await add();
    const res = await addBusiness({}, fd({ status: "published" }));
    expect(res.done && res.draft).toBe(false);
    expect(state.db.table("import_jobs")[0].draft).toBe(false);
  });

  it("the 31st add in an hour is refused", async () => {
    const { addBusiness } = await add();
    state.db.rpcs.rate_hit = () => ({ data: false });
    const res = await addBusiness({}, fd());
    if (res.done) throw new Error("should be refused");
    expect(res.formError).toContain("30 businesses");
    expect(state.created).toEqual([]);
  });
});

describe("CMS Add a business: the website assistant", () => {
  const read = async () => (await import("@/app/cms/(console)/businesses/new/actions")).readWebsite;

  it("an admin gets the fields the site states; nothing is saved", async () => {
    site.calls = []; site.fail = null;
    const res = await (await read())("maplebakery.ca");
    expect(res).toEqual({ ok: true, fields: { instagram: "https://www.instagram.com/maplebakeryto", phone: "416-555-0134" }, usedAi: false, site: "maplebakery.ca" });
    expect(state.db.table("import_jobs")).toEqual([]);
    expect(state.created).toEqual([]);
  });

  it("a moderator can't use it", async () => {
    site.calls = [];
    state.role = "moderator";
    await expect((await read())("maplebakery.ca")).rejects.toThrow("Admins only");
    expect(site.calls).toEqual([]);
  });

  it("the 61st read in an hour is refused before the site is fetched", async () => {
    site.calls = [];
    state.db.rpcs.rate_hit = () => ({ data: false });
    expect(await (await read())("maplebakery.ca")).toEqual({ ok: false, error: "You've read 60 websites in the last hour. Try again later." });
    expect(site.calls).toEqual([]);
  });

  it("a site that can't be read gives a plain message, and a refused address keeps its own reason", async () => {
    site.fail = "status 503";
    expect(await (await read())("maplebakery.ca")).toEqual({ ok: false, error: "That website couldn’t be read. It may be down, blocking readers, or not a web page." });
    site.fail = "That address cannot be read.";
    expect(await (await read())("10.0.0.1")).toEqual({ ok: false, error: "That address cannot be read." });
    site.fail = null;
    expect(await (await read())("   ")).toEqual({ ok: false, error: "Type the website first." });
  });
});
