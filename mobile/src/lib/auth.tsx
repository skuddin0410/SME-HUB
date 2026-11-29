import type { Session } from "@supabase/supabase-js";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { supabase } from "./supabase";
import { DEMO_ME } from "./api-demo";

const DEMO = process.env.EXPO_PUBLIC_DEMO === "1";

export type Me = { id: string; full_name: string; avatar_url: string | null; headline: string; plan: string; role: string };
type Auth = { ready: boolean; session: Session | null; me: Me | null; refreshMe: () => Promise<void> };
const Ctx = createContext<Auth>({ ready: false, session: null, me: null, refreshMe: async () => {} });

/** The same Supabase account as the website: signing in here signs into the same profile, follows and messages. */
export function AuthProvider({ children }: { children: ReactNode }) {
  // preview builds (EXPO_PUBLIC_DEMO=1): a sample member, no sign-in
  const [ready, setReady] = useState(DEMO);
  const [session, setSession] = useState<Session | null>(DEMO ? ({ user: { id: DEMO_ME.id } } as Session) : null);
  const [me, setMe] = useState<Me | null>(DEMO ? DEMO_ME : null);

  const load = async (s: Session | null) => {
    if (!s) return setMe(null);
    const { data } = await supabase.from("profiles").select("id, full_name, avatar_url, headline, plan, role").eq("id", s.user.id).maybeSingle();
    setMe((data as Me) ?? null);
  };

  useEffect(() => {
    if (DEMO) return;
    supabase.auth.getSession().then(async ({ data }) => {
      setSession(data.session);
      await load(data.session);
      setReady(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => {
      setSession(s);
      load(s);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  return <Ctx.Provider value={{ ready, session, me, refreshMe: () => load(session) }}>{children}</Ctx.Provider>;
}
export const useAuth = () => useContext(Ctx);
