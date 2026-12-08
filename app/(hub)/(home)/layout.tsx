import { Suspense } from "react";
import { ZipLeftRail, ZipRightRail } from "@/components/zip/rails";
import { RailScroll } from "@/components/zip/rail-scroll";
import { SkRail } from "@/components/zip/skeletons";
import "@/styles/zip.css";
import "@/styles/zip-extra.css";

/**
 * Dec 7 (SK): Home (/feed) has its own copy of the three-column layout so its side columns can be decluttered
 * (see `home` in components/zip/rails.tsx) without changing the other pages that use (rails)/layout.tsx.
 */
export default function HomeLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="zip">
      <div className="wrap" style={{ paddingTop: 20, paddingBottom: 40 }}>
        <div className="cols feedcols">
          <RailScroll label="Your shortcuts">
            <Suspense fallback={<SkRail cards={1} />}><ZipLeftRail home /></Suspense>
          </RailScroll>
          <section className="mid pgmid" style={{ display: "flex", flexDirection: "column" }}>{children}</section>
          <aside className="rail" aria-label="Your account">
            <Suspense fallback={<SkRail />}><ZipRightRail home /></Suspense>
          </aside>
        </div>
      </div>
    </div>
  );
}
