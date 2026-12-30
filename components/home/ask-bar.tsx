"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Ic } from "@/components/zip/ic";
import { PREVIEW } from "@/lib/preview";

const WAYS = [
  { k: "buy", label: "Find a supplier", ph: "For example: 500 printed boxes by March 10 in Toronto", cta: PREVIEW ? "Get 3 quotes" : "Search" },
  { k: "help", label: "Get help", ph: "For example: a customer won’t pay me", cta: "Find help" },
] as const;

/** One question instead of a page of choices. Each way opens the page that already does the job. */
export function AskBar({ hello }: { hello: string }) {
  const router = useRouter();
  const [way, setWay] = useState<(typeof WAYS)[number]["k"]>("buy");
  const [q, setQ] = useState("");
  const w = WAYS.find((x) => x.k === way)!;
  const go = () => {
    const t = q.trim();
    if (way === "buy") {
      if (PREVIEW) { try { sessionStorage.setItem("smbc.need", t); } catch { /* the page starts empty */ } router.push("/helpers/quotes"); return; }
      router.push(t ? `/businesses?q=${encodeURIComponent(t)}` : "/businesses");
    } else router.push(t ? `/unstuck/forum?q=${encodeURIComponent(t)}` : "/unstuck");
  };
  return (
    <form className="askbar" onSubmit={(e) => { e.preventDefault(); go(); }}>
      <div className="askl"><p>{hello}</p><h2><label htmlFor="askq">What does your business need today?</label></h2></div>
      <div className="askr">
        <div className="askways" role="group" aria-label="What kind of help">
          {WAYS.map((x) => <button key={x.k} type="button" aria-pressed={x.k === way} onClick={() => setWay(x.k)}>{x.label}</button>)}
          {/* funding is matched from the profile, so there is nothing to type */}
          <Link href="/grants">Find funding<Ic n="right" s={14} /></Link>
        </div>
        <div className="askin"><input id="askq" value={q} onChange={(e) => setQ(e.target.value)} placeholder={w.ph} maxLength={200} autoComplete="off" /><button type="submit">{w.cta}<Ic n="right" s={16} /></button></div>
      </div>
    </form>
  );
}
