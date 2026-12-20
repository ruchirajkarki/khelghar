import { DEFAULT_THEME_ID, THEMES, themeCssVars } from "@khelghar/themes";

/**
 * For a few hours on 2026-12-20 the site was called Roila in development, and
 * storage keys started with "roila" (it never went live under that name).
 */
const OLD_PREFIX = "roila";

/**
 * Moves anything saved under the old name's keys (theme, sound, progress,
 * best scores, streaks) to the same key under "khelghar", once per browser. A
 * value already saved under the new key wins. Runs before anything reads
 * storage.
 */
const MOVE_OLD_KEYS = `var o=${JSON.stringify(OLD_PREFIX)},ks=[];for(var i=0;i<localStorage.length;i++){var k=localStorage.key(i);if(k&&k.indexOf(o)===0)ks.push(k);}for(var j=0;j<ks.length;j++){var n="khelghar"+ks[j].slice(o.length);if(localStorage.getItem(n)===null)localStorage.setItem(n,localStorage.getItem(ks[j]));localStorage.removeItem(ks[j]);}`;

/**
 * Runs before the page paints: applies the theme saved in this browser so
 * the page never flashes the default colors.
 */
export function ThemeScript() {
  const map = Object.fromEntries(THEMES.map((t) => [t.id, themeCssVars(t)]));
  const code = `(function(){try{${MOVE_OLD_KEYS}}catch(e){}try{var m=${JSON.stringify(map)};var id=localStorage.getItem("khelghar-theme");if(!m[id])id=${JSON.stringify(DEFAULT_THEME_ID)};var s=document.documentElement.style;var v=m[id];for(var k in v)s.setProperty(k,v[k]);document.documentElement.dataset.theme=id;}catch(e){}})();`;
  return <script dangerouslySetInnerHTML={{ __html: code }} />;
}
