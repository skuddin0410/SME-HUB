import { redirect } from "next/navigation";

/** Dec 3 (SK): messages to and from businesses now live in Messages, under Businesses. */
export default function MyMessagesPage() {
  redirect("/messages?show=business");
}
