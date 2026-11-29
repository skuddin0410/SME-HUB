import { useSyncExternalStore } from "react";

/**
 * Menus and short messages drawn inside the app (the "…" menus, "Thanks, the Hub team will review it"), instead of
 * system pop-ups. They look the same on iPhone and Android and also work in the web preview, which blocks pop-ups.
 */
export type SheetOption = { label: string; destructive?: boolean; onPress: () => void };
type State = { menu: { title?: string; options: SheetOption[] } | null; notice: string | null };
let state: State = { menu: null, notice: null };
const subs = new Set<() => void>();
const set = (s: Partial<State>) => { state = { ...state, ...s }; subs.forEach((f) => f()); };
let timer: ReturnType<typeof setTimeout> | undefined;

export function showMenu(options: SheetOption[], title?: string) { set({ menu: { title, options } }); }
export function closeMenu() { set({ menu: null }); }
export function showNotice(text: string) {
  set({ notice: text });
  clearTimeout(timer);
  timer = setTimeout(() => set({ notice: null }), 3500);
}
export function useSheet() {
  return useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => state, () => state);
}
