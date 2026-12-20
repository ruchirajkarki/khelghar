/**
 * Messages between the game server (or the in-browser table) and the Holi
 * screens. Shared so both sides agree on the shapes.
 *
 * Seats 0-3 are team 0 (west), seats 4-7 team 1 (east). With teams of
 * three, seats 3 and 7 stay empty. A runner's id in the match is its seat.
 *
 * There is no hidden information in this game, so every player gets the
 * same snapshot. Snapshots go out every tick; the paint grid goes out whole
 * only when someone arrives, and as splats after that.
 */
import type { LobbyJoinOptions } from "@khelghar/lobby";
import type { Input, MatchState, Projectile, Team } from "./rules";

export const ROOM_NAME = "holi";
export const SEATS = 8;
export const SEATS_PER_TEAM = 4;
export const TEAM_SIZES = [2, 3, 4] as const;
export type TeamSize = (typeof TEAM_SIZES)[number];
export const DEFAULT_TEAM_SIZE: TeamSize = 3;

/** Room codes: same shape as the other games (4 letters, no I or O). */
export const CODE_LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ";
export const CODE_LENGTH = 4;

export function normalizeCode(input: string): string {
  return input
    .toUpperCase()
    .replace(/[^A-Z]/g, "")
    .slice(0, CODE_LENGTH);
}

export const NAME_MAX = 16;
export const CHAT_MAX = 120;

export function cleanName(input: unknown): string {
  const name = typeof input === "string" ? input.replace(/\s+/g, " ").trim() : "";
  return name.slice(0, NAME_MAX);
}

export const teamOfSeat = (seat: number): Team => (seat < SEATS_PER_TEAM ? 0 : 1);

/** Options the browser sends when it creates or joins a room. */
export interface JoinOptions extends LobbyJoinOptions {
  name: string;
  /** The team this person would like, if there's room. */
  team?: Team;
  /** When creating: how many on each side. */
  teamSize?: TeamSize;
}

export interface SeatView {
  name: string;
  kind: "human" | "bot";
  team: Team;
  connected: boolean;
  isHost: boolean;
  isYou: boolean;
}

export interface ChatLine {
  id: number;
  /** Seat that spoke, or null for a note from the table. */
  seat: number | null;
  name: string;
  text: string;
}

export interface PlayerResult {
  seat: number;
  name: string;
  team: Team;
  kind: "human" | "bot";
  thrown: number;
  dizzied: number;
  timesDizzy: number;
}

export interface MatchResult {
  /** Share of the square per team, 0..1. */
  coverage: [number, number];
  winner: Team | "draw";
  players: PlayerResult[];
}

/** The table (lobby, results) as one player sees it. Sent as "table" on every change. */
export interface TableView {
  code: string;
  stage: "lobby" | "playing" | "over";
  /** Quick play with strangers (anyone may start the next match). */
  quick: boolean;
  teamSize: TeamSize;
  /** Always SEATS entries; null is an empty seat. */
  seats: (SeatView | null)[];
  mySeat: number | null;
  result: MatchResult | null;
}

/** One runner in a snapshot. Short keys: this goes out 20 times a second. */
export interface RunnerSnap {
  id: number;
  team: Team;
  x: number;
  y: number;
  ax: number;
  ay: number;
  mx: number;
  my: number;
  /** Water in the tank, 0..100. */
  w: number;
  /** Soak, 0..100. */
  s: number;
  /** Seconds of dizziness left. */
  d: number;
  /** Briefly can't be soaked. */
  im: boolean;
  /** Last input seq the server used for this runner. */
  q: number;
}

export type ProjectileSnap =
  | { k: "d"; id: number; team: Team; x: number; y: number; vx: number; vy: number }
  | {
      k: "b";
      id: number;
      team: Team;
      sx: number;
      sy: number;
      tx: number;
      ty: number;
      t: number;
      f: number;
    };

/** Sound and effect cues: [kind, runner id or -1, x, y]. */
export type Cue = ["squirt" | "throw" | "soaked" | "dizzy" | "pop", number, number, number];

export interface Snapshot {
  tick: number;
  phase: MatchState["phase"];
  clock: number;
  counts: [number, number];
  runners: RunnerSnap[];
  projectiles: ProjectileSnap[];
  /** This tick's splats, in order, flat: x, y, r, team, x, y, r, team... */
  splats: number[];
  cues: Cue[];
}

/** The whole paint grid, encoded (see encodeGrid), as of `tick`. */
export interface GridSync {
  tick: number;
  grid: string;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

function projectileSnap(p: Projectile): ProjectileSnap {
  return p.kind === "drop"
    ? { k: "d", id: p.id, team: p.team, x: r2(p.x), y: r2(p.y), vx: r2(p.vx), vy: r2(p.vy) }
    : {
        k: "b",
        id: p.id,
        team: p.team,
        sx: r2(p.sx),
        sy: r2(p.sy),
        tx: p.tx,
        ty: p.ty,
        t: p.t,
        f: p.flight,
      };
}

/** What everyone sees after a tick. */
export function toSnapshot(state: MatchState): Snapshot {
  const splats: number[] = [];
  const cues: Cue[] = [];
  const pos = new Map(state.runners.map((r) => [r.id, r]));
  for (const e of state.events) {
    if (e.type === "splat") splats.push(e.x, e.y, e.r, e.team);
    else if (e.type === "pop") cues.push(["pop", -1, e.x, e.y]);
    else {
      const r = pos.get(e.id);
      cues.push([e.type, e.id, r ? r2(r.x) : 0, r ? r2(r.y) : 0]);
    }
  }
  return {
    tick: state.tick,
    phase: state.phase,
    clock: state.clock,
    counts: [state.counts[0], state.counts[1]],
    runners: state.runners.map((r) => ({
      id: r.id,
      team: r.team,
      x: r2(r.x),
      y: r2(r.y),
      ax: r2(r.ax),
      ay: r2(r.ay),
      mx: r2(r.mx),
      my: r2(r.my),
      w: Math.round(r.water),
      s: Math.round(r.soak),
      d: r2(r.dizzy),
      im: r.immune > 0,
      q: r.lastSeq,
    })),
    projectiles: state.projectiles.map(projectileSnap),
    splats,
    cues,
  };
}

/** Browser to server. */
export type ClientMessages = {
  /** Lobby: move to the other team, if there's room. */
  setTeam: { team: Team };
  /** Lobby, host only: players per team. */
  setSize: { size: TeamSize };
  start: Record<string, never>;
  /** One tick of controls. Send one every TICK_MS while playing. */
  input: Input;
  chat: { text: string };
  /** After a match: back to the lobby for another. */
  playAgain: Record<string, never>;
};

/** Server to browser. */
export type ServerMessages = {
  table: TableView;
  snap: Snapshot;
  grid: GridSync;
  chat: ChatLine;
  chatHistory: ChatLine[];
  oops: { text: string };
};
