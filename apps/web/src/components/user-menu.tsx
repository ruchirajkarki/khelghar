import { isStaff } from "@khelghar/platform/permissions";
import { headers } from "next/headers";
import Link from "next/link";
import { auth } from "@/lib/auth";
import { SignOutButton } from "./sign-out-button";

/** Reads the session at request time, so it renders inside <Suspense>. */
export async function UserMenu() {
  const session = await auth.api.getSession({ headers: await headers() });

  if (!session) {
    return (
      <nav className="flex items-center gap-2 text-sm">
        <Link href="/sign-in" className="px-2 py-1.5 text-muted hover:text-fg">
          Log in
        </Link>
        <Link
          href="/sign-up"
          className="rounded-[5px] bg-accent px-3 py-1.5 font-semibold text-accent-fg shadow-[inset_0_-2px_0_rgb(0_0_0/0.22)] hover:brightness-110"
        >
          Sign up
        </Link>
      </nav>
    );
  }

  return (
    <div className="flex items-center gap-3 text-sm">
      {/* The admin app is a separate site (apps/admin) with its own sign-in. */}
      {process.env.ADMIN_URL && isStaff(session.user.role) && (
        <a href={process.env.ADMIN_URL} className="px-2 py-1.5 text-muted hover:text-fg">
          Admin
        </a>
      )}
      <span className="hidden text-muted sm:inline">Hi, {session.user.name}</span>
      <SignOutButton />
    </div>
  );
}
