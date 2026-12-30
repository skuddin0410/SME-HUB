import Link from "next/link";
import { notFound } from "next/navigation";
import { Crumbs } from "@/components/zip/crumbs";
import { Ic } from "@/components/zip/ic";
import { HELPERS } from "@/lib/helpers";
import { PREVIEW } from "@/lib/preview";
import "@/styles/helpers.css";

export const metadata = { title: "AI helpers", robots: { index: false } };

export default function HelpersPage() {
  if (!PREVIEW) notFound();
  return (
    <div className="zip"><div className="wrap hp">
      <Crumbs items={[["AI helpers"]]} />
      <h1>AI helpers</h1>
      <p className="hplead">Eight small jobs, done for you. You check everything before it goes out.</p>
      <p className="hpdemo">Demo with sample data. The answers come from simple rules for now, and nothing is sent or saved.</p>
      <div className="hpgrid">
        {HELPERS.map((h) => (
          <Link key={h.id} href={`/helpers/${h.id}`} className="hpcard">
            <span className={`hpi t-${h.tone}`}><Ic n={h.ic} s={22} /></span>
            <span><b>{h.name}</b><small>{h.line}</small><em>{h.plan}</em></span>
          </Link>
        ))}
      </div>
    </div></div>
  );
}
