/** Does this sidebar link cover the page at `here`? (/cms only matches itself.) */
export const navMatches = (href: string, here: string) => (href === "/cms" ? here === "/cms" : here === href || here.startsWith(href + "/"));

/**
 * Sidebar groups fold so the whole menu fits a laptop screen (Dec 9, SK).
 * Pinned groups (Overview, Inbox, the bottom row) always show; the others open when they hold the page you are on.
 */
export function navGroupOpen(group: { pinned?: boolean; items: { href: string }[] }, here: string) {
  return !!group.pinned || group.items.some((i) => navMatches(i.href, here));
}
