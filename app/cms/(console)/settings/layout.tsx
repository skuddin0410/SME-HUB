import "@/styles/zip.css";
import "@/styles/zip-extra.css";
import "@/styles/cms-zip.css";

/** Settings and team tools are the hub's own team pages; this frame fits them into the CMS. */
export default function CmsSettingsLayout({ children }: { children: React.ReactNode }) {
  return <div className="cmszip">{children}</div>;
}
