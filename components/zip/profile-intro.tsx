"use client";
import { useState } from "react";

/** Update 53 (SK): the member's About text, right under their city in the profile header, with no "About" heading.
 *  Long introductions show 3 lines first, with "See more". */
export function ProfileIntro({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const long = text.length > 220 || text.split("\n").length > 3;
  return (
    <div className="pintro">
      <p className={long && !open ? "clamp" : undefined}>{text}</p>
      {long && (
        <button type="button" className="pintro-more" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
          {open ? "Show less" : "See more"}
        </button>
      )}
    </div>
  );
}
