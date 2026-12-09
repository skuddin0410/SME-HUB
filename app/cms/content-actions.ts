"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireCms } from "@/lib/cms";
import { contentKind, torontoLocalToIso, type ContentKind, type Field } from "@/lib/cms-content";
import { cleanHelpHtml } from "@/lib/safe-html";
import { aAn } from "@/lib/cms-words";

/**
 * Add, edit and delete for the CMS content screens. Only the fields listed for that kind of content are read, each
 * checked by its kind; the database's rules decide who may write (team members only) and record every change in the
 * Audit log (migration 0086).
 */
export type RowState = { error?: string; fields?: Record<string, string> };

const ID = /^[a-z0-9][a-z0-9-]{1,80}$/;

function kindOf(slug: string): ContentKind {
  const k = contentKind(slug);
  if (!k) throw new Error("Unknown content type.");
  return k;
}

/** One field from the form, checked. Returns [value, error]. */
function read(f: Field, form: FormData): [unknown, string | null] {
  const raw = form.get(f.key);
  const s = typeof raw === "string" ? raw.replace(/\r\n/g, "\n") : "";
  const trimmed = s.trim();
  const tooLong = f.max && f.kind !== "number" && f.kind !== "lines" && trimmed.length > f.max ? `${f.label}: at most ${f.max} characters.` : null;
  switch (f.kind) {
    case "bool":
      return [raw === "on" || raw === "true", null];
    case "number": {
      if (trimmed === "") return [null, f.required ? `${f.label} is needed.` : null];
      const n = Number(trimmed);
      if (!Number.isFinite(n) || !Number.isInteger(n)) return [null, `${f.label} must be a whole number.`];
      if ((f.min !== undefined && n < f.min) || (f.max !== undefined && n > f.max)) return [null, `${f.label} must be between ${f.min ?? 0} and ${f.max}.`];
      return [n, null];
    }
    case "datetime": {
      if (trimmed === "") return [null, f.required ? `${f.label} is needed.` : null];
      const iso = torontoLocalToIso(trimmed);
      return iso ? [iso, null] : [null, `${f.label}: choose a date and time.`];
    }
    case "date":
      if (trimmed === "") return [null, f.required ? `${f.label} is needed.` : null];
      return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? [trimmed, null] : [null, `${f.label}: choose a date.`];
    case "lines": {
      const lines = trimmed.split("\n").map((l) => l.trim()).filter(Boolean);
      if (f.required && !lines.length) return [[], `${f.label} is needed.`];
      if (f.max && lines.length > f.max) return [lines, `${f.label}: at most ${f.max} lines.`];
      return [lines.map((l) => l.slice(0, 500)), null];
    }
    case "select": {
      if (f.options && !f.options.some(([v]) => v === s)) return [null, `${f.label}: choose one of the options.`];
      if (f.required && !s) return [null, `${f.label} is needed.`];
      return [s, null];
    }
    case "id":
      return ID.test(trimmed) && trimmed.length <= (f.max ?? 80) ? [trimmed, null] : [null, `${f.label}: lowercase letters, numbers and dashes only.`];
    case "html":
      if (f.required && !trimmed) return [null, `${f.label} is needed.`];
      return [cleanHelpHtml(trimmed), tooLong];
    default:
      if (f.required && !trimmed) return [null, `${f.label} is needed.`];
      return [trimmed, tooLong];
  }
}

/** A database refusal, in words the team can act on. */
function friendly(error: { code?: string; message: string }, k: ContentKind): string {
  if (error.code === "23505") { const a = aAn(k.noun); return `${a[0].toUpperCase()}${a.slice(1)} with that web address name already exists.`; }
  if (error.code === "23514") return "One of the values isn't allowed here. Check lengths, choices and that end times are after start times.";
  if (error.code === "23503") return `This ${k.noun} is still used elsewhere, so it can't be removed.`;
  if (error.code === "42501" || /row-level security/i.test(error.message)) return "Only the SMB Circle team can do this.";
  return "Couldn't save. Try again in a moment.";
}

export async function cmsSaveContent(slug: string, id: string | null, _prev: RowState, form: FormData): Promise<RowState> {
  const k = kindOf(slug);
  const { supabase } = await requireCms("content");
  const creating = id === null;
  if (creating && k.create !== true) return { error: `New ${k.noun}s are added on the hub.` };
  if (!creating && !k.fields.length) return { error: `${k.title} can't be edited here.` };

  const row: Record<string, unknown> = {};
  const fields: Record<string, string> = {};
  for (const f of k.fields) {
    if (f.kind === "id" && !creating) continue; // web address names never change
    const [value, err] = read(f, form);
    if (err) fields[f.key] = err;
    else row[f.key] = value;
  }
  // options read from another table: the value must exist there
  for (const f of k.fields.filter((x) => x.optionsFrom && row[x.key])) {
    const { data } = await supabase.from(f.optionsFrom!.table).select(f.optionsFrom!.value).eq(f.optionsFrom!.value, row[f.key] as string).maybeSingle();
    if (!data) fields[f.key] = `${f.label}: choose one of the options.`;
  }
  if (Object.keys(fields).length) return { error: "Check the highlighted fields.", fields };
  if (k.table === "help_articles") row.updated_on = new Date().toISOString().slice(0, 10);
  if (k.table === "grant_programs") row.updated_at = new Date().toISOString();

  const res = creating ? await supabase.from(k.table).insert(row).select(k.idCol).single() : await supabase.from(k.table).update(row).eq(k.idCol, id).select(k.idCol).maybeSingle();
  if (res.error) return { error: friendly(res.error, k) };
  if (!res.data) return { error: `That ${k.noun} no longer exists, or you can't change it.` };
  revalidatePath("/", "layout");
  redirect(`/cms/content/${k.slug}?saved=1`);
}

export async function cmsDeleteContent(slug: string, id: string): Promise<RowState> {
  const k = kindOf(slug);
  if (!k.remove) return { error: `${k.title} can't be deleted here.` };
  const { supabase } = await requireCms("content");
  // a topic with articles would take them with it: refuse instead
  if (k.table === "help_topics") {
    const { count } = await supabase.from("help_articles").select("id", { count: "exact", head: true }).eq("topic", id);
    if (count) return { error: `This topic has ${count} article${count === 1 ? "" : "s"}. Move or delete them first.` };
  }
  const { data, error } = await supabase.from(k.table).delete().eq(k.idCol, id).select(k.idCol);
  if (error) return { error: friendly(error, k) };
  if (!data?.length) {
    return { error: k.table === "courses" ? "Only draft courses with nobody enrolled can be deleted. Set it to draft, or keep it." : `That ${k.noun} couldn't be deleted.` };
  }
  revalidatePath("/", "layout");
  redirect(`/cms/content/${k.slug}?deleted=1`);
}

export async function cmsContentStatus(slug: string, id: string, status: string): Promise<RowState> {
  const k = kindOf(slug);
  const r = k.rpcStatus;
  if (!r || !r.options.some(([v]) => v === status)) return { error: "That change isn't available." };
  const { supabase } = await requireCms("content");
  const { error } = await supabase.rpc(r.fn, { [r.idArg]: id, [r.statusArg]: status });
  if (error) return { error: friendly(error, k) };
  revalidatePath("/", "layout");
  return {};
}

/**
 * Dec 9 (SK): change a help article's web address. The database copies it to the new address, moves its videos and
 * votes, keeps the old address as a redirect and updates links in other articles.
 */
export async function cmsRenameHelpArticle(oldId: string, _prev: RowState, form: FormData): Promise<RowState> {
  const next = String(form.get("new_id") ?? "").trim().toLowerCase();
  if (!ID.test(next)) return { error: "Use lowercase letters, numbers and dashes only, e.g. about-smb-circle." };
  const { supabase } = await requireCms("content");
  const { error } = await supabase.rpc("cms_rename_help_article", { p_old: oldId, p_new: next });
  if (error) return { error: /already uses|lowercase|could not be found/i.test(error.message) ? error.message : "Couldn't change the address. Try again." };
  await supabase.rpc("cms_log", { p_action: "help.rename", p_entity: "help_articles", p_entity_id: next, p_data: { from: oldId, to: next } });
  revalidatePath("/", "layout");
  redirect(`/cms/content/help-articles/${encodeURIComponent(next)}?cmsok=${encodeURIComponent(`Address changed. /help/${oldId} now redirects here.`)}`);
}
