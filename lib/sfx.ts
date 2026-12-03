"use client";

/**
 * Dec 3 (SK): the Hub's sound effects, set C "Marimba" (chosen by SK). Made in the browser with Web Audio, so there
 * are no files to download. Sounds play only after the member has clicked or typed on the page (browsers block it
 * otherwise), quietly, and never when the member turned sounds off in Settings (saved on this device).
 */
export type Sfx = "login" | "start" | "done" | "error";

const KEY = "smbhub.sound";
export function soundOn(): boolean {
  try { return localStorage.getItem(KEY) !== "off"; } catch { return true; }
}
export function setSoundOn(on: boolean) {
  try { localStorage.setItem(KEY, on ? "on" : "off"); } catch {}
}

let ctx: AudioContext | null = null;
function audio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  ctx ??= new AC();
  if (ctx.state === "suspended") ctx.resume().catch(() => {});
  return ctx;
}

const VOL = 0.7;
function note(c: AudioContext, f: number, at: number, dur: number, vol: number) {
  const t = c.currentTime + at;
  const o = c.createOscillator(), g = c.createGain();
  o.type = "triangle";
  o.frequency.setValueAtTime(f, t);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol * VOL, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(c.destination);
  o.start(t); o.stop(t + dur + 0.05);
  // the bright "wood" overtone of a marimba bar
  const o2 = c.createOscillator(), g2 = c.createGain();
  o2.type = "sine";
  o2.frequency.setValueAtTime(f * 4, t);
  g2.gain.setValueAtTime(0.0001, t);
  g2.gain.exponentialRampToValueAtTime(vol * VOL * 0.35, t + 0.006);
  g2.gain.exponentialRampToValueAtTime(0.0001, t + dur * 0.4);
  o2.connect(g2).connect(c.destination);
  o2.start(t); o2.stop(t + dur);
}

const SOUNDS: Record<Sfx, (c: AudioContext) => void> = {
  login: (c) => [523, 659, 784, 1047].forEach((f, i) => note(c, f, i * 0.09, 0.45, 0.16)),
  start: (c) => note(c, 784, 0, 0.25, 0.1),
  done: (c) => { note(c, 659, 0, 0.35, 0.17); note(c, 988, 0.1, 0.5, 0.16); },
  error: (c) => { note(c, 440, 0, 0.3, 0.15); note(c, 349, 0.12, 0.45, 0.14); },
};

/** Plays a sound effect, if sounds are on. Never throws. */
export function sfx(name: Sfx) {
  try {
    if (!soundOn()) return;
    const c = audio();
    if (c) SOUNDS[name](c);
  } catch {}
}
