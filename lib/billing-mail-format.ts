import type { PlanKey } from "@/lib/billing";

/** What a member keeps and loses when moving to a lower plan (plain sentences, as in the design sample). */
const KEEPS: Record<PlanKey, string> = {
  free: "Your profile, connections, posts and groups",
  plus: "Your profile, connections, posts, groups and business pages",
  advisor: "Everything on SMB Circle Advisor",
};
const LOSES: Record<string, string> = {
  "advisor>plus": "Hosting events, Zoom bookings and the SMB Circle Advisor badge",
  "advisor>free": "Hosting events, Zoom bookings, the SMB Circle Advisor badge and your extra business pages",
  "plus>free": "Your featured listing, extra business pages, offers and private groups",
};
export function keepLose(from: PlanKey, to: PlanKey) {
  return { keep_list: KEEPS[to], lose_list: LOSES[`${from}>${to}`] ?? "" };
}
