"use client";
/**
 * A form that runs one admin server action and shows its answer beside the
 * button. Destructive actions ask for a second click instead of a dialog.
 */
import { type ReactNode, useActionState, useState } from "react";
import type { ActionState } from "../actions";

type Action = (prev: ActionState, form: FormData) => Promise<ActionState>;

export function ActionForm({
  action,
  hidden,
  children,
  submit,
  submitClass,
  confirm,
  className = "",
}: {
  action: Action;
  hidden?: Record<string, string | number>;
  children?: ReactNode;
  submit: string;
  submitClass: string;
  /** Label for the second click, e.g. "Yes, close the room". */
  confirm?: string;
  className?: string;
}) {
  const [state, run, pending] = useActionState(action, null);
  const [armed, setArmed] = useState(false);

  return (
    <form
      action={(form) => {
        setArmed(false);
        run(form);
      }}
      className={className}
    >
      {hidden &&
        Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      {children}
      <div className="flex flex-wrap items-center gap-3">
        {/* Separate keys, and preventDefault: if React reused one <button> and
            flipped it to type="submit" during the click, the browser would
            submit on that same click and skip the confirmation. */}
        {confirm && !armed ? (
          <button
            key="arm"
            type="button"
            className={submitClass}
            onClick={(e) => {
              e.preventDefault();
              setArmed(true);
            }}
          >
            {submit}
          </button>
        ) : (
          <button key="submit" type="submit" className={submitClass} disabled={pending}>
            {pending ? "Working…" : confirm ? confirm : submit}
          </button>
        )}
        {confirm && armed && !pending && (
          <button
            type="button"
            className="text-sm text-muted hover:text-fg"
            onClick={() => setArmed(false)}
          >
            Cancel
          </button>
        )}
        {state && (
          <p role="status" className={`text-sm ${state.ok ? "text-muted" : "text-danger"}`}>
            {state.message}
          </p>
        )}
      </div>
    </form>
  );
}
