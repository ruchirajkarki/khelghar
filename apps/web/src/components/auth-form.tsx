"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";

export function AuthForm({
  mode,
  googleEnabled,
}: {
  mode: "sign-in" | "sign-up";
  googleEnabled: boolean;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const isSignUp = mode === "sign-up";

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setPending(true);
    const form = new FormData(e.currentTarget);
    const email = String(form.get("email"));
    const password = String(form.get("password"));
    const { error } = isSignUp
      ? await authClient.signUp.email({
          name: String(form.get("name")),
          email,
          password,
        })
      : await authClient.signIn.email({ email, password });
    setPending(false);
    if (error) {
      setError(error.message ?? "Something went wrong. Please try again.");
      return;
    }
    router.push("/");
    router.refresh();
  }

  return (
    <div className="mx-auto w-full max-w-sm rounded-md bg-surface p-6 ring-1 ring-line">
      <h1 className="text-2xl font-bold">
        {isSignUp ? "Create your account" : "Welcome back"}
      </h1>
      <p className="mt-1 text-sm text-muted">
        {isSignUp ? "Sign up to save your progress." : "Log in to keep playing."}
      </p>

      <form onSubmit={onSubmit} className="mt-6 space-y-4">
        {isSignUp && (
          <Field label="Name" name="name" type="text" autoComplete="name" />
        )}
        <Field label="Email" name="email" type="email" autoComplete="email" />
        <Field
          label="Password"
          name="password"
          type="password"
          autoComplete={isSignUp ? "new-password" : "current-password"}
          minLength={8}
        />
        {error && (
          <p role="alert" className="rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={pending}
          className="w-full rounded-[5px] bg-accent py-2.5 shadow-[inset_0_-2px_0_rgb(0_0_0/0.22)] font-semibold text-accent-fg hover:brightness-110 disabled:opacity-60"
        >
          {pending ? "Please wait…" : isSignUp ? "Sign up" : "Log in"}
        </button>
      </form>

      {googleEnabled && (
        <button
          onClick={() =>
            authClient.signIn.social({ provider: "google", callbackURL: "/" })
          }
          className="mt-3 w-full rounded-[5px] py-2.5 font-semibold text-fg ring-1 ring-inset ring-line hover:bg-surface-2"
        >
          Continue with Google
        </button>
      )}

      <p className="mt-6 text-center text-sm text-muted">
        {isSignUp ? "Already have an account? " : "New here? "}
        <Link
          href={isSignUp ? "/sign-in" : "/sign-up"}
          className="font-semibold text-accent hover:brightness-110"
        >
          {isSignUp ? "Log in" : "Sign up"}
        </Link>
      </p>
    </div>
  );
}

function Field({
  label,
  ...props
}: { label: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="block text-sm">
      <span className="text-muted">{label}</span>
      <input
        required
        {...props}
        className="mt-1 w-full rounded-[5px] bg-bg px-3 py-2.5 text-fg outline-none ring-1 ring-inset ring-line focus:ring-2 focus:ring-accent"
      />
    </label>
  );
}
