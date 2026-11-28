import "server-only";
// Update 49: talks to Apple's App Store Server API and Google Play's Developer API (on the website's server).
// Every purchase is checked with the store itself before anything is unlocked. Keys are Amplify settings only.
import { decodeJwt, importPKCS8, SignJWT } from "jose";

const env = (k: string) => process.env[k] ?? "";

export type StoreState = {
  productId: string; transactionId: string; originalId: string; environment: "sandbox" | "production";
  status: "active" | "expired" | "refunded" | "revoked" | "grace"; purchasedAt: string; expiresAt: string | null;
  priceCents: number; accountToken: string | null;
};

// ---------- Apple ----------
async function appleToken() {
  const key = await importPKCS8(env("APPLE_IAP_PRIVATE_KEY").replace(/\\n/g, "\n"), "ES256");
  return await new SignJWT({ bid: env("APPLE_BUNDLE_ID") })
    .setProtectedHeader({ alg: "ES256", kid: env("APPLE_IAP_KEY_ID"), typ: "JWT" })
    .setIssuer(env("APPLE_IAP_ISSUER_ID")).setIssuedAt().setExpirationTime("10m").setAudience("appstoreconnect-v1")
    .sign(key);
}

/** Looks a transaction up with Apple (production first, then the sandbox used by TestFlight and test accounts). */
export async function appleTransaction(transactionId: string): Promise<StoreState | null> {
  const token = await appleToken();
  for (const [env, host] of [["production", "api.storekit.itunes.apple.com"], ["sandbox", "api.storekit-sandbox.itunes.apple.com"]] as const) {
    const res = await fetch(`https://${host}/inApps/v1/transactions/${encodeURIComponent(transactionId)}`, { headers: { authorization: `Bearer ${token}` } });
    if (res.status === 404) continue;
    if (!res.ok) throw new Error(`Apple ${res.status}`);
    const { signedTransactionInfo } = await res.json();
    // fetched from Apple over an authenticated connection, so the payload is Apple's
    return appleState(decodeJwt(signedTransactionInfo) as Record<string, unknown>, env);
  }
  return null;
}

export function appleState(t: Record<string, unknown>, env?: "sandbox" | "production"): StoreState {
  const expires = t.expiresDate ? new Date(Number(t.expiresDate)) : null;
  const revoked = t.revocationDate != null;
  const status: StoreState["status"] = revoked ? (t.revocationReason === 1 ? "refunded" : "revoked")
    : expires && expires.getTime() < Date.now() ? "expired" : "active";
  return {
    productId: String(t.productId), transactionId: String(t.transactionId), originalId: String(t.originalTransactionId),
    environment: env ?? (t.environment === "Sandbox" ? "sandbox" : "production"), status,
    purchasedAt: new Date(Number(t.purchaseDate)).toISOString(), expiresAt: expires?.toISOString() ?? null,
    priceCents: typeof t.price === "number" ? Math.round(Number(t.price) / 10) : 0,  // Apple sends milli-units
    accountToken: (t.appAccountToken as string) ?? null,
  };
}

// ---------- Google ----------
async function googleToken() {
  const sa = JSON.parse(env("GOOGLE_PLAY_SERVICE_ACCOUNT") || "{}");
  const key = await importPKCS8(sa.private_key, "RS256");
  const jwt = await new SignJWT({ scope: "https://www.googleapis.com/auth/androidpublisher" })
    .setProtectedHeader({ alg: "RS256", typ: "JWT" }).setIssuer(sa.client_email).setAudience("https://oauth2.googleapis.com/token")
    .setIssuedAt().setExpirationTime("10m").sign(key);
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: jwt }),
  });
  if (!res.ok) throw new Error(`Google auth ${res.status}`);
  return (await res.json()).access_token as string;
}
const PKG = () => env("GOOGLE_PLAY_PACKAGE");
const API = "https://androidpublisher.googleapis.com/androidpublisher/v3/applications";

/** A subscription (plans) or a one-time product (courses), by its purchase token. Acknowledges new purchases. */
export async function googlePurchase(productId: string, purchaseToken: string, kind: "plan" | "course"): Promise<StoreState | null> {
  const token = await googleToken();
  const h = { authorization: `Bearer ${token}` };
  if (kind === "plan") {
    const res = await fetch(`${API}/${PKG()}/purchases/subscriptionsv2/tokens/${purchaseToken}`, { headers: h });
    if (res.status === 404 || res.status === 410) return null;
    if (!res.ok) throw new Error(`Google ${res.status}`);
    const s = await res.json();
    const line = (s.lineItems ?? [])[0] ?? {};
    const map: Record<string, StoreState["status"]> = {
      SUBSCRIPTION_STATE_ACTIVE: "active", SUBSCRIPTION_STATE_IN_GRACE_PERIOD: "grace", SUBSCRIPTION_STATE_CANCELED: "active",
      SUBSCRIPTION_STATE_ON_HOLD: "expired", SUBSCRIPTION_STATE_PAUSED: "expired", SUBSCRIPTION_STATE_EXPIRED: "expired",
    };
    let status = map[s.subscriptionState] ?? "expired";
    if (status === "active" && line.expiryTime && Date.parse(line.expiryTime) < Date.now()) status = "expired";
    if (s.acknowledgementState === "ACKNOWLEDGEMENT_STATE_PENDING") {
      await fetch(`${API}/${PKG()}/purchases/subscriptions/${productId}/tokens/${purchaseToken}:acknowledge`, { method: "POST", headers: h });
    }
    return {
      productId, transactionId: s.latestOrderId ?? purchaseToken, originalId: s.linkedPurchaseToken ?? purchaseToken,
      environment: s.testPurchase ? "sandbox" : "production", status, purchasedAt: s.startTime ?? new Date().toISOString(),
      expiresAt: line.expiryTime ?? null, priceCents: 0, accountToken: s.externalAccountIdentifiers?.obfuscatedExternalAccountId ?? null,
    };
  }
  const res = await fetch(`${API}/${PKG()}/purchases/products/${productId}/tokens/${purchaseToken}`, { headers: h });
  if (res.status === 404 || res.status === 410) return null;
  if (!res.ok) throw new Error(`Google ${res.status}`);
  const p = await res.json();
  if (p.acknowledgementState === 0 && p.purchaseState === 0) {
    await fetch(`${API}/${PKG()}/purchases/products/${productId}/tokens/${purchaseToken}:acknowledge`, { method: "POST", headers: h });
  }
  return {
    productId, transactionId: p.orderId ?? purchaseToken, originalId: purchaseToken,
    environment: p.purchaseType === 0 ? "sandbox" : "production",
    status: p.purchaseState === 0 ? "active" : p.purchaseState === 1 ? "refunded" : "revoked",
    purchasedAt: new Date(Number(p.purchaseTimeMillis ?? Date.now())).toISOString(), expiresAt: null, priceCents: 0,
    accountToken: p.obfuscatedExternalAccountId ?? null,
  };
}
