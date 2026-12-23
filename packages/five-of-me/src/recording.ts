import { GRAB_KEY } from "./constants";

/**
 * One life: which keys were down on every step, and where that took you.
 * A copy presses the same keys again; the path is only used to shuffle back
 * into place if it was nudged (and to notice when its plan has gone wrong).
 */
export interface Recording {
  keys: number[];
  /** x, y after every step. */
  path: number[];
}

/** The keys a copy holds on step `t`. After its run is over it stands still, hands as they were. */
export function keysAt(rec: Recording, t: number): number {
  if (t < rec.keys.length) return rec.keys[t];
  return (rec.keys.at(-1) ?? 0) & GRAB_KEY;
}

/** "2x40 6x12": keys and how many steps they were held. */
export function packKeys(keys: readonly number[]): string {
  const runs: string[] = [];
  for (let i = 0; i < keys.length; ) {
    let n = 1;
    while (keys[i + n] === keys[i]) n++;
    runs.push(`${keys[i]}x${n}`);
    i += n;
  }
  return runs.join(" ");
}

export function unpackKeys(text: string): number[] {
  const keys: number[] = [];
  for (const run of text.split(" ").filter(Boolean)) {
    const [k, n] = run.split("x").map(Number);
    for (let i = 0; i < n; i++) keys.push(k);
  }
  return keys;
}

/** A path as runs of the same step: "72,0x30 0,139x1". */
export function packPath(path: readonly number[]): string {
  const runs: string[] = [];
  let px = 0;
  let py = 0;
  let last = "";
  let n = 0;
  const flush = () => {
    if (n) runs.push(n === 1 ? last : `${last}x${n}`);
  };
  for (let i = 0; i < path.length; i += 2) {
    const step = `${path[i] - px},${path[i + 1] - py}`;
    px = path[i];
    py = path[i + 1];
    if (step === last) n++;
    else {
      flush();
      last = step;
      n = 1;
    }
  }
  flush();
  return runs.join(" ");
}

export function unpackPath(text: string): number[] {
  const path: number[] = [];
  let x = 0;
  let y = 0;
  for (const run of text.split(" ").filter(Boolean)) {
    const [step, n = "1"] = run.split("x");
    const [dx, dy] = step.split(",").map(Number);
    for (let i = 0; i < Number(n); i++) {
      x += dx;
      y += dy;
      path.push(x, y);
    }
  }
  return path;
}
