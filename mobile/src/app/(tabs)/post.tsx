import { Redirect } from "expo-router";

/** The Post tab never shows a screen of its own: tapping it opens the composer (see the tab bar). */
export default function PostTab() {
  return <Redirect href="/compose" />;
}
