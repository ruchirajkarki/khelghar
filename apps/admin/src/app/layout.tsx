import { getTheme, themeCssVars } from "@khelghar/themes";
import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Khelghar Admin", template: "%s · Khelghar Admin" },
  robots: { index: false, follow: false },
};
export const viewport: Viewport = { themeColor: "#17110c" };

/** Staff see one look, the site's default theme (Temple Stone). */
const theme = themeCssVars(getTheme(null)) as React.CSSProperties;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark antialiased" style={theme}>
      <body className="min-h-svh">{children}</body>
    </html>
  );
}
