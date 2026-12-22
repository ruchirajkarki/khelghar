import { cn } from "cn";
import Link from "next/link";
import { Button } from "./ui/button";

/** A page's address with some search settings changed; empty ones are left out. */
export function withParams(path: string, params: Record<string, string | number | undefined>) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== "") p.set(k, String(v));
  const s = p.toString();
  return s ? `${path}?${s}` : path;
}

export function FilterLinks({
  label,
  options,
  current,
}: {
  label: string;
  options: { id: string; label: string; href: string; count?: number }[];
  current: string;
}) {
  return (
    <nav aria-label={label} className="flex flex-wrap gap-1">
      {options.map((o) => (
        <Link
          key={o.id}
          href={o.href}
          aria-current={o.id === current ? "true" : undefined}
          className={cn(
            "inline-flex min-h-9 items-center gap-1.5 rounded-sm px-3 text-sm text-muted-foreground hover:bg-accent hover:text-foreground",
            o.id === current && "bg-accent font-medium text-foreground",
          )}
        >
          {o.label}
          {o.count !== undefined && <span className="tabular-nums opacity-70">{o.count}</span>}
        </Link>
      ))}
    </nav>
  );
}

export function Pager({
  page,
  pages,
  href,
  oldestFirst = false,
}: {
  page: number;
  pages: number;
  href: (page: number) => string;
  /** The list starts with the oldest, so the next page is newer. */
  oldestFirst?: boolean;
}) {
  if (pages <= 1) return null;
  return (
    <nav className="mt-6 flex items-center gap-4 text-sm" aria-label="Pages">
      {page > 1 && (
        <Button asChild variant="outline" size="sm">
          <Link href={href(page - 1)}>{oldestFirst ? "Older" : "Newer"}</Link>
        </Button>
      )}
      <span className="text-muted-foreground">
        Page {page} of {pages}
      </span>
      {page < pages && (
        <Button asChild variant="outline" size="sm">
          <Link href={href(page + 1)}>{oldestFirst ? "Newer" : "Older"}</Link>
        </Button>
      )}
    </nav>
  );
}
