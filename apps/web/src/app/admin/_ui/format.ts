/** Small formatting helpers shared by the admin pages (server and client). */

const dateFmt = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "Asia/Kathmandu",
});
const timeFmt = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Asia/Kathmandu",
});

export const fmtDate = (d: Date | string | null | undefined) =>
  d ? dateFmt.format(new Date(d)) : "—";
export const fmtTime = (d: Date | string | null | undefined) =>
  d ? timeFmt.format(new Date(d)) : "—";

/** "4 min ago", "3 h ago", "2 days ago". */
export function ago(d: Date | string | null | undefined, now = Date.now()): string {
  if (!d) return "—";
  const s = Math.max(0, Math.round((now - new Date(d).getTime()) / 1000));
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86_400) return `${Math.floor(s / 3600)} h ago`;
  const days = Math.floor(s / 86_400);
  return days === 1 ? "yesterday" : `${days} days ago`;
}

export const ROLE_LABEL: Record<string, string> = {
  admin: "Admin",
  moderator: "Moderator",
  user: "Player",
};

/** Room names are slugs ("langur-burja"); show them as words. */
export const gameLabel = (slug: string) =>
  slug.replace(/-/g, " ").replace(/^./, (c) => c.toUpperCase());
