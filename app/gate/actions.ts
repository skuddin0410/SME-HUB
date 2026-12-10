"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { GATE_COOKIE, GATE_DAYS, gateCode, gateToken, safeNext, sameText } from "@/lib/site-gate";

export type GateState = { error?: string };

export async function enterCode(_prev: GateState, form: FormData): Promise<GateState> {
  const code = gateCode();
  const next = safeNext(String(form.get("next") ?? ""));
  if (!code) redirect(next);
  const typed = String(form.get("code") ?? "").trim();
  if (!typed || !sameText(await gateToken(typed), await gateToken(code))) {
    await new Promise((r) => setTimeout(r, 700)); // slows down guessing
    return { error: "That code isn't right. Check it and try again." };
  }
  (await cookies()).set(GATE_COOKIE, await gateToken(code), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: GATE_DAYS * 24 * 60 * 60,
  });
  redirect(next);
}
