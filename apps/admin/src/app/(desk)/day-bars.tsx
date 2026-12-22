const short = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });

/** Daily counts as plain columns; each one labelled for screen readers. */
export function DayBars({
  title,
  days,
  tone = "accent",
}: {
  title: string;
  days: { day: string; n: number }[];
  tone?: "accent" | "danger";
}) {
  const max = Math.max(1, ...days.map((d) => d.n));
  const total = days.reduce((s, d) => s + d.n, 0);
  return (
    <section aria-label={`${title}, last ${days.length} days`}>
      <div className="flex items-baseline justify-between">
        <h2 className="font-semibold">{title}</h2>
        <p className="text-sm text-muted-foreground">
          <span className="text-foreground tabular-nums">{total}</span> in {days.length} days
        </p>
      </div>
      <ol className="mt-8 flex h-28 items-end gap-1 border-b">
        {days.map(({ day, n }) => (
          <li key={day} className="group relative flex h-full flex-1 items-end">
            <span className="sr-only">
              {short(day)}: {n}
            </span>
            <span
              aria-hidden
              className={`w-full rounded-t-[2px] ${tone === "danger" ? "bg-destructive/80" : "bg-primary"}`}
              style={{ height: `${(n / max) * 100}%`, minHeight: n ? 3 : 0 }}
            />
            <span
              aria-hidden
              className="pointer-events-none absolute -top-7 left-1/2 hidden -translate-x-1/2 rounded-sm bg-foreground px-1.5 py-0.5 text-xs whitespace-nowrap text-background group-hover:block"
            >
              {short(day)}: {n}
            </span>
          </li>
        ))}
      </ol>
      <div className="mt-1 flex justify-between text-xs text-muted-foreground">
        <span>{days[0] && short(days[0].day)}</span>
        <span>today</span>
      </div>
    </section>
  );
}
