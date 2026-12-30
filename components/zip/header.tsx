"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { usePendingPath } from "@/components/nav-pending";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Ic } from "@/components/zip/ic";
import { CommandPalette, PALETTE_EVENT, type NavNote } from "@/components/site-nav";
import { ZipAv } from "@/components/zip/bits";
import { SignOutButton } from "@/components/hub-client";
import { ThemeToggle } from "@/components/theme-toggle";
import { useMaple } from "@/components/maple/provider";
import type { NavItem } from "@/lib/site";
import { PREVIEW } from "@/lib/preview";
import "@/styles/today.css";

type Me = { id: string; full_name: string; avatar_url: string | null; headline?: string | null; plan?: string | null } | null;

/** Phase 2 (review, 8 Dec): Explore is about 12 links under 3 headings. Members, Business Directory and the left-menu tools are not repeated here. */
const COMMUNITY_MENU: NavItem[] = [
  { label: "Members", href: "/members" },
  { label: "Groups", href: "/groups" },
  { label: "Your network, live", href: "/network/live" },
  { label: "Member Spotlight", href: "/spotlight" },
  { label: "Get unstuck", href: "/unstuck" },
  { label: "SMB Circle Advisors", href: "/smb-advisor" },
];
const LEARN_MENU: NavItem[] = [
  { label: "Events", href: "/events" },
  { label: "News", href: "/news" },
  { label: "Small Business Podcast", href: "/podcast" },
  { label: "Business guides", href: "/guides" },
  { label: "Province guides and all resources", href: "/resources" },
];
const TOOLS_MENU: NavItem[] = [
  { label: "Ask Maple (AI)", href: "/ask" },
  { label: "Grant Finder", href: "/grants" },
  { label: "Business tools", href: "/tools" },
  { label: "My deadlines", href: "/deadlines" },
];
const ABOUT_LINKS: NavItem[] = [
  { label: "About SMB Circle", href: "/about" },
  { label: "How SMB Circle works", href: "/how-smb-circle-works" },
  { label: "Membership plans", href: "/membership-plans" },
  { label: "Contact", href: "/contact" },
];

const TEAM_MENU: [string, NavItem[]][] = [
  ["Community", [{ label: "Moderation", href: "/moderation" }, { label: "Content safety", href: "/contentsafety" }, { label: "Get unstuck", href: "/unstucksettings" }, { label: "Automations", href: "/automations" }, { label: "Profile follow-up", href: "/profilefollow" }, { label: "Entrepreneur of the Day", href: "/team/member-of-the-day" }, { label: "Business of the Day", href: "/team/business-of-the-day" }, { label: "Advisor profiles", href: "/team/advisors" }, { label: "Contact messages", href: "/team/contact" }, { label: "Speed", href: "/team/speed" }]],
  [
    "Settings",
    [
      { label: "Profiles and directory", href: "/profilesettings" },
      { label: "Feed", href: "/feedsettings" },
      { label: "Groups", href: "/groupsettings" },
      { label: "Member blogs", href: "/blogsettings" },
      { label: "Hashtags", href: "/hashtagsettings" },
      { label: "Stories", href: "/storysettings" },
      { label: "Help Centre", href: "/helpsettings" },
      { label: "Mobile app", href: "/mobilesettings" },
      { label: "Billing", href: "/admin/billing" },
    ],
  ],
  ["Business Directory", [{ label: "Business Profiles", href: "/bizadmin" }]],
  // ["Courses", [{ label: "Manage courses", href: "/courses/manage" }]], // Dec 3 (SK): paused for a few months (lib/paused.ts); bring back with the section.
  // ["Businesses for sale", [{ label: "For-sale listings", href: "/team/for-sale" }]], // Dec 3 (SK): paused for a few months (lib/paused.ts); bring back with the section.
  ["Maple (AI)", [{ label: "Answer library and tokens", href: "/mapleadmin" }, { label: "Hub manager", href: "/maplemanager" }]],
];

function Chev() {
  return <Ic n="down" s={12} style={{ opacity: 0.55 }} />;
}

function Col({ title, items }: { title: string; items: NavItem[] }) {
  return (
    <div className="col">
      <h3>{title}</h3>
      {items.map((l) => (
        <Link key={l.href} href={l.href} className="mlink">
          {l.label}
        </Link>
      ))}
    </div>
  );
}

/**
 * The header: logo, search pill, then one bar with Today · Money · Customers · Suppliers · Community · Explore,
 * then Help, messages, notifications, Me and Upgrade. About and Resources now live inside Explore.
 */
export function ZipHeader({
  me,
  isStaff,
  requests,
  unread,
  messages = 0,
}: {
  me: Me;
  isStaff: boolean;
  requests: number;
  unread: number;
  messages?: number;
  notes?: NavNote[];
}) {
  // Speed: while a page is opening, its tab lights up straight away
  const pending = usePendingPath();
  const current = usePathname();
  const maple = useMaple(); // CMS review R1: "Ask Maple" only while Maple is on the site
  const pathname = pending ?? current;
  const [open, setOpen] = useState<null | "explore" | "team" | "notes" | "me">(null);
  const [palette, setPalette] = useState(false);
  const [mac, setMac] = useState(false);
  useEffect(() => setMac(/Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)), []);
  const [unreadNow, setUnreadNow] = useState(unread);
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => setUnreadNow(unread), [unread]);
  useEffect(() => setOpen(null), [pathname]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPalette((p) => !p);
      } else if (e.key === "Escape") {
        setOpen(null);
        setPalette(false);
      }
    };
    const onClick = (e: MouseEvent) => {
      if (bar.current && !bar.current.contains(e.target as Node)) setOpen(null);
    };
    const onPalette = () => setPalette(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener("click", onClick);
    window.addEventListener(PALETTE_EVENT, onPalette);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("click", onClick);
      window.removeEventListener(PALETTE_EVENT, onPalette);
    };
  }, []);

  const toggle = (k: NonNullable<typeof open>) => setOpen((o) => (o === k ? null : k));
  // review (8 Dec): match the whole path segment, so /membership-plans does not light up Network
  const seg = (base: string) => pathname === base || pathname.startsWith(`${base}/`);
  const links = me
    ? [
        { href: "/feed", label: "Today", icon: "home", on: pathname === "/feed" },
        { href: "/grants", label: "Money", icon: "coin", on: seg("/grants") || seg("/deadlines") || seg("/tools") },
        { href: "/leads", label: "Customers", icon: "msg", on: seg("/leads") || seg("/businesses/mine") },
        { href: "/businesses", label: "Suppliers", icon: "building", on: seg("/businesses") && !seg("/businesses/mine") },
        { href: "/network", label: "Community", icon: "users", on: seg("/network") || seg("/members") || seg("/groups") },
        ...(PREVIEW ? [{ href: "/helpers", label: "AI helpers", icon: "spark", on: seg("/helpers") }] : []),
      ]
    : [
        { href: "/", label: "Home", icon: "home", on: pathname === "/" || pathname === "/feed" },
        { href: "/members", label: "People", icon: "users", on: seg("/members") },
        { href: "/businesses", label: "Directory", icon: "building", on: seg("/businesses") },
      ];
  // Motion plan, phase 3: the dark highlight slides to the chosen main tab (no slide on the first paint)
  const pills = useRef<HTMLElement>(null);
  const onTab = links.findIndex((l) => l.on);
  useLayoutEffect(() => {
    const nav = pills.current;
    const ind = nav?.querySelector<HTMLElement>(".pillind");
    if (!nav || !ind) return;
    const place = () => {
      const a = nav.querySelector<HTMLElement>('a[aria-current="page"]');
      if (!a) { ind.classList.remove("on"); return; }
      ind.style.left = `${a.offsetLeft}px`;
      ind.style.width = `${a.offsetWidth}px`;
      ind.classList.add("on");
    };
    place();
    if (!nav.hasAttribute("data-glide")) requestAnimationFrame(() => nav.setAttribute("data-glide", ""));
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(place) : null;
    ro?.observe(nav);
    return () => ro?.disconnect();
  }, [onTab]);

  return (
    <header className="top">
      <div ref={bar} className="wrap hd">
        <div className="lgroup">
          <Link className="logo" href={me ? "/feed" : "/"} aria-label="SMB Circle home">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="on-light" src="/brand/smb-circle-logo.png" alt="SMB Circle" width={172} height={42} />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="on-dark" src="/brand/smb-circle-logo-on-dark.png" alt="SMB Circle" width={172} height={42} />
          </Link>
          <button type="button" className="spill" onClick={() => setPalette(true)} aria-label="Search SMB Circle">
            <Ic n="search" />
            <span style={{ flex: "1 1 auto", textAlign: "left", fontSize: 13 }}>Search</span>
            <kbd aria-hidden="true" className="kbhint">{mac ? "⌘K" : "Ctrl K"}</kbd>
          </button>
        </div>

        <nav className="pillnav" aria-label="Main" ref={pills}>
          <i className="pillind" aria-hidden="true" />
          {links.map((l) => (
            <Link key={l.href} href={l.href} aria-current={l.on ? "page" : undefined} aria-label={l.href === "/network" && requests > 0 ? `${l.label}, ${requests} invitations` : l.label} title={l.label}>
              <Ic n={l.icon} />
              <span className="plab">{l.label}</span>
              {l.href === "/network" && requests > 0 && <span className="dot" style={{ position: "static", marginLeft: 2 }}>{requests > 99 ? "99+" : requests}</span>}
            </Link>
          ))}
          <button type="button" className="pillx" aria-label="Explore" aria-expanded={open === "explore"} onClick={() => toggle("explore")}>
            <Ic n="grid" />
            <span className="plab">Explore</span>
            <Chev />
          </button>
        </nav>

        <div className="hright">
          {me && isStaff && (
            <button type="button" className="tbtn teambtn" aria-label="Team menu" aria-expanded={open === "team"} onClick={() => toggle("team")}>
              <Ic n="lock" />
              <span className="tlab">Team</span>
              <Chev />
            </button>
          )}
          {/* 6 Dec (SK): Help is important, so it stays on its own, just before the bell */}
          <Link className="tbtn helpbtn" href="/help" aria-current={pathname.startsWith("/help") ? "page" : undefined}>
            <Ic n="help" s={16} />
            Help
          </Link>
          {me ? (
            <>
              <Link href="/messages" className="iconbtn" aria-label={messages > 0 ? `Messages, ${messages} unread` : "Messages"} aria-current={seg("/messages") ? "page" : undefined}>
                <Ic n="mail" s={18} />
                {messages > 0 && <span className="dot">{messages > 99 ? "99+" : messages}</span>}
              </Link>
              {/* Update 57 (SK): the bell opens the full Notifications page, like LinkedIn, instead of a small drop-down */}
              <Link
                href="/notifications"
                className="iconbtn"
                aria-label={unreadNow > 0 ? `Notifications, ${unreadNow} new` : "Notifications"}
                aria-current={pathname === "/notifications" ? "page" : undefined}
                onClick={() => {
                  setOpen(null);
                  if (unreadNow > 0) setUnreadNow(0);
                }}
              >
                <Ic n="bell" s={18} />
                {unreadNow > 0 && <span className="dot">{unreadNow > 99 ? "99+" : unreadNow}</span>}
              </Link>
              <div className="menuwrap">
                <button type="button" className="me" aria-expanded={open === "me"} onClick={() => toggle("me")}>
                  <ZipAv name={me.full_name} src={me.avatar_url} size="s" />
                  <span>Me</span>
                  <Chev />
                </button>
                {open === "me" && (
                  // Dec 3 (SK): option A: photo, name and role on top, View profile and Edit, then the links in named groups
                  <div className="menu memenu">
                    <div className="mehead">
                      <ZipAv name={me.full_name} src={me.avatar_url} />
                      <span className="mewho">
                        <b className="mename">{me.full_name}</b>
                        {me.headline && <span className="merole">{me.headline}</span>}
                      </span>
                    </div>
                    <div className="mebtns">
                      <Link href={`/members/${me.id}`} className="meview">View profile</Link>
                      <Link href="/profile/edit" className="meedit">Edit</Link>
                    </div>
                    <hr />
                    <p className="melab">Your network</p>
                    <Link href="/network/connections"><Ic n="users" s={16} />Connections and invitations</Link>
                    <Link href="/profile/views"><Ic n="eye" s={16} />Who viewed your profile</Link>
                    <Link href="/feed?saved=1"><Ic n="bookmark" s={16} />Saved bookmarks</Link>
                    {/* Update 66 (review item 17): personal tools live here now */}
                    <p className="melab">Your tools</p>
                    <Link href="/businesses/mine"><Ic n="store" s={16} />My businesses</Link>
                    <Link href="/leads"><Ic n="mail" s={16} />My leads</Link>
                    <Link href="/deadlines"><Ic n="cal" s={16} />My deadlines</Link>
                    <Link href="/mycard"><Ic n="idcard" s={16} />My business card</Link>
                    <p className="melab">Account</p>
                    <Link href="/settings"><Ic n="settings" s={16} />Settings and privacy</Link>
                    <Link href="/blocked"><Ic n="ban" s={16} />Blocked members</Link>
                    {isStaff && <Link href="/admin"><Ic n="gauge" s={16} />Admin panel</Link>}
                    <Link href="/billing"><Ic n="ccard" s={16} />Plan and billing</Link>
                    <ThemeToggle label className="themerow" />
                    <hr />
                    <SignOutButton className="signout" icon={<Ic n="logout" s={16} />} />
                  </div>
                )}
              </div>
              {me.plan === "advisor" || me.plan === "plus" ? (
                <Link className="tbtn planchip" href="/billing">
                  <Ic n="crown" />
                  Plan: {me.plan === "advisor" ? "Advisor" : "Plus"}
                </Link>
              ) : (
                <Link className="tbtn up" href="/membership-plans">
                  <Ic n="crown" />
                  Upgrade<span className="upx"> plan</span>
                </Link>
              )}
            </>
          ) : (
            <>
              <ThemeToggle className="iconbtn" />
              <Link className="hbtn in" href="/auth/login">
                Sign in
              </Link>
              <Link className="hbtn join" href="/auth/sign-up">
                Join now
              </Link>
            </>
          )}
        </div>

        {open === "explore" && (
          // Phase 2: three headings, about 12 links
          <div className="mega mega3">
            <Col title="Community" items={COMMUNITY_MENU} />
            <Col title="Learn" items={LEARN_MENU} />
            <Col title="Tools" items={maple ? TOOLS_MENU : TOOLS_MENU.filter((l) => l.href !== "/ask")} />
            <p className="mabout">
              {ABOUT_LINKS.map((l) => (
                <Link key={l.href} href={l.href}>{l.label}</Link>
              ))}
            </p>
          </div>
        )}
        {open === "team" && (
          <div className="mega teammega">
            {TEAM_MENU.map(([t, items]) => (
              <Col key={t} title={t} items={items} />
            ))}
          </div>
        )}
      </div>
      {palette && <CommandPalette onClose={() => setPalette(false)} signedIn={!!me} />}
    </header>
  );
}
