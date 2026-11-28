import * as api from "./api";
import { showMenu, showNotice } from "./sheet";
import type { StringKey } from "@/i18n/strings";

type T = ((k: StringKey, v?: Record<string, string | number>) => string);
const REASON_KEY: Record<api.ReportReason, StringKey> = {
  spam: "safe.r.spam", harassment: "safe.r.harassment", inappropriate: "safe.r.inappropriate", misinformation: "safe.r.misinformation", other: "safe.r.other",
};

/**
 * Report something: the member picks a reason, it goes to the Hub team's moderation queue (the same reports the
 * website sends), and they see a thank-you. Used for posts, members, comments, messages and stories.
 */
export function reportFlow(t: T, send: (reason: api.ReportReason) => Promise<void>) {
  showMenu(api.REPORT_REASONS.map((r) => ({
    label: t(REASON_KEY[r]),
    onPress: () => { send(r).then(() => showNotice(t("safe.thanks"))).catch(() => showNotice(t("common.error"))); },
  })), t("safe.why"));
}

/** Block, with a clear question first. After blocking, their posts, comments, stories and messages disappear for you. */
export function blockFlow(t: T, me: string, other: { id: string; name: string }, after?: () => void) {
  showMenu([{
    label: t("safe.blockYes", { name: other.name }), destructive: true,
    onPress: () => { api.blockMember(me, other.id).then(() => { showNotice(t("safe.blocked", { name: other.name })); after?.(); }).catch(() => showNotice(t("common.error"))); },
  }], t("safe.blockQ", { name: other.name }));
}
