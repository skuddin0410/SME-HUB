/**
 * Downloaded lessons and progress made without a connection.
 * Files live in the app's own document folder (removed with the app). Progress is queued on the phone and sent
 * once when the connection comes back, through sync_lesson_progress, which never undoes progress from another device.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import NetInfo from "@react-native-community/netinfo";
import { Directory, File, Paths } from "expo-file-system";
import { useEffect, useState, useSyncExternalStore } from "react";
import { afterSync, pending, record, view, type Progress, type ProgressMap } from "./progress-core";
import { supabase } from "./supabase";
import * as api from "./api";

// ---------- a tiny store the screens subscribe to ----------
type State = { queue: ProgressMap; cache: ProgressMap; downloads: Record<string, Download>; busy: Record<string, number> };
export type Download = { lessonId: string; courseSlug: string; courseTitle: string; title: string; type: string; file: string | null; body: string[]; bytes: number; savedAt: string };
let state: State = { queue: {}, cache: {}, downloads: {}, busy: {} };
const listeners = new Set<() => void>();
const KEYS = { queue: "smehub.progress.queue.v1", cache: "smehub.progress.cache.v1", downloads: "smehub.downloads.v1" };
function set(next: Partial<State>, persist = true) {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
  if (persist) {
    if (next.queue) AsyncStorage.setItem(KEYS.queue, JSON.stringify(state.queue));
    if (next.cache) AsyncStorage.setItem(KEYS.cache, JSON.stringify(state.cache));
    if (next.downloads) AsyncStorage.setItem(KEYS.downloads, JSON.stringify(state.downloads));
  }
}
export function useOffline<T>(pick: (s: State) => T): T {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => pick(state));
}

let loaded = false;
export async function loadOffline() {
  if (loaded) return;
  loaded = true;
  const [q, c, d] = await Promise.all([AsyncStorage.getItem(KEYS.queue), AsyncStorage.getItem(KEYS.cache), AsyncStorage.getItem(KEYS.downloads)]);
  set({ queue: q ? JSON.parse(q) : {}, cache: c ? JSON.parse(c) : {}, downloads: d ? JSON.parse(d) : {} }, false);
  // sync once whenever the phone comes back online
  NetInfo.addEventListener((s) => { if (s.isConnected && s.isInternetReachable !== false) syncProgress(); });
}

// ---------- progress ----------
export function lessonState(lessonId: string): Progress | undefined {
  return view(state.cache, state.queue, lessonId);
}
export function recordProgress(change: { lesson_id: string; done_at?: string | null; video_pos?: number; opened?: boolean }) {
  set({ queue: record(state.queue, { lesson_id: change.lesson_id, done_at: change.done_at ?? null, video_pos: change.video_pos ?? 0, opened: change.opened }) });
  syncProgress();
}
/** The server's progress for a course, merged into what the phone shows (called when a course opens online). */
export async function refreshCourse(courseId: string, me: string) {
  const rows = await api.serverProgress(courseId, me);
  const cache = { ...state.cache };
  for (const r of rows) cache[r.lesson_id] = { lesson_id: r.lesson_id, done_at: r.done_at, video_pos: Number(r.video_pos), updated_at: r.updated_at };
  set({ cache });
}

let syncing: Promise<void> | null = null;
export function syncProgress() {
  if (syncing) return syncing;
  syncing = (async () => {
    try {
      const items = pending(state.queue);
      if (!items.length) return;
      const net = await NetInfo.fetch();
      if (!net.isConnected) return;
      const { data: s } = await supabase.auth.getSession();
      if (!s.session) return;
      const { data, error } = await supabase.rpc("sync_lesson_progress", { p_items: items });
      if (error) return; // kept in the queue; tried again on the next reconnection or lesson change
      const out = afterSync(state.queue, items, (data ?? []) as Parameters<typeof afterSync>[2], state.cache);
      set({ queue: out.queue, cache: out.cache });
    } finally {
      syncing = null;
    }
  })();
  return syncing;
}
export function useProgress(lessonId: string) {
  return useOffline((s) => view(s.cache, s.queue, lessonId));
}

// ---------- downloads ----------
const folder = () => new Directory(Paths.document, "lessons");

export async function downloadLesson(l: { id: string; title: string; type: string }, c: { slug: string; title: string }) {
  if (state.busy[l.id] != null) return;
  set({ busy: { ...state.busy, [l.id]: 0 } }, false);
  try {
    if (!(await api.canDownload(l.id))) throw new Error("not-eligible");
    const content = await api.lessonContent(l.id);
    let file: string | null = null;
    let size = JSON.stringify(content?.body ?? []).length;
    if (l.type === "video" && content?.video_path) {
      const url = await api.lessonVideoUrl(content.video_path);
      if (!url) throw new Error("no-video");
      const dir = folder();
      if (!dir.exists) dir.create({ intermediates: true });
      const dest = new File(dir, `${l.id}.mp4`);
      if (dest.exists) dest.delete();
      const f = await File.downloadFileAsync(url, dest);
      file = f.uri;
      size += f.size ?? 0;
    }
    const d: Download = { lessonId: l.id, courseSlug: c.slug, courseTitle: c.title, title: l.title, type: l.type, file, body: content?.body ?? [], bytes: size, savedAt: new Date().toISOString() };
    set({ downloads: { ...state.downloads, [l.id]: d } });
  } finally {
    const { [l.id]: _, ...rest } = state.busy;
    set({ busy: rest }, false);
  }
}
export function removeDownload(lessonId: string) {
  const d = state.downloads[lessonId];
  if (d?.file) {
    try { const f = new File(d.file); if (f.exists) f.delete(); } catch { /* already gone */ }
  }
  const { [lessonId]: _, ...rest } = state.downloads;
  set({ downloads: rest });
}
export function useOnline() {
  const [online, setOnline] = useState(true);
  useEffect(() => NetInfo.addEventListener((s) => setOnline(Boolean(s.isConnected) && s.isInternetReachable !== false)), []);
  return online;
}
