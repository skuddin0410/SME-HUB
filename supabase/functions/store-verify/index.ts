// Update 49: the app calls this after a purchase or a "Restore purchases". The member's own sign-in token says who
// they are; the store says what was bought. Only then does the Hub plan or course open, on the same account.
import { createClient } from "npm:@supabase/supabase-js@2";
import { appleTransaction, googlePurchase, type StoreState } from "../_shared/stores.ts";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "authorization, content-type, apikey" };

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  const jwt = (req.headers.get("authorization") ?? "").replace(/^Bearer /, "");
  const { data: who } = await admin.auth.getUser(jwt);
  if (!who?.user) return Response.json({ error: "Sign in first" }, { status: 401, headers: cors });

  let body: { store?: string; productId?: string; transactionId?: string; purchaseToken?: string };
  try { body = await req.json(); } catch { return Response.json({ error: "Bad request" }, { status: 400, headers: cors }); }

  const col = body.store === "apple" ? "apple_id" : body.store === "google" ? "google_id" : null;
  if (!col || !body.productId) return Response.json({ error: "Bad request" }, { status: 400, headers: cors });
  const { data: prod } = await admin.from("store_products").select("id, kind, active").eq(col, body.productId).maybeSingle();
  if (!prod?.active) return Response.json({ error: "This product is not on sale" }, { status: 404, headers: cors });

  let st: StoreState | null = null;
  try {
    st = body.store === "apple"
      ? await appleTransaction(String(body.transactionId ?? ""))
      : await googlePurchase(body.productId, String(body.purchaseToken ?? ""), prod.kind);
  } catch (e) {
    return Response.json({ error: "The store could not be reached. Try again.", detail: String(e) }, { status: 502, headers: cors });
  }
  if (!st || st.productId !== body.productId) return Response.json({ error: "The store did not confirm this purchase" }, { status: 402, headers: cors });
  // the account the purchase was made for (set by the app at checkout) must be this member
  if (st.accountToken && st.accountToken !== who.user.id) return Response.json({ error: "This purchase belongs to another SME Hub account" }, { status: 409, headers: cors });

  const { data: result, error } = await admin.rpc("apply_store_purchase", {
    p_member: who.user.id, p_store: body.store, p_product: prod.id, p_tx: st.transactionId, p_original: st.originalId,
    p_env: st.environment, p_status: st.status, p_purchased: st.purchasedAt, p_expires: st.expiresAt, p_price_cents: st.priceCents,
  });
  if (error) return Response.json({ error: "Could not apply the purchase", detail: error.message }, { status: 500, headers: cors });
  if (result === "belongs to another account") return Response.json({ error: "This purchase belongs to another SME Hub account" }, { status: 409, headers: cors });
  return Response.json({ ok: true, status: st.status, expiresAt: st.expiresAt }, { headers: cors });
});
