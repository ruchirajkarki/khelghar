import { DEFAULT_THEME_ID, THEMES, themeCssVars } from "@khelghar/themes";

/**
 * Runs before the page paints: applies the theme saved in this browser so
 * the page never flashes the default colors.
 */
export function ThemeScript() {
  const map = Object.fromEntries(THEMES.map((t) => [t.id, themeCssVars(t)]));
  const code = `(function(){try{var m=${JSON.stringify(map)};var id=localStorage.getItem("khelghar-theme");if(!m[id])id=${JSON.stringify(DEFAULT_THEME_ID)};var s=document.documentElement.style;var v=m[id];for(var k in v)s.setProperty(k,v[k]);document.documentElement.dataset.theme=id;}catch(e){}})();`;
  return <script dangerouslySetInnerHTML={{ __html: code }} />;
}
