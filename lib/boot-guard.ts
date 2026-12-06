/**
 * Dec 3 (SK): while a new version is being deployed (Amplify swaps the server and the files for a minute or so), a
 * page can load with files from the version that is going away. Then the page's own code never starts, so the Hub's
 * recovery (components/version-watch.tsx, app/global-error.tsx) can't run either and Next.js shows its raw
 * "Application error: a client-side exception has occurred". This tiny plain script runs before anything else:
 * - a Hub file (/_next/static/…) that fails to load before the page has started, or
 * - Next.js's raw "Application error" screen at any time
 * shows "SMB Circle is updating" and reloads, waiting a little longer each time (1.5 s, 4 s, 8 s, 15 s), at most 4 times
 * in 3 minutes; after that it offers a Reload button instead of looping. VersionWatch sets window.__smehubBooted once
 * the page is running, so later problems (a member typing) are left to it.
 */
export const BOOT_GUARD = `(function(){
var K="smehub.boot",MAX=4,WIN=180000,WAIT=[1500,4000,8000,15000],fired=false,d=document;
function hist(){try{var n=Date.now();return JSON.parse(sessionStorage.getItem(K)||"[]").filter(function(t){return n-t<WIN})}catch(e){return[]}}
function show(gaveUp){try{var o=d.getElementById("hubboot");if(!o){o=d.createElement("div");o.id="hubboot";o.setAttribute("role","status");o.style.cssText="position:fixed;inset:0;z-index:2147483647;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;background:#F4F3F0;color:#18181B;font:500 15px/1.5 Inter,'Segoe UI',Helvetica,Arial,sans-serif;text-align:center;padding:24px";(d.body||d.documentElement).appendChild(o)}
o.innerHTML=gaveUp?'<strong style="font-size:18px">SMB Circle is taking longer than usual</strong><span style="color:#52525B">Nothing you saved is lost. Please reload in a minute.</span><button type="button" onclick="location.reload()" style="margin-top:4px;background:#2563EB;color:#fff;border:0;border-radius:12px;padding:8px 20px;font:600 14px Inter,sans-serif;cursor:pointer">Reload</button>':'<strong style="font-size:18px">SMB Circle is updating</strong><span style="color:#52525B">One moment, the page will open by itself.</span>'}catch(e){}}
function retry(){if(fired)return;fired=true;var h=hist();if(h.length>=MAX){show(true);return}h.push(Date.now());try{sessionStorage.setItem(K,JSON.stringify(h))}catch(e){}show(false);setTimeout(function(){location.reload()},WAIT[h.length-1]||15000)}
window.__smehubRetry=retry;
window.addEventListener("error",function(e){if(window.__smehubBooted)return;var t=e.target;if(!t||(t.tagName!=="SCRIPT"&&t.tagName!=="LINK"))return;var u=t.src||t.href||"";if(u.indexOf("/_next/static/")>-1)retry()},true);
function scan(){var b=d.body;if(b&&!d.getElementById("hubboot")&&/Application error: a (client|server)-side exception has occurred/.test(b.textContent||""))retry()}
function watch(){scan();try{new MutationObserver(scan).observe(d.body,{childList:true})}catch(e){}}
if(d.readyState==="loading")d.addEventListener("DOMContentLoaded",watch);else watch();
})();`;
