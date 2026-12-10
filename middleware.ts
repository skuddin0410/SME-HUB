import { updateSession } from "@/lib/supabase/middleware";
import { cmsHubRedirect, cmsRewrite } from "@/lib/cms-format";
import { NextResponse, type NextRequest } from "next/server";
import { GATE_COOKIE, gateCheck } from "@/lib/site-gate";

// Speed phase 0: the time spent here (session check) is shown to the browser as Server-Timing "mw"
function timed<T extends NextResponse>(res: T, t0: number): T {
  res.headers.set("Server-Timing", `mw;dur=${Math.round(performance.now() - t0)}`);
  return res;
}

export async function middleware(request: NextRequest) {
  const t0 = performance.now();
  // on cms.smbcircle.com, links to hub pages go to the hub itself
  const hub = cmsHubRedirect(request.headers.get("host"), request.nextUrl.pathname, request.nextUrl.search, process.env.NEXT_PUBLIC_SITE_URL);
  if (hub) return NextResponse.redirect(hub, 307);
  // private preview: no access code cookie, no page (lib/site-gate.ts)
  const gate = await gateCheck(request.headers.get("host"), request.nextUrl.pathname, request.nextUrl.search, request.cookies.get(GATE_COOKIE)?.value);
  if (gate) return timed(NextResponse.redirect(new URL(gate, request.url), 307), t0);
  const response = await updateSession(request);
  // cms.smbcircle.com (any cms.* host) serves the CMS (app/cms) at its root; the session cookies refreshed above carry over
  const target = cmsRewrite(request.headers.get("host"), request.nextUrl.pathname);
  if (!target || response.headers.get("location")) return timed(response, t0);
  const url = request.nextUrl.clone();
  url.pathname = target;
  const rewritten = NextResponse.rewrite(url, { request });
  response.cookies.getAll().forEach((c) => rewritten.cookies.set(c));
  return timed(rewritten, t0);
}

export const config = {
  matcher: [
    /*
     * Match all request paths except:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - images - .svg, .png, .jpg, .jpeg, .gif, .webp
     * Feel free to modify this pattern to include more paths.
     */
    "/((?!_next/static|_next/image|favicon.ico|api/version|api/client-error|api/vitals|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
