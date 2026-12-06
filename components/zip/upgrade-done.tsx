"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { myPlanNow } from "@/app/(hub)/billing-actions";
import { Ic } from "@/components/zip/ic";

type Done = { plan: string; interval: string | null; renews: string | null };
const NAME: Record<string, string> = { plus: "SMB Circle Plus", advisor: "SMB Circle Advisor" };
const WAIT_MS = 45_000;
const GO_IN = 8;

/**
 * After Stripe Checkout (/billing?status=success): waits for Stripe's confirmation, then "Congratulations, you're on
 * Plus" with what is now unlocked, and takes the member to their profile (they can stay instead).
 */
export function UpgradeDone({ first, profileHref, features, initial }: { first: string; profileHref: string; features: Record<string, string[]>; initial: Done }) {
  const router = useRouter();
  const [root, setRoot] = useState<HTMLElement | null>(null);
  const [state, setState] = useState<Done>(initial);
  const [slow, setSlow] = useState(false);
  const [round, setRound] = useState(0);
  const [left, setLeft] = useState(GO_IN);
  const [stay, setStay] = useState(false);
  const [open, setOpen] = useState(true);
  const main = useRef<HTMLAnchorElement>(null);
  const paid = state.plan === "plus" || state.plan === "advisor";

  // the address loses ?status=success, so a refresh doesn't show this again
  const close = useCallback(() => {
    setOpen(false);
    router.replace("/billing");
    router.refresh();
  }, [router]);

  useEffect(() => setRoot((document.querySelector(".zip") as HTMLElement | null) ?? document.body), []);

  // wait for Stripe's confirmation (usually a few seconds)
  useEffect(() => {
    if (paid) return;
    const started = Date.now();
    let live = true;
    const tick = async () => {
      if (!live) return;
      try {
        const now = await myPlanNow();
        if (!live) return;
        if (now.plan === "plus" || now.plan === "advisor") return setState(now);
      } catch {
        // keep trying until the time is up
      }
      if (Date.now() - started > WAIT_MS) return setSlow(true);
      setTimeout(tick, 2000);
    };
    const t = setTimeout(tick, 1500);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [paid, round]);

  // then to the profile, unless the member chooses to stay
  useEffect(() => {
    if (!paid || stay || !open) return;
    if (left <= 0) {
      router.push(profileHref);
      return;
    }
    const t = setTimeout(() => setLeft((n) => n - 1), 1000);
    return () => clearTimeout(t);
  }, [paid, stay, open, left, profileHref, router]);

  useEffect(() => {
    if (paid) main.current?.focus();
  }, [paid, root]);
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("keydown", k);
    return () => document.removeEventListener("keydown", k);
  }, [open, close]);

  if (!root || !open) return null;
  const list = (features[state.plan] ?? []).filter((f) => !f.startsWith("=")).slice(0, 4);
  return createPortal(
    <div className="overlay updone-over">
      <div className="modal updone" role="dialog" aria-modal="true" aria-labelledby="updone-h" aria-live="polite">
        {!paid ? (
          slow ? (
            <>
              <span className="updone-ic wait" aria-hidden="true"><Ic n="check" s={26} /></span>
              <h2 id="updone-h">Your payment went through</h2>
              <p className="muted">Stripe is still confirming it with SMB Circle. Your plan switches on within a few minutes, and we email your receipt.</p>
              <div className="updone-acts">
                <button type="button" className="btn" onClick={() => { setSlow(false); setRound((r) => r + 1); }}>Check again</button>
                <button type="button" className="btn ghost" onClick={close}>Close</button>
              </div>
            </>
          ) : (
            <>
              <span className="updone-spin" aria-hidden="true" />
              <h2 id="updone-h">Confirming your upgrade…</h2>
              <p className="muted">Your payment went through. This takes a few seconds.</p>
            </>
          )
        ) : (
          <>
            <div className="updone-burst" aria-hidden="true">{Array.from({ length: 14 }, (_, i) => <i key={i} style={{ ["--i" as string]: i }} />)}</div>
            <span className="updone-ic" aria-hidden="true"><Ic n="check" s={28} /></span>
            <h2 id="updone-h">Congratulations{first ? `, ${first}` : ""}!</h2>
            <p className="updone-lead">You’re now on <b>{NAME[state.plan] ?? "your new plan"}</b>. Your upgrade is complete.</p>
            {(state.interval || state.renews) && (
              <p className="small muted">{state.interval === "year" ? "Billed yearly" : state.interval === "month" ? "Billed monthly" : ""}{state.renews ? ` · renews ${state.renews}` : ""}. Your receipt is on its way by email.</p>
            )}
            {list.length > 0 && (
              <ul className="updone-list">
                {list.map((f) => <li key={f}><Ic n="check" s={14} />{f}</li>)}
              </ul>
            )}
            <div className="updone-acts">
              <Link ref={main} href={profileHref} className="btn">Go to my profile</Link>
              <button type="button" className="btn ghost" onClick={close}>See my plan and billing</button>
            </div>
            {!stay && <p className="small muted" role="status">Taking you to your profile in {left}… <button type="button" className="linkbtn" onClick={() => setStay(true)}>Stay here</button></p>}
          </>
        )}
      </div>
    </div>,
    root,
  );
}
