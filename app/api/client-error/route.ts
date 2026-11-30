import { NextResponse } from "next/server";

export const runtime = "nodejs";

/**
 * Errors that happened in a member's browser, written to the server log (Amplify → CloudWatch) as one line each,
 * so a problem a member saw can be found later. Only the error text, the page and the version are kept: no
 * names, emails or anything typed. Small and throttled, so it can't be used to flood the log.
 */
const hits = new Map<string, { n: number; at: number }>();
const clip = (v: unknown, n: number) => (typeof v === "string" ? v.replace(/[\r\n\t]+/g, " ").slice(0, n) : "");

export async function POST(req: Request) {
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "?";
  const now = Date.now();
  const h = hits.get(ip);
  if (h && now - h.at < 60_000) {
    if (++h.n > 20) return new NextResponse(null, { status: 204 });
  } else {
    hits.set(ip, { n: 1, at: now });
    if (hits.size > 5000) hits.clear();
  }
  const raw = await req.text().catch(() => "");
  if (!raw || raw.length > 4000) return new NextResponse(null, { status: 204 });
  let b: Record<string, unknown> = {};
  try {
    b = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return new NextResponse(null, { status: 204 });
  }
  console.error(
    "[client-error]",
    JSON.stringify({
      where: clip(b.where, 10),
      name: clip(b.name, 80),
      message: clip(b.message, 500),
      digest: clip(b.digest, 40),
      path: clip(b.path, 200),
      build: clip(b.build, 60),
      live: process.env.NEXT_PUBLIC_BUILD_ID ?? "",
      ua: clip(req.headers.get("user-agent"), 160),
    }),
  );
  return new NextResponse(null, { status: 204 });
}
