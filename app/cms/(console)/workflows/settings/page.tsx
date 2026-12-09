import Link from "next/link";
import { requireCms } from "@/lib/cms";
import { BTN_OUTLINE, Card, PageHeader } from "@/components/cms/ui";
import { WfSettingsForm } from "@/components/cms/workflow-bits";
import { EmailChecklist } from "@/components/cms/email-checklist";

export const metadata = { title: "Workflow settings" };

export default async function WorkflowSettings() {
  const { supabase } = await requireCms();
  const { data } = await supabase.from("wf_settings").select("sender_id, email_on, push_on").eq("id", 1).maybeSingle();
  const s = data as { sender_id: string | null; email_on: boolean; push_on: boolean } | null;
  let email = "";
  if (s?.sender_id) {
    const { data: u } = await supabase.rpc("cms_users", { p_search: s.sender_id, p_limit: 1 });
    email = ((u ?? []) as { id: string; email: string }[]).find((x) => x.id === s.sender_id)?.email ?? "";
  }
  return (
    <>
      <PageHeader title="Workflow settings" description="Where prepared messages come from and which channels workflows may use." actions={<Link href="/cms/workflows" className={BTN_OUTLINE}>All workflows</Link>} />
      <EmailChecklist />
      <Card>
        <WfSettingsForm senderEmail={email} emailOn={!!s?.email_on} pushOn={s?.push_on !== false} />
        <p className="mt-4 text-[0.8125rem] leading-relaxed text-zinc-500">
          Prepared messages arrive in the member’s Messages from this account. Members who only accept messages from their connections get a notification instead. Standard steps (tags, access, messages, badges and moderation) need no AI provider.
        </p>
      </Card>
    </>
  );
}
