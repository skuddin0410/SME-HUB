"use client";

/**
 * Makes story photos and videos small before they are uploaded, the way Instagram does, so they open at once.
 * Everything runs in the member's browser: nothing leaves their device except the smaller file. If the browser
 * can't do it (old browser, unusual file), the original is uploaded exactly as before.
 */

/** Longest side of a story photo after resizing (a full-screen phone story is 1080 × 1920). */
export const STORY_PHOTO_EDGE = 1920;
/** Longest side of a story video after resizing (720p). */
export const STORY_VIDEO_EDGE = 1280;
/** Story video bitrate: about 2.5 Mbit/s, close to what Instagram serves for stories. */
export const STORY_VIDEO_BITRATE = 2_500_000;
const AUDIO_BITRATE = 128_000;
/** A video already at or under this bitrate and size is left alone. */
const SMALL_VIDEO_BPS = 3_500_000;
/** A photo under this size that needs no resizing is left alone. */
const SMALL_PHOTO_BYTES = 400 * 1024;

export type Compressed = { blob: Blob; ext: string };

/** The size that fits inside `max` on its longest side, keeping the shape, never enlarging, in even pixels. */
export function fitLongEdge(w: number, h: number, max: number): { w: number; h: number } {
  if (!(w > 0) || !(h > 0)) return { w: 0, h: 0 };
  const k = Math.min(1, max / Math.max(w, h));
  const even = (n: number) => Math.max(2, Math.round((n * k) / 2) * 2);
  return k === 1 ? { w, h } : { w: even(w), h: even(h) };
}

/** A smaller JPEG for a story photo, or null to upload the original (GIFs keep their animation). */
export async function compressStoryPhoto(file: File, ext: string, allowed: string[]): Promise<Compressed | null> {
  try {
    if (ext === "gif" || !allowed.includes("jpg") || typeof createImageBitmap === "undefined") return null;
    const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
    const { w, h } = fitLongEdge(bmp.width, bmp.height, STORY_PHOTO_EDGE);
    if (w === bmp.width && h === bmp.height && file.size <= SMALL_PHOTO_BYTES) { bmp.close(); return null; }
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) { bmp.close(); return null; }
    ctx.fillStyle = "#fff"; // a see-through PNG gets a white background instead of black
    ctx.fillRect(0, 0, w, h);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bmp, 0, 0, w, h);
    bmp.close();
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.85));
    return blob && blob.size < file.size ? { blob, ext: "jpg" } : null;
  } catch {
    return null;
  }
}

/**
 * A 720p MP4 (H.264 + AAC, ready to play before it has fully downloaded) for a story video, or null to upload
 * the original. `onProgress` gets 0 to 1.
 */
export async function compressStoryVideo(file: File, ext: string, allowed: string[], onProgress?: (p: number) => void): Promise<Compressed | null> {
  try {
    if (!allowed.includes("mp4") || typeof VideoEncoder === "undefined") return null;
    const mb = await import("mediabunny");
    const input = new mb.Input({ source: new mb.BlobSource(file), formats: mb.ALL_FORMATS });
    const track = await input.getPrimaryVideoTrack();
    if (!track) return null;
    const [dw, dh, seconds] = await Promise.all([track.getDisplayWidth(), track.getDisplayHeight(), input.computeDuration()]);
    const { w, h } = fitLongEdge(dw, dh, STORY_VIDEO_EDGE);
    const bps = seconds > 0 ? (file.size * 8) / seconds : Infinity;
    if (ext === "mp4" && w === dw && h === dh && bps <= SMALL_VIDEO_BPS) return null;
    if (!(await mb.canEncodeVideo("avc", { width: w, height: h, bitrate: STORY_VIDEO_BITRATE }))) return null;
    const output = new mb.Output({ format: new mb.Mp4OutputFormat({ fastStart: "in-memory" }), target: new mb.BufferTarget() });
    // Phone videos already have AAC sound. Where the browser can't encode AAC (Firefox, Chrome on Linux) the sound
    // is copied as it is; if it can't be kept at all, the original is uploaded so a story never loses its sound.
    const aac = await mb.canEncodeAudio("aac", { bitrate: AUDIO_BITRATE }).catch(() => false);
    const conversion = await mb.Conversion.init({
      input,
      output,
      video: { width: w, height: h, fit: "contain", codec: "avc", bitrate: STORY_VIDEO_BITRATE },
      audio: aac ? { codec: "aac", bitrate: AUDIO_BITRATE } : {},
      showWarnings: false,
    });
    if (!conversion.isValid || conversion.discardedTracks.some((d) => d.track.isAudioTrack())) return null;
    if (onProgress) conversion.onProgress = (p) => onProgress(Math.min(1, Math.max(0, p)));
    await conversion.execute();
    const buf = (output.target as InstanceType<typeof mb.BufferTarget>).buffer;
    if (!buf) return null;
    const blob = new Blob([buf], { type: "video/mp4" });
    return blob.size > 0 && blob.size < file.size ? { blob, ext: "mp4" } : null;
  } catch {
    return null;
  }
}
