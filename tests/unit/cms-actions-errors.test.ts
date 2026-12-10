import { beforeEach, describe, expect, it, vi } from "vitest";
import { flashUrl, friendlyDbError } from "@/lib/cms-flash";

const ME = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const OTHER = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

const st = vi.hoisted(() => ({
  result: { data: [{ id: "x" }] as unknown[] | null, error: null as { code?: string; message: string } | null },
  writes: 0,
  logs: [] as string[],
  // what each database function answers (Dec 9: deletes go to the trash through cms_trash_items)
  rpc: {} as Record<string, { data: unknown; error: { code?: string; message: string } | null } | (() => never)>,
}));

// a query builder: every step returns itself, and awaiting it gives the planned result
const chain = (): unknown =>
  new Proxy({}, {
    get: (_t, prop) => {
      if (prop === "then") return (ok: (v: unknown) => unknown) => ok(st.result);
      return () => {
        if (prop === "update" || prop === "delete") st.writes++;
        return chain();
      };
    },
  });

vi.mock("@/lib/cms", () => ({
  isUuid: (v: unknown) => typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v),
  cleanSearch: (s: string) => s,
  requireCms: async () => ({
    supabase: {
      from: () => chain(),
      rpc: async (fn: string) => {
        st.logs.push(fn);
        const r = st.rpc[fn];
        if (typeof r === "function") return r();
        return r ?? { data: null, error: null };
      },
    },
    userId: ME,
    profile: { id: ME },
  }),
}));
vi.mock("@/lib/hub", () => ({ slugify: (s: string) => s }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ referer: "https://cms.smbcircle.com/cms/posts?q=a", host: "cms.smbcircle.com" }) }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw Object.assign(new Error("NEXT_REDIRECT"), { digest: `NEXT_REDIRECT;replace;${url};307;` });
  },
}));

import { cmsArchiveGroup, cmsDeletePost, cmsSetMemberStatus, cmsUpdatePost } from "@/app/cms/actions";

/** Where the action sent the admin (null: it finished without redirecting). */
async function landing(run: () => Promise<unknown>): Promise<string | null> {
  try {
    await run();
    return null;
  } catch (e) {
    const d = (e as { digest?: string }).digest;
    if (!d?.startsWith("NEXT_REDIRECT")) throw e;
    return d.split(";")[2];
  }
}
const message = (url: string | null) => new URL(url ?? "/", "http://x").searchParams.get("cmserr");

describe("CMS flash messages", () => {
  it("goes back to the same page with the message, keeping the search", () => {
    expect(flashUrl("https://cms.smbcircle.com/cms/posts?q=a", "cms.smbcircle.com", "Nope")).toBe("/cms/posts?q=a&cmserr=Nope");
  });
  it("replaces an older message instead of stacking them", () => {
    expect(flashUrl("https://cms.smbcircle.com/cms/posts?cmserr=Old", "cms.smbcircle.com", "New")).toBe("/cms/posts?cmserr=New");
  });
  it("puts a done message in cmsok and drops an older error", () => {
    expect(flashUrl("https://cms.smbcircle.com/cms/members?cmserr=Old", "cms.smbcircle.com", "3 members suspended.", "ok")).toBe("/cms/members?cmsok=3+members+suspended.");
  });
  it("never sends the admin to another site", () => {
    expect(flashUrl("https://evil.example/steal", "cms.smbcircle.com", "x")).toBe("/cms?cmserr=x");
    expect(flashUrl(null, "cms.smbcircle.com", "x")).toBe("/cms?cmserr=x");
    expect(flashUrl("not a url", "cms.smbcircle.com", "x")).toBe("/cms?cmserr=x");
  });
  it("keeps the message to one short line", () => {
    const u = flashUrl(null, null, `a\n\n  b ${"z".repeat(500)}`);
    expect(message(u)!.length).toBeLessThanOrEqual(240);
    expect(message(u)!.startsWith("a b z")).toBe(true);
  });
  it("turns database refusals into plain words and hides raw messages", () => {
    expect(friendlyDbError({ code: "42501", message: "new row violates row-level security policy" })).toBe("Only the SMB Circle team can do this.");
    expect(friendlyDbError({ code: "23503", message: "violates foreign key constraint secret_fk" })).not.toMatch(/secret_fk/);
    expect(friendlyDbError({ message: 'relation "x" does not exist' })).toBe("Couldn't save. Try again in a moment.");
  });
});

describe("older CMS actions report problems instead of throwing", () => {
  beforeEach(() => {
    st.result = { data: [{ id: "x" }], error: null };
    st.writes = 0;
    st.logs = [];
    st.rpc = { cms_trash_items: { data: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", error: null } };
  });

  it("a delete that removed nothing says so, and is not logged as done", async () => {
    st.rpc.cms_trash_items = { data: null, error: { code: "P0001", message: "Nothing changed. It may already be deleted." } };
    const to = await landing(() => cmsDeletePost(OTHER));
    expect(message(to)).toBe("Nothing changed. It may already be deleted.");
    expect(to).toContain("/cms/posts?q=a");
    expect(st.logs).not.toContain("cms_log");
  });
  it("a delete goes to the trash, is logged, and offers Undo", async () => {
    const to = await landing(() => cmsDeletePost(OTHER));
    expect(st.logs).toEqual(["cms_trash_items", "cms_log"]);
    expect(new URL(to!, "http://x").searchParams.get("cmsok")).toBe("Post deleted.");
    expect(new URL(to!, "http://x").searchParams.get("cmsundo")).toBe("cccccccc-cccc-4ccc-8ccc-cccccccccccc");
    expect(to).toContain("/cms/posts?q=a");
  });
  it("a delete from the post's own page goes back to the list with Undo", async () => {
    const to = await landing(() => cmsDeletePost(OTHER, "/cms/posts"));
    expect(to).toBe("/cms/posts?cmsok=Post+deleted.&cmsundo=cccccccc-cccc-4ccc-8ccc-cccccccccccc");
  });
  it("a database refusal shows the plain message, not the raw one", async () => {
    st.rpc.cms_trash_items = { data: null, error: { code: "42501", message: "permission denied for function cms_trash_items" } };
    expect(message(await landing(() => cmsDeletePost(OTHER)))).toBe("Only the SMB Circle team can do this.");
  });
  it("shows our own messages as written", async () => {
    expect(message(await landing(() => cmsSetMemberStatus(ME, "suspended")))).toBe("You cannot suspend your own account.");
    expect(st.writes).toBe(0);
  });
  it("archiving a group (Dec 9) writes once and is logged", async () => {
    const to = await landing(() => cmsArchiveGroup(OTHER, true));
    expect(message(to)).toBeNull();
    expect(st.writes).toBe(1);
    expect(st.logs).toContain("cms_log");
  });
  it("archiving a group that no longer exists says so", async () => {
    st.result = { data: [], error: null };
    expect(message(await landing(() => cmsArchiveGroup(OTHER, true)))).toMatch(/group/i);
    expect(st.logs).not.toContain("cms_log");
  });
  it("a bad id is a message, not a crash", async () => {
    expect(message(await landing(() => cmsDeletePost("nope")))).toMatch(/could not be found/);
  });
  it("an empty post edit is refused, and an edit with nothing to change writes nothing", async () => {
    const empty = new FormData();
    empty.set("body", "  ");
    expect(message(await landing(() => cmsUpdatePost(OTHER, empty)))).toBe("A post cannot be empty.");
    expect(await landing(() => cmsUpdatePost(OTHER, new FormData()))).toBeNull();
    expect(st.writes).toBe(0);
  });
  it("an unexpected failure shows a generic line and nothing internal", async () => {
    st.result = { data: null, error: null };
    // `then` throws: an unexpected error inside the action
    const boom = vi.spyOn(console, "error").mockImplementation(() => {});
    st.rpc.cms_trash_items = () => {
      throw new Error("secret internal detail");
    };
    const m = message(await landing(() => cmsDeletePost(OTHER)));
    expect(m).toBe("Something went wrong. Try again.");
    boom.mockRestore();
  });
});
