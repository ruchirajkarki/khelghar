import { isGoogleEnabled } from "@khelghar/platform/auth";
import { isStaff } from "@khelghar/platform/permissions";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { SignInForm } from "./sign-in-form";

export const metadata: Metadata = { title: "Sign in" };

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (session) redirect(isStaff(session.user.role) ? "/" : "/no-access");
  const { error } = await searchParams;
  return (
    <main className="flex min-h-svh items-center justify-center px-4 py-12">
      <div className="w-full max-w-sm">
        <p className="font-brand text-3xl">Khelghar</p>
        <h1 className="mt-1 mb-8 text-muted-foreground">Admin, for staff only</h1>
        <SignInForm googleEnabled={isGoogleEnabled} refused={Boolean(error)} />
      </div>
    </main>
  );
}
