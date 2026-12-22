import { cookies } from "next/headers";
import { AppSidebar } from "@/components/app-sidebar";
import { LiveStatus } from "@/components/live-status";
import { LiveProvider } from "@/components/providers";
import { Search } from "@/components/search";
import { SidePanelProvider } from "@/components/side-panel";
import { DeskProvider } from "@/components/staff-context";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { readLive } from "@/lib/live";
import { requireStaff } from "@/lib/staff";

export default async function DeskLayout({ children }: { children: React.ReactNode }) {
  const staff = await requireStaff();
  const [live, jar] = await Promise.all([readLive(), cookies()]);
  const siteUrl = (process.env.PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/$/, "");

  return (
    <LiveProvider live={live}>
      <DeskProvider staff={{ id: staff.id, name: staff.name, role: staff.role }} siteUrl={siteUrl}>
        <TooltipProvider>
          <SidebarProvider defaultOpen={jar.get("sidebar_state")?.value !== "false"}>
            <SidePanelProvider>
              <AppSidebar />
              <SidebarInset className="min-w-0">
                <header className="sticky top-0 z-10 flex h-14 shrink-0 items-center gap-3 border-b bg-background px-4">
                  <SidebarTrigger className="-ml-1 max-md:size-10" />
                  <Search />
                  <div className="ml-auto">
                    <LiveStatus />
                  </div>
                </header>
                <div className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 md:px-6">{children}</div>
              </SidebarInset>
            </SidePanelProvider>
          </SidebarProvider>
          <Toaster />
        </TooltipProvider>
      </DeskProvider>
    </LiveProvider>
  );
}
