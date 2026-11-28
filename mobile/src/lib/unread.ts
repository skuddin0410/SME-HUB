import { useSyncExternalStore } from "react";
import * as api from "./api";

/** The red numbers on the Notifications tab and the message icon, shared by every screen. */
let state = { notes: 0, messages: 0 };
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

export function setUnread(next: Partial<typeof state>) { state = { ...state, ...next }; emit(); }
export async function refreshUnread(me: string) {
  try { setUnread(await api.unread(me)); } catch { /* keep the last numbers */ }
}
export function useUnread() {
  return useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => state, () => state);
}
