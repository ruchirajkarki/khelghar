/**
 * Tonight's cave: the same for everyone, new every night by the Kathmandu
 * date. A cave is only handed out once the pilot has flown it start to finish
 * without being caught, so there is always a quiet way.
 */
import { type Cave, type CavePlan, makeCave } from "./cave";
import { fly } from "./pilot";
import { type Random, seeded } from "./random";

/** Night 1 is 22 December 2026. */
const FIRST = Date.UTC(2026, 11, 22);
const DAY = 86_400_000;

/** The date in Nepal (UTC+5:45), as YYYY-MM-DD. */
export function nepalDate(now: number): string {
  return new Date(now + 5.75 * 3_600_000).toISOString().slice(0, 10);
}

export function nightNumber(date: string): number {
  return Math.round((Date.parse(`${date}T00:00:00Z`) - FIRST) / DAY) + 1;
}

const COLS = 4;
const ROWS = 4;
const CELL_W = 6;
const CELL_H = 6;

interface Room {
  c: number;
  r: number;
  w: number;
  h: number;
  links: number[];
  /** Steps from the way in. */
  depth: number;
}

function draw(random: Random): string[] | null {
  const pick = (n: number) => Math.floor(random() * n);
  const width = COLS * CELL_W + 2;
  const height = ROWS * CELL_H + 2;
  const map = Array.from({ length: height }, () => Array<string>(width).fill("#"));
  const rooms: Room[] = [];
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      rooms.push({
        c: c * CELL_W + 3 + pick(3),
        r: r * CELL_H + 3 + pick(2),
        w: 1 + pick(2) + random() * 0.6,
        h: 1 + random() * 0.9,
        links: [],
        depth: -1,
      });
    }
  }
  // A maze of rooms, with a couple of ways round.
  const first = pick(COLS);
  const seen = new Set([first]);
  const stack = [first];
  const beside = (i: number) => {
    const c = i % COLS;
    const r = (i - c) / COLS;
    return [
      c > 0 ? i - 1 : -1,
      c < COLS - 1 ? i + 1 : -1,
      r > 0 ? i - COLS : -1,
      r < ROWS - 1 ? i + COLS : -1,
    ].filter((n) => n >= 0);
  };
  const link = (a: number, b: number) => {
    rooms[a].links.push(b);
    rooms[b].links.push(a);
  };
  while (stack.length) {
    const at = stack[random() < 0.7 ? stack.length - 1 : pick(stack.length)];
    const free = beside(at).filter((n) => !seen.has(n));
    if (!free.length || (seen.size > 11 && random() < 0.4)) {
      stack.splice(stack.indexOf(at), 1);
      continue;
    }
    const to = free[pick(free.length)];
    link(at, to);
    seen.add(to);
    stack.push(to);
  }
  for (let k = 0; k < 3; k++) {
    const at = [...seen][pick(seen.size)];
    const to = beside(at).filter((n) => seen.has(n) && !rooms[at].links.includes(n));
    if (to.length) link(at, to[pick(to.length)]);
  }

  const inside = (c: number, r: number) => r > 1 && c > 1 && r < height - 2 && c < width - 2;
  const dig = (c: number, r: number) => {
    if (inside(c, r)) map[r][c] = ".";
  };
  for (const i of seen) {
    const o = rooms[i];
    for (let r = Math.floor(o.r - o.h); r <= Math.ceil(o.r + o.h); r++) {
      for (let c = Math.floor(o.c - o.w); c <= Math.ceil(o.c + o.w); c++) {
        if (((c - o.c) / (o.w + 0.4)) ** 2 + ((r - o.r) / (o.h + 0.4)) ** 2 <= 1.15) dig(c, r);
      }
    }
    for (const j of o.links) {
      if (j < i) continue;
      const to = rooms[j];
      let c = o.c;
      let r = o.r;
      const wide = random() < 0.6;
      while (c !== to.c || r !== to.r) {
        if (c !== to.c && (r === to.r || random() < 0.55)) c += Math.sign(to.c - c);
        else r += Math.sign(to.r - r);
        dig(c, r);
        dig(c + 1, r);
        if (wide) dig(c, r + 1);
      }
    }
  }

  const queue = [first];
  rooms[first].depth = 0;
  for (const i of queue) {
    for (const j of rooms[i].links) {
      if (rooms[j].depth >= 0) continue;
      rooms[j].depth = rooms[i].depth + 1;
      queue.push(j);
    }
  }
  const air = (c: number, r: number) => map[r]?.[c] === ".";
  const taken = new Set([first]);
  const put = (i: number, ch: string, fits: (c: number, r: number) => boolean) => {
    const o = rooms[i];
    const spots: [number, number][] = [];
    for (let r = Math.floor(o.r - o.h); r <= Math.ceil(o.r + o.h); r++) {
      for (let c = Math.floor(o.c - o.w); c <= Math.ceil(o.c + o.w); c++) {
        if (air(c, r) && fits(c, r)) spots.push([c, r]);
      }
    }
    if (!spots.length) return false;
    const [c, r] = spots[pick(spots.length)];
    map[r][c] = ch;
    return true;
  };
  const roof = (c: number, r: number) => map[r - 1][c] === "#" && air(c, r + 1);
  const wall = (c: number, r: number) =>
    (map[r][c - 1] === "#" && air(c + 1, r) && air(c + 2, r)) ||
    (map[r][c + 1] === "#" && air(c - 1, r) && air(c - 2, r));
  if (!put(first, "M", roof)) return null;

  // Pups sit in the deepest rooms, dead ends first.
  const deep = [...seen]
    .filter((i) => i !== first)
    .sort(
      (a, b) =>
        rooms[b].depth -
        rooms[a].depth +
        2.5 * (+(rooms[a].links.length > 1) - +(rooms[b].links.length > 1)),
    );
  let pups = 0;
  for (const i of deep) {
    if (pups === 3) break;
    if (rooms[i].links.some((j) => taken.has(j) && j !== first) || !put(i, "P", roof)) continue;
    taken.add(i);
    pups++;
  }
  if (pups < 3) return null;
  const rest = [...seen].filter((i) => !taken.has(i));
  for (let i = rest.length - 1; i > 0; i--) {
    const j = pick(i + 1);
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  const kinds = random() < 0.5 ? ["pool", "L", "S", "S"] : ["L", "pool", "S", "L"];
  let hunters = 0;
  for (const kind of kinds) {
    const at = rest.findIndex((i) => rooms[i].depth > 1);
    if (at < 0) break;
    const [i] = rest.splice(at, 1);
    const o = rooms[i];
    if (kind === "pool") {
      // Flood the bottom of the room, if it's a real basin.
      let r = o.r;
      while (air(o.c, r)) r++;
      let a = o.c;
      let b = o.c;
      while (air(a - 1, r - 1) && map[r][a - 1] === "#") a--;
      while (air(b + 1, r - 1) && map[r][b + 1] === "#") b++;
      // Keep a bank at each end.
      if (map[r][a - 1] !== "#") a++;
      if (map[r][b + 1] !== "#") b--;
      if (r >= height - 3 || b - a < 3) continue;
      const bed = Array.from({ length: b - a + 1 }, (_, k) => a + k);
      if (bed.some((c) => map[r][c] !== "#" || map[r + 1][c] !== "#")) continue;
      for (const c of bed) map[r][c] = "~";
      map[r][a + ((b - a) >> 1)] = "E";
      hunters++;
      put(i, random() < 0.5 ? "r" : "d", (c, y) => roof(c, y) && y < r - 1);
    } else if (put(i, kind, kind === "S" ? wall : () => true)) hunters++;
  }
  if (hunters < 2) return null;
  let moths = 0;
  for (const i of [...rest, ...deep]) {
    if (moths < 4 && put(i, "o", () => true)) moths++;
  }
  const extras = ["H", "c", "r", "c", "d"];
  for (const i of rest) {
    const ch = extras.shift();
    if (ch) put(i, ch, ch === "c" ? (c, r) => wall(c, r) || roof(c, r) : roof);
  }
  // Moss along a passage or two.
  for (let k = 0; k < 2; k++) {
    const i = [...seen][pick(seen.size)];
    const j = rooms[i].links[0];
    if (j === undefined || i === first) continue;
    const c = Math.round((rooms[i].c + rooms[j].c) / 2);
    const r = Math.round((rooms[i].r + rooms[j].r) / 2);
    for (let y = r - 1; y <= r + 1; y++) {
      for (let x = c - 1; x <= c + 1; x++) if (air(x, y)) map[y][x] = "m";
    }
  }
  return map.map((row) => row.join(""));
}

const ROCKS: CavePlan["rock"][] = ["chalk", "slate", "rust", "deep"];

/** The cave for a date. Tries seeds in order until the pilot gets everyone home unheard. */
export function nightCave(date: string): Cave {
  for (let n = 0; n < 400; n++) {
    const random = seeded(`echolight:${date}:${n}`);
    const map = draw(random);
    if (!map) continue;
    const cave = makeCave({
      id: `night-${date}`,
      name: `Night ${nightNumber(date)}`,
      par: 6,
      rock: ROCKS[Math.floor(random() * ROCKS.length)],
      map,
    });
    const flight = fly(cave, { limit: 120 });
    if (flight.status === "home" && !flight.heard && flight.result().marks.fed) return cave;
  }
  throw new Error(`No cave for ${date}`);
}
