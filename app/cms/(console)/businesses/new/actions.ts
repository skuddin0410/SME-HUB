"use server";

import { randomUUID, createHash } from "node:crypto";
import { serviceClient } from "@/lib/supabase/service";
import { requireImportAdmin, importLists, withinLimit } from "@/lib/import/guard";
import { checkRows, type RawRow } from "@/lib/import/companies";
import { conflictIssues } from "@/lib/import/conflicts";
import { COLUMNS, type ColumnKey } from "@/lib/import/template";
import { finishImport, runImportChunk } from "@/app/cms/(console)/businesses/import/actions";
import { autofillFromSite, type SiteFields } from "@/lib/site-autofill";

/**
 * CMS → Business listings → Add a business: one business typed in by hand. It runs the Excel import's own steps for a
 * single row, so the rules are the same: the same field checks, the same duplicate checks against the Hub, the owner's
 * account made with no password and no email sent, the page written by cms_import_companies, and a one-time set-up
 * link returned once (only its hash is stored). Admins only. The job shows in the import history as "Added by hand".
 */
const NO_KEY = "The server key isn't set, so accounts can't be created. Add SUPABASE_SERVICE_ROLE_KEY in AWS Amplify.";
const KEYS = new Set<string>(COLUMNS.map((c) => c.key));
/** Only these must be filled in here; everything else can be added now or later in the editor. */
const ROW = 2;
const REQUIRED = ["name", "ownerFirst", "ownerLast", "ownerEmail"] as const;

export type AddState =
  | { done?: undefined; errors?: Partial<Record<ColumnKey, string>>; warnings?: string[]; formError?: string; values?: Record<string, string> }
  | { done: true; companyId: string; slug: string; name: string; owner: string; email: string; link: string | null; expiresAt: string | null; draft: boolean };

export async function addBusiness(_prev: AddState, form: FormData): Promise<AddState> {
  const { supabase, userId, profile } = await requireImportAdmin();
  const values: Record<string, string> = {};
  for (const [k, v] of form.entries()) if (typeof v === "string" && (KEYS.has(k) || k === "status")) values[k] = v.slice(0, 2100);
  const draft = values.status !== "published";

  if (!serviceClient()) return { formError: NO_KEY, values };
  if (!(await withinLimit(supabase, "manual-add", userId, 30))) return { formError: "You've added 30 businesses in the last hour. Try again later, or use Import from Excel.", values };

  const cells: RawRow["cells"] = {};
  for (const c of COLUMNS) if (values[c.key] !== undefined) cells[c.key] = values[c.key];
  // row 2: import_rows.row_no is the Excel row (2 to 100; row 1 is the header), checked by the database
  const raw: RawRow = { rowNo: ROW, cells, formulaIn: [] };
  const { records, issues } = checkRows([raw], await importLists(supabase), { required: REQUIRED });
  const errors: Partial<Record<ColumnKey, string>> = {};
  for (const i of issues) if (i.level === "error" && i.column && !errors[i.column]) errors[i.column] = i.message;
  if (Object.keys(errors).length || !records.length) return { errors, values };

  const hub = await conflictIssues(supabase, records);
  for (const i of hub) if (i.level === "error" && i.column && !errors[i.column]) errors[i.column] = i.message;
  if (Object.keys(errors).length) return { errors, values };
  const warnings = hub.filter((i) => i.level === "warning").map((i) => i.message);
  if (warnings.length && form.get("ack") !== "1") return { warnings, values };

  // a one-row import job, moved straight to importing (the same lock startImport takes)
  const data = records[0].data;
  const { data: job, error } = await supabase
    .from("import_jobs")
    .insert({ created_by: userId, created_by_name: (profile.full_name ?? "").slice(0, 120), file_name: "Added by hand", file_sha256: createHash("sha256").update(randomUUID()).digest("hex"), row_count: 1, draft, status: "checked" })
    .select("id").single();
  if (error || !job) return { formError: "The business couldn't be saved. Try again.", values };
  const jobId = String(job.id);
  const { error: rowError } = await supabase.from("import_rows").insert({ job_id: jobId, row_no: ROW, data });
  const { data: locked } = rowError ? { data: null } : await supabase.from("import_jobs").update({ status: "importing", started_at: new Date().toISOString() }).eq("id", jobId).eq("status", "checked").select("id");
  if (!locked?.length) {
    await supabase.from("import_jobs").update({ status: "rolled_back", error: "The business couldn't be saved.", finished_at: new Date().toISOString() }).eq("id", jobId);
    return { formError: "The business couldn't be saved. Try again.", values };
  }

  const tidy = (reason: string) => reason.replace(/^Row \d+: /, "").replace(/^./, (c) => c.toUpperCase());
  const made = await runImportChunk(jobId);
  if (made.status === "rolled_back") return { formError: tidy(made.reason), values };
  if (made.status !== "accounts_done") return { formError: "The owner's account is still being made. Check Business listings in a minute.", values };
  const done = await finishImport(jobId);
  if (done.status === "rolled_back") return { formError: tidy(done.reason), values };
  const s = done.signIns[0];
  const { data: company } = await supabase.from("companies").select("id").eq("slug", s.companySlug).maybeSingle();
  await supabase.rpc("cms_log", { p_action: "business.manual_add", p_entity: "companies", p_entity_id: company?.id ?? null, p_data: { name: s.company, draft } });
  return { done: true, companyId: String(company?.id ?? ""), slug: s.companySlug, name: s.company, owner: s.owner, email: s.email, link: s.link, expiresAt: s.expiresAt, draft };
}

/**
 * Dec 3 (SK): Add a business → Website → the assistant reads the site and suggests values for the empty fields
 * (lib/site-autofill.ts). Nothing is saved here. Admins only; 60 reads an hour.
 */
export async function readWebsite(website: string): Promise<{ ok: true; fields: SiteFields; usedAi: boolean; site: string } | { ok: false; error: string }> {
  const { supabase, userId } = await requireImportAdmin();
  const address = String(website ?? "").trim().slice(0, 300);
  if (!address) return { ok: false, error: "Type the website first." };
  if (!(await withinLimit(supabase, "site-read", userId, 60))) return { ok: false, error: "You've read 60 websites in the last hour. Try again later." };
  try {
    const got = await autofillFromSite(address, await importLists(supabase));
    return { ok: true, ...got };
  } catch (e) {
    const msg = e instanceof Error ? e.message : "";
    return { ok: false, error: /address|web address|read/i.test(msg) ? msg : "That website couldn’t be read. It may be down, blocking readers, or not a web page." };
  }
}
