import { describe, expect, it } from "vitest";
import {
  CommanderMotion,
  createMatch,
  FIXED_DT,
  type MatchState,
  PLAYER_FACTION_ID,
  type PlayerInput,
  predictCommander,
  stepMatch,
} from "./index";

function alone(): MatchState {
  const m = createMatch(5, { rivalCount: 2 });
  m.units = m.units.filter((u) => u.factionId === PLAYER_FACTION_ID && u.isCommander);
  m.landmarks = m.landmarks.filter((lm) => lm.solid);
  return m;
}

const RIGHT: PlayerInput = { moveX: 1, moveY: 0 };
const UP_HALF: PlayerInput = { moveX: 0, moveY: -0.5 };

describe("drawing the player's Commander", () => {
  it("predicts exactly where an undisturbed Commander will be", () => {
    const m = alone();
    const cmd = m.units[0];
    for (const input of [RIGHT, RIGHT, UP_HALF, { moveX: 0, moveY: 0 }]) {
      const guess = predictCommander(m, cmd, input);
      stepMatch(m, input);
      expect(cmd.x).toBeCloseTo(guess.x, 6);
      expect(cmd.y).toBeCloseTo(guess.y, 6);
    }
  });

  it("stops at a pillar like the sim does", () => {
    const m = alone();
    const cmd = m.units[0];
    const pillar = m.landmarks[0];
    cmd.x = pillar.x - pillar.radius - cmd.radius - 1;
    cmd.y = pillar.y;
    for (let i = 0; i < 10; i++) {
      const guess = predictCommander(m, cmd, RIGHT);
      stepMatch(m, RIGHT);
      expect(cmd.x).toBeCloseTo(guess.x, 6);
    }
    expect(pillar.x - cmd.x).toBeGreaterThanOrEqual(pillar.radius + cmd.radius - 0.001);
  });

  it("answers new input on the next frame, before the sim has stepped", () => {
    const m = alone();
    const motion = new CommanderMotion();
    const start = motion.position(m, { moveX: 0, moveY: 0 }, 0.2, 0.016);
    const x0 = start?.x ?? 0;
    motion.position(m, RIGHT, 0.5, 0.016);
    const moved = motion.position(m, RIGHT, 0.8, 0.016);
    expect(moved?.x).toBeGreaterThan(x0 + 1);
  });

  it("never jumps, even when turning hard or being shoved", () => {
    const m = alone();
    const motion = new CommanderMotion();
    const frame = 1 / 60;
    let acc = 0;
    let last = motion.position(m, RIGHT, 0, frame);
    for (let i = 0; i < 600; i++) {
      const dir = Math.floor(i / 7) % 2 ? 1 : -1;
      const input = { moveX: dir, moveY: i % 90 < 45 ? 0.6 : -0.6 };
      acc += frame;
      while (acc >= FIXED_DT) {
        acc -= FIXED_DT;
        motion.step(m, input, () => {
          stepMatch(m, input);
          m.units[0].y += i % 40 === 0 ? 6 : 0;
        });
      }
      const p = motion.position(m, input, acc / FIXED_DT, frame);
      if (p && last) expect(Math.hypot(p.x - last.x, p.y - last.y)).toBeLessThan(9);
      last = p;
    }
  });
});
