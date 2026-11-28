import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/** The build this server is running. Open tabs compare it with their own to know when a new version is out. */
export function GET() {
  return NextResponse.json({ v: process.env.NEXT_PUBLIC_BUILD_ID ?? "" }, { headers: { "cache-control": "no-store, max-age=0" } });
}
