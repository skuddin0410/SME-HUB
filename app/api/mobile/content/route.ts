import { NextResponse } from "next/server";
import { MAGAZINE, SECTIONS } from "@/lib/content";

/** Update 49: the blog, news and podcast lists, for the app's article and video sections. Public content only. */
export const revalidate = 600;

export async function GET() {
  const base = (process.env.NEXT_PUBLIC_SITE_URL || "https://smbcircle.com").replace(/\/$/, "");
  const pack = (key: keyof typeof SECTIONS) =>
    SECTIONS[key].items.slice(0, 40).map((s) => ({ title: s.title, url: `${base}${SECTIONS[key].path}/${s.slug}`, image: s.image }));
  return NextResponse.json(
    { blog: pack("blog"), news: pack("news"), podcast: pack("podcast"), magazine: { issue: MAGAZINE.issue, cover: MAGAZINE.cover } },
    { headers: { "Cache-Control": "public, max-age=600" } },
  );
}
