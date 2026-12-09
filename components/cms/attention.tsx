import Link from "next/link";
import { overdue, waited, type Queue } from "@/lib/cms-inbox";

/** One "Needs attention" card: how many wait, how long the oldest has waited, a link to the queue. Yellow after 24 hours. */
export function AttentionCard({ label, q, href, action, age }: { label: string; q: Queue; href: string; action: string; age: (w: string) => string }) {
  const late = overdue(q.oldest);
  return (
    <Link
      href={href}
      className={`group block rounded-2xl border p-4 shadow-[0_1px_0.125rem_rgba(24,24,27,0.04)] transition-colors ${
        late ? "border-amber-300 bg-amber-50 hover:bg-amber-100/70" : "border-zinc-200 bg-white hover:border-zinc-300 hover:bg-zinc-50/60"
      }`}
    >
      <p className="text-[0.8125rem] font-semibold text-zinc-700">{label}</p>
      <p className="mt-1 flex items-baseline justify-between gap-2">
        <span className="font-jakarta text-[1.5938rem] font-extrabold tabular-nums text-zinc-950">{q.n.toLocaleString("en-CA")}</span>
        <span className="text-[0.8125rem] font-semibold text-zinc-900 group-hover:underline">{action}</span>
      </p>
      {q.oldest && (
        <p className={`mt-0.5 flex items-center gap-1.5 text-[0.7812rem] ${late ? "text-amber-800" : "text-zinc-500"}`}>
          <span aria-hidden className={`h-1.5 w-1.5 rounded-full ${late ? "bg-amber-500" : "bg-zinc-300"}`} />
          {age(waited(q.oldest))}
        </p>
      )}
    </Link>
  );
}
