"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { requireCms, isUuid } from "@/lib/cms";
import { flashUrl, friendlyDbError } from "@/lib/cms-flash";
import { goesOut, readSchedule, readWhen } from "@/lib/cms-schedule";
import { sendEmail } from "@/lib/email/send";

/**
 * CMS Phase 6e (Dec 10, SK): scheduled posts (Posts → Scheduled) and the "Turn on automated emails" checklist.
 * A scheduled post is an ordinary post with a time; the database's publishing job puts it out every minute.
 */

export type ScheduleState = { error?: string; ok?: string };
type Db = Awaited<ReturnType<typeof requireCms>>["supabase"];

async function log(supabase: Db, action: string, entity: string, id: string, data: Record<string, unknown> = {}) {
  await supabase.rpc("cms_log", { p_action: action, p_entity: entity, p_entity_id: id, p_data: data });
  revalidatePath("/", "layout");
}

async function back(message: string, tone: "error" | "ok" = "error"): Promise<never> {
  const h = await headers();
  redirect(flashUrl(h.get("referer"), h.get("host"), message, tone));
}

export async function cmsSchedulePost(_prev: ScheduleState, form: FormData): Promise<ScheduleState> {
  const read = readSchedule(form, new Date().toISOString());
  if ("error" in read) return read;
  const { supabase, profile } = await requireCms("posts");
  const { data, error } = await supabase.from("posts")
    .insert({ author_id: profile.id, body: read.ok.body, visibility: read.ok.visibility, kind: "update", scheduled_at: read.ok.at })
    .select("id").single();
  if (error) return { error: friendlyDbError(error) };
  await log(supabase, "post.schedule", "posts", (data as { id: string }).id, { at: read.ok.at });
  return { ok: `Scheduled. It goes out ${goesOut(read.ok.at)}.` };
}

export async function cmsReschedulePost(postId: string, _prev: ScheduleState, form: FormData): Promise<ScheduleState> {
  if (!isUuid(postId)) return { error: "That post could not be found." };
  const when = readWhen(form, new Date().toISOString());
  if ("error" in when) return when;
  const { supabase } = await requireCms("posts");
  const { data, error } = await supabase.from("posts").update({ scheduled_at: when.at }).eq("id", postId).eq("status", "scheduled").select("id");
  if (error) return { error: friendlyDbError(error) };
  if (!data?.length) return { error: "This post has already gone out, or it was deleted." };
  await log(supabase, "post.reschedule", "posts", postId, { at: when.at });
  return { ok: `Moved. It goes out ${goesOut(when.at)}.` };
}

export async function cmsPublishNow(postId: string) {
  if (!isUuid(postId)) return back("That post could not be found.");
  const { supabase } = await requireCms("posts");
  const { data, error } = await supabase.from("posts").update({ status: "published" }).eq("id", postId).eq("status", "scheduled").select("id");
  if (error) return back(friendlyDbError(error));
  if (!data?.length) return back("This post has already gone out, or it was deleted.");
  await log(supabase, "post.publish_now", "posts", postId);
  return back("Published. It’s on the feed now.", "ok");
}

// ---------- automated emails ----------

export async function cmsFixEmailJob() {
  const { supabase } = await requireCms("admin");
  const { data, error } = await supabase.rpc("cms_fix_email_job");
  if (error) return back(friendlyDbError(error));
  if (!data) return back("The other scheduled jobs aren’t set up on this database yet, so the email job couldn’t be added. Ask the developer to add the website’s address to cron_targets.");
  await log(supabase, "workflow.email_job", "wf_settings", "1");
  return back("Done. The website now sends queued emails every 10 minutes.", "ok");
}

export async function cmsSetEmailSender(form: FormData) {
  const id = String(form.get("sender") ?? "");
  if (!isUuid(id)) return back("Choose the team account emails come from.");
  const { supabase } = await requireCms("admin");
  const { error } = await supabase.from("wf_settings").update({ sender_id: id, updated_at: new Date().toISOString() }).eq("id", 1);
  if (error) return back(friendlyDbError(error));
  await log(supabase, "workflow.sender", "wf_settings", "1", { sender: id });
  return back("Sender saved.", "ok");
}

export async function cmsSetEmailOn(on: boolean) {
  const { supabase } = await requireCms("admin");
  const { error } = await supabase.from("wf_settings").update({ email_on: on, updated_at: new Date().toISOString() }).eq("id", 1);
  if (error) return back(friendlyDbError(error));
  await log(supabase, on ? "workflow.email_on" : "workflow.email_off", "wf_settings", "1");
  return back(on ? "Email sending is on. Email steps in active workflows send from now on." : "Email sending is off. Email steps are skipped.", "ok");
}

/** One plain email to the person pressing the button, through the same service the workflows use. */
export async function cmsSendTestEmail() {
  const { supabase } = await requireCms("admin");
  const { data } = await supabase.auth.getUser();
  const to = data.user?.email;
  if (!to) return back("Your account has no email address.");
  if (!process.env.RESEND_API_KEY) return back("The email service isn’t connected on this website (RESEND_API_KEY is missing), so nothing can be sent yet.");
  try {
    await sendEmail({
      from: "hello", to,
      subject: "SMB Circle test email",
      text: "This is a test from Workflows in the SMB Circle CMS. If you can read it, automated emails can reach your inbox.",
      html: `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.55">This is a test from Workflows in the SMB Circle CMS. If you can read it, automated emails can reach your inbox.</div>`,
      idempotencyKey: `wf-test-${to}-${new Date().toISOString().slice(0, 16)}`,
    });
  } catch (e) {
    console.error("test email:", (e as Error).message);
    return back("The email service refused the message. Check the sending domain in Resend.");
  }
  return back(`Test email sent to ${to}. Check your inbox (and spam) in a minute.`, "ok");
}
