import { pageMeta } from "@/lib/seo";
import Link from "next/link";
import { MapleChatPage } from "@/components/maple/pages";
import { mapleOn } from "@/lib/maple-ready";
import "@/styles/zip.css";
import "@/styles/zip-extra.css";

export const metadata = pageMeta({ title: "Ask Maple", description: "Ask Maple, SMB Circle’s AI assistant, a business question. Plain answers with sources, plus members and SMB Circle Advisors who can help.", path: "/ask", index: false });

/** Update 46: the full chat with Maple (replaces "Ask the Hub AI"). */
export default async function AskPage() {
  // CMS review R1: until Maple's service is set up, say so plainly instead of a chat that can't answer
  if (!(await mapleOn())) {
    return (
      <div className="zip">
        <div className="wrap" style={{ paddingTop: 40, paddingBottom: 60, maxWidth: 640 }}>
          <h1 style={{ font: "800 24px var(--display)" }}>Maple is coming soon</h1>
          <p className="muted">Maple, SMB Circle’s AI assistant, isn’t available yet. Until it is, the Help Centre, the Grant Finder and our members can help.</p>
          <div className="row" style={{ gap: 8, flexWrap: "wrap" }}><Link className="btn" href="/help">Help Centre</Link><Link className="btn ghost" href="/grants">Grant Finder</Link><Link className="btn ghost" href="/groups">Ask in a group</Link></div>
        </div>
      </div>
    );
  }
  return (
    <div className="zip">
      <div className="wrap" style={{ paddingTop: 20, paddingBottom: 40 }}>
        <h1 className="sr-only">Ask Maple</h1>
        <MapleChatPage />
      </div>
    </div>
  );
}
