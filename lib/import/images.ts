import { promises as dns } from "node:dns";
import { BlockList, isIP } from "node:net";
import sharp from "sharp";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Copying a logo or cover photo from a link in the import file into our own `media` bucket (plan Task 4).
 * The link is typed by whoever filled in the sheet, so the fetch is treated as hostile: https only, every address the
 * host resolves to must be public (checked again on each redirect), at most 3 redirects, 8 seconds, 5 MB read while
 * streaming, the first bytes must be a real image, and the image is re-encoded by sharp so nothing but pixels is kept.
 * A problem never fails the import: it comes back as a warning and the company is made without that picture.
 */
type Opts = { fetchImpl?: typeof fetch; lookup?: (host: string) => Promise<string[]>; timeoutMs?: number };
type Result = { url: string } | { warning: string };

const MAX_BYTES = 5 * 1024 * 1024;
const MAX_REDIRECTS = 3;
const MAX_SIDE = 1600;

const blocked = new BlockList();
for (const [net, bits] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12],
  ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24],
  ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
] as const) blocked.addSubnet(net, bits, "ipv4");
for (const [net, bits] of [
  ["::", 128], ["::1", 128], ["64:ff9b::", 96], ["64:ff9b:1::", 48], ["100::", 64], ["2001::", 23], ["2001:db8::", 32],
  ["2002::", 16], ["fc00::", 7], ["fe80::", 10], ["fec0::", 10], ["ff00::", 8],
] as const) blocked.addSubnet(net, bits, "ipv6");

export function isPrivateIp(ip: string): boolean {
  const v = isIP(ip);
  if (v === 4) return blocked.check(ip, "ipv4");
  if (v !== 6) return true; // not an address at all: refuse
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (mapped) return blocked.check(mapped[1], "ipv4");
  return blocked.check(ip, "ipv6");
}

const defaultLookup = async (host: string) => (await dns.lookup(host, { all: true, verbatim: true })).map((a) => a.address);

class Refused extends Error {}

async function hostIsPublic(url: URL, lookup: NonNullable<Opts["lookup"]>) {
  const host = url.hostname.replace(/^\[|\]$/g, "");
  let addrs: string[];
  try {
    addrs = isIP(host) ? [host] : await lookup(host);
  } catch {
    throw new Refused("The link's website couldn't be found.");
  }
  if (!addrs.length || addrs.some(isPrivateIp)) throw new Refused("The link points to a private address.");
}

function sniff(b: Uint8Array): boolean {
  const hex = Buffer.from(b.subarray(0, 12)).toString("hex");
  return hex.startsWith("89504e470d0a1a0a") || hex.startsWith("ffd8ff") || hex.startsWith("47494638")
    || (hex.startsWith("52494646") && hex.slice(16, 24) === "57454250");
}

async function readCapped(res: Response): Promise<Buffer> {
  const declared = Number(res.headers.get("content-length") ?? "0");
  if (declared > MAX_BYTES) throw new Refused("The image is bigger than 5 MB.");
  if (!res.body) return Buffer.alloc(0);
  const reader = res.body.getReader();
  const parts: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BYTES) {
      await reader.cancel().catch(() => {});
      throw new Refused("The image is bigger than 5 MB.");
    }
    parts.push(value);
  }
  return Buffer.concat(parts);
}

/** Downloads the image safely and returns its re-encoded PNG bytes; throws Refused with the reason. */
async function download(link: string, opts: Opts): Promise<Buffer> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const lookup = opts.lookup ?? defaultLookup;
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    throw new Refused("The link must start with https://.");
  }
  for (let hop = 0; ; hop++) {
    if (url.protocol !== "https:" || url.username || url.password) throw new Refused("The link must start with https://.");
    if (url.port && url.port !== "443") throw new Refused("The link must use the normal https port.");
    await hostIsPublic(url, lookup);
    let res: Response;
    try {
      res = await fetchImpl(url.toString(), {
        redirect: "manual",
        signal: AbortSignal.timeout(opts.timeoutMs ?? 8_000),
        headers: { accept: "image/png,image/jpeg,image/webp,image/gif", "user-agent": "SMEHub-Import/1.0" },
      });
    } catch {
      throw new Refused("The image couldn't be downloaded.");
    }
    if ([301, 302, 303, 307, 308].includes(res.status)) {
      const next = res.headers.get("location");
      await res.body?.cancel().catch(() => {});
      if (hop >= MAX_REDIRECTS) throw new Refused("The link redirects too many times.");
      if (!next) throw new Refused("The image couldn't be downloaded.");
      url = new URL(next, url);
      continue;
    }
    if (!res.ok) {
      await res.body?.cancel().catch(() => {});
      throw new Refused(`The image couldn't be downloaded (${res.status}).`);
    }
    const bytes = await readCapped(res);
    if (!sniff(bytes)) throw new Refused("The link isn't a PNG, JPEG, WebP or GIF image.");
    try {
      return await sharp(bytes, { limitInputPixels: 40_000_000, animated: false })
        .rotate()
        .resize(MAX_SIDE, MAX_SIDE, { fit: "inside", withoutEnlargement: true })
        .png({ compressionLevel: 9 })
        .toBuffer();
    } catch {
      throw new Refused("The image is damaged or too large.");
    }
  }
}

/** Checks the link the way copyImage would, without uploading: used by the check step to warn early. */
export async function probeImage(link: string, opts: Opts = {}): Promise<Result> {
  try {
    await download(link, opts);
    return { url: link };
  } catch (e) {
    if (e instanceof Refused) return { warning: e.message };
    throw e;
  }
}

/** Copies the image into media/<path> (a .png path) and returns its public URL, or a warning. */
export async function copyImage(admin: SupabaseClient, link: string, path: string, opts: Opts = {}): Promise<Result> {
  let png: Buffer;
  try {
    png = await download(link, opts);
  } catch (e) {
    if (e instanceof Refused) return { warning: e.message };
    throw e;
  }
  const bucket = admin.storage.from("media");
  const { error } = await bucket.upload(path, png, { contentType: "image/png", cacheControl: "31536000", upsert: true });
  if (error) return { warning: "The image couldn't be saved. Add it later from the business page." };
  return { url: bucket.getPublicUrl(path).data.publicUrl };
}

/**
 * Checks many links at once for the check step, within a time budget: a server call must answer well inside the
 * host's request limit (about 30 seconds on Amplify). Links not reached in time get no answer and no warning; the
 * import still tries them, and a failed one only means the company starts with its initials.
 */
export async function probeAll(links: string[], opts: Opts & { concurrency?: number; budgetMs?: number } = {}): Promise<Map<string, Result>> {
  const list = [...new Set(links)];
  const out = new Map<string, Result>();
  const deadline = Date.now() + (opts.budgetMs ?? 12_000);
  let next = 0;
  const worker = async () => {
    while (next < list.length && Date.now() < deadline) {
      const link = list[next++];
      const left = Math.max(1, deadline - Date.now());
      out.set(link, await probeImage(link, { ...opts, timeoutMs: Math.min(opts.timeoutMs ?? 5_000, left) }).catch(() => ({ warning: "The image couldn't be downloaded." })));
    }
  };
  await Promise.all(Array.from({ length: Math.min(opts.concurrency ?? 8, list.length) }, worker));
  return out;
}

