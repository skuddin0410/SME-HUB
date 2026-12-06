"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ZipAv } from "@/components/zip/bits";
import { Ic } from "@/components/zip/ic";
import { pinRecommendation, unvouch, vouch } from "@/app/(hub)/matching-actions";
import { toast } from "@/components/toast";

export type Voucher = { id: string; name: string; avatar: string | null; relationship: string; note: string };
const REL: [string, string][] = [["client", "Client"], ["colleague", "Colleague"], ["partner", "Partner"], ["employee", "Employee"], ["community", "Community member"]];
const relName = (k: string) => REL.find(([v]) => v === k)?.[1].toLowerCase() ?? k;

/**
 * Update 65 (review item 20): "I can vouch for this" under a recommendation, with "Vouched for by N", the first three
 * photos and how they know the person. The profile owner can Thank, Pin to top and Share as a post.
 */
export function VouchBar({ recId, me, vouchers, canVouch, isSubject, pinned, authorId, authorName, quote }: {
  recId: string; me: string | null; vouchers: Voucher[]; canVouch: boolean; isSubject: boolean; pinned: boolean; authorId: string; authorName: string; quote: string;
}) {
  const [open, setOpen] = useState(false);
  const [rel, setRel] = useState("client");
  const [note, setNote] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  const mine = !!me && vouchers.some((v) => v.id === me);
  const rels = [...new Set(vouchers.map((v) => relName(v.relationship)))];
  const shareText = `${authorName} recommended me on SMB Circle: “${quote.slice(0, 300)}${quote.length > 300 ? "…" : ""}”`;
  return (
    <div className="vouch">
      {vouchers.length > 0 && (
        <div className="vouchsum">
          <span className="vouchavs">{vouchers.slice(0, 3).map((v) => <Link key={v.id} href={`/members/${v.id}`} title={v.name}><ZipAv name={v.name} src={v.avatar} size="s" /></Link>)}</span>
          <span className="small"><b>Vouched for by {vouchers.length}</b>{rels.length ? ` · ${rels.join(", ")}` : ""}</span>
        </div>
      )}
      {vouchers.filter((v) => v.note).slice(0, 2).map((v) => (
        <p key={v.id} className="small muted vouchnote"><Link href={`/members/${v.id}`} className="namebtn">{v.name}</Link> ({relName(v.relationship)}): “{v.note}”</p>
      ))}
      <div className="vouchacts small">
        {canVouch && !mine && !open && <button type="button" className="btn sm ghost" onClick={() => setOpen(true)}><Ic n="check" s={13} />I can vouch for this</button>}
        {mine && <button type="button" className="linkbtn" disabled={pending} onClick={() => start(async () => { await unvouch(recId); router.refresh(); })}>✓ You vouched · Undo</button>}
        {isSubject && (
          <>
            <Link className="linkbtn" href={`/messages?with=${authorId}`}>Thank</Link>
            <button type="button" className="linkbtn" disabled={pending} onClick={() => start(async () => { const r = await pinRecommendation(recId, !pinned); if (r.error) toast(r.error); else router.refresh(); })}>{pinned ? "Unpin" : "Pin to top"}</button>
            <Link className="linkbtn" href={`/feed?compose=update&text=${encodeURIComponent(shareText)}`}>Share as a post</Link>
          </>
        )}
      </div>
      {open && (
        <form
          className="vouchform"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              const r = await vouch(recId, rel, note);
              if (r.error) return toast(r.error);
              setOpen(false);
              toast("Thanks for vouching");
              router.refresh();
            });
          }}
        >
          <label className="small">How do you know them?
            <select className="field" value={rel} onChange={(e) => setRel(e.target.value)}>{REL.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          </label>
          <label className="small grow">One short note (optional)
            <input className="field" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} placeholder="Saw this first-hand at the 2025 Summit" />
          </label>
          <span className="row" style={{ gap: 6 }}>
            <button type="submit" className="btn sm dark" disabled={pending}>Vouch</button>
            <button type="button" className="btn sm ghost" onClick={() => setOpen(false)}>Cancel</button>
          </span>
        </form>
      )}
    </div>
  );
}
