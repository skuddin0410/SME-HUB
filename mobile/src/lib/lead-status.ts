import type { LeadStatus } from "./api";

/** Colours for a lead's status pill (light background, dark text; readable in both light and dark mode). */
export const STATUS_TINT: Record<LeadStatus, [string, string]> = { new: ["#E8F0FF", "#1D4ED8"], quoted: ["#FFF0D1", "#6B4300"], won: ["#DDF3E4", "#17552F"], lost: ["#F1F2F6", "#52525B"] };
