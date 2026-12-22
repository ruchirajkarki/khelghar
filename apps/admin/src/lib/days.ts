/** Counting per day, in Kathmandu days. */
const DAY_MS = 86_400_000;
const keyFmt = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kathmandu" });

export const daysAgo = (n: number) => new Date(Date.now() - n * DAY_MS);

/** The last n days, oldest first and today last, with 0 where nothing happened. */
export function fillDays(rows: { day: string; n: number }[], n: number) {
  const by = new Map(rows.map((r) => [r.day, r.n]));
  return Array.from({ length: n }, (_, i) => {
    const day = keyFmt.format(daysAgo(n - 1 - i));
    return { day, n: by.get(day) ?? 0 };
  });
}
