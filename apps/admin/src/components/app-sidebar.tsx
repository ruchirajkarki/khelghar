"use client";
import { LogOutIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ROLE_LABEL } from "@/lib/format";
import { useLive } from "@/lib/use-live";
import { NAV } from "./nav";
import { useSignOut } from "./sign-out";
import { useDesk } from "./staff-context";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "./ui/sidebar";

export function AppSidebar() {
  const path = usePathname();
  const { live } = useLive();
  const { staff } = useDesk();
  const { setOpenMobile } = useSidebar();
  const { signOut, pending } = useSignOut();
  const badge: Record<string, number> = {
    "/reports": live.openReports,
    "/rooms": live.rooms.ok ? live.rooms.rooms.length : 0,
  };

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="h-14 justify-center border-b px-3">
        <Link
          href="/"
          onClick={() => setOpenMobile(false)}
          className="flex items-baseline gap-2 overflow-hidden whitespace-nowrap"
        >
          <span className="font-brand text-xl leading-none">
            K<span className="group-data-[collapsible=icon]:hidden">helghar</span>
          </span>
          <span className="text-sm text-muted-foreground group-data-[collapsible=icon]:hidden">
            Admin
          </span>
        </Link>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <nav aria-label="Main">
            <SidebarMenu>
              {NAV.map((n) => {
                const on = n.href === "/" ? path === "/" : path.startsWith(n.href);
                const count = badge[n.href] ?? 0;
                return (
                  <SidebarMenuItem key={n.href}>
                    <SidebarMenuButton
                      asChild
                      isActive={on}
                      tooltip={n.label}
                      className="max-md:h-11"
                    >
                      <Link
                        href={n.href}
                        aria-current={on ? "page" : undefined}
                        onClick={() => setOpenMobile(false)}
                      >
                        <n.icon aria-hidden />
                        <span>{n.label}</span>
                      </Link>
                    </SidebarMenuButton>
                    {count > 0 && (
                      <SidebarMenuBadge
                        className={`max-md:top-3! ${n.href === "/reports" ? "text-destructive!" : "text-muted-foreground"}`}
                      >
                        {count}
                      </SidebarMenuBadge>
                    )}
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </nav>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter className="border-t">
        <SidebarMenu>
          <SidebarMenuItem className="px-2 py-1 text-sm group-data-[collapsible=icon]:hidden">
            <span className="block truncate font-medium">{staff.name}</span>
            <span className="block text-muted-foreground">{ROLE_LABEL[staff.role]}</span>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <SidebarMenuButton
              tooltip="Sign out"
              onClick={signOut}
              disabled={pending}
              className="max-md:h-11"
            >
              <LogOutIcon aria-hidden />
              <span>{pending ? "Signing out…" : "Sign out"}</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
}
