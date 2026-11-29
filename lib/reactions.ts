/**
 * Update 65 (review item 3): business reactions instead of heart and "funny". Stored names stay stable where they
 * can (old "like" reactions read as Valuable, "insight" as Insightful, "support" as I can help); "love" became
 * Celebrate and "funny" became Valuable in migration 0089.
 */
export const REACTION_KINDS = ["like", "insight", "interested", "support", "collaborate", "celebrate"] as const;
export type ReactionKind = (typeof REACTION_KINDS)[number];

export const REACTION_LABEL: Record<ReactionKind, string> = {
  like: "Valuable",
  insight: "Insightful",
  interested: "Interested",
  support: "I can help",
  collaborate: "Collaborate",
  celebrate: "Celebrate",
};

/** The name a reaction shows on a given kind of post: on Hiring posts "I can help" reads "Refer someone". */
export function reactionLabel(kind: ReactionKind, postKind?: string | null): string {
  if (kind === "support" && postKind === "hiring") return "Refer someone";
  return REACTION_LABEL[kind];
}

/** The order reactions appear in the picker: on Questions "I can help" comes first, on Hiring "Refer someone". */
export function reactionOrder(postKind?: string | null): ReactionKind[] {
  if (postKind === "question" || postKind === "hiring") return ["support", ...REACTION_KINDS.filter((k) => k !== "support")];
  return [...REACTION_KINDS];
}
