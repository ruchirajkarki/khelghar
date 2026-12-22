"use client";
/**
 * A form that runs one server action. The answer shows as a toast, or beside
 * the button when it went wrong. Destructive actions ask for a second click
 * instead of a dialog.
 */
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { type ComponentProps, type ReactNode, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { Action } from "@/lib/action-state";

export function ActionForm({
  action,
  hidden,
  children,
  submit,
  variant = "outline",
  size = "default",
  confirm,
  className,
  resetAfter = false,
  onDone,
}: {
  action: Action;
  hidden?: Record<string, string | number>;
  children?: ReactNode;
  submit: string;
  variant?: ComponentProps<typeof Button>["variant"];
  size?: ComponentProps<typeof Button>["size"];
  /** Label for the second click, e.g. "Yes, close the room". */
  confirm?: string;
  className?: string;
  /** Empty the fields after it worked (for "add" forms). */
  resetAfter?: boolean;
  onDone?: () => void;
}) {
  const router = useRouter();
  const queries = useQueryClient();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [armed, setArmed] = useState(false);

  return (
    <form
      className={className}
      onSubmit={(e) => {
        // Not <form action>: that empties the fields even when the action refuses.
        e.preventDefault();
        const form = e.currentTarget;
        // Enter in a text field skips the button, so ask for the second click here too.
        if (confirm && !armed) {
          setArmed(true);
          return;
        }
        const data = new FormData(form);
        setArmed(false);
        setError(null);
        start(async () => {
          try {
            const result = await action(data);
            if (!result.ok) {
              setError(result.message);
              return;
            }
            toast.success(result.message);
            if (resetAfter) form.reset();
            if (result.goto) router.push(result.goto);
            onDone?.();
          } catch {
            setError("That didn't go through. Check your connection and try again.");
          } finally {
            // The live numbers and any open side panel may show what just changed.
            void queries.invalidateQueries();
          }
        });
      }}
    >
      {hidden &&
        Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      {children}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="submit"
          variant={armed ? "destructive" : variant}
          size={size}
          disabled={pending}
        >
          {pending ? "Working…" : armed ? confirm : submit}
        </Button>
        {armed && !pending && (
          <Button type="button" variant="ghost" size={size} onClick={() => setArmed(false)}>
            Cancel
          </Button>
        )}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </div>
    </form>
  );
}
