import sharp from "sharp";
import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { copyImage, probeAll, probeImage } from "@/lib/import/images";

const PUBLIC = "https://kjxbjqcmtjopamxyojzs.supabase.co/storage/v1/object/public/media/";
const publicIp = async () => ["93.184.216.34"];

function fakeAdmin() {
  const uploads: { path: string; type: string; bytes: Buffer }[] = [];
  const admin = {
    storage: {
      from: (bucket: string) => {
        expect(bucket).toBe("media");
        return {
          upload: async (path: string, body: Buffer, o: { contentType: string }) => { uploads.push({ path, type: o.contentType, bytes: body }); return { error: null }; },
          getPublicUrl: (path: string) => ({ data: { publicUrl: PUBLIC + path } }),
        };
      },
    },
  } as unknown as SupabaseClient;
  return { admin, uploads };
}

const respond = (body: Uint8Array | string, init: { status?: number; type?: string; location?: string } = {}) =>
  new Response(typeof body === "string" ? body : new Uint8Array(body), {
    status: init.status ?? 200,
    headers: { "content-type": init.type ?? "image/png", ...(init.location ? { location: init.location } : {}) },
  });

const png = () => sharp({ create: { width: 40, height: 30, channels: 4, background: "#0a66c2" } }).png().toBuffer();

describe("copying a logo from a link", () => {
  it("refuses http://, private IPv4/IPv6, 127.0.0.1, 169.254.169.254, and a redirect to any of them", async () => {
    const neverFetch = (async () => { throw new Error("fetched"); }) as unknown as typeof fetch;
    expect(await probeImage("http://example.com/logo.png", { fetchImpl: neverFetch, lookup: publicIp })).toEqual({ warning: "The link must start with https://." });
    for (const ip of ["10.0.0.5", "192.168.1.1", "172.20.0.1", "127.0.0.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:127.0.0.1"]) {
      expect(await probeImage("https://evil.example/logo.png", { fetchImpl: neverFetch, lookup: async () => [ip] })).toEqual({ warning: "The link points to a private address." });
    }
    // an IP typed straight into the link
    expect(await probeImage("https://169.254.169.254/latest", { fetchImpl: neverFetch, lookup: publicIp })).toEqual({ warning: "The link points to a private address." });
    // one good address and one private one: refused
    expect(await probeImage("https://mixed.example/a.png", { fetchImpl: neverFetch, lookup: async () => ["93.184.216.34", "10.0.0.1"] })).toEqual({ warning: "The link points to a private address." });
    // a public host that redirects to a private one
    const lookup = async (h: string) => (h === "inside.example" ? ["10.1.1.1"] : ["93.184.216.34"]);
    const redirect = (async () => respond("", { status: 302, location: "https://inside.example/secret" })) as unknown as typeof fetch;
    expect(await probeImage("https://cdn.example/logo.png", { fetchImpl: redirect, lookup })).toEqual({ warning: "The link points to a private address." });
  });

  it("stops after 3 redirects", async () => {
    let calls = 0;
    const loop = (async () => { calls++; return respond("", { status: 301, location: `https://cdn.example/${calls}` }); }) as unknown as typeof fetch;
    expect(await probeImage("https://cdn.example/0", { fetchImpl: loop, lookup: publicIp })).toEqual({ warning: "The link redirects too many times." });
    expect(calls).toBe(4);
  });

  it("refuses more than 5 MB while streaming", async () => {
    let pulled = 0;
    const big = (async () => new Response(new ReadableStream({
      pull(c) { pulled++; c.enqueue(new Uint8Array(1024 * 1024)); if (pulled > 20) c.close(); },
    }), { headers: { "content-type": "image/png" } })) as unknown as typeof fetch;
    expect(await probeImage("https://cdn.example/big.png", { fetchImpl: big, lookup: publicIp })).toEqual({ warning: "The image is bigger than 5 MB." });
    expect(pulled).toBeLessThan(10);
  });

  it("refuses text/html served as image/png (checked by first bytes)", async () => {
    const html = (async () => respond("<!doctype html><html>login</html>")) as unknown as typeof fetch;
    expect(await probeImage("https://cdn.example/logo.png", { fetchImpl: html, lookup: publicIp })).toEqual({ warning: "The link isn't a PNG, JPEG, WebP or GIF image." });
    const missing = (async () => respond("nope", { status: 404 })) as unknown as typeof fetch;
    expect(await probeImage("https://cdn.example/gone.png", { fetchImpl: missing, lookup: publicIp })).toEqual({ warning: "The image couldn't be downloaded (404)." });
  });

  it("re-encodes a PNG with sharp and uploads to media/companies/<job>/<row>-logo.png", async () => {
    const source = await png();
    const ok = (async () => respond(source, { type: "application/octet-stream" })) as unknown as typeof fetch;
    expect(await probeImage("https://cdn.example/logo", { fetchImpl: ok, lookup: publicIp })).toEqual({ url: "https://cdn.example/logo" });
    const { admin, uploads } = fakeAdmin();
    const res = await copyImage(admin, "https://cdn.example/logo", "companies/job1/2-logo.png", { fetchImpl: ok, lookup: publicIp });
    expect(res).toEqual({ url: PUBLIC + "companies/job1/2-logo.png" });
    expect(uploads).toHaveLength(1);
    expect(uploads[0].type).toBe("image/png");
    expect(uploads[0].bytes.subarray(0, 4).toString("hex")).toBe("89504e47");
    const meta = await sharp(uploads[0].bytes).metadata();
    expect([meta.width, meta.height]).toEqual([40, 30]);
  });

  it("gives up on a link that doesn't answer within its timeout", async () => {
    const hang = ((_u: string, init: { signal: AbortSignal }) => new Promise((_ok, bad) => init.signal.addEventListener("abort", () => bad(new Error("aborted"))))) as unknown as typeof fetch;
    const t0 = Date.now();
    expect(await probeImage("https://slow.example/logo.png", { fetchImpl: hang, lookup: publicIp, timeoutMs: 40 })).toEqual({ warning: "The image couldn't be downloaded." });
    expect(Date.now() - t0).toBeLessThan(1000);
  });

  it("probeAll checks links at the same time and stops starting new checks when its time budget runs out", async () => {
    let active = 0;
    let most = 0;
    const slow = (async () => {
      active++;
      most = Math.max(most, active);
      await new Promise((r) => setTimeout(r, 30));
      active--;
      return respond("<html>");
    }) as unknown as typeof fetch;
    const links = Array.from({ length: 30 }, (_, i) => `https://cdn.example/${i}.png`);
    const t0 = Date.now();
    const res = await probeAll(links, { fetchImpl: slow, lookup: publicIp, concurrency: 5, budgetMs: 70 });
    expect(Date.now() - t0).toBeLessThan(400);
    expect(most).toBe(5);
    const checked = links.filter((l) => res.get(l));
    expect(checked.length).toBeGreaterThanOrEqual(5);
    expect(checked.length).toBeLessThan(30);
    expect(res.get(links[0])).toEqual({ warning: "The link isn't a PNG, JPEG, WebP or GIF image." });
    expect(res.get(links[29])).toBeUndefined(); // not checked in time: no warning, the import still tries it
  });
});

