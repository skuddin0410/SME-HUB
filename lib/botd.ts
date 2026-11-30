import "server-only";
import { cache } from "react";
import { getViewer } from "@/lib/hub";

export type Botd = {
  id: string; slug: string; name: string; category: string; sub: string; city: string; province: string;
  logo_url: string | null; cover_url: string | null; owner_id: string; about: string; rating: number | null; reviews: number; day: string;
};

/**
 * Today's Business of the Day (Update 72): the Hub team's pick for the date, or else an automatic choice of a
 * published business with a logo, description, category and city (the database decides and remembers it, so it
 * stays the same all day).
 */
export const getBusinessOfTheDay = cache(async (): Promise<{ b: Botd; following: boolean; mine: boolean } | null> => {
  const { supabase, userId } = await getViewer();
  const { data, error } = await supabase.rpc("business_of_the_day");
  if (error || !data) return null;
  const b = data as Botd;
  let following = false;
  if (userId) {
    const { data: f } = await supabase.from("business_follows").select("company_id").eq("company_id", b.id).eq("user_id", userId).maybeSingle();
    following = !!f;
  }
  return { b, following, mine: b.owner_id === userId };
});
