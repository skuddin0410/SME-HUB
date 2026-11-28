/** Tells Home to load the feed again (after you post), without reloading it every time you switch tabs. */
let changed = false;
export const markFeedChanged = () => { changed = true; };
export function takeFeedChanged() { const c = changed; changed = false; return c; }
