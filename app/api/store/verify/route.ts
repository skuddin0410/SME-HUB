import { NextResponse } from "next/server";
import { serviceClient } from "@/lib/supabase/service";
import { appleTransaction, googlePurchase, type StoreState } from "@/lib/stores";

export const dynamic = "force-dynamic";

/**
 * Update 49: the app calls this after a purchase or a "Restore purchases". The member's own sign-in token says who
 * they are; the store says what was bought. Only then does the Hub plan or course open, on the same account.
 */
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "cache-control": "no-store" } });

export async function POST(req: Request) {
  const admin = serviceClient();
  if (!admin) return json({ error: "Purchases are not set up yet." }, 503);
  const jwt = (req.headers.get("authorization") ?? "").replace(/^Bearer /, "");
  if (!jwt) return json({ error: "Sign in first" }, 401);
  const { data: who } = await admin.auth.getUser(jwt);
  if (!who?.user) return json({ error: "Sign in first" }, 401);

  let body: { store?: string; productId?: string; transactionId?: string; purchaseToken?: string };
  try {
    body = await req.json();
  } catch {
    return json({ error: "Bad request" }, 400);
  }
  const col = body.store === "apple" ? "apple_id" : body.store === "google" ? "google_id" : null;
  if (!col || !body.productId) return json({ error: "Bad request" }, 400);
  const { data: prod } = await admin.from("store_products").select("id, kind, active").eq(col, body.productId).maybeSingle();
  if (!prod?.active) return json({ error: "This product is not on sale" }, 404);

  let st: StoreState | null = null;
  try {
    st = body.store === "apple"
      ? await appleTransaction(String(body.transactionId ?? ""))
      : await googlePurchase(body.productId, String(body.purchaseToken ?? ""), prod.kind);
  } catch {
    return json({ error: "The store could not be reached. Try again." }, 502);
  }
  if (!st || st.productId !== body.productId) return json({ error: "The store did not confirm this purchase" }, 402);
  // the account the purchase was made for (set by the app at checkout) must be this member
  if (st.accountToken && st.accountToken !== who.user.id) return json({ error: "This purchase belongs to another SMB Circle account" }, 409);

  const { data: result, error } = await admin.rpc("apply_store_purchase", {
    p_member: who.user.id, p_store: body.store, p_product: prod.id, p_tx: st.transactionId, p_original: st.originalId,
    p_env: st.environment, p_status: st.status, p_purchased: st.purchasedAt, p_expires: st.expiresAt, p_price_cents: st.priceCents,
  });
  if (error) return json({ error: "Could not apply the purchase" }, 500);
  if (result === "belongs to another account") return json({ error: "This purchase belongs to another SMB Circle account" }, 409);
  return json({ ok: true, status: st.status, expiresAt: st.expiresAt });
}
