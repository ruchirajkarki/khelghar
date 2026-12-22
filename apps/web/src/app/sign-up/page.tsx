import { isGoogleEnabled } from "@khelghar/platform/auth";
import type { Metadata } from "next";
import { AuthForm } from "@/components/auth-form";

export const metadata: Metadata = { title: "Sign up" };

export default function Page() {
  return (
    <main className="flex flex-1 items-center px-4 py-12">
      <AuthForm mode="sign-up" googleEnabled={isGoogleEnabled} />
    </main>
  );
}
