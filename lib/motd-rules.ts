/**
 * Entrepreneur of the Day is only for people who run a business (migration 0108 has the same rule):
 * a headline role of owner, founder, CEO, president or proprietor, never a vice president or an employee title.
 */
const LEADER = /\b(owner|co-?owner|founder|co-?founder|ceo|chief executive( officer)?|president|proprietor)\b/i;
const NOT = /\b(vice[- ]president|vp)\b/i;
export const isLeaderHeadline = (h: string | null | undefined) => LEADER.test(h ?? "") && !NOT.test(h ?? "");
