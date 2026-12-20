/** Server-wide settings. Each game keeps its own timings next to its room. */
export const PORT = Number(process.env.PORT ?? 2567);

/**
 * Shared with the site (KHELGHAR_INTERNAL_SECRET on both). Signs seat
 * tickets, and guards /admin/* here and /api/internal/* on the site. Empty
 * means accounts, saved reports and the admin endpoints are off.
 */
export const INTERNAL_SECRET = process.env.KHELGHAR_INTERNAL_SECRET ?? "";
export const INTERNAL_ENABLED = INTERNAL_SECRET.length >= 16;

/** Where this server reaches the site (inside Docker: http://web:3000). */
export const SITE_INTERNAL_URL = (process.env.SITE_INTERNAL_URL ?? "http://localhost:3000").replace(
  /\/$/,
  "",
);
