import { buildTemplate, TEMPLATE_FILE } from "@/lib/import/template";
import { importLists, NotAdminError, requireImportAdmin } from "@/lib/import/guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The bulk import's Excel template, with dropdowns from the live category and subcategory lists (admins only). */
export async function GET() {
  let supabase;
  try {
    ({ supabase } = await requireImportAdmin());
  } catch (e) {
    if (e instanceof NotAdminError) return new Response("Admins only", { status: 403 });
    throw e; // requireCms() redirects to the CMS sign-in
  }
  const file = await buildTemplate(await importLists(supabase));
  return new Response(new Uint8Array(file), {
    headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": `attachment; filename="${TEMPLATE_FILE}"`,
      "cache-control": "no-store",
    },
  });
}
