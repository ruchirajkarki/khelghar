import { count, eq } from "drizzle-orm";
import type { Metadata } from "next";
import { Suspense } from "react";
import { db } from "@/db";
import { playerReport } from "@/db/schema";
import { requireStaff } from "@/lib/admin";
import { AdminNav } from "./_ui/admin-nav";
import { ROLE_LABEL } from "./_ui/format";

export const metadata: Metadata = {
  title: { default: "Admin", template: "%s · Admin · Khelghar" },
  robots: { index: false, follow: false },
};

/**
 * Everything here is per request (who is signed in, live data), so the whole
 * area renders inside one Suspense boundary (the site uses cacheComponents).
 */
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense
      fallback={
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-6">
          <p className="text-muted">Loading the admin area…</p>
        </main>
      }
    >
      <AdminShell>{children}</AdminShell>
    </Suspense>
  );
}

async function AdminShell({ children }: { children: React.ReactNode }) {
  const staff = await requireStaff();
  const [open] = await db
    .select({ n: count() })
    .from(playerReport)
    .where(eq(playerReport.status, "open"));

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-16">
      <div className="border-b border-line pt-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h1 className="text-3xl">Admin</h1>
          <p className="text-sm text-muted">
            {staff.name}, {ROLE_LABEL[staff.role]?.toLowerCase()}
          </p>
        </div>
        <div className="mt-3">
          <AdminNav openReports={open?.n ?? 0} />
        </div>
      </div>
      {children}
    </main>
  );
}
