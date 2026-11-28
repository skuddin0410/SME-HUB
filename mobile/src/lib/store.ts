/**
 * Apple and Google in-app purchases for Hub plans and paid courses. Shown only when the Hub team turns the store on
 * in Mobile app settings and has linked store products, so no unfinished purchase screens reach members.
 * Every purchase is confirmed by the store-verify function before the plan or course opens, on this same account.
 */
import { Platform } from "react-native";
import { supabase } from "./supabase";
import { SUPABASE_URL } from "./config";

export type StoreProduct = { id: string; kind: "plan" | "course"; plan: string | null; billing_interval: string | null; course_id: string | null; apple_id: string | null; google_id: string | null };
export type Priced = StoreProduct & { sku: string; price: string; period: "month" | "year" | null; trialDays: number | null; offerToken?: string };

const sku = (p: StoreProduct) => (Platform.OS === "ios" ? p.apple_id : p.google_id);

async function iap() {
  // loaded on demand: the store module only exists in builds made with it (not in Expo Go or the web preview)
  try { return await import("react-native-iap"); } catch { return null; }
}

export async function products(): Promise<Priced[]> {
  if (Platform.OS === "web") return [];
  const { data } = await supabase.from("store_products").select("id, kind, plan, billing_interval, course_id, apple_id, google_id").eq("active", true);
  const list = ((data ?? []) as StoreProduct[]).filter((p) => sku(p));
  const m = await iap();
  if (!m || !list.length || !(await m.initConnection())) return [];
  const subs = list.filter((p) => p.kind === "plan").map((p) => sku(p)!);
  const items = list.filter((p) => p.kind === "course").map((p) => sku(p)!);
  const found = [
    ...(subs.length ? ((await m.fetchProducts({ skus: subs, type: "subs" })) ?? []) : []),
    ...(items.length ? ((await m.fetchProducts({ skus: items, type: "in-app" })) ?? []) : []),
  ] as unknown as Record<string, unknown>[];
  return list.flatMap((p) => {
    const f = found.find((x) => x.id === sku(p));
    if (!f) return [];   // not set up in the store yet: not shown
    const unit = String(f.subscriptionPeriodUnitIOS ?? "").toLowerCase();
    const offers = (f.subscriptionOfferDetailsAndroid ?? []) as { offerToken: string }[];
    return [{ ...p, sku: sku(p)!, price: String(f.displayPrice ?? ""), period: (p.billing_interval as "month" | "year" | null) ?? (unit.startsWith("year") ? "year" : unit ? "month" : null),
      trialDays: Number(f.introductoryPriceNumberOfPeriodsIOS ?? 0) || null, offerToken: offers[0]?.offerToken }];
  });
}

async function verify(store: "apple" | "google", productId: string, transactionId: string | null, purchaseToken: string | null) {
  const { data: s } = await supabase.auth.getSession();
  const r = await fetch(`${SUPABASE_URL}/functions/v1/store-verify`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${s.session?.access_token ?? ""}` },
    body: JSON.stringify({ store, productId, transactionId, purchaseToken }),
  });
  const out = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(out.error ?? "The store could not confirm this purchase.");
  return out;
}

/** Starts a purchase tied to this member's account; resolves after the server confirmed it. */
export async function buy(p: Priced, memberId: string): Promise<void> {
  const m = await iap();
  if (!m) throw new Error("Purchases need the store build of the app.");
  return new Promise((resolve, reject) => {
    const ok = m.purchaseUpdatedListener(async (raw) => {
      const purchase = raw as unknown as Record<string, unknown>;
      if (purchase.productId !== p.sku) return;
      try {
        await verify(Platform.OS === "ios" ? "apple" : "google", p.sku, (purchase.transactionId as string) ?? null, (purchase.purchaseToken as string) ?? null);
        await m.finishTransaction({ purchase: purchase as never, isConsumable: false });
        resolve();
      } catch (e) { reject(e); } finally { ok.remove(); bad.remove(); }
    });
    const bad = m.purchaseErrorListener((e: { message?: string }) => { ok.remove(); bad.remove(); reject(new Error(e.message ?? "Purchase cancelled")); });
    const type = p.kind === "plan" ? "subs" : "in-app";
    m.requestPurchase({
      type,
      request: {
        apple: { sku: p.sku, appAccountToken: memberId },
        google: { skus: [p.sku], obfuscatedAccountId: memberId, ...(p.offerToken ? { subscriptionOffers: [{ sku: p.sku, offerToken: p.offerToken }] } : {}) },
      },
    } as never).catch(reject);
  });
}

/** "Restore purchases": each purchase the store still has is checked again and applied to this account. */
export async function restore(): Promise<number> {
  const m = await iap();
  if (!m || !(await m.initConnection())) return 0;
  const list = ((await m.getAvailablePurchases()) ?? []) as unknown as Record<string, unknown>[];
  let n = 0;
  for (const x of list) {
    try {
      await verify(Platform.OS === "ios" ? "apple" : "google", String(x.productId), (x.transactionId as string) ?? null, (x.purchaseToken as string) ?? null);
      n++;
    } catch { /* belongs to another account, or expired */ }
  }
  return n;
}
