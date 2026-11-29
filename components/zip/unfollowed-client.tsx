"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { followAgain, forgetUnfollow } from "@/app/(hub)/network-actions";
import { toast } from "@/components/toast";

/** Update 61: the buttons on People you unfollowed. */
export function UnfollowedButtons({ id, name }: { id: string; name: string }) {
  const [pending, start] = useTransition();
  const [done, setDone] = useState(false);
  const router = useRouter();
  if (done) return <span className="small muted">Following again</span>;
  return (
    <span className="row" style={{ gap: 6, flexWrap: "nowrap" }}>
      <button
        type="button"
        className="btn sm"
        style={{ whiteSpace: "nowrap" }}
        disabled={pending}
        onClick={() => start(async () => {
          try { await followAgain(id); setDone(true); toast(`You follow ${name} again`); router.refresh(); } catch { toast("Could not follow again. Try again."); }
        })}
      >
        Follow again
      </button>
      <button type="button" className="btn sm ghost" disabled={pending} aria-label={`Remove ${name} from this list`} onClick={() => start(async () => { await forgetUnfollow(id); router.refresh(); })}>Remove</button>
    </span>
  );
}
