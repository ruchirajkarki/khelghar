/** What the places do by themselves: the press, the pour, the tide, the signals, the magnet crane. */

import type { Fight, Fighter } from "./fight";
import { clamp, flat, v3 } from "./math";
import { PIECES } from "./pieces";
import type { Place } from "./places";

export interface Devices {
  /** 0 open; up to 1 warning; then shut. */
  press: { warn: number; shut: number; y: number };
  /** Seconds into the cycle, and whether iron is flowing. */
  pour: { t: number; flow: number; burn: number };
  /** Seconds left of a wave, and how far in it is. */
  tide: number;
  wave: { t: number; z: number };
  signal: { t: number; z: number; live: boolean; hit: number[] };
  crane: {
    wait: number;
    by: number;
    stand: number;
    t: number;
    x: number;
    z: number;
    took: boolean;
  };
}

export const POUR = { every: 15, warn: 2.4, flow: 4.2 };
export const SIGNAL = { every: 12, warn: 1.7, low: 2.3, speed: 24 };
export const TIDE = { every: 21, warn: 2, run: 2.6 };

export function makeDevices(place: Place): Devices {
  return {
    press: { warn: 0, shut: 0, y: 0 },
    pour: { t: 0, flow: 0, burn: 0 },
    tide: 0,
    wave: { t: 6, z: place.hz + 4 },
    signal: { t: 3, z: -99, live: false, hit: [] },
    crane: {
      wait: 3,
      by: -1,
      stand: 0,
      t: 0,
      x: place.crane?.x ?? 0,
      z: place.crane?.z ?? 0,
      took: false,
    },
  };
}

const inside = (
  p: { x: number; z: number },
  b: { x: number; z: number; hx: number; hz: number },
  more = 0,
) => Math.abs(p.x - b.x) < b.hx + more && Math.abs(p.z - b.z) < b.hz + more;

export function stepDevices(g: Fight, dt: number) {
  const { place, devices: d } = g;
  if (place.belts) belts(g, dt);
  if (place.press) press(g, dt);
  if (place.pour) pour(g, dt);
  if (place.tide) tide(g, dt);
  if (place.signals) signals(g, dt);
  if (place.crane) crane(g, d, dt);
}

function belts(g: Fight, dt: number) {
  for (const b of g.place.belts!) {
    for (const f of g.fighters) {
      if (!inside(f.p, b) || f.p.y > 0.2) continue;
      f.p.x += b.vx * dt;
      f.p.z += b.vz * dt;
    }
  }
}

function press(g: Fight, dt: number) {
  const s = g.devices.press;
  const box = g.place.press!;
  if (s.shut > 0) {
    s.shut -= dt;
    s.y = s.shut > 0.9 ? 1 : clamp(s.shut / 0.9, 0, 1);
    if (s.shut <= 0) s.warn = 0;
    return;
  }
  s.y = 0;
  const under = g.fighters.filter(
    (f) => f.heart > 0 && g.bodies(f).some((b) => inside(b, box, -0.2)),
  );
  if (s.warn === 0 && under.length === 0) return;
  if (s.warn === 0) g.say("warn", v3(box.x, 2, box.z), 1, -1);
  s.warn += dt / 1.15;
  if (s.warn < 1) return;
  s.shut = 1.5;
  s.y = 1;
  g.say("press", v3(box.x, 0.5, box.z), 2, -1);
  g.stop = 0.1;
  for (const f of under) {
    if (!g.bodies(f).some((b) => inside(b, box, -0.1))) continue;
    if (f.dash > 0) continue;
    f.safe = 0;
    const who = f.idx === 1 ? g.you : null;
    g.strike(f, f.idx === 0 ? 34 : 60, { x: box.x, z: box.z - 1 }, who, {
      knock: 1.4,
      crush: true,
      high: 9,
    });
    // It takes the most battered pieces with it.
    const worn = [...f.parts].sort((a, b) => a.hp / a.max - b.hp / b.max).slice(0, 2);
    for (const p of worn) {
      if (!f.parts.includes(p)) continue;
      const l = g.tear(f, p, f.p.x - box.x > 0 ? 0.6 : -0.6, 1, 1);
      if (l) l.wear++;
    }
    f.act = null;
    f.stun = f.idx === 0 ? 0.4 : 1.8;
    f.push.z += 7;
  }
  for (let i = g.loose.length - 1; i >= 0; i--) {
    const l = g.loose[i];
    if (l.pulled < 0 && inside(l.p, box) && l.p.y < 2) {
      g.say("shatter", l.p, 0.7, -1, { piece: l.id });
      g.loose.splice(i, 1);
    }
  }
}

function pour(g: Fight, dt: number) {
  const s = g.devices.pour;
  const box = g.place.pour!;
  s.t += dt;
  if (s.flow <= 0) {
    if (s.t - dt < POUR.every - POUR.warn && s.t >= POUR.every - POUR.warn)
      g.say("warn", v3(box.x, 3, -box.hz), 1, -1);
    if (s.t >= POUR.every) {
      s.t = 0;
      s.flow = POUR.flow;
      g.say("pour", v3(box.x, 0, -box.hz), 1, -1);
    }
    return;
  }
  s.flow -= dt;
  s.burn -= dt;
  const burn = s.burn <= 0;
  if (burn) s.burn = 0.45;
  for (const f of g.fighters) {
    if (!inside(f.p, box, 0.1) || f.p.y > 0.3 || f.heart <= 0) continue;
    for (const p of f.parts) if (p.slot.startsWith("leg") || p.slot.startsWith("arm")) p.heat = 5;
    if (burn)
      g.strike(f, 7, { x: box.x, z: f.p.z }, f.idx === 1 ? g.you : null, {
        knock: 0.7,
        low: true,
        hot: true,
      });
  }
  for (const l of g.loose) if (inside(l.p, box) && l.p.y < 0.6) l.heat = 6;
}

function tide(g: Fight, dt: number) {
  const w = g.devices.wave;
  w.t -= dt;
  if (g.devices.tide > 0) {
    g.devices.tide -= dt;
    const t = 1 - g.devices.tide / TIDE.run;
    // In quickly, then out.
    w.z = g.place.hz + 4 - Math.sin(Math.min(1, t * 1.5) * Math.PI * 0.5) * (g.place.hz + 7);
    const pushing = t < 0.62;
    for (const f of g.fighters) {
      if (f.p.z < w.z || f.p.y > 0.6) continue;
      const k = (pushing ? -26 : 9) / (0.6 + f.d.mass / 60);
      if (f.dash <= 0) f.push.z += k * dt;
    }
    for (const l of g.loose) {
      if (l.p.z < w.z || l.pulled >= 0) continue;
      l.still = 0;
      const k = (pushing ? -34 : 10) / (1 + PIECES[l.id].mass / 30);
      l.v.z += k * dt;
      l.v.y += 12 * dt;
      l.w.x -= 9 * dt;
    }
    if (g.devices.tide <= 0) w.z = g.place.hz + 4;
    return;
  }
  if (w.t + dt > TIDE.warn && w.t <= TIDE.warn) g.say("warn", v3(0, 1, g.place.hz), 1, -1);
  if (w.t <= 0) {
    w.t = TIDE.every;
    g.devices.tide = TIDE.run;
    g.say("tide", v3(0, 0, g.place.hz), 1, -1);
  }
}

function signals(g: Fight, dt: number) {
  const s = g.devices.signal;
  if (s.live) {
    s.z += SIGNAL.speed * dt;
    for (const f of g.fighters) {
      if (s.hit.includes(f.idx) || Math.abs(f.p.z - s.z) > 1 || f.heart <= 0) continue;
      s.hit.push(f.idx);
      // Small bodies walk under it; a dash rolls under it.
      if (f.d.height < SIGNAL.low || f.dash > 0 || f.down > 0.5) continue;
      f.safe = 0;
      const head = f.parts.find((p) => p.slot === "head") ?? null;
      g.strike(f, f.idx === 0 ? 16 : 34, { x: f.p.x, z: f.p.z - 2 }, f.idx === 1 ? g.you : null, {
        knock: 1.3,
        part: head,
        crush: true,
        high: 9,
      });
    }
    if (s.z > g.place.hz + 6) {
      s.live = false;
      s.t = SIGNAL.every;
      s.z = -99;
    }
    return;
  }
  s.t -= dt;
  if (s.t <= SIGNAL.warn && s.t + dt > SIGNAL.warn) g.say("warn", v3(0, 3, -g.place.hz), 1, -1);
  if (s.t <= 0) {
    s.live = true;
    s.z = -g.place.hz - 6;
    s.hit = [];
    g.say("signal", v3(0, 3, -g.place.hz), 1, -1);
  }
}

function crane(g: Fight, all: Devices, dt: number) {
  const s = all.crane;
  const pad = g.place.crane!;
  if (s.t > 0) {
    // On its way to whoever didn't call it.
    s.t -= dt;
    const o = g.fighters[1 - s.by];
    const k = 1 - Math.exp(-3.4 * dt);
    s.x += (o.p.x - s.x) * k;
    s.z += (o.p.z - s.z) * k;
    if (s.t <= 0.4 && !s.took) {
      s.took = true;
      g.say("crane", v3(s.x, 3, s.z), 1, o.idx);
      if (Math.hypot(s.x - o.p.x, s.z - o.p.z) < 2.2 && o.dash <= 0) {
        const by = g.fighters[s.by];
        const pick = [...o.parts]
          .filter((p) => p.slot !== "chest" || o.parts.length < 3)
          .sort((a, b) => a.hp - b.hp)
          .slice(0, 2);
        for (const p of pick) {
          const dx = by.p.x - o.p.x;
          const dz = by.p.z - o.p.z;
          const d = Math.hypot(dx, dz) || 1;
          const l = g.tear(o, p, dx / d, dz / d, 1.2, false);
          if (l) l.v.y = 9;
        }
        g.wound(o, o.idx === 0 ? 8 : 16);
        if (o.idx === 1) o.stun = Math.max(o.stun, 1.2);
      }
    }
    if (s.t <= 0) {
      s.wait = 9;
      s.by = -1;
      s.took = false;
    }
    return;
  }
  s.x += (pad.x - s.x) * Math.min(1, dt * 1.5);
  s.z += (pad.z - s.z) * Math.min(1, dt * 1.5);
  if (s.wait > 0) {
    s.wait -= dt;
    return;
  }
  const on: Fighter | undefined = g.fighters.find(
    (f) => f.heart > 0 && flat(f.p, pad as never) < pad.r + f.d.radius * 0.5,
  );
  if (!on || (s.by >= 0 && s.by !== on.idx)) {
    s.by = on ? on.idx : -1;
    s.stand = 0;
    return;
  }
  if (s.by < 0) g.say("warn", v3(pad.x, 1, pad.z), 0.6, on.idx);
  s.by = on.idx;
  s.stand += dt;
  if (s.stand > 0.75) {
    s.stand = 0;
    s.t = 1.5;
    s.took = false;
  }
}
