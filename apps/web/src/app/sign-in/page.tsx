import type { Metadata } from "next";
import { AuthForm } from "@/components/auth-form";
import { isGoogleEnabled } from "@/lib/auth";

export const metadata: Metadata = { title: "Log in" };

export default function Page() {
  return (
    <main className="flex flex-1 items-center px-4 py-12">
      <AuthForm mode="sign-in" googleEnabled={isGoogleEnabled} />
    </main>
  );
}
