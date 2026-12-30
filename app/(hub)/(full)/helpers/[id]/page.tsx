import Link from "next/link";
import { notFound } from "next/navigation";
import { HelperDemo } from "@/components/helpers/demos";
import { Crumbs } from "@/components/zip/crumbs";
import { Ic } from "@/components/zip/ic";
import { HELPERS } from "@/lib/helpers";
import { PREVIEW } from "@/lib/preview";
import "@/styles/helpers.css";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return { title: HELPERS.find((h) => h.id === id)?.name ?? "AI helpers", robots: { index: false } };
}

export default async function HelperPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const h = HELPERS.find((x) => x.id === id);
  if (!PREVIEW || !h) notFound();
  return (
    <div className="zip"><div className="wrap hp">
      <Crumbs items={[["AI helpers", "/helpers"], [h.name]]} />
      <div className="hptop"><span className={`hpi t-${h.tone}`}><Ic n={h.ic} s={24} /></span><div><h1>{h.name}</h1><p className="hplead">{h.line}</p></div></div>
      <p className="hpdemo">Demo with sample data. Nothing is sent or saved.</p>
      <div className="hpcols">
        <div><HelperDemo id={h.id} /></div>
        <nav className="hpside" aria-label="Other AI helpers"><h2>All helpers</h2>
          {HELPERS.map((x) => <Link key={x.id} href={`/helpers/${x.id}`} aria-current={x.id === h.id ? "page" : undefined}><span className={`hpi t-${x.tone}`}><Ic n={x.ic} s={16} /></span>{x.short}</Link>)}
        </nav>
      </div>
    </div></div>
  );
}
