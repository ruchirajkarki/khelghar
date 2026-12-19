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
        <Link href="/sign-in" className="rounded-full px-3 py-1.5 text-muted hover:text-fg">
          Log in
        </Link>
        <Link
          href="/sign-up"
          className="rounded-full bg-accent px-3 py-1.5 font-semibold text-accent-fg hover:brightness-110"
        >
          Sign up
        </Link>
      </nav>
    );
  }

  return (
    <div className="flex items-center gap-3 text-sm">
      <span className="text-muted">Hi, {session.user.name}</span>
      <SignOutButton />
    </div>
  );
}
