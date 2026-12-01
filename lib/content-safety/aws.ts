import "server-only";
import { ComprehendClient, DetectToxicContentCommand } from "@aws-sdk/client-comprehend";
import { DetectModerationLabelsCommand, DetectTextCommand, RekognitionClient } from "@aws-sdk/client-rekognition";
import sharp from "sharp";
import { textSegments } from "@/lib/content-safety/decide";

/**
 * Update 76: the AI checks. Keys live only in AWS Amplify (MOD_AWS_ACCESS_KEY_ID, MOD_AWS_SECRET_ACCESS_KEY; Amplify
 * reserves names that start with AWS_). Both services run in US East (N. Virginia): neither offers this check in
 * Canada (Central) yet. By default AWS may keep content sent to these AI services to improve them, so the AWS account
 * must have the AI services opt-out policy turned on (AWS Organizations > Policies > AI services opt-out policies).
 */
const region = () => process.env.MOD_AWS_REGION || "us-east-1";
const creds = () => {
  const accessKeyId = process.env.MOD_AWS_ACCESS_KEY_ID;
  const secretAccessKey = process.env.MOD_AWS_SECRET_ACCESS_KEY;
  return accessKeyId && secretAccessKey ? { accessKeyId, secretAccessKey } : null;
};
export const awsReady = () => !!creds();

let comprehend: ComprehendClient | null = null;
let rekognition: RekognitionClient | null = null;
const cmp = () => (comprehend ??= new ComprehendClient({ region: region(), credentials: creds()!, maxAttempts: 2 }));
const rek = () => (rekognition ??= new RekognitionClient({ region: region(), credentials: creds()!, maxAttempts: 2 }));

/** Toxicity of a piece of text: the highest score per label across its pieces, and the highest overall score. */
export async function textToxicity(text: string): Promise<{ labels: { name: string; score: number }[]; toxicity: number }> {
  const parts = textSegments(text);
  if (!parts.length) return { labels: [], toxicity: 0 };
  const r = await cmp().send(new DetectToxicContentCommand({ LanguageCode: "en", TextSegments: parts.map((Text) => ({ Text })) }));
  const best = new Map<string, number>();
  let toxicity = 0;
  for (const res of r.ResultList ?? []) {
    toxicity = Math.max(toxicity, res.Toxicity ?? 0);
    for (const l of res.Labels ?? []) if (l.Name) best.set(l.Name, Math.max(best.get(l.Name) ?? 0, l.Score ?? 0));
  }
  return { labels: [...best].map(([name, score]) => ({ name, score })), toxicity };
}

/** A picture Rekognition accepts: JPEG or PNG under 5 MB (GIF, WebP and HEIC are turned into a JPEG first). */
async function prepare(bytes: Uint8Array): Promise<Uint8Array> {
  const head = Buffer.from(bytes.subarray(0, 4)).toString("hex");
  const jpegOrPng = head.startsWith("ffd8ff") || head === "89504e47";
  if (jpegOrPng && bytes.length < 4_900_000) return bytes;
  const out = await sharp(Buffer.from(bytes), { animated: false }).rotate().resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 85 }).toBuffer();
  return new Uint8Array(out);
}

/** Nudity, rude gestures, hate symbols and so on in a picture, and any words written on it. */
export async function imageCheck(bytes: Uint8Array): Promise<{ labels: { name: string; parent: string; confidence: number }[]; words: string }> {
  const Bytes = await prepare(bytes);
  const [mod, txt] = await Promise.all([
    rek().send(new DetectModerationLabelsCommand({ Image: { Bytes }, MinConfidence: 40 })),
    rek().send(new DetectTextCommand({ Image: { Bytes } })).catch(() => null),
  ]);
  const labels = (mod.ModerationLabels ?? []).map((l) => ({ name: l.Name ?? "", parent: l.ParentName ?? "", confidence: l.Confidence ?? 0 })).filter((l) => l.name);
  const words = (txt?.TextDetections ?? []).filter((d) => d.Type === "LINE" && (d.Confidence ?? 0) >= 80).map((d) => d.DetectedText ?? "").join(" ").slice(0, 2000);
  return { labels, words };
}
