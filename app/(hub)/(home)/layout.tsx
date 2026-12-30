import { Suspense } from "react";
import { Today } from "@/components/home/today";
import { ZipRightRail } from "@/components/zip/rails";
import { SkRail } from "@/components/zip/skeletons";
import "@/styles/zip.css";
import "@/styles/zip-extra.css";

/**
 * Home (/feed): one question and the owner's day across the full width, then the community feed with one short helper
 * column. The left menu is gone here. Other pages keep
 * (rails)/layout.tsx and its three columns.
 */
export default function HomeLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="zip homewide">
      <div className="wrap" style={{ paddingTop: 20, paddingBottom: 40 }}>
        <Suspense fallback={<SkRail cards={1} />}><Today /></Suspense>
        <div className="cols feedcols two">
          <section className="mid pgmid" style={{ display: "flex", flexDirection: "column" }}>
            <h2 className="comhead">Community</h2>
            {children}
          </section>
          <aside className="rail" aria-label="Your business and groups">
            <Suspense fallback={<SkRail />}><ZipRightRail home /></Suspense>
          </aside>
        </div>
      </div>
    </div>
  );
}
