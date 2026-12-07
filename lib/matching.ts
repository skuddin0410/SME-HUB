/** Update 65 (review item 1): the matching answers that power search, the directory and introductions. */
export const WAYS = [
  ["referrals", "Referrals"],
  ["mentorship", "Mentorship"],
  ["partnerships", "Partnerships"],
  ["speaking", "Speaking"],
  ["media", "Media opportunities"],
  ["paid", "Paid services"],
] as const;
export type Way = (typeof WAYS)[number][0];
export const STAGES = [
  ["idea", "Idea stage"],
  ["startup", "Just started (under 2 years)"],
  ["growing", "Growing"],
  ["established", "Established"],
] as const;
export const CONNECT_BY = [
  ["message", "SMB Circle message"],
  ["call", "Video call"],
  ["email", "Email"],
] as const;
export const REQUEST_CATEGORIES = [
  ["customers", "Customers"],
  ["suppliers", "Suppliers"],
  ["funding", "Funding"],
  ["partners", "Partners"],
  ["staff", "Staff"],
  ["advice", "Advice"],
  ["referrals", "Referrals"],
  ["other", "Something else"],
] as const;
export type Matching = {
  who_i_help: string;
  ways: Way[];
  want_to_meet: string;
  service_area: string;
  languages: string[];
  connect_by: "message" | "call" | "email";
  stage: "idea" | "startup" | "growing" | "established" | null;
  open_referrals: boolean;
};
export const EMPTY_MATCHING: Matching = { who_i_help: "", ways: [], want_to_meet: "", service_area: "", languages: [], connect_by: "message", stage: null, open_referrals: false };
export type MemberRequest = { id: string; title: string; category: string; location: string; needed_by: string | null; status: "open" | "fulfilled"; created_at: string };
export const label = <T extends readonly (readonly [string, string])[]>(list: T, k: string | null | undefined) => list.find(([v]) => v === k)?.[1] ?? "";
