import type { Tone } from "@/components/cms/ui";

/** CMS Business listings: how each page's status shows, and which ones the team can publish from the list. */
const STATUS: Record<string, { label: string; tone: Tone }> = {
  draft: { label: "Draft", tone: "amber" },
  pending: { label: "Waiting for approval", tone: "blue" },
  published: { label: "Published", tone: "green" },
  rejected: { label: "Not approved", tone: "rose" },
  deleted: { label: "Deleted", tone: "zinc" },
};

/** The filter choices, in the order they are listed. */
export const BIZ_STATUSES = (["draft", "pending", "published", "rejected"] as const).map((value) => ({ value, label: STATUS[value].label }));

export function bizStatus(status: string): { label: string; tone: Tone; canPublish: boolean } {
  const s = STATUS[status] ?? { label: status, tone: "zinc" as Tone };
  return { ...s, canPublish: ["draft", "pending", "rejected"].includes(status) };
}

/** The ?status= filter, or "" for every page. */
export function statusFilter(v: string | undefined): string {
  return BIZ_STATUSES.some((s) => s.value === v) ? (v as string) : "";
}
