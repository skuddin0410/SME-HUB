import { NextResponse } from "next/server";
import { decodeJwt } from "jose";
import { serviceClient } from "@/lib/supabase/service";
import { appleTransaction, googlePurchase, type StoreState } from "@/lib/stores";

export const dynamic = "force-dynamic";

/**
 * Update 49: renewals, expiries, refunds and revokes that happen in the stores, with no app open.
 *   Apple: App Store Server Notifications V2 -> https://smbcircle.com/api/store/notify?src=apple
 *   Google: Real-time developer notifications (Pub/Sub push) -> https://smbcircle.com/api/store/notify?src=google&key=<GOOGLE_RTDN_KEY>
 * Each notification is looked up again with the store before anything changes.
 */
type Admin = NonNullable<ReturnType<typeof serviceClient>>;

async function memberFor(admin: Admin, store: string, originalId: string, accountToken: string | null) {
  const { data } = await admin.from("store_purchases").select("member_id").eq("store", store).eq("original_id", originalId).limit(1).maybeSingle();
  if (data?.member_id) return data.member_id as string;
  // first sight of this purchase: the account token the app set at checkout
  if (accountToken && /^[0-9a-f-]{36}$/i.test(accountToken)) return accountToken;
  return null;
}

async function apply(admin: Admin, store: "apple" | "google", col: string, st: StoreState | null) {
  if (!st) return "not found";
  const { data: prod } = await admin.from("store_products").select("id").eq(col, st.productId).maybeSingle();
  if (!prod) return "unknown product";
  const member = await memberFor(admin, store, st.originalId, st.accountToken);
  if (!member) return "unknown member";
  const { data } = await admin.rpc("apply_store_purchase", {
    p_member: member, p_store: store, p_product: prod.id, p_tx: st.transactionId, p_original: st.originalId,
    p_env: st.environment, p_status: st.status, p_purchased: st.purchasedAt, p_expires: st.expiresAt, p_price_cents: st.priceCents,
  });
  return String(data ?? "ok");
}

export async function POST(req: Request) {
  const admin = serviceClient();
  if (!admin) return NextResponse.json({ error: "not configured" }, { status: 503 });
  const url = new URL(req.url);
  try {
    if (url.searchParams.get("src") === "apple") {
      const { signedPayload } = (await req.json()) as { signedPayload?: string };
      if (!signedPayload) return new NextResponse("ok");
      const note = decodeJwt(signedPayload) as { data?: { signedTransactionInfo?: string } };
      const tx = note.data?.signedTransactionInfo ? (decodeJwt(note.data.signedTransactionInfo) as { transactionId?: string }) : null;
      if (!tx?.transactionId) return new NextResponse("ok");
      // never trust the notification's contents: ask Apple for the transaction itself
      return NextResponse.json({ result: await apply(admin, "apple", "apple_id", await appleTransaction(String(tx.transactionId))) });
    }
    const rtdn = process.env.GOOGLE_RTDN_KEY;
    if (url.searchParams.get("src") === "google" && rtdn && url.searchParams.get("key") === rtdn) {
      const msg = (await req.json()) as { message?: { data?: string } };
      const n = JSON.parse(Buffer.from(msg.message?.data ?? "e30=", "base64").toString("utf8"));
      const sub = n.subscriptionNotification, one = n.oneTimeProductNotification, voided = n.voidedPurchaseNotification;
      if (sub) return NextResponse.json({ result: await apply(admin, "google", "google_id", await googlePurchase(sub.subscriptionId, sub.purchaseToken, "plan")) });
      if (one) return NextResponse.json({ result: await apply(admin, "google", "google_id", await googlePurchase(one.sku, one.purchaseToken, "course")) });
      if (voided) {
        const { data } = await admin.from("store_purchases").select("member_id, product_id, transaction_id, original_id, environment, purchased_at")
          .eq("store", "google").eq("original_id", voided.purchaseToken).order("updated_at", { ascending: false }).limit(1).maybeSingle();
        if (data) await admin.rpc("apply_store_purchase", {
          p_member: data.member_id, p_store: "google", p_product: data.product_id, p_tx: data.transaction_id, p_original: data.original_id,
          p_env: data.environment, p_status: "refunded", p_purchased: data.purchased_at, p_expires: new Date().toISOString(), p_price_cents: 0,
        });
      }
      return new NextResponse("ok");
    }
    return new NextResponse("no", { status: 401 });
  } catch {
    // a non-2xx makes Apple and Google retry later
    return NextResponse.json({ error: "could not process" }, { status: 500 });
  }
}
