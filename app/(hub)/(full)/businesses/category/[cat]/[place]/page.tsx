import { notFound } from "next/navigation";
import { landingMeta, resolveLanding } from "@/lib/directory-server";
import { DirectoryPage } from "../../../directory";

type Props = { params: Promise<{ cat: string; place: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };
const pageOf = (v: string | string[] | undefined) => Math.max(1, Number(Array.isArray(v) ? v[0] : v) || 1);

export async function generateMetadata({ params, searchParams }: Props) {
  const p = await params;
  const r = await resolveLanding(p.cat, p.place);
  // unknown category or city: the not-found page, kept out of search results
  if (!r) notFound();
  return landingMeta(r, pageOf((await searchParams).page));
}

export default async function Page({ params, searchParams }: Props) {
  const p = await params;
  const r = await resolveLanding(p.cat, p.place);
  if (!r) notFound();
  return <DirectoryPage sp={await searchParams} land={r.land} />;
}
