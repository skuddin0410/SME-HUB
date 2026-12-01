import { NextResponse } from "next/server";
import { serviceClient } from "@/lib/supabase/service";
import { dropLease, takeLease, undoImport } from "@/lib/import/undo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Daily, for the bulk company import: undoes imports left running for over an hour (the admin closed the tab before the
 * pages were made), and clears the staged row data of imports over 90 days old.
 * An import whose pages were made but whose links weren't is marked done; its owners get links from the CMS member page.
 * Run it with: Authorization: Bearer <CRON_SECRET> (a server setting).
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "Not allowed" }, { status: 401 });
  const db = serviceClient();
  if (!db) return NextResponse.json({ error: "SUPABASE_SERVICE_ROLE_KEY is not set" }, { status: 503 });

  const { data: stale, error } = await db.rpc("import_stale_jobs");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  let undone = 0;
  for (const id of ((stale ?? []) as string[])) {
    if (!(await takeLease(db, id, null))) continue; // an admin is working on it right now
    const res = await undoImport(db, db, id, "Left unfinished for over an hour, so it was undone.");
    if (res === "undone") undone++;
    else await db.from("import_jobs").update({ status: "done", error: "Pages made; set-up links still to create from each member's page.", finished_at: new Date().toISOString(), lease_until: null }).eq("id", id);
    if (res === "undone") await dropLease(db, id);
  }
  const { data: cleared } = await db.rpc("import_clear_old_rows");
  return NextResponse.json({ undone, cleared: Number(cleared ?? 0) });
}
