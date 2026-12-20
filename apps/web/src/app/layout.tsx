import { getTheme, themeCssVars } from "@khelghar/themes";
import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ThemePicker } from "@/components/theme/theme-picker";
import { ThemeProvider } from "@/components/theme/theme-provider";
import { ThemeScript } from "@/components/theme/theme-script";
import { UserMenu } from "@/components/user-menu";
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
              <Link
                href="/"
                className="group flex items-baseline gap-2"
                aria-label="Khelghar, home"
              >
                <span className="font-heading text-2xl leading-none">Khelghar</span>
                <span lang="ne" className="hidden text-sm text-muted group-hover:text-fg sm:inline">
                  खेलघर
                </span>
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
          <footer className="border-t border-line">
            <div className="mx-auto flex w-full max-w-6xl flex-wrap items-baseline justify-between gap-x-6 gap-y-2 px-4 py-6 text-sm text-muted">
              <p>
                <span className="font-heading text-base text-fg">Khelghar</span>, a side project
                made for fun.
              </p>
              <Link href="/credits" className="underline underline-offset-4 hover:text-fg">
                Credits and licences
              </Link>
            </div>
          </footer>
        </ThemeProvider>
      </body>
    </html>
  );
}
