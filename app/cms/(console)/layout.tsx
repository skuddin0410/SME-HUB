import { Suspense } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import {
  Activity,
  AtSign,
  Ban,
  Bell,
  Building2,
  ExternalLink,
  FileText,
  Flag,
  Handshake,
  LayoutDashboard,
  MessageSquare,
  MessagesSquare,
  ScrollText,
  Search,
  Settings,
  Library,
  Inbox,
  Gavel,
  ShieldCheck,
  Star,
  Users,
  UsersRound,
  Workflow,
  CalendarCheck,
  Store,
  Trophy,
  BadgeCheck,
  CalendarDays,
  GraduationCap,
  LifeBuoy,
} from "lucide-react";
import { requireCms } from "@/lib/cms";
import { AvatarImg, SignOutButton } from "@/components/hub-client";
import { CmsLight, CmsNav, LiveSync, type NavGroup } from "@/components/cms/client";
import { businessQueue, contactQueue, heldQueue, reportsQueue } from "@/lib/cms-inbox";
import { CmsFlash } from "@/components/cms/flash";
import { canUse, pathArea, ROLE_LABEL, isTeamRole } from "@/lib/cms-roles";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: { default: "CMS", template: "%s · SMB Circle CMS" }, robots: { index: false, follow: false } };

const ic = "h-4 w-4";

export default async function CmsLayout({ children }: { children: React.ReactNode }) {
  const { supabase, profile, role } = await requireCms("any");
  // Dec 9 (SK): the inboxes live in their own group with counts, not inside Settings
  const [held, contact, business, reports] = await Promise.all([heldQueue(supabase), contactQueue(supabase), businessQueue(supabase), reportsQueue(supabase)]);

  const groups: NavGroup[] = [
    {
      title: "Overview",
      pinned: true,
      items: [
        { href: "/cms", label: "Dashboard", icon: <LayoutDashboard className={ic} /> },
        { href: "/cms/activity", label: "Live activity", icon: <Activity className={ic} /> },
      ],
    },
    {
      title: "Inbox",
      pinned: true,
      items: [
        { href: "/cms/settings/moderation", label: "Moderation", icon: <Gavel className={ic} />, badge: held.n },
        { href: "/cms/settings/contact", label: "Contact messages", icon: <Inbox className={ic} />, badge: contact.n },
        { href: "/cms/settings/businesses", label: "Business approvals", icon: <BadgeCheck className={ic} />, badge: business.n },
        { href: "/cms/reports", label: "Reports", icon: <Flag className={ic} />, badge: reports.n },
      ],
    },
    {
      title: "People",
      items: [
        { href: "/cms/members", label: "Members", icon: <Users className={ic} /> },
        { href: "/cms/connections", label: "Connections", icon: <Handshake className={ic} /> },
        { href: "/cms/messages", label: "Messages", icon: <MessagesSquare className={ic} /> },
        { href: "/cms/blocks", label: "Blocks", icon: <Ban className={ic} /> },
        { href: "/cms/staff", label: "Team", icon: <ShieldCheck className={ic} /> },
      ],
    },
    {
      title: "Content",
      items: [
        { href: "/cms/posts", label: "Posts", icon: <FileText className={ic} /> },
        { href: "/cms/comments", label: "Comments", icon: <MessageSquare className={ic} /> },
        { href: "/cms/groups", label: "Groups", icon: <UsersRound className={ic} /> },
        { href: "/cms/content/events", label: "Events", icon: <CalendarDays className={ic} /> },
        { href: "/cms/content/courses", label: "Courses", icon: <GraduationCap className={ic} /> },
        { href: "/cms/content/help-articles", label: "Help Centre", icon: <LifeBuoy className={ic} /> },
        { href: "/cms/content", label: "More content", icon: <Library className={ic} /> },
      ],
    },
    {
      title: "Business",
      items: [
        { href: "/cms/businesses", label: "Business listings", icon: <Building2 className={ic} /> },
        { href: "/cms/reviews", label: "Reviews", icon: <Star className={ic} /> },
      ],
    },
    {
      title: "Growth",
      items: [
        { href: "/cms/workflows", label: "Workflows", icon: <Workflow className={ic} /> },
        { href: "/cms/recognition", label: "Member Recognition", icon: <Trophy className={ic} /> },
        { href: "/cms/exhibitors", label: "Exhibitors", icon: <Store className={ic} /> },
        { href: "/cms/attendance", label: "Attendance", icon: <CalendarCheck className={ic} /> },
        { href: "/cms/notifications", label: "Notifications", icon: <Bell className={ic} /> },
        { href: "/cms/emails", label: "Emails", icon: <AtSign className={ic} /> },
      ],
    },
    {
      title: "Setup",
      bottom: true,
      items: [
        { href: "/cms/settings", label: "Settings", icon: <Settings className={ic} /> },
        { href: "/cms/audit", label: "Audit log", icon: <ScrollText className={ic} /> },
      ],
    },
  ];

  // CMS Phase 6a: each person sees only the parts of the CMS their role includes
  const shown = groups.map((g) => ({ ...g, items: g.items.filter((i) => canUse(role, pathArea(i.href))) })).filter((g) => g.items.length);
  const canSearch = canUse(role, "members");

  return (
    <div className="min-h-screen bg-zinc-50 font-inter text-zinc-900 lg:grid lg:grid-cols-[15.5rem_minmax(0,1fr)]">
      <aside className="flex flex-col gap-4 border-b border-zinc-200 bg-white p-4 lg:sticky lg:top-0 lg:h-screen lg:overflow-y-auto lg:border-b-0 lg:border-r">
        <Link href="/cms" className="flex items-center gap-2 px-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/smb-circle-logo.png" alt="SMB Circle" width={1200} height={294} className="h-7 w-auto" />
          <span className="rounded-md bg-zinc-900 px-1.5 py-0.5 text-[0.6875rem] font-bold uppercase tracking-wider text-white">CMS</span>
        </Link>
        <CmsNav groups={shown} />
      </aside>

      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-zinc-200 bg-white/95 px-5 backdrop-blur lg:px-8">
          {canSearch ? <form action="/cms/members" className="relative max-w-md flex-1">
            <label htmlFor="cms-search" className="sr-only">
              Search members
            </label>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
            <input
              id="cms-search"
              name="q"
              placeholder="Search members by name, email or city"
              className="h-9 w-full rounded-lg border border-zinc-200 bg-zinc-50 pl-9 pr-3 text-[0.875rem] placeholder:text-zinc-400 focus:border-blue-600 focus:bg-white focus:outline-none"
            />
          </form> : <span className="text-[0.8438rem] text-zinc-500">Signed in as {isTeamRole(role) ? ROLE_LABEL[role] : "team"}</span>}
          <span className="flex-1" />
          <LiveSync />
          <CmsLight />
          {/* Dec 9 (SK): moved up from the bottom of the sidebar so the whole menu fits a laptop screen */}
          <a href={process.env.NEXT_PUBLIC_SITE_URL || "/feed"} target="_blank" rel="noreferrer" className="hidden items-center gap-1.5 text-[0.8438rem] text-zinc-500 hover:text-zinc-900 md:flex">
            <ExternalLink className="h-3.5 w-3.5" /> Open the live hub
          </a>
          <div className="flex items-center gap-2 border-l border-zinc-200 pl-3">
            <AvatarImg person={profile} size={28} />
            <div className="hidden min-w-0 text-[0.8125rem] leading-tight sm:block">
              <p className="max-w-[9rem] truncate font-semibold text-zinc-900">{profile.full_name || "Admin"}{isTeamRole(role) && role !== "admin" ? <span className="font-normal text-zinc-500"> · {ROLE_LABEL[role]}</span> : null}</p>
              <SignOutButton to="/cms/login" className="text-zinc-500 hover:text-zinc-900" />
            </div>
          </div>
        </header>
        <main className="flex w-full min-w-0 flex-col gap-5 p-5 lg:p-8">
          <Suspense fallback={null}><CmsFlash /></Suspense>
          {children}
        </main>
      </div>
    </div>
  );
}
