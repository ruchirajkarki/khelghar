/**
 * The raft guide and the bot paddlers.
 *
 * The guide reads the river ahead, picks a line and calls what each side
 * should do ("Forward!", "Left back!"...). Bots follow the call; human
 * paddlers see it too, which is how a solo player learns to steer.
 */
import { banksAt, type Course } from "./course";
import { PHYS, SEATS, sideOf, swimmersInReach, type SeatAction, type World } from "./physics";

export type SideCall = "forward" | "back" | "rest";

/** What the guide shouts. */
export type GuideCall =
  | "forward"
  | "hard"
  | "turn-left"
  | "turn-right"
  | "left-back"
  | "right-back"
  | "swimmer"
  | "easy";

export const GUIDE_WORDS: Record<GuideCall, string> = {
  forward: "Forward!",
  hard: "Paddle hard!",
  "turn-left": "Turn left!",
  "turn-right": "Turn right!",
  "left-back": "Left back!",
  "right-back": "Right back!",
  swimmer: "Swimmer! Pull them in!",
  easy: "Easy, wait for them!",
};

export interface Plan {
  left: SideCall;
  right: SideCall;
  call: GuideCall;
  /** Where the guide is aiming, a point ahead in the river. */
  aimX: number;
  aimY: number;
}

export interface GuideMemory {
  aimX: number | null;
}

export const newGuideMemory = (): GuideMemory => ({ aimX: null });

/** Distance from point P to segment AB. */
function segDist(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/** How bad a straight line from the raft to (x, y) is. */
function lineCost(course: Course, ax: number, ay: number, bx: number, by: number) {
  let cost = 0;
  const R = PHYS.raftRadius;
  for (const r of course.rocks) {
    if (r.y < ay - 3 || r.y > by + 6) continue;
    const d = segDist(r.x, r.y, ax, ay, bx, by + 4) - r.r - R;
    if (d < 1.4) cost += 60 + (1.4 - d) * 40;
  }
  for (const w of course.whirlpools) {
    if (w.y < ay - w.r || w.y > by + w.r + 6) continue;
    const d = segDist(w.x, w.y, ax, ay, bx, by + 4) - w.r - R;
    if (d < 1) cost += 45 + (1 - d) * 25;
  }
  for (const h of course.holes) {
    if (h.y < ay || h.y > by + 3) continue;
    // Where the line crosses the hole.
    const t = (h.y - ay) / Math.max(0.1, by - ay);
    const x = ax + (bx - ax) * Math.min(1, t);
    if (x > h.x0 - R && x < h.x1 + R) cost += 12 * h.power;
  }
  const [l, rr] = banksAt(course, by);
  const edge = Math.min(bx - l, rr - bx);
  if (edge < 3) cost += (3 - edge) * 15;
  return cost;
}

/** The guide's call for this moment. */
export function planLine(w: World, mem: GuideMemory): Plan {
  const { raft, course } = w;
  const speed = Math.hypot(raft.vx, raft.vy);
  const look = 13 + speed * 1.3;
  const ay = raft.y + look;
  const [l, r] = banksAt(course, ay);

  let bestX = (l + r) / 2;
  let best = Infinity;
  for (let x = l + 2.4; x <= r - 2.4; x += 0.8) {
    let c = lineCost(course, raft.x, raft.y, x, ay);
    // Prefer staying near the last aim, then the middle.
    if (mem.aimX !== null) c += Math.abs(x - mem.aimX) * 0.6;
    c += Math.abs(x - (l + r) / 2) * 0.15;
    if (c < best) {
      best = c;
      bestX = x;
    }
  }
  mem.aimX = bestX;

  const want = Math.atan2(bestX - raft.x, look);
  const err = want - raft.heading - raft.spin * 0.45;
  const holeAhead = course.holes.some(
    (h) => h.y > raft.y && h.y - raft.y < 7 && raft.x > h.x0 - 2 && raft.x < h.x1 + 2,
  );
  const swimmers = w.paddlers.some((p) => !p.inRaft);

  let left: SideCall = "forward";
  let right: SideCall = "forward";
  let call: GuideCall = holeAhead ? "hard" : "forward";
  if (err > 0.5) {
    left = "forward";
    right = "back";
    call = "turn-right";
  } else if (err > 0.16) {
    right = "rest";
    call = "right-back";
    if (err > 0.3) right = "back";
  } else if (err < -0.5) {
    right = "forward";
    left = "back";
    call = "turn-left";
  } else if (err < -0.16) {
    left = "rest";
    call = "left-back";
    if (err < -0.3) left = "back";
  }
  // "Right back" means the right side back-paddles; with "rest" the words
  // overstate it, so say the plain turn instead.
  if (call === "right-back" && right === "rest") call = "turn-right";
  if (call === "left-back" && left === "rest") call = "turn-left";

  if (swimmers) {
    if (swimmersInReach(w).length > 0) call = "swimmer";
    else if (behindSwimmer(w)) {
      // Swimmer is behind: stop paddling forward so they can catch up.
      left = left === "forward" ? "rest" : left;
      right = right === "forward" ? "rest" : right;
      call = "easy";
    }
  }
  return { left, right, call, aimX: bestX, aimY: ay };
}

function behindSwimmer(w: World) {
  return w.paddlers.some((p) => !p.inRaft && p.y < w.raft.y - 1 && Math.hypot(p.x - w.raft.x, p.y - w.raft.y) < 14);
}

/** What one side should do, as a stroke direction, or null to rest. */
export const sideDir = (c: SideCall) => (c === "forward" ? 1 : c === "back" ? -1 : null);

/** Per-bot timing, kept by the table. */
export interface BotClock {
  next: number[];
  /** When each bot first saw a swimmer in reach. */
  sawSwimmer: number[];
}

export const newBotClock = (): BotClock => ({
  next: Array(SEATS).fill(0),
  sawSwimmer: Array(SEATS).fill(-1),
});

/** Bots stroke on a steady beat; this pulls their beat toward a human stroke. */
export function followHuman(clock: BotClock, t: number, rng: () => number) {
  for (let i = 0; i < SEATS; i++) clock.next[i] = Math.min(clock.next[i], t + 0.06 + rng() * 0.12);
}

const CADENCE = 0.62;

/** Actions for every seat played by a bot this step. */
export function botActions(
  w: World,
  plan: Plan,
  isBot: (seat: number) => boolean,
  clock: BotClock,
  rng: () => number,
): SeatAction[] {
  const out: SeatAction[] = [];
  const inReach = swimmersInReach(w);
  // One bot in the raft goes to pull a swimmer: the one nearest them.
  let puller = -1;
  if (inReach.length > 0) {
    const target = w.paddlers[inReach[0]];
    let bestD = Infinity;
    for (let s = 0; s < SEATS; s++) {
      if (!isBot(s) || !w.paddlers[s].inRaft) continue;
      const d = Math.abs(sideOf(s) - Math.sign(target.x - w.raft.x));
      if (d < bestD) {
        bestD = d;
        puller = s;
      }
    }
  }
  for (let s = 0; s < SEATS; s++) {
    if (!isBot(s)) continue;
    const p = w.paddlers[s];
    if (p.cooldown > 0) continue;
    if (!p.inRaft) {
      // Swim back to the raft.
      if (w.t >= clock.next[s]) {
        out.push({ seat: s, action: { type: "stroke", dir: 1 } });
        clock.next[s] = w.t + 0.5 + rng() * 0.15;
      }
      continue;
    }
    if (s === puller) {
      if (clock.sawSwimmer[s] < 0) clock.sawSwimmer[s] = w.t;
      if (w.t - clock.sawSwimmer[s] >= 0.35) out.push({ seat: s, action: { type: "pull" } });
      continue;
    }
    clock.sawSwimmer[s] = -1;
    const dir = sideDir(sideOf(s) < 0 ? plan.left : plan.right);
    if (dir === null || w.t < clock.next[s]) continue;
    out.push({ seat: s, action: { type: "stroke", dir } });
    clock.next[s] = w.t + CADENCE + rng() * 0.06;
  }
  return out;
}
