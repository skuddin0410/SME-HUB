import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const notFound = () => NextResponse.json({ error: "This file isn’t available" }, { status: 404 });

/**
 * Dec 4: a file sent in a message. The database returns the message only to the people in the conversation
 * (?biz=1: a business conversation, to its writer and the business's team), and the private bucket only signs a
 * file sent in such a message. The link lasts 5 minutes. ?dl=1 downloads it under its name; photos and PDFs
 * otherwise open in the browser, everything else downloads.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) return notFound();
  const url = new URL(req.url);
  const supabase = await createClient();
  const { data } = await supabase
    .from(url.searchParams.get("biz") === "1" ? "business_inquiry_messages" : "messages")
    .select("file_path, file_name, file_type")
    .eq("id", id)
    .maybeSingle();
  const row = data as { file_path: string | null; file_name: string | null; file_type: string | null } | null;
  if (!row?.file_path) return notFound();
  const inline = url.searchParams.get("dl") !== "1" && (row.file_type === "application/pdf" || /^image\/(jpeg|png|webp|gif)$/.test(row.file_type ?? ""));
  const { data: signed } = await supabase.storage.from("message-files").createSignedUrl(row.file_path, 300, inline ? undefined : { download: row.file_name || "file" });
  if (!signed?.signedUrl) return notFound();
  return NextResponse.redirect(signed.signedUrl, { status: 302, headers: { "Cache-Control": "private, no-store" } });
}
