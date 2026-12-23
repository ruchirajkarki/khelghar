/**
 * A pilot that plays the real game, one step at a time, with the player's own
 * controls. It knows the map, so it needs no light, and it proves two things
 * about a cave: that it can be finished, and that there is a quiet way past
 * everything that hunts in it.
 */
import { type Cave, clearLine, type Point, type Pool } from "./cave";
import { DT, Game, TUNING } from "./game";
import { follow, type Route, routesTo, wayLength } from "./route";
import { spread, travelled } from "./sound";

/** How much room the pilot leaves each hunter. */
const BERTH = { snag: 1.45, stalker: 1.9, eel: 1.5 };

const over = (p: Pool, x: number, y: number, gap: number) =>
  x > p.left && x < p.right && y < p.y + gap && y > p.bottom - 0.5;

function toll(game: Game) {
  const shut = game.hunters.map((h) => {
    if (h.kind !== "eel") return { ...h.home, r: BERTH[h.kind] };
    return null;
  });
  const pools = game.hunters.filter((h) => h.kind === "eel").map((h) => game.cave.pools[h.pool]);
  const stones = game.stones.filter((s) => s.state === "hanging");
  return (x: number, y: number) => {
    let t = 0;
    for (const s of shut) {
      if (!s) continue;
      const d = Math.hypot(x - s.x, y - s.y);
      if (d < s.r) return Infinity;
      if (d < s.r + 2) t += 1.5 * (s.r + 2 - d);
    }
    for (const p of pools) {
      if (over(p, x, y, 0.9)) return Infinity;
    }
    for (const p of game.cave.pools) if (over(p, x, y, 0.6)) return Infinity;
    for (const s of stones) if (Math.hypot(x - s.x, y - s.y) < 1.5) return Infinity;
    return t;
  };
}

/** Would anything hunting hear a chirp made here, or what answers it? */
function overheard(game: Game): boolean {
  const { cave, hunters } = game;
  const hears = (at: Point, reach: number) => {
    const s = spread(cave, at, reach);
    return hunters.some((h) => travelled(s, h.x, h.y) <= reach);
  };
  const { chirp, pup, crystal } = TUNING.reach;
  if (hears(game.bat, chirp + 0.6)) return true;
  const mine = spread(cave, game.bat, chirp);
  const answers = (p: Point) => travelled(mine, p.x, p.y) <= chirp;
  return (
    game.pups.some((p) => p.state === "lost" && answers(p) && hears(p, pup)) ||
    cave.crystals.some((c) => answers(c) && hears(c, crystal))
  );
}

/** Decides what to do next, from what the game looks like now. */
export class Pilot {
  private goal: Point | null = null;
  private route: Route | null = null;
  private planned = -1;
  private ticks = 0;

  constructor(
    readonly game: Game,
    private moths = true,
  ) {}

  private plan() {
    const { game } = this;
    const { cave } = game;
    const wants: Point[] = [
      ...game.pups.filter((p) => p.state === "lost").map((p) => p.home),
      ...(this.moths ? game.moths.filter((m) => !m.eaten) : []),
    ];
    if (!wants.length) wants.push(cave.exit);
    const space = TUNING.bat.radius + 0.12;
    const rule = toll(game);
    // One map from the bat gives the way length to everything at once.
    const ways = routesTo(cave, game.bat, space, rule);
    let least = Infinity;
    this.goal = null;
    for (const w of wants) {
      const c = wayLength(cave, ways, w);
      if (c < least) {
        least = c;
        this.goal = w;
      }
    }
    this.route = this.goal && routesTo(cave, this.goal, space, rule);
  }

  /** Which way to fly, and whether to chirp. Null if there is no safe way on. */
  next(): { x: number; y: number; chirp: boolean } | null {
    const { game } = this;
    const { cave, bat } = game;
    const done = game.found * 100 + game.moths.filter((m) => m.eaten).length;
    if (done !== this.planned || this.ticks % 90 === 0) {
      this.planned = done;
      this.plan();
    }
    this.ticks++;
    const { goal, route } = this;
    if (!goal || !route) return null;
    const near = Math.hypot(goal.x - bat.x, goal.y - bat.y) < 2 && clearLine(cave, bat, goal, 0.3);
    const to = near ? goal : follow(cave, route, bat, 4);
    if (!to) return null;
    const x = to.x - bat.x;
    const y = to.y - bat.y;
    const l = Math.hypot(x, y) || 1;
    // Keep the pups calm wherever nothing can hear it.
    const chirp = game.found > 0 && game.calm < 7.2 && this.ticks % 12 === 0 && !overheard(game);
    return { x: x / l, y: y / l, chirp };
  }
}

/** Fly a whole cave. Stops when home, caught, stuck, or out of time. */
export function fly(cave: Cave, options: { moths?: boolean; limit?: number } = {}): Game {
  const game = new Game(cave);
  const pilot = new Pilot(game, options.moths);
  const steps = (options.limit ?? 420) / DT;
  for (let n = 0; n < steps && game.status === "flying"; n++) {
    const go = pilot.next();
    if (!go) break;
    if (go.chirp) game.voice("chirp");
    game.step(go);
  }
  return game;
}
