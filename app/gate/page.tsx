import type { Metadata } from "next";
import Image from "next/image";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { GATE_COOKIE, gateCode, gateToken, safeNext, sameText } from "@/lib/site-gate";
import { GateForm } from "./form";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Private preview | SMB Circle", robots: { index: false, follow: false } };

export default async function GatePage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeNext((await searchParams).next);
  const code = gateCode();
  if (!code) redirect(next); // the site is open: nothing to ask
  const have = (await cookies()).get(GATE_COOKIE)?.value;
  if (have && sameText(have, await gateToken(code))) redirect(next); // already in
  return (
    <main className="min-h-dvh bg-[#f3f2ef] px-4 py-5">
      <Image src="/brand/smb-circle-logo.png" alt="SMB Circle" width={150} height={38} priority className="h-auto w-[8.5rem]" />
      <div className="mx-auto mt-10 max-w-[26rem] rounded-2xl border-t-[5px] border-[#1e3a8a] bg-white px-8 py-8 text-center shadow-[0_10px_30px_rgba(0,0,0,0.06)]">
        <div className="mx-auto mb-3.5 flex size-[3.25rem] items-center justify-center rounded-full bg-indigo-50" aria-hidden>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#1e3a8a" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>
        </div>
        <h1 className="text-[1.5rem] font-extrabold text-zinc-900">Private preview</h1>
        <p className="mt-2 text-[0.875rem] leading-relaxed text-zinc-600">SMB Circle is open to the CanadianSME team for now. Enter the access code to continue.</p>
        <GateForm next={next} />
        <p className="mt-4 text-[0.78rem] text-zinc-500">Not on the team? SMB Circle opens to everyone soon.</p>
      </div>
    </main>
  );
}
