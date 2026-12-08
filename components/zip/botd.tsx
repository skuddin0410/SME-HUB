import Link from "next/link";
import { Ic } from "@/components/zip/ic";
import { Cover } from "@/components/hub-client";
import { BotdFollow } from "@/components/zip/botd-follow";
import { getBusinessOfTheDay } from "@/lib/botd";
import { getViewer } from "@/lib/hub";

/**
 * Business of the Day (Update 72), in the left panel under Entrepreneur of the Day. Built like that card and left-aligned
 * the same way; the business's own cover and logo when it has them.
 */
/** Dec 7 (SK): on Home only one spotlight shows each day; `tomorrow` names the one coming next. */
export async function BusinessOfTheDay({ tomorrow }: { tomorrow?: string | null } = {}) {
  const [today, { userId }] = await Promise.all([getBusinessOfTheDay(), getViewer()]);
  if (!today) return null;
  const { b, following, mine } = today;
  const date = new Date(`${b.day}T12:00:00Z`).toLocaleDateString("en-CA", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });
  const where = [b.city, b.province].filter(Boolean).join(", ");
  const kind = [b.category, b.sub].filter(Boolean).join(" · ");
  const href = `/businesses/${b.slug}`;
  return (
    <section className="card motd botd" aria-labelledby="botdh">
      <div className="motd-cov">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {b.cover_url ? <img src={b.cover_url} alt="" /> : <Cover seed={b.id} className="h-full w-full" />}
        <span className="motd-badge botd-badge"><Ic n="store" s={13} />Business of the Day</span>
      </div>
      <div className="motd-b">
        <div className="botd-logo">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {b.logo_url ? <img src={b.logo_url} alt={`${b.name} logo`} width={60} height={60} /> : <span aria-hidden="true">{b.name.slice(0, 1).toUpperCase()}</span>}
        </div>
        <h2 id="botdh" className="motd-n"><Link className="namebtn" href={href}>{b.name}</Link></h2>
        {kind && <span className="small muted">{kind}</span>}
        {where && <span className="small muted motd-city"><Ic n="pin" s={12} />{where}</span>}
        {b.reviews > 0 && b.rating != null && (
          <span className="small botd-rate" aria-label={`Rated ${b.rating} out of 5 from ${b.reviews} review${b.reviews === 1 ? "" : "s"}`}>
            <span aria-hidden="true">★</span> {b.rating} <span className="muted">({b.reviews})</span>
          </span>
        )}
        {b.about && <p className="motd-q">“{b.about}”</p>}
        <div className="motd-acts">
          <Link className="btn sm" href={href}>View business</Link>
          {!mine && <BotdFollow id={b.id} initial={following} signedIn={!!userId} />}
        </div>
        {tomorrow && <p className="small muted hdtom">Tomorrow: {tomorrow}</p>}
        <p className="small muted motd-foot">{date} · <Link href={userId ? "/businesses/mine" : "/businesses/new"}>Want your business featured?</Link></p>
      </div>
    </section>
  );
}
