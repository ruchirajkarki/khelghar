import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { getTheme, themeCssVars } from "@khelghar/themes";
import { UserMenu } from "@/components/user-menu";
import { ThemeProvider } from "@/components/theme/theme-provider";
import { ThemePicker } from "@/components/theme/theme-picker";
import { ThemeScript } from "@/components/theme/theme-script";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Khelghar", template: "%s · Khelghar" },
  description: "Khelghar: mini games to play in your browser.",
};

export const viewport: Viewport = { themeColor: "#17110c" };

// Default theme colors for the first paint; the theme script swaps in the saved one.
const defaultVars = themeCssVars(getTheme(null)) as React.CSSProperties;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased" style={defaultVars} suppressHydrationWarning>
      <head>
        <ThemeScript />
      </head>
      <body className="flex min-h-full flex-col bg-bg text-fg">
        <ThemeProvider>
          <header className="border-b border-line">
            <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between gap-3 px-4">
              <Link href="/" className="flex items-center gap-2 text-lg font-bold font-heading">
                <span className="text-xl">🎲</span> Khelghar
              </Link>
              <div className="flex items-center gap-2">
                <ThemePicker />
                <Suspense fallback={<div className="h-8 w-24" />}>
                  <UserMenu />
                </Suspense>
              </div>
            </div>
          </header>
          {children}
          <footer className="border-t border-line py-6 text-center text-xs text-muted">
            Khelghar, made for fun. ·{" "}
            <Link href="/credits" className="underline hover:text-fg">
              Credits and licenses
            </Link>
          </footer>
        </ThemeProvider>
      </body>
    </html>
  );
}
