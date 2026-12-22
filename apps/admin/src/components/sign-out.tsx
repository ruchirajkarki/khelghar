"use client";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";
import { Button } from "./ui/button";

export function useSignOut() {
  const [pending, setPending] = useState(false);
  return {
    pending,
    signOut: async () => {
      setPending(true);
      await authClient.signOut().catch(() => {});
      // A full load, so nothing of the last person's stays in memory.
      window.location.assign("/sign-in");
    },
  };
}

export function SignOutButton() {
  const { pending, signOut } = useSignOut();
  return (
    <Button variant="outline" onClick={signOut} disabled={pending}>
      {pending ? "Signing out…" : "Sign out"}
    </Button>
  );
}
