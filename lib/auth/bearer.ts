import "server-only";
import { createClient, type SupabaseClient, type User } from "@supabase/supabase-js";

/**
 * The mobile app signs in on the phone and sends its session token ("Authorization: Bearer …"). This gives a
 * Supabase client that acts as that member, so every read and write runs under the same row rules as the
 * website. Only the public URL and publishable key are used here; no secret is needed.
 */
export async function memberFromRequest(req: Request): Promise<{ supabase: SupabaseClient; user: User; jwt: string } | null> {
  const jwt = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  if (!jwt || jwt.length > 8000) return null;
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${jwt}` } },
  });
  const { data, error } = await supabase.auth.getUser(jwt);
  if (error || !data.user) return null;
  return { supabase, user: data.user, jwt };
}

/** Saves the member's own account details (user metadata) as that member, the same call the website makes. */
export async function saveOwnMeta(jwt: string, data: Record<string, string>): Promise<boolean> {
  const res = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/user`, {
    method: "PUT",
    headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, Authorization: `Bearer ${jwt}`, "Content-Type": "application/json" },
    body: JSON.stringify({ data }),
    signal: AbortSignal.timeout(8000),
  }).catch(() => null);
  return !!res?.ok;
}
