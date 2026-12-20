import { DEFAULT_THEME_ID, THEMES, themeCssVars } from "@roila/themes";

/** The site's name before Roila; browser storage keys used to start with it. */
const OLD_PREFIX = ["khel", "ghar"].join("");

/**
 * Moves anything saved under the old name's keys (theme, sound, progress,
 * best scores, streaks) to the same key under "roila", once per browser. A
 * value already saved under the new key wins. Runs before anything reads
 * storage.
 */
const MOVE_OLD_KEYS = `var o=${JSON.stringify(OLD_PREFIX)},ks=[];for(var i=0;i<localStorage.length;i++){var k=localStorage.key(i);if(k&&k.indexOf(o)===0)ks.push(k);}for(var j=0;j<ks.length;j++){var n="roila"+ks[j].slice(o.length);if(localStorage.getItem(n)===null)localStorage.setItem(n,localStorage.getItem(ks[j]));localStorage.removeItem(ks[j]);}`;

/**
 * Runs before the page paints: applies the theme saved in this browser so
 * the page never flashes the default colors.
 */
export function ThemeScript() {
  const map = Object.fromEntries(THEMES.map((t) => [t.id, themeCssVars(t)]));
  const code = `(function(){try{${MOVE_OLD_KEYS}}catch(e){}try{var m=${JSON.stringify(map)};var id=localStorage.getItem("roila-theme");if(!m[id])id=${JSON.stringify(DEFAULT_THEME_ID)};var s=document.documentElement.style;var v=m[id];for(var k in v)s.setProperty(k,v[k]);document.documentElement.dataset.theme=id;}catch(e){}})();`;
  return <script dangerouslySetInnerHTML={{ __html: code }} />;
}
