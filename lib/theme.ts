/** localStorage key for the light/dark choice ("dark", "light" or "device"). No choice yet means light (Dec 10). */
export const THEME_KEY = "smbhub.theme";

/** Runs before first paint (inline in <head>) so a dark-mode visitor never sees a white flash. */
// The CMS (cms.smbcircle.com, or /cms on the hub) is always light, whatever the hub is set to.
export const THEME_SCRIPT = `try{var l=location,c=l.hostname.indexOf("cms.")===0||l.pathname==="/cms"||l.pathname.indexOf("/cms/")===0;var t=localStorage.getItem(${JSON.stringify(THEME_KEY)});if(!c&&(t==="dark"||(t==="device"&&window.matchMedia("(prefers-color-scheme: dark)").matches)))document.documentElement.classList.add("dark")}catch(e){}`;
