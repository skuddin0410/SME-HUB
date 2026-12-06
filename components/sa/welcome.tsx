"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { Who } from "@/lib/auth/who";
import { cityFor } from "./canada-map";

/**
 * "Welcome back, Syed" with the member's photo (or initial), shown for a moment after logging in.
 * Dec 3 (SK): a soft glow behind the photo, "Good morning / afternoon / evening" above the welcome, the member's name
 * in blue, and three small pills: today's date, their city, and "Opening Home" with a spinner. The map below is
 * unchanged. The greeting and date use the member's own clock, so they are filled in after the page loads.
 */
export function WelcomeCard({ who, joined }: { who: Who | null; joined?: boolean }) {
  const initial = (who?.first || "").slice(0, 1).toUpperCase();
  const hello = joined ? "Welcome to SMB Circle" : "Welcome back";
  const [when, setWhen] = useState<{ greet: string; date: string } | null>(null);
  useEffect(() => {
    const now = new Date();
    const h = now.getHours();
    setWhen({
      greet: h < 5 ? "Good evening" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening",
      date: now.toLocaleDateString("en-CA", { weekday: "long", month: "long", day: "numeric" }),
    });
  }, []);
  const place = (who?.location || "").trim().slice(0, 40);
  return (
    <section className="sawel" role="status" aria-live="polite">
      <div className="whalo" aria-hidden="true" />
      {who?.avatar ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img className="ava" src={who.avatar} alt="" width={96} height={96} />
      ) : (
        <span className="ava" aria-hidden="true">
          {initial || (
            <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12l5 5L20 7" /></svg>
          )}
        </span>
      )}
      <p className="weye">{when?.greet ?? "\u00a0"}</p>
      <h1>{who?.first ? <>{hello}, <span className="wname">{who.first}</span></> : hello}</h1>
      <div className="wpills">
        {when && <span>{when.date}</span>}
        {place && <span>{place}</span>}
        <span className="go"><b className="wsp" aria-hidden="true" />Opening Home</span>
      </div>
      <p className="sr">Taking you to your Home page.</p>
    </section>
  );
}

/** Pulses the member's city on the map (CanadaHorizon listens for this). */
export function pulseCity(who: Who | null) {
  window.dispatchEvent(new CustomEvent("sa:welcome", { detail: { city: cityFor(who?.location) } }));
}

/**
 * The welcome moment after Google or LinkedIn (they return through /auth/callback, not the log-in form):
 * the map comes in, rings pulse from the member's city, then the Home page opens. Reduced motion: straight on.
 */
export function WelcomeGo({ who, next, joined }: { who: Who | null; next: string; joined?: boolean }) {
  const router = useRouter();
  useEffect(() => {
    router.prefetch(next);
    const go = () => router.replace(next);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return go();
    const a = window.setTimeout(() => pulseCity(who), 700);
    const b = window.setTimeout(go, 2400);
    return () => {
      window.clearTimeout(a);
      window.clearTimeout(b);
    };
  }, [router, next, who]);
  return <WelcomeCard who={who} joined={joined} />;
}
