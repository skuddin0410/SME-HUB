import type { Metadata } from "next";
import Link from "next/link";
import { AuthFrame } from "@/components/sa/frame";
import { SetupExpired, SetupForm } from "@/components/sa/setup-form";
import { peekSetup } from "@/lib/auth/setup";

// no-referrer: the token in this page's address must never leave in a Referer header
export const metadata: Metadata = { title: "Set up your SMB Circle account", robots: { index: false, follow: false }, referrer: "no-referrer" };
export const dynamic = "force-dynamic";

/** Owners added by a bulk import open their one-time link here, choose a password and accept the Terms. */
export default async function Page({ searchParams }: { searchParams: Promise<{ t?: string }> }) {
  const token = String((await searchParams).t ?? "");
  const who = await peekSetup(token);
  return (
    <AuthFrame right={<Link href="/auth/login">Log in</Link>}>
      {who.ok ? <SetupForm token={token} first={who.first} email={who.email} needsProvince={who.needsProvince} /> : <SetupExpired />}
    </AuthFrame>
  );
}
