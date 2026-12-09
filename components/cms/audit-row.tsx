import Link from "next/link";
import { auditHref, fmtDate, type CmsEvent } from "@/lib/cms-format";
import { auditFacts, auditSentence, changesOf } from "@/lib/cms-audit-words";
import { Person, TD } from "@/components/cms/ui";

type Who = Parameters<typeof Person>[0]["person"];

/** CMS Phase 6a (Dec 9, SK): one line of the audit log, in plain words. */
export function AuditRow({ e, name: found, person }: { e: CmsEvent & { merged?: CmsEvent[] }; name: string | null; person: Who }) {
  const href = auditHref(e);
  const { verb, name } = auditSentence(e, found);
  const changes = changesOf(e);
  const facts = auditFacts(e);
  const gone = name === "(no longer exists)";
  return (
    <tr>
      <td className={`${TD} whitespace-nowrap text-zinc-600`}><time dateTime={e.at}>{fmtDate(e.at, true)}</time></td>
      <td className={`${TD} max-w-[12.5rem]`}><Person person={person} size={26} /></td>
      <td className={`${TD} text-zinc-900`}>
        <b className="font-semibold">{verb}</b>
        {name && <> {href && !gone ? <Link href={href} className="hover:underline">{name}</Link> : <span className={gone ? "text-zinc-400" : ""}>{name}</span>}</>}
      </td>
      <td className={`${TD} max-w-[26rem] text-[0.8125rem] text-zinc-600`}>
        {changes.length || facts.length ? (
          <ul className="space-y-0.5">
            {changes.map((c) => (
              <li key={c.label} className="truncate">
                {c.label}: {c.from ? <><s className="text-rose-700">{c.from}</s> → </> : null}<b className="font-semibold text-emerald-700">{c.to}</b>
              </li>
            ))}
            {facts.map((x) => <li key={x} className="truncate" title={x}>{x}</li>)}
          </ul>
        ) : "—"}
      </td>
    </tr>
  );
}
