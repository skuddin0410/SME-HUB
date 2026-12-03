"use client";

import { useEffect, useState } from "react";
import { sfx } from "@/lib/sfx";

/**
 * Dec 3 (SK): progress toasts at the bottom left for work that takes a moment (posting). A task shows a spinner
 * and "…ing" while it runs, then turns into a tick ("Posted") or a warning, each with its sound effect.
 * Any part of the Hub calls task.start(id, text), then task.done(id, text) or task.fail(id, text).
 */
type State = "run" | "done" | "fail";
type Item = { id: string; text: string; state: State; href?: string; link?: string };
const EVENT = "hub:task";

function send(item: Item) {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent<Item>(EVENT, { detail: item }));
}
export const task = {
  start: (id: string, text: string) => { sfx("start"); send({ id, text, state: "run" }); },
  done: (id: string, text: string, link?: { href: string; label: string }) => { sfx("done"); send({ id, text, state: "done", href: link?.href, link: link?.label }); },
  fail: (id: string, text: string) => { sfx("error"); send({ id, text, state: "fail" }); },
};

export function TaskToastHost() {
  const [items, setItems] = useState<Item[]>([]);
  useEffect(() => {
    const on = (e: Event) => {
      const it = (e as CustomEvent<Item>).detail;
      setItems((xs) => [...xs.filter((x) => x.id !== it.id), it].slice(-3));
      if (it.state !== "run") setTimeout(() => setItems((xs) => xs.filter((x) => !(x.id === it.id && x.state === it.state))), it.state === "fail" ? 7000 : 4000);
    };
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, []);
  return (
    <div className="zip" style={{ display: "contents" }}>
      <div className="ttoasts" aria-live="polite">
        {items.map((it) => (
          <div key={it.id} className={`ttoast ${it.state}`} role={it.state === "fail" ? "alert" : "status"}>
            <span className="tti" aria-hidden="true">{it.state === "run" ? <span className="ttspin" /> : it.state === "done" ? "✓" : "!"}</span>
            <span className="ttt">{it.text}</span>
            {it.href && it.link && <a href={it.href} className="ttl">{it.link}</a>}
            {it.state !== "run" && (
              <button type="button" className="ttx" aria-label="Close" onClick={() => setItems((xs) => xs.filter((x) => x.id !== it.id))}>×</button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
