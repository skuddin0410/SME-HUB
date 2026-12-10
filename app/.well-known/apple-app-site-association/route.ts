import { NextResponse } from "next/server";

/** Update 49: lets smbcircle.com links open in the SMB Circle iPhone app. Set APPLE_TEAM_ID in AWS Amplify. */
export function GET() {
  const team = process.env.APPLE_TEAM_ID ?? "";
  if (!team) return new NextResponse("Not configured", { status: 404 });
  return NextResponse.json(
    { applinks: { details: [{ appIDs: [`${team}.ca.canadiansme.smehub`], components: [
      { "/": "/posts/*" }, { "/": "/businesses/*" }, { "/": "/members/*" }, { "/": "/groups/*" }, { "/": "/events/*" },
      { "/": "/messages*" }, // Dec 7 (SK): /courses and /jobs removed
      // business cards open in the app; the contact file still downloads in the browser
      { "/": "/c/*/contact.vcf", exclude: true }, { "/": "/c/*" }, { "/": "/mycard" },
    ] }] } },
    { headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=3600" } },
  );
}
