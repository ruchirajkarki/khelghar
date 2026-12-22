/** What a server action tells the form. `goto` moves on to another page. */
export interface ActionResult {
  ok: boolean;
  message: string;
  goto?: string;
}
export type Action = (form: FormData) => Promise<ActionResult>;

/** Ban lengths in days (0 = until lifted). The form offers these; the action takes only these. */
export const BAN_LENGTHS = [
  { days: 1, label: "1 day" },
  { days: 3, label: "3 days" },
  { days: 7, label: "1 week" },
  { days: 30, label: "30 days" },
  { days: 365, label: "1 year" },
  { days: 0, label: "Until lifted" },
];
