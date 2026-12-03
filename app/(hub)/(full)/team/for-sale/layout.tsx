import { notFound } from "next/navigation";
import { PAUSED } from "@/lib/paused";

/** Dec 3 (SK): this section is paused for now (see lib/paused.ts). Its pages answer "not found" until it is turned back on. */
export default function PausedLayout({ children }: { children: React.ReactNode }) {
  if (PAUSED.forSale) notFound();
  return children;
}
