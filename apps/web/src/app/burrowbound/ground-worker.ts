/** Makes blocks of ground and turns them into surfaces, away from the main thread. */
import {
  type Block,
  type BlockSkin,
  bigPlanet,
  buildSkin,
  dailyDig,
  type Plan,
  type Window,
} from "@khelghar/burrowbound";
import { type Scatter, Untouched } from "./scatter";
import { buildShell, type Shell } from "./shell";

export type Ask =
  | { kind: "world"; chapter?: number; daily?: number; shell: number }
  | { kind: "block"; key: number }
  | { kind: "skin"; window: Window; rev: number; first: boolean };
export type Answer =
  | { kind: "block"; block: Block }
  | { kind: "skin"; key: number; skin: BlockSkin; rev: number; scatter: Scatter | null }
  | { kind: "shell"; shell: Shell };

const post = (a: Answer, move: Transferable[]) =>
  (self as unknown as { postMessage(m: Answer, t: Transferable[]): void }).postMessage(a, move);

let land: Untouched | null = null;
let recent: number[] = [];

self.onmessage = (e: MessageEvent<Ask>) => {
  const q = e.data;
  if (q.kind === "world") {
    const plan: Plan = q.daily ? dailyDig(q.daily).story.scene.plan : bigPlanet(q.chapter).plan;
    land = new Untouched(plan);
    recent = [];
    if (q.shell) {
      const shell = buildShell(plan, q.shell);
      post({ kind: "shell", shell }, [
        shell.position.buffer,
        shell.normal.buffer,
        shell.mix.buffer,
        shell.shade.buffer,
        shell.index.buffer,
      ]);
    }
    return;
  }
  if (!land) return;
  if (q.kind === "block") {
    const block = land.block(q.key);
    recent.push(q.key);
    if (recent.length > 1400) {
      recent = recent.slice(-700);
      land.forget(new Set(recent));
    }
    const move: Transferable[] = [block.d.buffer, block.m.buffer];
    if (block.w && block.t) move.push(block.w.buffer, block.t.buffer);
    post({ kind: "block", block }, move);
    return;
  }
  const skin = buildSkin(q.window);
  const scatter = q.first ? land.scatter(skin.key) : null;
  const move: Transferable[] = [];
  for (const s of [skin.ground, skin.water, skin.lava]) {
    if (s) move.push(s.position.buffer, s.normal.buffer, s.index.buffer);
  }
  if (skin.ground) move.push(skin.ground.mix.buffer, skin.ground.shade.buffer);
  if (scatter) for (const s of Object.values(scatter)) move.push(s.buffer);
  post({ kind: "skin", key: skin.key, skin, rev: q.rev, scatter }, move);
};
