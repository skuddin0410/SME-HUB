import { CentreIndex } from "@/components/resources/centre";
import { ResourcesHub } from "@/components/resources/hub";
import { pageMeta } from "@/lib/seo";
import "@/styles/province.css";
import "@/styles/resources.css";

export const metadata = pageMeta({ title: "Resources: guides, funding and tools for Canadian small businesses", description: "Business guides, Grant Finder, business tools, province and territory guides, and resource centres for women, Black, Indigenous, immigrant and 2SLGBTQI+ owners.", path: "/resources" });

/** Update 15: all community resource centres. Update 66 (review item 17): the Resources hub sits on top. */
export default function Page() {
  return (
    <>
      <div className="zip"><div className="wrap" style={{ paddingTop: 16 }}><ResourcesHub /></div></div>
      <CentreIndex />
    </>
  );
}
