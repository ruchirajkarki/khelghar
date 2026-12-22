/** Small shared pieces, built on the shadcn parts. */
import { cn } from "cn";
import type { ReactNode } from "react";

export function PageHead({
  title,
  children,
  aside,
}: {
  title: ReactNode;
  children?: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {children && <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{children}</p>}
      </div>
      {aside}
    </header>
  );
}

export function Section({
  title,
  aside,
  children,
  className,
  id,
}: {
  title: ReactNode;
  aside?: ReactNode;
  children: ReactNode;
  className?: string;
  id?: string;
}) {
  return (
    <section id={id} className={cn("scroll-mt-20", className)}>
      <div className="flex items-baseline justify-between gap-4 border-b pb-2">
        <h2 className="font-semibold">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="py-6 text-sm text-muted-foreground">{children}</p>;
}

/** One choice among a few, as buttons: a radio (or tick box) that looks pressed when chosen. */
export function Choice({
  type = "radio",
  name,
  value,
  defaultChecked,
  children,
}: {
  type?: "radio" | "checkbox";
  name: string;
  value: string | number;
  defaultChecked?: boolean;
  children: ReactNode;
}) {
  return (
    <label className="inline-flex min-h-9 cursor-pointer items-center rounded-sm border px-3 text-sm hover:bg-accent has-checked:border-foreground has-checked:bg-foreground has-checked:text-background has-focus-visible:ring-2 has-focus-visible:ring-ring">
      <input
        type={type}
        name={name}
        value={value}
        defaultChecked={defaultChecked}
        className="sr-only"
      />
      {children}
    </label>
  );
}

export const labelClass = "text-sm font-medium text-muted-foreground";
export const selectClass =
  "h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50 [&_option]:bg-popover";
