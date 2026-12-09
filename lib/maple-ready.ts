import "server-only";
import { unstable_cache } from "next/cache";

/**
 * CMS review R1 (Dec 10, SK): Maple shows on the site only once its service is set up (the maple-ask Edge Function is
 * published). Until then it is hidden everywhere, and it turns on by itself within about 10 minutes of the service
 * going live. MAPLE_PUBLIC=on or off overrides the check.
 */
export const mapleOn = unstable_cache(
  async (): Promise<boolean> => {
    const force = (process.env.MAPLE_PUBLIC ?? "").toLowerCase();
    if (force === "on") return true;
    if (force === "off") return false;
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    if (!url) return false;
    try {
      const res = await fetch(`${url}/functions/v1/maple-ask`, { method: "OPTIONS", signal: AbortSignal.timeout(2500), cache: "no-store" });
      return res.status !== 404; // 404: not published yet
    } catch {
      return false;
    }
  },
  ["maple-on"],
  { revalidate: 600 },
);
