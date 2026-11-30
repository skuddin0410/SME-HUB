"use client";

import Link from "next/link";
import { useState } from "react";
import { toggleFollow } from "@/app/(hub)/business-actions";
import { toast } from "@/components/toast";

/** "+ Follow" on the Business of the Day card: flips at once, the server confirms; visitors are asked to join. */
export function BotdFollow({ id, initial, signedIn }: { id: string; initial: boolean; signedIn: boolean }) {
  const [on, setOn] = useState(initial);
  if (!signedIn) return <Link className="btn sm ghost" href="/auth/sign-up">+ Follow</Link>;
  const flip = () => {
    const next = !on;
    setOn(next);
    toggleFollow(id, next).catch(() => {
      setOn(!next);
      toast("Could not save. Try again.");
    });
  };
  return (
    <button type="button" className="btn sm ghost" aria-pressed={on} onClick={flip}>
      {on ? "Following" : "+ Follow"}
    </button>
  );
}
