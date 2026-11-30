import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

const MEDIA = "/storage/v1/object/public/media/";

/**
 * Undoes an import that hasn't made its pages: deletes every account the job created and every image it uploaded, then
 * marks the job rolled_back. Shared by Cancel, a failed chunk or page step, and the daily cleanup.
 * `db` reads and writes the import tables (the admin's session, or the service client for the cleanup); `admin` is the
 * service client for Auth and Storage.
 * An account is deleted only if Auth says this job made it (app_metadata.imported_by_job), so a changed row can never
 * delete a real member. Returns "has_pages" and changes nothing once the pages exist: those owners now have businesses.
 */
export async function undoImport(db: SupabaseClient, admin: SupabaseClient, jobId: string, reason: string): Promise<"undone" | "has_pages"> {
  const { data } = await db.from("import_rows").select("row_no, user_id, company_id, logo_url, cover_url").eq("job_id", jobId);
  const rows = (data ?? []) as { row_no: number; user_id: string | null; company_id: string | null; logo_url: string | null; cover_url: string | null }[];
  if (rows.some((r) => r.company_id)) return "has_pages";

  for (const r of rows) {
    if (!r.user_id) continue;
    const { data: got } = await admin.auth.admin.getUserById(r.user_id);
    if (got?.user?.app_metadata?.imported_by_job !== jobId) continue;
    const { error } = await admin.auth.admin.deleteUser(r.user_id);
    if (error) console.error("import undo: account not deleted", { job: jobId, row: r.row_no, code: error.status ?? "error" });
  }
  // every picture the job uploaded: the ones saved on a row, and any a dying server call uploaded but never saved
  const folder = `companies/${jobId}`;
  const { data: listed } = await admin.storage.from("media").list(folder, { limit: 1000 });
  const files = [...new Set([
    ...rows.flatMap((r) => [r.logo_url, r.cover_url]).filter((u): u is string => !!u && u.includes(MEDIA)).map((u) => u.split(MEDIA)[1]),
    ...((listed ?? []) as { name: string }[]).map((f) => `${folder}/${f.name}`),
  ])].filter((p) => p.startsWith(`${folder}/`));
  if (files.length) await admin.storage.from("media").remove(files);
  await db.from("import_jobs").update({ status: "rolled_back", error: reason.slice(0, 500), finished_at: new Date().toISOString() }).eq("id", jobId);
  return "undone";
}

/**
 * One server call at a time works on an import: a retry after a timeout, a second tab or a double click would
 * otherwise make the same account twice (and undo everything) or the pages twice. The lease is a guarded update on the
 * job, so only one caller gets it; it lapses after 2 minutes in case a server call dies holding it.
 */
const LEASE_MS = 120_000;
export async function takeLease(db: SupabaseClient, jobId: string, by: string | null): Promise<boolean> {
  const now = new Date().toISOString();
  let q = db.from("import_jobs").update({ lease_until: new Date(Date.now() + LEASE_MS).toISOString() }).eq("id", jobId).eq("status", "importing");
  if (by) q = q.eq("created_by", by);
  const { data } = await q.or(`lease_until.is.null,lease_until.lt.${now}`).select("id");
  return !!data?.length;
}
export async function dropLease(db: SupabaseClient, jobId: string) {
  await db.from("import_jobs").update({ lease_until: null }).eq("id", jobId);
}
