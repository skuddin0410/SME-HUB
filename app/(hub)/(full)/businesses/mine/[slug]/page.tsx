import { notFound } from "next/navigation";
import { BusinessManager } from "@/components/business-manager";

export const dynamic = "force-dynamic";

/** The owner's business editor (the same editor the SMB Circle team uses in the CMS: components/business-manager.tsx). */
export default async function ManageBusinessPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ tab?: string }> }) {
  const { slug } = await params;
  const { tab } = await searchParams;
  if (!/^[a-z0-9-]{1,80}$/.test(slug)) notFound();
  return <BusinessManager by={{ slug }} tab={tab} />;
}
