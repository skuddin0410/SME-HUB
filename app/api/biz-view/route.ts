import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getViewer } from "@/lib/hub";

export const runtime = "nodejs";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VID = /^v_[A-Za-z0-9_-]{20,40}$/;

/**
 * Update 80: counts a visit to a business page (once a day per visitor; the page's own team isn't counted).
 * This used to be a server action. A server action that sets a cookie makes Next.js reload the page it was
 * called from, so a visitor who clicked a link (for example the city) in the first moment sometimes stayed put.
 * A plain request doesn't touch the page.
 */
export async function POST(req: Request) {
  let id = "";
  try {
    id = String(JSON.parse(await req.text()).id ?? "");
  } catch {}
  if (!UUID.test(id)) return NextResponse.json({ ok: false }, { status: 400 });
  const { supabase, userId } = await getViewer();
  let visitor: string | null = null;
  let fresh = false;
  if (!userId) {
    const jar = await cookies();
    visitor = jar.get("sh_vid")?.value ?? null;
    if (!visitor || !VID.test(visitor)) {
      visitor = `v_${crypto.randomUUID().replace(/-/g, "")}`;
      fresh = true;
    }
  }
  await supabase.rpc("business_seen", { p_company: id, p_visitor: visitor });
  const res = NextResponse.json({ ok: true });
  if (fresh && visitor) res.cookies.set("sh_vid", visitor, { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 365 });
  return res;
}
