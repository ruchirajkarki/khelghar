"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/admin", label: "Overview" },
  { href: "/admin/players", label: "Players" },
  { href: "/admin/reports", label: "Reports" },
  { href: "/admin/rooms", label: "Live rooms" },
  { href: "/admin/games", label: "Games" },
  { href: "/admin/groups", label: "Groups" },
];

/** Section tabs under the admin heading; the open count sits beside Reports. */
export function AdminNav({ openReports }: { openReports: number }) {
  const path = usePathname();
  return (
    <nav aria-label="Admin sections" className="-mb-px flex gap-1 overflow-x-auto">
      {LINKS.map((l) => {
        const on = l.href === "/admin" ? path === "/admin" : path.startsWith(l.href);
        return (
          <Link
            key={l.href}
            href={l.href}
            aria-current={on ? "page" : undefined}
            className={`whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-medium ${
              on ? "border-accent text-fg" : "border-transparent text-muted hover:text-fg"
            }`}
          >
            {l.label}
            {l.href === "/admin/reports" && openReports > 0 && (
              <span className="ml-1.5 tabular-nums text-danger">{openReports}</span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
