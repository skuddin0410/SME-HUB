import { pageMeta } from "@/lib/seo";
import { DirectoryPage } from "./directory";

export const metadata = pageMeta({ title: "Business directory", description: "Find Canadian small businesses by name, category, city and member rating in the SMB Circle directory.", path: "/businesses" });

export default async function BusinessesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <DirectoryPage sp={await searchParams} />;
}
