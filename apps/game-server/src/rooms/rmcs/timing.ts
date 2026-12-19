/** Raja Mantri Chor Sipahi timings. RMCS_SPEED=10 makes everything 10x faster (tests). */
const SPEED = Math.max(0.01, Number(process.env.RMCS_SPEED ?? 1) || 1);
const ms = (n: number) => Math.round(n / SPEED);

export const TIMING = {
  /** Least time everyone gets to look at their chit before the Raja can call. */
  peek: ms(2_000),
  /** A human Raja who doesn't call is called for after this. */
  rajaTimeout: ms(20_000),
  /** A bot Raja calls after a short pause in this range. */
  botRaja: [ms(2_500), ms(4_000)] as const,
  /** A human Mantri who doesn't pick gets a random pick after this. */
  mantriTimeout: ms(45_000),
  /** A bot Mantri thinks for this long before picking. */
  botMantri: [ms(5_000), ms(9_000)] as const,
  /** Bots chat this soon after the guess starts. */
  botChat: [ms(800), ms(4_000)] as const,
  /** The round's result stays up this long before the next deal. */
  result: ms(7_000),
  /** How long a dropped player's seat is held. */
  reconnectSeconds: Math.max(1, Math.round(60 / SPEED)),
  /** Chat: least gap between two lines from one player. */
  chatGap: 600,
};

