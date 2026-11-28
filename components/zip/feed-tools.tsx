"use client";
import { useRouter } from "next/navigation";

type Opt = { value: string; label: string; href: string; on?: boolean };

/** The slim line above the feed (Update 9): "Show:", going to its own address. "Sort by" was removed in Update 50: the feed is always newest first. */
export function FeedTools({ show }: { show: Opt[] }) {
  const router = useRouter();
  const go = (list: Opt[], v: string) => { const o = list.find((x) => x.value === v); if (o) router.push(o.href); };
  const cur = (list: Opt[]) => list.find((x) => x.on)?.value ?? list[0]?.value;
  return (
    <div className="tools cptools">
      <span className="cpline" />
      {show.length > 1 && (
        <label className="cpsel"><span>Show:</span>
          <select id="ff" value={cur(show)} onChange={(e) => go(show, e.target.value)}>
            {show.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
          </select>
        </label>
      )}
    </div>
  );
}
