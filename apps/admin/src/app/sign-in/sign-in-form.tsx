"use client";
import { useState } from "react";
import { labelClass } from "@/components/bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { authClient } from "@/lib/auth-client";

export function SignInForm({
  googleEnabled,
  refused,
}: {
  googleEnabled: boolean;
  /** Google sent them back without signing them in. */
  refused: boolean;
}) {
  const [error, setError] = useState<string | null>(
    refused ? "That Google account couldn't sign in. Only staff accounts can." : null,
  );
  const [pending, setPending] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setPending(true);
    const form = new FormData(e.currentTarget);
    try {
      const { error } = await authClient.signIn.email({
        email: String(form.get("email")),
        password: String(form.get("password")),
      });
      if (!error) {
        window.location.assign("/");
        return;
      }
      setError(error.message ?? "Couldn't sign in. Please try again.");
    } catch {
      setError("Can't reach the server. Check your connection and try again.");
    }
    setPending(false);
  }

  return (
    <>
      <form onSubmit={onSubmit} className="space-y-4">
        <div>
          <label htmlFor="email" className={labelClass}>
            Email
          </label>
          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="username"
            required
            className="mt-1 h-11"
          />
        </div>
        <div>
          <label htmlFor="password" className={labelClass}>
            Password
          </label>
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
            className="mt-1 h-11"
          />
        </div>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <Button type="submit" disabled={pending} className="h-11 w-full">
          {pending ? "Signing in…" : "Sign in"}
        </Button>
      </form>
      {googleEnabled && (
        <Button
          variant="outline"
          className="mt-3 h-11 w-full"
          onClick={() =>
            authClient.signIn.social({
              provider: "google",
              callbackURL: "/",
              errorCallbackURL: "/sign-in",
            })
          }
        >
          Continue with Google
        </Button>
      )}
      <p className="mt-6 text-sm text-muted-foreground">
        Use the account you play with. An admin gives you a staff role first.
      </p>
    </>
  );
}
