import { NextResponse } from "next/server";
import { memberFromRequest, saveOwnMeta } from "@/lib/auth/bearer";
import { finishFor, type FinishInput } from "@/lib/auth/finish";

export const dynamic = "force-dynamic";

/** "Finish your profile" from the mobile app: the same checks and saving as the website's form (lib/auth/finish.ts). */
export async function POST(req: Request) {
  const who = await memberFromRequest(req);
  if (!who) return NextResponse.json({ ok: false, form: "Your session has ended. Sign in again." }, { status: 401 });
  let body: Partial<FinishInput>;
  try {
    body = (await req.json()) as Partial<FinishInput>;
  } catch {
    return NextResponse.json({ ok: false, form: "We couldn’t read that. Try again." }, { status: 400 });
  }
  const input: FinishInput = {
    first: String(body.first ?? ""),
    last: String(body.last ?? ""),
    business: String(body.business ?? ""),
    website: String(body.website ?? ""),
    province: String(body.province ?? ""),
    terms: body.terms === true,
    newsletter: body.newsletter === true,
  };
  const res = await finishFor(who.supabase, who.user.id, input, (data) => saveOwnMeta(who.jwt, data));
  return NextResponse.json(res, { status: res.ok ? 200 : 422, headers: { "Cache-Control": "no-store" } });
}
