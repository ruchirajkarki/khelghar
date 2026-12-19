/**
 * What one seat is allowed to see. The server sends each player only their
 * own view, so nobody can find the Chor by reading the game data.
 */
import {
  seatOf,
  suspects,
  type GameState,
  type Phase,
  type Role,
  type RoundResult,
} from "./rules";

export interface PlayerView {
  totalRounds: number;
  round: number;
  phase: Phase;
  /** Seat this view is for, or null for a spectator. */
  mySeat: number | null;
  /** My own chit this round. */
  myRole: Role | null;
  /** The Raja shows their chit straight away. */
  rajaSeat: number;
  /** Known once the Raja calls (and always known to the Mantri). */
  mantriSeat: number | null;
  /** The two seats the Mantri picks from, once the Mantri is known. */
  suspects: number[] | null;
  /** Every seat's chit, only once the round is over. */
  revealed: Role[] | null;
  scores: number[];
  history: RoundResult[];
}

export function viewFor(state: GameState, seat: number | null): PlayerView {
  const roundOver = state.phase === "result" || state.phase === "finished";
  const mantri = seatOf(state, "mantri");
  const mantriKnown = state.phase !== "reveal" || seat === mantri;
  return {
    totalRounds: state.totalRounds,
    round: state.round,
    phase: state.phase,
    mySeat: seat,
    myRole: seat === null ? null : state.chits[seat],
    rajaSeat: seatOf(state, "raja"),
    mantriSeat: mantriKnown ? mantri : null,
    suspects: mantriKnown ? suspects(state) : null,
    revealed: roundOver ? [...state.chits] : null,
    scores: [...state.scores],
    history: state.history.map((r) => ({
      ...r,
      chits: [...r.chits],
      points: [...r.points],
    })),
  };
}
