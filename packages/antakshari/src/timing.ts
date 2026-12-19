/** How long each step of a turn lasts (besides think time, which the host sets). */
export const TURN_TIMING = {
  /** Longest a singer may sing before the vote opens anyway. */
  singMs: 60_000,
  /** Time to vote; anyone who hasn't voted counts as a thumbs up. */
  voteMs: 15_000,
  /** The result stays up this long before the next turn. */
  resultMs: 3_500,
};
