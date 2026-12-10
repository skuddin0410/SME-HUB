import { NextResponse } from "next/server";

/** Update 49: lets smbcircle.com links open in the SMB Circle Android app. Set ANDROID_CERT_SHA256 in AWS Amplify
 *  (Google Play Console > App integrity > App signing key certificate, SHA-256). */
export function GET() {
  const sha = (process.env.ANDROID_CERT_SHA256 ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  if (!sha.length) return new NextResponse("Not configured", { status: 404 });
  return NextResponse.json(
    [{ relation: ["delegate_permission/common.handle_all_urls"], target: { namespace: "android_app", package_name: "ca.canadiansme.smehub", sha256_cert_fingerprints: sha } }],
    { headers: { "Cache-Control": "public, max-age=3600" } },
  );
}
