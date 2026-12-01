"use server";

import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { serviceClient } from "@/lib/supabase/service";
import { provinceName } from "@/lib/auth/provinces";
import { siteUrl } from "@/lib/courses-mail";
import { requireImportAdmin, importLists, withinLimit } from "@/lib/import/guard";
import { checkRows, ImportFileError, labelOf, nameKey, problemsCsv, readCompanySheet, type CompanyRow, type RawRow, type RowIssue } from "@/lib/import/companies";
import { copyImage, probeAll } from "@/lib/import/images";
import { newSetupToken, setupUrl } from "@/lib/import/setup-token";
import { dropLease, takeLease, undoImport } from "@/lib/import/undo";

/**
 * The bulk company import (plan Task 5). Admins only: every action starts with requireImportAdmin().
 * 1. checkImport: read and check the file, compare it with the Hub, and stage the clean rows (nothing is created).
 * 2. startImport: lock the job (checked → importing, once) and check again against the Hub.
 * 3. runImportChunk: make up to 10 owner accounts (no password, no email) and copy their pictures.
 * 4. finishImport: write every page in one database transaction, then make each owner's one-time set-up link.
 * Anything failing before the pages exist undoes the job (accounts and pictures deleted).
 * Set-up tokens leave the server only in finishImport's or newOwnerLink's response; the database gets their SHA-256.
 * Logs carry the job id, row number and an error code only.
 */
const CHUNK = 10;
const FRESH_MINUTES = 30;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NO_KEY = "The server key isn't set, so accounts can't be created.";

export type SignIn = { rowNo: number; userId: string; company: string; companySlug: string; owner: string; email: string; link: string | null; expiresAt: string | null };
/** One line of the preview table: what the admin needs to recognise the row. */
export type PreviewRow = { rowNo: number; company: string; owner: string; email: string; category: string; city: string; logo: boolean };
export type CheckResult = {
  jobId: string | null;
  records: number;
  issues: RowIssue[];
  /** the preview table, and the problems as CSV (Row, Column, Problem, Value) for the Download problems button */
  rows?: PreviewRow[];
  csv?: string;
  /** a column label per issue column, for the screens */
  labels?: Record<string, string>;
  fileError?: string;
  seenBefore?: { at: string; by: string };
};
type Conflict = { kind: "email" | "company" | "company_elsewhere" | "name_blocked"; value: string; detail: string | null };

function jobIdOrThrow(jobId: string) {
  if (!UUID.test(jobId)) throw new Error("This import couldn't be found.");
  return jobId;
}

/** The Hub-side conflicts for these rows: errors and warnings in the RowIssue shape. */
async function conflictIssues(supabase: SupabaseClient, records: { rowNo: number; data: CompanyRow }[]): Promise<RowIssue[]> {
  if (!records.length) return [];
  const { data, error } = await supabase.rpc("cms_import_conflicts", {
    p_emails: records.map((r) => r.data.ownerEmail),
    p_names: records.map((r) => ({ key: nameKey(r.data.name), city: r.data.city, name: r.data.name })),
  });
  if (error) throw new Error("The check against the Hub didn't work. Try again.");
  const issues: RowIssue[] = [];
  for (const c of (data ?? []) as Conflict[]) {
    for (const r of records) {
      const sameName = nameKey(r.data.name) === c.value;
      if (c.kind === "email" && r.data.ownerEmail === c.value) issues.push({ rowNo: r.rowNo, column: "ownerEmail", level: "error", message: "This email already has an account on the Hub." });
      else if (c.kind === "company" && sameName && c.detail?.toLowerCase().endsWith(`, ${r.data.city.toLowerCase()}`)) issues.push({ rowNo: r.rowNo, column: "name", level: "error", message: `This company is already on the Hub: ${c.detail}.` });
      else if (c.kind === "company_elsewhere" && sameName) issues.push({ rowNo: r.rowNo, column: "name", level: "warning", message: `A company with this name is already on the Hub: ${c.detail}. Check it isn't the same one.` });
      else if (c.kind === "name_blocked" && sameName) issues.push({ rowNo: r.rowNo, column: "name", level: "warning", message: `This name uses the protected name "${c.detail}". Check the business may use it.` });
    }
  }
  return issues;
}

/** Warnings for picture links that won't copy. Checked at the same time, within 12 seconds in all (see probeAll). */
async function pictureWarnings(records: { rowNo: number; data: CompanyRow }[]): Promise<RowIssue[]> {
  const jobs = records.flatMap((r) => (["logoUrl", "coverUrl"] as const).filter((k) => r.data[k]).map((k) => ({ rowNo: r.rowNo, k, url: r.data[k] })));
  if (!jobs.length) return [];
  const res = await probeAll(jobs.map((j) => j.url), { concurrency: 8, budgetMs: 12_000, timeoutMs: 5_000 });
  return jobs.flatMap((j) => {
    const r = res.get(j.url);
    return r && "warning" in r ? [{ rowNo: j.rowNo, column: j.k, level: "warning" as const, message: `${r.warning} The company will be made without this picture.` }] : [];
  });
}

function preview(r: RawRow): PreviewRow {
  const c = r.cells;
  return {
    rowNo: r.rowNo, company: c.name ?? "", owner: [c.ownerFirst, c.ownerLast].filter(Boolean).join(" "), email: (c.ownerEmail ?? "").toLowerCase(),
    category: [c.category, c.sub].filter(Boolean).join(" › "), city: [c.city, c.province].filter(Boolean).join(", "), logo: !!c.logoUrl,
  };
}

const byRow = (a: RowIssue, b: RowIssue) => a.rowNo - b.rowNo || (a.level === b.level ? 0 : a.level === "error" ? -1 : 1);

export async function checkImport(form: FormData): Promise<CheckResult> {
  const { supabase, userId, profile } = await requireImportAdmin();
  if (!(await withinLimit(supabase, "import-check", userId, 10))) return { jobId: null, records: 0, issues: [], fileError: "You've checked 10 files in the last hour. Try again later." };

  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return { jobId: null, records: 0, issues: [], fileError: file instanceof File ? "The file is empty." : "Choose an .xlsx file." };
  const buf = Buffer.from(await file.arrayBuffer());
  const draft = form.get("draft") === "on" || form.get("draft") === "true";
  const sha = createHash("sha256").update(buf).digest("hex");

  let sheet: Awaited<ReturnType<typeof readCompanySheet>>;
  try {
    sheet = await readCompanySheet(buf);
  } catch (e) {
    if (e instanceof ImportFileError) return { jobId: null, records: 0, issues: [], fileError: e.message };
    throw e;
  }
  const { records, issues } = checkRows(sheet.rows, await importLists(supabase));
  issues.push(...sheet.warnings.map((message): RowIssue => ({ rowNo: 1, column: null, level: "warning", message })));
  issues.push(...(await conflictIssues(supabase, records)));
  issues.push(...(await pictureWarnings(records)));
  issues.sort(byRow);

  const { data: before } = await supabase
    .from("import_jobs").select("created_at, created_by_name").eq("file_sha256", sha).eq("status", "done")
    .order("created_at", { ascending: false }).limit(1).maybeSingle();
  const seenBefore = before ? { at: String(before.created_at), by: String(before.created_by_name || "an admin") } : undefined;

  const shown = {
    rows: sheet.rows.map(preview),
    csv: problemsCsv(issues, sheet.rows),
    labels: Object.fromEntries([...new Set(issues.map((i) => i.column).filter((c): c is NonNullable<typeof c> => !!c))].map((c) => [c, labelOf(c)])),
  };
  if (issues.some((i) => i.level === "error") || records.length !== sheet.rows.length) return { jobId: null, records: records.length, issues, seenBefore, ...shown };

  const { data: job, error } = await supabase
    .from("import_jobs")
    .insert({ created_by: userId, created_by_name: (profile.full_name ?? "").slice(0, 120), file_name: (file.name || "companies.xlsx").slice(0, 200), file_sha256: sha, row_count: records.length, draft, status: "checked" })
    .select("id").single();
  if (error || !job) return { jobId: null, records: records.length, issues, seenBefore, ...shown, fileError: "The check couldn't be saved. Try again." };
  const jobId = String(job.id);
  const { error: rowsError } = await supabase.from("import_rows").insert(records.map((r) => ({ job_id: jobId, row_no: r.rowNo, data: r.data })));
  if (rowsError) {
    await supabase.from("import_jobs").update({ status: "rolled_back", error: "The rows couldn't be saved." }).eq("id", jobId);
    return { jobId: null, records: records.length, issues, seenBefore, ...shown, fileError: "The check couldn't be saved. Try again." };
  }
  return { jobId, records: records.length, issues, seenBefore, ...shown };
}

export async function startImport(jobId: string): Promise<{ ok: true } | { error: string }> {
  const { supabase, userId } = await requireImportAdmin();
  jobIdOrThrow(jobId);
  if (!serviceClient()) return { error: NO_KEY };
  if (!(await withinLimit(supabase, "import-run", userId, 3))) return { error: "You've started 3 imports in the last hour. Try again later." };

  // the lock: only one caller can move the job from checked to importing
  const cutoff = new Date(Date.now() - FRESH_MINUTES * 60e3).toISOString();
  const { data: locked } = await supabase
    .from("import_jobs").update({ status: "importing", started_at: new Date().toISOString() })
    .eq("id", jobId).eq("status", "checked").eq("created_by", userId).gt("created_at", cutoff).select("id");
  if (!locked?.length) {
    const { data: job } = await supabase.from("import_jobs").select("status, created_by, created_at").eq("id", jobId).maybeSingle();
    if (!job) return { error: "This import couldn't be found." };
    if (job.created_by !== userId) return { error: "Only the admin who checked this file can import it." };
    if (job.status !== "checked") return { error: "This import has already started." };
    return { error: "This check is more than 30 minutes old. Upload the file again." };
  }

  // someone may have signed up, or added the same company, since the check
  const { data: rows } = await supabase.from("import_rows").select("row_no, data").eq("job_id", jobId).order("row_no");
  const records = ((rows ?? []) as { row_no: number; data: CompanyRow }[]).map((r) => ({ rowNo: r.row_no, data: r.data }));
  const first = (await conflictIssues(supabase, records)).find((i) => i.level === "error");
  if (first) {
    const why = first.column === "ownerEmail" ? "this email signed up a moment ago" : "this company was added a moment ago";
    const reason = `Row ${first.rowNo}: ${why}. Check the file again.`;
    await supabase.from("import_jobs").update({ status: "rolled_back", error: reason, finished_at: new Date().toISOString() }).eq("id", jobId);
    return { error: reason };
  }
  return { ok: true };
}

type JobState = { state: "importing" } | { state: "done" } | { state: "stopped"; reason: string };

async function importingJob(supabase: SupabaseClient, jobId: string, userId: string): Promise<JobState> {
  const { data: job } = await supabase.from("import_jobs").select("status, error, created_by").eq("id", jobId).maybeSingle();
  if (!job) throw new Error("This import couldn't be found.");
  if (job.status === "rolled_back") return { state: "stopped", reason: String(job.error ?? "This import was undone.") };
  if (job.status === "done") return { state: "done" };
  if (job.status !== "importing") return { state: "stopped", reason: "This import hasn't started." };
  if (job.created_by !== userId) throw new Error("Only the admin who started this import can continue it.");
  return { state: "importing" };
}

const BUSY = "This import is already finishing. Wait a moment, then reload the page.";
type Row = { row_no: number; data: CompanyRow; user_id: string; company_id: string; status: string };

async function signInsFor(supabase: SupabaseClient, jobId: string): Promise<{ list: Row[]; slugOf: Map<string, string> }> {
  const { data: rows } = await supabase.from("import_rows").select("row_no, data, user_id, company_id, status").eq("job_id", jobId).order("row_no");
  const list = (rows ?? []) as Row[];
  const { data: companies } = await supabase.from("companies").select("id, slug").in("id", list.map((r) => r.company_id).filter(Boolean));
  return { list, slugOf: new Map(((companies ?? []) as { id: string; slug: string }[]).map((c) => [c.id, c.slug])) };
}
const signIn = (r: Row, slugOf: Map<string, string>, made: { link: string; expiresAt: string } | null): SignIn => ({
  rowNo: r.row_no, userId: r.user_id, company: r.data?.name ?? "", companySlug: slugOf.get(r.company_id) ?? "",
  owner: r.data ? `${r.data.ownerFirst} ${r.data.ownerLast}` : "", email: r.data?.ownerEmail ?? "", link: made?.link ?? null, expiresAt: made?.expiresAt ?? null,
});

export async function runImportChunk(jobId: string): Promise<{ status: "running"; left: number; busy?: true } | { status: "accounts_done" } | { status: "rolled_back"; reason: string }> {
  const { supabase, userId } = await requireImportAdmin();
  jobIdOrThrow(jobId);
  const admin = serviceClient();
  if (!admin) throw new Error(NO_KEY);
  const job = await importingJob(supabase, jobId, userId);
  if (job.state === "stopped") return { status: "rolled_back", reason: job.reason };
  if (job.state === "done") return { status: "accounts_done" };
  const left = async () => (await supabase.from("import_rows").select("row_no", { count: "exact", head: true }).eq("job_id", jobId).is("user_id", null)).count ?? 0;
  if (!(await takeLease(supabase, jobId, userId))) return { status: "running", left: await left(), busy: true };

  try {
    const { data: rows } = await supabase.from("import_rows").select("row_no, data").eq("job_id", jobId).is("user_id", null).order("row_no").limit(CHUNK);
    const pictures: { row: number; col: "logo_url" | "cover_url"; url: string; path: string }[] = [];
    for (const r of (rows ?? []) as { row_no: number; data: CompanyRow }[]) {
      const d = r.data;
      const { data, error } = await admin.auth.admin.createUser({
        email: d.ownerEmail,
        email_confirm: true, // no confirmation email; the admin vouches for the address. No password: only the owner sets one.
        user_metadata: { first_name: d.ownerFirst, last_name: d.ownerLast, full_name: `${d.ownerFirst} ${d.ownerLast}`, business_name: d.name, province: provinceName(d.province), website: d.website }, // the full name, as sign-up stores it
        app_metadata: { imported_by_job: jobId },
      });
      if (error || !data?.user) {
        const taken = /already (been )?registered|already exists/i.test(error?.message ?? "");
        console.error("import: account not created", { job: jobId, row: r.row_no, code: error?.status ?? "no_user" });
        const reason = `Row ${r.row_no}: ${taken ? "this email signed up a moment ago." : "the account couldn't be created."}`;
        await undoImport(supabase, admin, jobId, reason);
        return { status: "rolled_back", reason };
      }
      // saved at once, so a retry or an undo always knows about this account
      const { error: saveError } = await supabase.from("import_rows").update({ user_id: data.user.id }).eq("job_id", jobId).eq("row_no", r.row_no);
      if (saveError) {
        await admin.auth.admin.deleteUser(data.user.id);
        const reason = `Row ${r.row_no}: the account couldn't be saved.`;
        await undoImport(supabase, admin, jobId, reason);
        return { status: "rolled_back", reason };
      }
      if (d.logoUrl) pictures.push({ row: r.row_no, col: "logo_url", url: d.logoUrl, path: `companies/${jobId}/${r.row_no}-logo.png` });
      if (d.coverUrl) pictures.push({ row: r.row_no, col: "cover_url", url: d.coverUrl, path: `companies/${jobId}/${r.row_no}-cover.png` });
    }
    // the chunk's pictures are copied at the same time (8 seconds each at most), so a call stays well inside the
    // host's request limit; a picture that fails only means that company starts with its initials
    const copied = new Map<number, { logo_url?: string; cover_url?: string }>();
    for (let i = 0; i < pictures.length; i += 10) {
      await Promise.all(pictures.slice(i, i + 10).map(async (p) => {
        const res = await copyImage(admin, p.url, p.path, { timeoutMs: 8_000 }).catch(() => ({ warning: "" }));
        if ("url" in res) copied.set(p.row, { ...copied.get(p.row), [p.col]: res.url });
      }));
    }
    for (const [row, pics] of copied) await supabase.from("import_rows").update(pics).eq("job_id", jobId).eq("row_no", row);
    const n = await left();
    return n ? { status: "running", left: n } : { status: "accounts_done" };
  } finally {
    await dropLease(supabase, jobId);
  }
}

/** A new set-up link for one owner: only the hash reaches the database. */
async function makeLink(admin: SupabaseClient, user: string, jobId: string | null, by: string): Promise<{ link: string; expiresAt: string } | null> {
  const { token, hash } = newSetupToken();
  const { data, error } = await admin.rpc("setup_link_new", { p_user: user, p_hash: hash, p_job: jobId, p_by: by });
  if (error || !data) return null;
  return { link: setupUrl(siteUrl(), token), expiresAt: new Date(String(data)).toISOString() };
}

export async function finishImport(jobId: string): Promise<{ status: "done"; signIns: SignIn[] } | { status: "rolled_back"; reason: string }> {
  const { supabase, userId } = await requireImportAdmin();
  jobIdOrThrow(jobId);
  const admin = serviceClient();
  if (!admin) throw new Error(NO_KEY);
  const job = await importingJob(supabase, jobId, userId);
  if (job.state === "stopped") return { status: "rolled_back", reason: job.reason };
  if (job.state === "done") {
    // finished by an earlier call whose answer was lost: the links can't be shown again, so list the rows without them
    // (the results screen then offers "Create new link" for each owner)
    const { list, slugOf } = await signInsFor(supabase, jobId);
    return { status: "done", signIns: list.map((r) => signIn(r, slugOf, null)) };
  }
  const { count: waiting } = await supabase.from("import_rows").select("row_no", { count: "exact", head: true }).eq("job_id", jobId).is("user_id", null);
  if (waiting) throw new Error("Some accounts are still being made. Continue the import first.");
  if (!(await takeLease(supabase, jobId, userId))) throw new Error(BUSY);

  let finished = false;
  try {
    // pages: all rows in one transaction (rows that already have a page are skipped by the database function)
    const { error } = await supabase.rpc("cms_import_companies", { p_job: jobId });
    if (error) {
      console.error("import: pages not made", { job: jobId, code: error.code ?? "error" });
      const reason = error.message.slice(0, 500);
      await undoImport(supabase, admin, jobId, reason);
      return { status: "rolled_back", reason };
    }
    const { list, slugOf } = await signInsFor(supabase, jobId);
    const signIns: SignIn[] = [];
    for (const r of list) {
      const made = await makeLink(admin, r.user_id, jobId, userId);
      if (made) await supabase.from("import_rows").update({ status: "linked" }).eq("job_id", jobId).eq("row_no", r.row_no);
      else console.error("import: set-up link not made", { job: jobId, row: r.row_no });
      signIns.push(signIn(r, slugOf, made));
    }
    await supabase.from("import_jobs").update({ status: "done", finished_at: new Date().toISOString(), lease_until: null }).eq("id", jobId);
    finished = true;
    await supabase.rpc("cms_log", { p_action: "business.bulk_import", p_entity: "import_jobs", p_entity_id: jobId, p_data: { rows: signIns.length, links: signIns.filter((x) => x.link).length } });
    return { status: "done", signIns }; // the page keeps the links in memory only
  } finally {
    if (!finished) await dropLease(supabase, jobId);
  }
}

export async function cancelImport(jobId: string): Promise<{ ok: true }> {
  const { supabase, userId } = await requireImportAdmin();
  jobIdOrThrow(jobId);
  const { data: job } = await supabase.from("import_jobs").select("status").eq("id", jobId).maybeSingle();
  if (!job) throw new Error("This import couldn't be found.");
  if (job.status === "rolled_back") return { ok: true };
  if (job.status === "done") throw new Error("This import is finished, so it can't be undone here.");
  if (job.status === "checked") {
    await supabase.from("import_jobs").update({ status: "rolled_back", error: "Cancelled before it started.", finished_at: new Date().toISOString() }).eq("id", jobId).eq("status", "checked");
    return { ok: true };
  }
  const admin = serviceClient();
  if (!admin) throw new Error(NO_KEY);
  // never undo while another call is making accounts or pages for this import
  if (!(await takeLease(supabase, jobId, userId))) throw new Error("This import is busy. Try again in a moment.");
  const res = await undoImport(supabase, admin, jobId, "Cancelled by an admin.");
  if (res === "has_pages") {
    await dropLease(supabase, jobId);
    throw new Error("The pages are already made. Continue the import to finish it.");
  }
  return { ok: true };
}

/** "Create new link" on the CMS member page. Only for an owner an import added who hasn't set up or signed in yet. */
export async function newOwnerLink(userId: string): Promise<{ link: string; expiresAt: string }> {
  const { supabase, userId: by } = await requireImportAdmin();
  if (!UUID.test(userId)) throw new Error("This member couldn't be found.");
  const admin = serviceClient();
  if (!admin) throw new Error(NO_KEY);
  if (!(await withinLimit(supabase, "import-run", by, 3))) throw new Error("You've made 3 imports or links in the last hour. Try again later.");
  const { data } = await admin.auth.admin.getUserById(userId);
  const user = data?.user;
  if (!user) throw new Error("This member couldn't be found.");
  if (!user.app_metadata?.imported_by_job) throw new Error("Set-up links are only for owners added by an import.");
  if (user.last_sign_in_at) throw new Error("This member has already signed in, so they can reset their own password.");
  // an owner who chose their password but hasn't logged in yet: a new link would let someone else replace it
  const { data: status } = await supabase.rpc("cms_setup_status", { p_users: [userId] });
  if (((status ?? []) as { state: string }[]).some((x) => x.state === "done")) throw new Error("This owner has already set up their account. They can reset their own password.");
  const made = await makeLink(admin, userId, String(user.app_metadata.imported_by_job), by);
  if (!made) throw new Error("The link couldn't be made. Try again.");
  await supabase.rpc("cms_log", { p_action: "member.setup_link", p_entity: "profiles", p_entity_id: userId, p_data: {} });
  return made; // shown once in a dialog
}
