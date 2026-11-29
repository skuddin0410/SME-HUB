import { NextResponse } from "next/server";
import { memberFromRequest } from "@/lib/auth/bearer";
import { fillFromProvider, needsFinish, providerLabel, providerName } from "@/lib/auth/oauth-profile";
import { sendWelcomeOnce } from "@/lib/auth/welcome";
import { siteOrigin } from "@/lib/auth/site";

export const dynamic = "force-dynamic";

/**
 * The mobile app calls this right after a Google, LinkedIn or Apple sign-in: the same steps as the website's
 * /auth/callback (real name and photo, the welcome email once), then whether "Finish your profile" is still needed.
 */
export async function POST(req: Request) {
  const who = await memberFromRequest(req);
  if (!who) return NextResponse.json({ error: "signed-out" }, { status: 401 });
  const { supabase, user } = who;
  await fillFromProvider(supabase, user);
  await sendWelcomeOnce(supabase, user, siteOrigin(req.headers, req.url));
  const finish = needsFinish(user);
  const m = user.user_metadata ?? {};
  const name = providerName(user);
  return NextResponse.json(
    {
      finish,
      ...(finish
        ? {
            via: providerLabel(user),
            email: user.email ?? "",
            first: String(m.first_name || m.given_name || name.split(" ")[0] || "").slice(0, 40),
            last: String(m.last_name || m.family_name || name.split(" ").slice(1).join(" ") || "").slice(0, 40),
            website: String(m.website ?? "").slice(0, 200),
          }
        : {}),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
