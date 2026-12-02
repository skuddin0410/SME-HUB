import { redirect } from "next/navigation";

/** Round 3 (item 2): a plain link to Maple's "who to meet" question opens the field in Edit profile, highlighted. */
export default function MapleMeet() {
  redirect("/profile/edit#looking");
}
