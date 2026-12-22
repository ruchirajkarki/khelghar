/**
 * Draws the fighters. Everything a unit shows (ring, body, badge, health bar)
 * is a sprite; nothing is drawn as vector shapes per frame, and nodes are
 * pooled, so a unit walking into view costs no new objects.
 */
import {
  BOSS_SPECS,
  getLevelDef,
  type MatchState,
  NEUTRAL_FACTION_ID,
  PLAYER_FACTION_ID,
  TIER_COLORS,
  type Unit,
} from "@khelghar/legion-claim";
import { Container, Graphics, Sprite, type Texture } from "pixi.js";
import { darken, mix } from "@/lib/art";
import { BADGE_SCALE, badgeLabel, type MarkerTextures, RING_R } from "./marker-textures";
import type { LegionArt } from "./sprites";

const WALK_FPS = 7.5;
const SWING_SECONDS = 0.22;

/** Green = easy prey, amber = even, orange/red = dangerous (vs your best unit level). */
function threatColor(levelDiff: number): number {
  if (levelDiff <= -1) return 0x4ade80;
  if (levelDiff === 0) return 0xfacc15;
  if (levelDiff === 1) return 0xfb923c;
  return 0xef4444;
}

/** Same scale for whole armies, by Legion Power ratio. */
export function armyThreatColor(ratio: number): number {
  if (ratio < 0.7) return 0x4ade80;
  if (ratio < 1.15) return 0xfacc15;
  if (ratio < 1.8) return 0xfb923c;
  return 0xef4444;
}

class UnitNode {
  readonly root = new Container();
  readonly halo: Sprite;
  readonly bounty: Sprite;
  readonly ring: Sprite;
  readonly body = new Sprite();
  readonly emblem = new Sprite();
  readonly barBack: Sprite;
  readonly barFill: Sprite;
  readonly badgeEdge: Sprite;
  readonly badgeFace = new Sprite();
  /** Only made when a picture is missing. */
  drawn: Graphics | null = null;

  /** What the body was last set up for: unit look, level and rank. */
  look = "";
  walk: Texture[] = [];
  attack: Texture[] = [];
  kneel: Texture | null = null;
  bodyScale = 1;
  topY = 0;
  badgeKey = -1;

  unit: Unit | null = null;
  seen = 0;
  /** Position before the latest sim step, and the one on screen. */
  prevX = 0;
  prevY = 0;
  x = 0;
  y = 0;
  /** Smoothed on-screen speed (px/s) with hysteresis for the walk cycle. */
  walkSpeed = 0;
  walking = false;
  phase = 0;
  /** Facing shown on screen; flips only after the sim facing holds for a moment. */
  facing: 1 | -1 = 1;
  facingHold = 0;

  constructor(tex: MarkerTextures) {
    this.halo = new Sprite(tex.halo);
    this.bounty = new Sprite(tex.halo);
    this.ring = new Sprite(tex.ring);
    this.barBack = new Sprite(tex.white);
    this.barFill = new Sprite(tex.white);
    this.badgeEdge = new Sprite(tex.pill);
    for (const s of [this.halo, this.bounty, this.ring]) {
      s.anchor.set(0.5);
      s.y = 2;
    }
    this.body.anchor.set(0.5, 1);
    this.emblem.anchor.set(0.5, 1);
    this.badgeEdge.anchor.set(0.5);
    this.badgeFace.anchor.set(0.5);
    this.badgeEdge.scale.set(1 / BADGE_SCALE);
    this.badgeFace.scale.set(1 / BADGE_SCALE);
    this.barBack.tint = 0x0b0e14;
    this.barBack.alpha = 0.7;
    this.bounty.tint = 0xf4c430;
    this.root.addChild(
      this.halo,
      this.bounty,
      this.ring,
      this.body,
      this.barBack,
      this.barFill,
      this.badgeEdge,
      this.badgeFace,
      this.emblem,
    );
  }
}

export interface UnitFrame {
  m: MatchState;
  dt: number;
  /** Fraction of a sim step since the last one, 0..1. */
  alpha: number;
  nowSec: number;
  camX: number;
  camY: number;
  halfW: number;
  halfH: number;
  powers: Map<string, number>;
  playerMaxLevel: number;
  /** Predicted place of your Commander, drawn there instead of interpolated. */
  player: { x: number; y: number } | null;
}

export class UnitLayer {
  readonly root = new Container({ isRenderGroup: true, sortableChildren: true });
  private readonly nodes = new Map<number, UnitNode>();
  private readonly pool: UnitNode[] = [];
  private frame = 0;

  constructor(
    private readonly art: LegionArt,
    private readonly tex: MarkerTextures,
  ) {}

  /** Call right before each sim step, so units glide between steps. */
  capturePrev(): void {
    for (const n of this.nodes.values()) {
      if (!n.unit) continue;
      n.prevX = n.unit.x;
      n.prevY = n.unit.y;
    }
  }

  private acquire(u: Unit): UnitNode {
    let n = this.pool.pop();
    if (n) n.root.visible = true;
    else {
      n = new UnitNode(this.tex);
      this.root.addChild(n.root);
    }
    n.prevX = n.x = u.x;
    n.prevY = n.y = u.y;
    n.walkSpeed = 0;
    n.walking = false;
    n.facing = u.facing;
    n.facingHold = 0;
    n.phase = (u.id * 0.37) % 1;
    this.nodes.set(u.id, n);
    return n;
  }

  /** Pick the pictures for this unit; runs only when its look changes. */
  private dress(n: UnitNode, u: Unit, m: MatchState): void {
    const { textures, animations } = this.art;
    const def = getLevelDef(u.level);
    const key =
      u.bossId ??
      (u.isCommander ? (m.factions[u.factionId]?.commanderSprite ?? "cmd_01") : def.spriteKey);
    const prefix =
      u.bossId || u.isCommander ? key.replace("_", "") : `lv${String(u.level).padStart(2, "0")}`;
    const boss = u.bossId ? BOSS_SPECS.find((b) => b.id === u.bossId) : undefined;
    const height = 54 * (boss ? boss.scale : def.scale * (u.isCommander ? 1.15 : 1));

    const still = textures[key] ?? textures[`${prefix}_walk_0`];
    n.walk = animations[`${prefix}_walk`] ?? (still ? [still] : []);
    n.attack = animations[`${prefix}_attack`] ?? n.walk;
    n.kneel = textures[`${prefix}_kneel`] ?? null;
    n.body.visible = n.walk.length > 0;
    if (n.body.visible) {
      let tallest = 1;
      for (const f of n.walk) tallest = Math.max(tallest, f.height);
      n.bodyScale = height / tallest;
    }
    if (n.drawn) n.drawn.visible = !n.body.visible;

    const emblem = u.isCommander ? textures.vfx_crown : u.bossId ? textures.vfx_skull : undefined;
    n.emblem.visible = Boolean(emblem);
    if (emblem) {
      n.emblem.texture = emblem;
      n.emblem.scale.set((u.bossId ? 28 : 22) / Math.max(1, emblem.height));
    }

    n.topY = -Math.round(38 * Math.min(2.8, def.scale) + (u.isCommander ? 16 : 6));
    n.badgeEdge.y = n.topY;
    n.badgeFace.y = n.topY;
    n.emblem.y = n.topY - 10;
    n.ring.texture = u.isCommander ? this.tex.ringCommander : this.tex.ring;
    n.badgeKey = -1;
  }

  private drawBody(n: UnitNode, u: Unit, f: UnitFrame, color: number): void {
    const converting = u.state === "CONVERTING";
    const alpha = converting ? 0.65 : 1;
    if (!n.body.visible) {
      if (!n.drawn) {
        n.drawn = new Graphics();
        n.root.addChildAt(n.drawn, 3);
      }
      n.drawn.visible = true;
      n.drawn.alpha = alpha;
      drawFallbackUnit(n.drawn, u, color, TIER_COLORS[getLevelDef(u.level).tier].hex);
      return;
    }
    let tex = n.walk[0];
    let breathe = 1;
    if (converting) tex = n.kneel ?? tex;
    else if (u.attackSwingTimer > 0) {
      const t = 1 - u.attackSwingTimer / SWING_SECONDS;
      tex = n.attack[Math.max(0, Math.min(n.attack.length - 1, Math.floor(t * n.attack.length)))];
    } else if (n.walking) {
      n.phase = (n.phase + (f.dt * WALK_FPS) / n.walk.length) % 1;
      tex = n.walk[Math.floor(n.phase * n.walk.length)];
    } else breathe = 1 + Math.sin(f.nowSec * 2 + u.id) * 0.012;
    n.body.texture = tex;
    n.body.alpha = alpha;
    n.body.scale.set(n.bodyScale * n.facing, n.bodyScale * breathe);
  }

  private drawRing(n: UnitNode, u: Unit, f: UnitFrame, color: number): void {
    const r = u.radius + (u.isCommander ? 7 : 3);
    if (u.state === "CONVERTING") {
      const next = u.pendingFactionId ? f.m.factions[u.pendingFactionId]?.colorHex : undefined;
      n.ring.tint = next ?? 0xf4c430;
      n.ring.scale.set((r / RING_R) * (1 + Math.sin(f.nowSec * 24) * 0.14));
    } else {
      n.ring.tint = color;
      n.ring.scale.set(r / RING_R);
    }
    // Enemy Commanders: pulsing threat halo; the bounty leader gets a gold double ring
    const threat = u.isCommander && u.factionId !== PLAYER_FACTION_ID && u.state !== "CONVERTING";
    n.halo.visible = threat;
    n.bounty.visible = threat && u.factionId === f.m.bountyFactionId;
    if (!threat) return;
    const mine = Math.max(1, f.powers.get(PLAYER_FACTION_ID) ?? 1);
    const pulse = 0.55 + Math.sin(f.nowSec * 5 + u.id) * 0.3;
    n.halo.tint = armyThreatColor((f.powers.get(u.factionId) ?? 1) / mine);
    n.halo.alpha = pulse;
    n.halo.scale.set((r + 9) / RING_R);
    n.bounty.alpha = 0.6 + pulse * 0.4;
    n.bounty.scale.set((r + 17) / RING_R);
  }

  private drawMarkers(n: UnitNode, u: Unit, f: UnitFrame, color: number): void {
    const edge =
      u.factionId === PLAYER_FACTION_ID ? 0x0b0e14 : threatColor(u.level - f.playerMaxLevel);
    if (n.badgeKey !== edge) {
      n.badgeKey = edge;
      const badge = this.tex.badges.get(badgeLabel(u.level, u.bossId !== null));
      if (badge) {
        n.badgeFace.texture = badge.face;
        n.badgeEdge.texture = badge.wide ? this.tex.pillWide : this.tex.pill;
      }
      n.badgeEdge.tint = edge;
    }
    const big = u.isCommander || u.bossId !== null;
    const show = big || u.hp < u.maxHp;
    n.barBack.visible = show;
    n.barFill.visible = show;
    if (!show) return;
    const w = big ? 44 : 28;
    const share = Math.max(0, Math.min(1, u.hp / u.maxHp));
    n.barBack.position.set(-w / 2, n.topY + 12);
    n.barBack.setSize(w, 4);
    n.barFill.position.set(-w / 2, n.topY + 12);
    n.barFill.setSize(Math.max(0.01, w * share), 4);
    n.barFill.tint = share > 0.35 ? color : 0xef4444;
  }

  render(f: UnitFrame): void {
    this.frame++;
    const { m, dt, alpha } = f;
    for (const u of m.units) {
      if (Math.abs(u.x - f.camX) > f.halfW || Math.abs(u.y - f.camY) > f.halfH) continue;
      const n = this.nodes.get(u.id) ?? this.acquire(u);
      n.unit = u;
      n.seen = this.frame;
      const look = `${u.level}${u.isCommander ? u.factionId : (u.bossId ?? "")}`;
      if (n.look !== look) {
        n.look = look;
        this.dress(n, u, m);
      }

      let x = u.x;
      let y = u.y;
      if (f.player && u.isCommander && u.factionId === PLAYER_FACTION_ID) {
        x = f.player.x;
        y = f.player.y;
      } else if (Math.abs(u.x - n.prevX) + Math.abs(u.y - n.prevY) <= 80) {
        // Glide between the last two sim steps, except across teleports
        x = n.prevX + (u.x - n.prevX) * alpha;
        y = n.prevY + (u.y - n.prevY) * alpha;
      }
      const speed = dt > 0 ? Math.min(600, Math.hypot(x - n.x, y - n.y) / dt) : 0;
      n.x = x;
      n.y = y;
      n.root.position.set(x, y);
      // Coarse steps, so a crowd shuffling in place isn't re-sorted every frame
      const z = Math.round(y / 3);
      if (n.root.zIndex !== z) n.root.zIndex = z;

      // Walk from real on-screen speed with hysteresis, so crowd shoving
      // doesn't flicker units between standing and walking.
      n.walkSpeed += (speed - n.walkSpeed) * (1 - Math.exp(-dt * 10));
      if (n.walking ? n.walkSpeed < 22 : n.walkSpeed > 48) n.walking = !n.walking;
      if (u.facing === n.facing) n.facingHold = 0;
      else {
        // Follow the sim's facing, but ignore one-tick flips
        n.facingHold += dt;
        if (n.facingHold > 0.12 || u.attackSwingTimer > 0) {
          n.facing = u.facing;
          n.facingHold = 0;
        }
      }

      const color =
        u.factionId === NEUTRAL_FACTION_ID
          ? 0xe5e7eb
          : (m.factions[u.factionId]?.colorHex ?? 0xe5e7eb);
      this.drawRing(n, u, f, color);
      this.drawBody(n, u, f, color);
      this.drawMarkers(n, u, f, color);
    }

    for (const [id, n] of this.nodes) {
      if (n.seen === this.frame) continue;
      n.root.visible = false;
      n.unit = null;
      this.nodes.delete(id);
      this.pool.push(n);
    }
  }
}

/** Plain drawn fighter, only for when the pictures could not be loaded. */
function drawFallbackUnit(g: Graphics, u: Unit, factionColor: number, tierColor: number): void {
  g.clear();
  const def = getLevelDef(u.level);
  const s = u.bossId
    ? (BOSS_SPECS.find((b) => b.id === u.bossId)?.scale ?? 2.0)
    : def.scale * (u.isCommander ? 1.15 : 1.0);
  const bodyW = 18 * s;
  const bodyH = 26 * s;
  const headR = 7 * s;

  // Tier 4-6 energy wings & halo
  if (def.tier >= 4 || u.bossId) {
    g.moveTo(-bodyW * 0.5, -bodyH * 0.65)
      .lineTo(-bodyW * 1.4, -bodyH * 1.15)
      .lineTo(-bodyW * 0.9, -bodyH * 0.3)
      .closePath()
      .fill({ color: tierColor, alpha: 0.55 });
    g.moveTo(bodyW * 0.5, -bodyH * 0.65)
      .lineTo(bodyW * 1.4, -bodyH * 1.15)
      .lineTo(bodyW * 0.9, -bodyH * 0.3)
      .closePath()
      .fill({ color: tierColor, alpha: 0.55 });
  }
  if (def.tier >= 5) {
    g.circle(0, -bodyH - headR * 0.9, headR * 1.55).stroke({
      color: 0xf4c430,
      width: 2.5,
      alpha: 0.85,
    });
  }

  // Body armor silhouette
  const bodyFill = u.hurtTimer > 0 ? 0xffffff : mix(0x28303d, tierColor, 0.42);
  g.roundRect(-bodyW * 0.5, -bodyH, bodyW, bodyH, 6)
    .fill({ color: bodyFill })
    .stroke({ color: 0x0b0e14, width: 2.2 });

  // Faction sash / mantle
  g.roundRect(-bodyW * 0.42, -bodyH * 0.82, bodyW * 0.84, bodyH * 0.3, 3).fill({
    color: factionColor,
    alpha: 0.92,
  });

  // Weapon silhouette on right side
  const swing = u.attackSwingTimer > 0 ? 0.55 : 0;
  const wx = bodyW * 0.58 * u.facing;
  g.moveTo(wx, -bodyH * 0.55)
    .lineTo(wx + (12 + u.level * 0.9) * u.facing, -bodyH * (0.95 - swing))
    .stroke({
      color: def.tier >= 3 ? tierColor : 0xd1d5db,
      width: Math.max(2.5, 2.5 * Math.min(2, s)),
    });

  // Head / helmet
  g.circle(0, -bodyH - headR * 0.6, headR)
    .fill({ color: def.tier >= 2 ? darken(tierColor, 0.25) : 0xd6a57c })
    .stroke({ color: 0x0b0e14, width: 2 });

  // Commander golden crown
  if (u.isCommander) {
    const cy = -bodyH - headR * 1.7;
    g.poly([-8 * s, cy, -5 * s, cy - 9 * s, 0, cy - 4 * s, 5 * s, cy - 9 * s, 8 * s, cy])
      .fill({ color: 0xf4c430 })
      .stroke({ color: 0x0b0e14, width: 1.6 });
  }
}
