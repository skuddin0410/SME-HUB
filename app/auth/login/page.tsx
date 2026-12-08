import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthFrame } from "@/components/sa/frame";
import { humanCheckOn } from "@/lib/safety/server";
import { LoginForm } from "@/components/sa/login-form";
import { safeNext } from "@/lib/auth/safe-next";
import { getViewer } from "@/lib/hub";

export const metadata = { title: "Log in to SMB Circle", description: "Log in to SMB Circle, the community for Canadian small-business owners.", robots: { index: false, follow: false } };

export default async function Page({ searchParams }: { searchParams: Promise<{ notice?: string; next?: string; email?: string }> }) {
  const { notice, next, email } = await searchParams;
  const to = safeNext(next, "/feed");
  // already signed in: nothing to do here
  if ((await getViewer()).userId) redirect(to);
  return (
    <AuthFrame map enter right={<><span>New to SMB Circle?</span> <Link href="/auth/sign-up">Join free</Link></>}>
      <h1 className="sr-only">Log in</h1>
      <LoginForm next={to} notice={notice} email={notice === "setup-done" ? String(email ?? "").slice(0, 254) : ""} human={await humanCheckOn()} />
    </AuthFrame>
  );
}
