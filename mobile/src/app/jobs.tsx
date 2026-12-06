import { Stack } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useEffect, useState } from "react";
import { Avatar, Empty, ListItem, LoadFailed, Loading, Screen } from "@/components/ui";
import * as api from "@/lib/api";
import { SITE_URL } from "@/lib/config";
import { useT } from "@/lib/i18n";

/** Open jobs from SMB Circle Jobs. Applying happens on the website, where the application form and its checks live. */
export default function Jobs() {
  const t = useT();
  const [list, setList] = useState<Awaited<ReturnType<typeof api.jobs>> | null>(null);
  const [failed, setFailed] = useState(false);
  const load = () => { setFailed(false); api.jobs().then(setList).catch(() => setFailed(true)); };
  // eslint-disable-next-line react-hooks/set-state-in-effect -- fetches on open; state is set after the request returns
  useEffect(load, []);
  return (
    <Screen edges={[]}>
      <Stack.Screen options={{ title: t("more.jobs") }} />
      {failed ? <LoadFailed onRetry={load} pad={false} /> : list === null ? <Loading /> : !list.length ? <Empty text={t("common.empty")} /> : list.map((j) => (
        <ListItem key={j.id} title={j.title} sub={[j.company?.name, j.job_type, j.work_where].filter(Boolean).join(" · ")}
          avatar={<Avatar uri={j.company?.logo_url} name={j.company?.name} square />} onPress={() => WebBrowser.openBrowserAsync(`${SITE_URL}/jobs/${j.id}`)} />
      ))}
    </Screen>
  );
}
