import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { nameKey, type CompanyRow, type RowIssue } from "@/lib/import/companies";

/** Shared by the Excel import and "Add a business": kept out of the "use server" files so it isn't a callable action. */
type Conflict = { kind: "email" | "company" | "company_elsewhere" | "name_blocked"; value: string; detail: string | null };

/** The Hub-side conflicts for these rows: errors and warnings in the RowIssue shape. */
export async function conflictIssues(supabase: SupabaseClient, records: { rowNo: number; data: CompanyRow }[]): Promise<RowIssue[]> {
  if (!records.length) return [];
  const { data, error } = await supabase.rpc("cms_import_conflicts", {
    p_emails: records.map((r) => r.data.ownerEmail),
    p_names: records.map((r) => ({ key: nameKey(r.data.name), city: r.data.city, name: r.data.name })),
  });
  if (error) throw new Error("The check against SMB Circle didn't work. Try again.");
  const issues: RowIssue[] = [];
  for (const c of (data ?? []) as Conflict[]) {
    for (const r of records) {
      const sameName = nameKey(r.data.name) === c.value;
      if (c.kind === "email" && r.data.ownerEmail === c.value) issues.push({ rowNo: r.rowNo, column: "ownerEmail", level: "error", message: "This email already has an account on SMB Circle." });
      else if (c.kind === "company" && sameName && c.detail?.toLowerCase().endsWith(`, ${r.data.city.toLowerCase()}`)) issues.push({ rowNo: r.rowNo, column: "name", level: "error", message: `This company is already on SMB Circle: ${c.detail}.` });
      else if (c.kind === "company_elsewhere" && sameName) issues.push({ rowNo: r.rowNo, column: "name", level: "warning", message: `A company with this name is already on SMB Circle: ${c.detail}. Check it isn't the same one.` });
      else if (c.kind === "name_blocked" && sameName) issues.push({ rowNo: r.rowNo, column: "name", level: "warning", message: `This name uses the protected name "${c.detail}". Check the business may use it.` });
    }
  }
  return issues;
}
