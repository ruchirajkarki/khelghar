/** Small formatting helpers shared by the pages (server and client). */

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

type When = Date | string | null | undefined;

export const fmtDate = (d: When) => (d ? dateFmt.format(new Date(d)) : "—");
export const fmtTime = (d: When) => (d ? timeFmt.format(new Date(d)) : "—");

/** "4 min ago", "3 h ago", "2 days ago". */
export function ago(d: When, now = Date.now()): string {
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

const TABLE_MODE: Record<string, string> = {
  solo: "Solo",
  private: "Private table",
  quick: "Quick play",
};
export const tableMode = (mode: string) => TABLE_MODE[mode] ?? mode;

export const REPORT_STATUS = { open: "Open", resolved: "Handled", dismissed: "Dismissed" } as const;

/** Every action the staff log records (see audit() in lib/staff.ts). */
export const ACTION_LABEL: Record<string, string> = {
  "user.ban": "Banned",
  "user.unban": "Lifted a ban",
  "user.set-role": "Changed a role",
  "session.revoke-all": "Signed out everywhere",
  "report.resolve": "Handled a report",
  "report.dismiss": "Dismissed a report",
  "report.reopen": "Reopened a report",
  "room.close": "Closed a room",
  "game.mode": "Changed who can play",
  "game.block": "Hid a game",
  "game.unblock": "Showed a game again",
  "group.create": "Made a group",
  "group.delete": "Deleted a group",
  "group.add": "Added to a group",
  "group.remove": "Removed from a group",
};
export const actionLabel = (action: string) => ACTION_LABEL[action] ?? action;

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
