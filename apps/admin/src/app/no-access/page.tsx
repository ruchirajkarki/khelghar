import type { Metadata } from "next";
import { SignOutButton } from "@/components/sign-out";

export const metadata: Metadata = { title: "No access" };

export default function NoAccess() {
  return (
    <main className="mx-auto max-w-md px-4 py-24">
      <h1 className="text-2xl font-semibold">This account isn&apos;t on the staff</h1>
      <p className="mt-2 mb-6 text-muted-foreground">
        Only Khelghar admins and moderators can use this app. If your role was just changed, ask an
        admin.
      </p>
      <SignOutButton />
    </main>
  );
}
