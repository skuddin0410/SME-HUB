import Link from "next/link";
import { Check, CircleAlert } from "lucide-react";
import { requireCms, timeAgo } from "@/lib/cms";
import { emailDomain } from "@/lib/email/senders";
import { cmsFixEmailJob, cmsSendTestEmail, cmsSetEmailOn } from "@/app/cms/schedule-actions";
import { ConfirmSubmit } from "@/components/cms/client";
import { BTN_OUTLINE, BTN_PRIMARY } from "@/components/cms/ui";

type Setup = { job: boolean; jobs_known: boolean; sender: string | null; email_on: boolean; flows: { id: string; name: string }[]; waiting: number; failed: number; last_sent: string | null };

function Step({ done, title, text, children }: { done: boolean; title: string; text: React.ReactNode; children?: React.ReactNode }) {
  return (
    <li className="flex flex-wrap items-center gap-3 rounded-xl border border-zinc-200 bg-white px-3.5 py-2.5 text-[0.875rem]">
      <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full ${done ? "bg-emerald-100 text-emerald-700" : "bg-rose-100 text-rose-700"}`}>
        {done ? <Check className="h-3.5 w-3.5" aria-label="Done" /> : <CircleAlert className="h-3.5 w-3.5" aria-label="Missing" />}
      </span>
      <span className="min-w-0 flex-1"><b className="block text-zinc-900">{title}</b><span className="text-[0.8125rem] text-zinc-500">{text}</span></span>
      {!done && children}
    </li>
  );
}

/**
 * CMS Phase 6e (Dec 10, SK): "Turn on automated emails" in one place. Each step says whether it's done and, when it
 * isn't, fixes it right there. Shown on Workflows and Workflows → Settings.
 */
export async function EmailChecklist() {
  const { supabase } = await requireCms("admin");
  const { data } = await supabase.rpc("cms_email_setup");
  const s = data as Setup | null;
  if (!s) return null;
  const service = !!process.env.RESEND_API_KEY;
  const steps = [service, s.job, !!s.sender, s.email_on, s.flows.length > 0];
  const done = steps.filter(Boolean).length;
  return (
    <section aria-label="Turn on automated emails" className="grid gap-2 rounded-2xl border border-zinc-200 bg-zinc-50/60 p-4">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="font-jakarta text-[1rem] font-extrabold text-zinc-950">Automated emails: {done === 5 ? "ready" : `${done} of 5 steps done`}</h2>
        <span className="flex-1" />
        {service && <form action={cmsSendTestEmail}><ConfirmSubmit className={`${BTN_OUTLINE} h-8 px-2.5`}>Send me a test email</ConfirmSubmit></form>}
      </div>
      <ol className="grid gap-1.5">
        <Step done={service} title="Email service connected" text={service ? `The website can send email, from support@${emailDomain()}.` : "The website has no email key yet (RESEND_API_KEY in AWS Amplify). Ask the developer to add it."} />
        <Step done={s.job} title="The website sends queued emails" text={s.job ? "Checked every 10 minutes." : s.jobs_known ? "The every-10-minutes job doesn’t call the email sender yet." : "The scheduled jobs aren’t set up on this database yet."}>
          {s.jobs_known && <form action={cmsFixEmailJob}><ConfirmSubmit className={`${BTN_PRIMARY} h-8 px-2.5`}>Fix it</ConfirmSubmit></form>}
        </Step>
        <Step done={!!s.sender} title="Sender account chosen" text={s.sender ? "Prepared messages come from the team account you chose." : "The team account messages come from."}>
          <Link href="/cms/workflows/settings" className={`${BTN_PRIMARY} h-8 px-2.5`}>Choose</Link>
        </Step>
        <Step done={s.email_on} title="Email sending switched on" text={s.email_on ? "Email steps in active workflows send." : "Off now: email steps are skipped."}>
          <form action={cmsSetEmailOn.bind(null, true)}><ConfirmSubmit className={`${BTN_PRIMARY} h-8 px-2.5`} confirm="Switch email sending on? Email steps in active workflows will send real emails to members.">Switch on</ConfirmSubmit></form>
        </Step>
        <Step done={s.flows.length > 0} title="At least one workflow with an email step is on" text={s.flows.length ? s.flows.slice(0, 3).map((f) => f.name).join(", ") + (s.flows.length > 3 ? ` and ${s.flows.length - 3} more` : "") : "No active workflow sends an email yet. Turn one on below, or start from a template."} />
      </ol>
      <p className="text-[0.8125rem] text-zinc-500">
        {s.last_sent ? `Last email sent ${timeAgo(s.last_sent)}` : "No workflow email sent yet"} · {s.waiting} waiting · {s.failed ? <span className="font-semibold text-rose-700">{s.failed} failed (see Run history)</span> : "0 failed"}
      </p>
    </section>
  );
}
