import {
  BOSS_SPECS,
  getLevelDef,
  type Landmark,
  type MatchState,
  NEUTRAL_FACTION_ID,
  PLAYER_FACTION_ID,
  SHRINE_CAPTURE_SECONDS,
  type SimEvent,
  TIER_COLORS,
  targetCameraZoom,
  type Unit,
  WORLD_SIZE,
} from "@khelghar/legion-claim";
import type { Theme } from "@khelghar/themes";
import { Application, Container, Graphics, Sprite, Text, type Texture } from "pixi.js";
import { darken, mix } from "@/lib/art";
import { ArtActor } from "@/lib/art/actor";
import { type LegionArtBundle, loadLegionSprites } from "./sprites";
import { buildDecoTextures, type DecoKey, radialTexture, TerrainLayer } from "./terrain";

interface Cloud {
  sprite: Sprite;
  vx: number;
  vy: number;
}

interface Mote {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  phase: number;
}

interface FxItem {
  kind: "ring" | "cleave" | "pillar" | "lightning";
  x: number;
  y: number;
  x2?: number;
  y2?: number;
  radius: number;
  color: number;
  age: number;
  maxAge: number;
}

interface AnimatedFxNode {
  sprite: Sprite;
  frames: Texture[];
  age: number;
  maxAge: number;
}

interface UnitNode {
  root: Container;
  ring: Graphics;
  bodyGfx: Graphics;
  sprite: Sprite | ArtActor | null;
  emblem: Sprite | null;
  spriteKey: string | null;
  animState: "walk" | "attack" | "kneel" | null;
  badgeBg: Graphics;
  badgeTxt: Text;
  hpBar: Graphics;
  lastLevel: number;
  /** Level + threat colour the badge was last drawn with. */
  badgeKey: string;
  lastFaction: string;
  renderX: number;
  renderY: number;
  /** Smoothed on-screen speed (px/s) with hysteresis for the walk cycle. */
  walkSpeed: number;
  walking: boolean;
  /** Facing shown on screen; flips only after the sim facing holds for a moment. */
  shownFacing: 1 | -1;
  facingHold: number;
}

interface PopupItem {
  text: Text;
  age: number;
  maxAge: number;
  vy: number;
}

export interface ArenaInputCallbacks {
  onJoystickMove: (dx: number, dy: number) => void;
  onMouseVector?: (dx: number, dy: number) => void;
}

/**
 * PixiJS 8 Open-Arena Renderer for Legion Claim (4800x4800).
 * Supports all 50 custom sprites dynamically when loaded, with crisp
 * multi-tier dark-fantasy fallback silhouettes and VFX.
 */
export class ArenaView {
  private app = new Application();
  private ready = false;
  private destroyed = false;
  private host: HTMLElement;
  private callbacks: ArenaInputCallbacks;

  private world = new Container();
  private groundGfx = new Graphics();
  private terrainGround = new Container();
  private terrainDecor = new Container();
  private cloudLayer = new Container();
  private moteGfx = new Graphics();
  private vignette: Sprite | null = null;
  private terrain: TerrainLayer | null = null;
  private decoTex: Record<DecoKey, Texture> | null = null;
  private clouds: Cloud[] = [];
  private lastPowers = new Map<string, number>();

  private terrainWarm = false;
  private motes: Mote[] = [];
  private landmarkLayer = new Container();
  private landmarkGfx = new Graphics();
  private unitLayer = new Container();
  private fxLayer = new Graphics();
  private fxSpriteLayer = new Container();
  private popupLayer = new Container();
  private hudOverlayLayer = new Graphics();
  private joystickLayer = new Graphics();

  private ro: ResizeObserver | null = null;
  private art: LegionArtBundle = { textures: {}, animations: {} };
  private unitNodes = new Map<number, UnitNode>();
  private landmarkSpritesBuilt = false;
  private shrineSprites = new Map<number, Sprite>();
  private fx: FxItem[] = [];
  private fxSprites: AnimatedFxNode[] = [];
  private popups: PopupItem[] = [];
  private mouseFollow = false;

  // Camera state
  private camX = WORLD_SIZE / 2;
  private camY = WORLD_SIZE / 2;
  private camInitialized = false;
  private camZoom = 0.85;
  private shakeAmp = 0;
  private shakeTime = 0;
  /** Unit positions before the latest fixed sim step, for render interpolation. */
  private prevPos = new Map<number, { x: number; y: number }>();

  // Virtual floating joystick state
  private joyPointerId: number | null = null;
  private joyOriginX = 0;
  private joyOriginY = 0;
  private joyCurX = 0;
  private joyCurY = 0;

  /** The arena is always painted terrain; the site theme only affects the HUD. */
  constructor(host: HTMLElement, _theme: Theme, callbacks: ArenaInputCallbacks) {
    this.host = host;
    this.callbacks = callbacks;
  }

  async init(): Promise<void> {
    await this.app.init({
      antialias: true,
      autoDensity: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      backgroundColor: 0x161920,
      width: Math.max(320, this.host.clientWidth || 720),
      height: Math.max(320, this.host.clientHeight || 540),
    });
    if (this.destroyed) {
      this.app.destroy(true);
      return;
    }

    const canvas = this.app.canvas;
    canvas.style.width = "100%";
    canvas.style.height = "100%";
    canvas.style.display = "block";
    canvas.style.touchAction = "none";
    this.host.innerHTML = "";
    this.host.appendChild(canvas);

    this.drawGround();
    this.world.addChild(
      this.groundGfx,
      this.terrainGround,
      this.terrainDecor,
      this.cloudLayer,
      this.landmarkLayer,
      this.landmarkGfx,
      this.unitLayer,

      this.fxLayer,
      this.fxSpriteLayer,
      this.moteGfx,
      this.popupLayer,
    );
    this.vignette = new Sprite(radialTexture(512, "rgba(0,0,0,0)", "rgba(4,6,10,0.62)"));
    this.app.stage.addChild(this.world, this.vignette, this.hudOverlayLayer, this.joystickLayer);

    this.bindJoystick(canvas);
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(this.host);
    this.resize();
    this.ready = true;

    // Load any custom animated sprite sheets asynchronously
    void loadLegionSprites().then((loaded) => {
      if (this.destroyed) return;
      this.art = loaded;
      this.landmarkSpritesBuilt = false;
      // Painted terrain props (deco_* / prop_camp) replace the procedural ones
      const hasPaintedDeco = Object.keys(loaded.textures).some(
        (k) => k.startsWith("deco_") || k === "prop_camp",
      );
      if (hasPaintedDeco && this.terrain && this.ready) {
        this.decoTex = buildDecoTextures(this.app.renderer, loaded.textures);
        this.terrain.setDecoTextures(this.decoTex);
      }
      for (const node of this.unitNodes.values()) {
        node.spriteKey = null;
        node.animState = null;
      }
    });
  }

  setTheme(_theme: Theme): void {
    // Terrain is theme-independent
  }

  setMouseFollow(enabled: boolean): void {
    this.mouseFollow = enabled;
    if (!enabled) this.callbacks.onMouseVector?.(0, 0);
  }

  private spawnPopup(x: number, y: number, label: string, color: number, size = 14): void {
    if (!this.ready || this.popups.length > 28) return;
    const text = new Text({
      text: label,
      style: {
        fontFamily: "sans-serif",
        fontSize: size,
        fontWeight: "800",
        fill: color,
        stroke: { color: 0x0b0e14, width: 3 },
      },
    });
    text.anchor.set(0.5);
    text.position.set(x, y - 34);
    this.popupLayer.addChild(text);
    this.popups.push({ text, age: 0, maxAge: 0.95, vy: -46 });
  }

  private resize(): void {
    if (!this.app.renderer) return;
    const w = Math.max(280, this.host.clientWidth);
    const h = Math.max(260, this.host.clientHeight);
    this.app.renderer.resize(w, h);
    if (this.vignette) {
      // Overscan so the dark rim sits at the screen corners, not mid-edge
      this.vignette.width = w * 1.42;
      this.vignette.height = h * 1.42;
      this.vignette.position.set(-w * 0.21, -h * 0.21);
    }
  }

  private bindJoystick(canvas: HTMLCanvasElement): void {
    const maxR = 54;
    canvas.addEventListener("pointerdown", (ev) => {
      if (ev.button === 2) return;
      ev.preventDefault();
      canvas.setPointerCapture(ev.pointerId);
      const rect = canvas.getBoundingClientRect();
      this.joyPointerId = ev.pointerId;
      this.joyOriginX = ev.clientX - rect.left;
      this.joyOriginY = ev.clientY - rect.top;
      this.joyCurX = this.joyOriginX;
      this.joyCurY = this.joyOriginY;
    });

    canvas.addEventListener("pointermove", (ev) => {
      const rect = canvas.getBoundingClientRect();
      const x = ev.clientX - rect.left;
      const y = ev.clientY - rect.top;

      if (this.joyPointerId === ev.pointerId) {
        const dx = x - this.joyOriginX;
        const dy = y - this.joyOriginY;
        const d = Math.hypot(dx, dy);
        if (d > maxR) {
          this.joyCurX = this.joyOriginX + (dx / d) * maxR;
          this.joyCurY = this.joyOriginY + (dy / d) * maxR;
        } else {
          this.joyCurX = x;
          this.joyCurY = y;
        }
        if (d > 6) {
          this.callbacks.onJoystickMove(dx / Math.max(d, maxR), dy / Math.max(d, maxR));
        } else {
          this.callbacks.onJoystickMove(0, 0);
        }
      } else if (this.mouseFollow && ev.pointerType === "mouse") {
        const cx = rect.width * 0.5;
        const cy = rect.height * 0.5;
        const dx = x - cx;
        const dy = y - cy;
        const d = Math.hypot(dx, dy);
        if (d > 28) {
          this.callbacks.onMouseVector?.(dx / d, dy / d);
        } else {
          this.callbacks.onMouseVector?.(0, 0);
        }
      }
    });

    canvas.addEventListener("pointerleave", () => {
      if (this.mouseFollow) this.callbacks.onMouseVector?.(0, 0);
    });

    const end = (ev: PointerEvent) => {
      if (this.joyPointerId !== ev.pointerId) return;
      this.joyPointerId = null;
      this.callbacks.onJoystickMove(0, 0);
    };
    canvas.addEventListener("pointerup", end);
    canvas.addEventListener("pointercancel", end);
  }

  /** Flat fallback floor under the lazily baked terrain chunks. */
  private drawGround(): void {
    const g = this.groundGfx;
    g.clear();
    g.rect(-2000, -2000, WORLD_SIZE + 4000, WORLD_SIZE + 4000).fill({ color: 0x0c0e13 });
    g.rect(0, 0, WORLD_SIZE, WORLD_SIZE).fill({ color: 0x4b5a35 });
  }

  /** Green = easy prey, amber = even, orange/red = dangerous (vs your best unit level). */
  private static threatColor(levelDiff: number): number {
    if (levelDiff <= -1) return 0x4ade80;
    if (levelDiff === 0) return 0xfacc15;
    if (levelDiff === 1) return 0xfb923c;
    return 0xef4444;
  }

  /** Same scale for whole armies, by Legion Power ratio. */
  private static armyThreatColor(ratio: number): number {
    if (ratio < 0.7) return 0x4ade80;
    if (ratio < 1.15) return 0xfacc15;
    if (ratio < 1.8) return 0xfb923c;
    return 0xef4444;
  }

  /** Build terrain, clouds and motes on the first frame we have a match. */
  private ensureTerrain(m: MatchState): void {
    if (this.terrain) return;
    this.decoTex = buildDecoTextures(this.app.renderer, this.art.textures);
    this.terrain = new TerrainLayer(m, this.decoTex);
    this.terrainGround.addChild(this.terrain.ground);
    this.terrainDecor.addChild(this.terrain.decor);

    const cloudTex = radialTexture(256, "rgba(0,0,0,0.55)", "rgba(0,0,0,0)");
    for (let i = 0; i < 9; i++) {
      const sp = new Sprite(cloudTex);
      sp.anchor.set(0.5);
      sp.width = 900 + Math.random() * 900;
      sp.height = sp.width * (0.45 + Math.random() * 0.25);
      sp.alpha = 0.16 + Math.random() * 0.1;
      sp.position.set(
        this.camX + (Math.random() - 0.5) * 4000,
        this.camY + (Math.random() - 0.5) * 3000,
      );
      this.cloudLayer.addChild(sp);
      this.clouds.push({ sprite: sp, vx: 26 + Math.random() * 14, vy: 8 + Math.random() * 6 });
    }
    for (let i = 0; i < 90; i++) {
      this.motes.push({
        x: this.camX + (Math.random() - 0.5) * 3000,
        y: this.camY + (Math.random() - 0.5) * 2000,
        vx: 8 + Math.random() * 16,
        vy: -6 - Math.random() * 12,
        size: 1 + Math.random() * 2.2,
        phase: Math.random() * Math.PI * 2,
      });
    }
  }

  /** Clouds and floating motes wrap around the camera so the air always moves. */
  private updateAtmosphere(dt: number, halfW: number, halfH: number, nowSec: number): void {
    const spanX = halfW * 2 + 2400;
    const spanY = halfH * 2 + 1800;
    for (const c of this.clouds) {
      const sp = c.sprite;
      sp.x += c.vx * dt;
      sp.y += c.vy * dt;
      if (sp.x > this.camX + spanX / 2) sp.x -= spanX;
      if (sp.x < this.camX - spanX / 2) sp.x += spanX;
      if (sp.y > this.camY + spanY / 2) sp.y -= spanY;
      if (sp.y < this.camY - spanY / 2) sp.y += spanY;
    }
    const g = this.moteGfx;
    g.clear();
    const mw = halfW * 2 + 200;
    const mh = halfH * 2 + 200;
    const centreDist = Math.hypot(this.camX - WORLD_SIZE / 2, this.camY - WORLD_SIZE / 2);
    const ember = centreDist < WORLD_SIZE * 0.2;
    for (const p of this.motes) {
      p.x += (p.vx + Math.sin(nowSec * 0.7 + p.phase) * 10) * dt;
      p.y += p.vy * dt;
      if (p.x > this.camX + mw / 2) p.x -= mw;
      if (p.x < this.camX - mw / 2) p.x += mw;
      if (p.y > this.camY + mh / 2) p.y -= mh;
      if (p.y < this.camY - mh / 2) p.y += mh;
      const tw = 0.35 + 0.35 * Math.sin(nowSec * 2 + p.phase);
      g.circle(p.x, p.y, p.size / Math.max(0.4, this.camZoom)).fill({
        color: ember ? 0xf97316 : 0xf5f0dc,
        alpha: tw * (ember ? 0.7 : 0.4),
      });
    }
  }

  private spawnAnimFx(
    animKey: string,
    x: number,
    y: number,
    height: number,
    maxAge: number,
    anchorY = 0.5,
  ): boolean {
    const frames = this.art.animations[animKey];
    if (!frames || frames.length === 0) return false;
    const sp = new Sprite(frames[0]);
    sp.anchor.set(0.5, anchorY);
    sp.scale.set(height / Math.max(1, frames[0].height));
    sp.position.set(x, y);
    this.fxSpriteLayer.addChild(sp);
    this.fxSprites.push({ sprite: sp, frames, age: 0, maxAge });
    return true;
  }

  private isNearCamera(x: number, y: number, maxDist = 560): boolean {
    return Math.hypot(x - this.camX, y - this.camY) <= maxDist;
  }

  /** Push simulation events into visual VFX and gentle, camera-local screen shake. */
  pushEvents(events: readonly SimEvent[]): void {
    for (const ev of events) {
      if (ev.type === "convert-start") {
        if (!this.isNearCamera(ev.x, ev.y, 820)) continue;
        if (!this.spawnAnimFx("vfx_convert", ev.x, ev.y, 76, 0.55, 0.65)) {
          this.fx.push({
            kind: "ring",
            x: ev.x,
            y: ev.y,
            radius: 38,
            color: ev.color,
            age: 0,
            maxAge: 0.55,
          });
        }
      } else if (ev.type === "convert-done") {
        if (!this.isNearCamera(ev.x, ev.y, 820)) continue;
        this.fx.push({
          kind: "ring",
          x: ev.x,
          y: ev.y,
          radius: 56,
          color: ev.color,
          age: 0,
          maxAge: 0.45,
        });
        if (ev.factionId === PLAYER_FACTION_ID) {
          this.spawnPopup(ev.x, ev.y, "+1 CLAIMED", 0x22d3ee, 13);
        }
      } else if (ev.type === "streak") {
        if (ev.factionId !== PLAYER_FACTION_ID) continue;
        this.spawnPopup(
          ev.x,
          ev.y - 30,
          `x${ev.count} CLAIM STREAK!`,
          0xf4c430,
          16 + Math.min(10, ev.count / 5),
        );
        this.fx.push({
          kind: "ring",
          x: ev.x,
          y: ev.y,
          radius: 120,
          color: 0xf4c430,
          age: 0,
          maxAge: 0.6,
        });
      } else if (ev.type === "bounty") {
        if (!this.isNearCamera(ev.x, ev.y, 1200)) continue;
        this.spawnPopup(ev.x, ev.y - 40, `BOUNTY! +${ev.reward}`, 0xf4c430, 22);
        this.fx.push({
          kind: "ring",
          x: ev.x,
          y: ev.y,
          radius: 260,
          color: 0xf4c430,
          age: 0,
          maxAge: 1,
        });
        this.shakeAmp = Math.max(this.shakeAmp, 3);
      } else if (ev.type === "merge" || ev.type === "shrine-ascend") {
        if (!this.isNearCamera(ev.x, ev.y, 820)) continue;
        if (!this.spawnAnimFx("vfx_merge", ev.x, ev.y + 8, 175, 0.65, 0.85)) {
          this.fx.push({
            kind: "pillar",
            x: ev.x,
            y: ev.y,
            radius: 64,
            color: 0xf4c430,
            age: 0,
            maxAge: 0.65,
          });
        }
        if (ev.factionId === PLAYER_FACTION_ID) {
          const lvl = ev.type === "merge" ? ev.toLevel : ev.newLevel;
          this.spawnPopup(ev.x, ev.y - 14, `ASCENDED Lv ${lvl}!`, 0xf4c430, 17);
        }
      } else if (ev.type === "hit") {
        if (!this.isNearCamera(ev.x, ev.y, 760)) continue;
        if (ev.cleave || ev.level >= 8) {
          if (!this.spawnAnimFx("vfx_cleave", ev.x, ev.y - 14, 52 + ev.level * 3, 0.24, 0.5)) {
            this.fx.push({
              kind: "cleave",
              x: ev.x,
              y: ev.y,
              radius: 26 + ev.level * 2.2,
              color: ev.crit ? 0xf4c430 : 0xf8fafc,
              age: 0,
              maxAge: 0.2,
            });
          }
        }
        if (ev.crit) {
          this.spawnPopup(ev.x, ev.y, "CRIT!", 0xf4c430, 13);
        }
      } else if (ev.type === "lightning") {
        if (!this.isNearCamera(ev.x1, ev.y1, 820)) continue;
        this.fx.push({
          kind: "lightning",
          x: ev.x1,
          y: ev.y1,
          x2: ev.x2,
          y2: ev.y2,
          radius: 1,
          color: 0x38bdf8,
          age: 0,
          maxAge: 0.22,
        });
      } else if (ev.type === "commander-killed" || ev.type === "boss-killed") {
        if (!this.isNearCamera(ev.x, ev.y, 900)) continue;
        this.fx.push({
          kind: "ring",
          x: ev.x,
          y: ev.y,
          radius: 190,
          color: ev.type === "commander-killed" ? ev.killerColor : 0xf4c430,
          age: 0,
          maxAge: 0.9,
        });
        if (this.isNearCamera(ev.x, ev.y, 420)) {
          this.shakeAmp = Math.max(this.shakeAmp, 3);
        }
        if (ev.type === "commander-killed") {
          this.spawnPopup(
            ev.x,
            ev.y - 20,
            `LEGION CLAIMED (+${ev.absorbedCount})`,
            ev.killerColor,
            19,
          );
        } else {
          this.spawnPopup(ev.x, ev.y - 20, `${ev.bossName.toUpperCase()} SLAIN!`, 0xf4c430, 18);
        }
      } else if (ev.type === "surge") {
        if (!this.isNearCamera(ev.x, ev.y, 760)) continue;
        this.fx.push({
          kind: "ring",
          x: ev.x,
          y: ev.y,
          radius: 95,
          color: 0x22d3ee,
          age: 0,
          maxAge: 0.45,
        });
      }
    }
  }

  private ensureLandmarkSprites(landmarks: readonly Landmark[]): void {
    if (this.landmarkSpritesBuilt) return;
    this.landmarkSpritesBuilt = true;
    this.landmarkLayer.removeChildren();
    this.shrineSprites.clear();
    for (const lm of landmarks) {
      const tex =
        this.art.textures[lm.spriteKey] ?? (lm.kind === "camp" ? this.decoTex?.camp : undefined);
      if (tex) {
        const sp = new Sprite(tex);
        sp.anchor.set(0.5, 0.72);
        const targetH = lm.kind === "camp" ? 180 : lm.radius * 2.5;
        sp.scale.set(targetH / Math.max(1, tex.height));
        sp.position.set(lm.x, lm.y);
        this.landmarkLayer.addChild(sp);
        if (lm.kind === "ascend-shrine") {
          this.shrineSprites.set(lm.id, sp);
        }
      }
    }
  }

  private drawLandmarks(
    landmarks: readonly Landmark[],
    m: MatchState,
    halfW: number,
    halfH: number,
    nowSec: number,
  ): void {
    this.ensureLandmarkSprites(landmarks);
    const g = this.landmarkGfx;
    g.clear();
    for (const sp of this.landmarkLayer.children) {
      sp.visible =
        Math.abs(sp.x - this.camX) < halfW + 300 && Math.abs(sp.y - this.camY) < halfH + 300;
    }

    for (const lm of landmarks) {
      if (Math.abs(lm.x - this.camX) > halfW + 300 || Math.abs(lm.y - this.camY) > halfH + 300) {
        continue;
      }
      const hasSprite = Boolean(this.art.textures[lm.spriteKey]);
      if (lm.kind === "camp") {
        // Flickering campfire glow and flame
        const f =
          0.8 + Math.sin(nowSec * 13 + lm.id) * 0.12 + Math.sin(nowSec * 7.3 + lm.id) * 0.08;
        // Painted fire pit sits ~2% of the sprite height below its anchor
        const fy = lm.y + 3;
        g.circle(lm.x, fy, 70 * f).fill({ color: 0xf59e0b, alpha: 0.07 });
        g.circle(lm.x, fy, 36 * f).fill({ color: 0xf97316, alpha: 0.13 });
        g.poly([lm.x - 8, fy, lm.x, fy - 22 * f, lm.x + 8, fy]).fill({ color: 0xf97316 });
        g.poly([lm.x - 4, fy, lm.x, fy - 12 * f, lm.x + 4, fy]).fill({ color: 0xfde68a });
        continue;
      }
      if (lm.kind === "ascend-shrine") {
        const ready = lm.shrineCooldown <= 0;
        const shrineSp = this.shrineSprites.get(lm.id);
        if (shrineSp) {
          const nextTex = ready
            ? this.art.textures.prop_01
            : (this.art.textures.prop_01_used ?? this.art.textures.prop_01);
          if (nextTex && shrineSp.texture !== nextTex) shrineSp.texture = nextTex;
        }
        g.circle(lm.x, lm.y, lm.radius)
          .fill({ color: ready ? 0xf4c430 : 0x64748b, alpha: ready ? 0.14 : 0.08 })
          .stroke({
            color: ready ? 0xf4c430 : 0x64748b,
            width: ready ? 3.5 : 2,
            alpha: ready ? 0.85 : 0.4,
          });
        if (lm.shrineCaptureProgress > 0 && lm.shrineCaptureFaction) {
          const frac = Math.min(1, lm.shrineCaptureProgress / SHRINE_CAPTURE_SECONDS);
          const col = m.factions[lm.shrineCaptureFaction]?.colorHex ?? 0x22d3ee;
          g.arc(lm.x, lm.y, lm.radius + 6, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac).stroke({
            color: col,
            width: 6,
          });
        }
        if (!hasSprite) {
          g.poly([lm.x, lm.y - 26, lm.x + 18, lm.y, lm.x, lm.y + 18, lm.x - 18, lm.y])
            .fill({ color: ready ? 0xf4c430 : 0x94a3b8 })
            .stroke({ color: 0x0f172a, width: 2.5 });
        }
      } else if (!hasSprite) {
        if (lm.kind === "battle-pillar") {
          g.circle(lm.x, lm.y, lm.radius)
            .fill({ color: 0x3b4252 })
            .stroke({ color: 0x0f172a, width: 4 });
          g.circle(lm.x - 6, lm.y - 8, lm.radius * 0.62).fill({ color: 0x4c566a });
        } else if (lm.kind === "bone-pile") {
          g.circle(lm.x, lm.y, lm.radius * 0.72)
            .fill({ color: 0x9ca3af, alpha: 0.45 })
            .stroke({ color: 0x374151, width: 2 });
        } else if (lm.kind === "ruin-arch") {
          g.roundRect(lm.x - 58, lm.y - 18, 116, 36, 8)
            .fill({ color: 0x475569, alpha: 0.65 })
            .stroke({ color: 0x1e293b, width: 3 });
        } else if (lm.kind === "dead-tree") {
          g.circle(lm.x, lm.y, 18).fill({ color: 0x3f2e24 }).stroke({ color: 0x1c1410, width: 3 });
        }
      }
    }
  }

  private drawFallbackUnit(g: Graphics, u: Unit, factionColor: number, tierColor: number): void {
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

  private getSpriteKeyForUnit(u: Unit, m: MatchState): string {
    if (u.bossId) return u.bossId;
    if (u.isCommander) {
      return m.factions[u.factionId]?.commanderSprite ?? "cmd_01";
    }
    return getLevelDef(u.level).spriteKey;
  }

  private getAnimPrefix(u: Unit, m: MatchState): string {
    if (u.bossId) return u.bossId.replace("_", "");
    if (u.isCommander) {
      return (m.factions[u.factionId]?.commanderSprite ?? "cmd_01").replace("_", "");
    }
    return `lv${String(u.level).padStart(2, "0")}`;
  }

  private getOrCreateNode(u: Unit, m: MatchState): UnitNode {
    let node = this.unitNodes.get(u.id);
    if (!node) {
      const root = new Container();
      const ring = new Graphics();
      const bodyGfx = new Graphics();
      const badgeBg = new Graphics();
      const badgeTxt = new Text({
        text: String(u.level),
        style: {
          fontFamily: "sans-serif",
          fontSize: 11,
          fontWeight: "700",
          fill: 0x0b0e14,
        },
      });
      badgeTxt.anchor.set(0.5);
      const hpBar = new Graphics();
      root.addChild(ring, bodyGfx, hpBar, badgeBg, badgeTxt);
      this.unitLayer.addChild(root);

      node = {
        root,
        ring,
        bodyGfx,
        sprite: null,
        emblem: null,
        spriteKey: null,
        animState: null,
        badgeBg,
        badgeTxt,
        hpBar,
        lastLevel: -1,
        badgeKey: "",
        lastFaction: "",
        renderX: u.x,
        renderY: u.y,
        walkSpeed: 0,
        walking: false,
        shownFacing: u.facing,
        facingHold: 0,
      };
      this.unitNodes.set(u.id, node);
    }

    // Bind animated sprite sheet (walk/attack/kneel) OR static sprite if loaded
    const desiredKey = this.getSpriteKeyForUnit(u, m);
    const prefix = this.getAnimPrefix(u, m);
    const desiredAnim: "walk" | "attack" | "kneel" =
      u.state === "CONVERTING" ? "kneel" : u.attackSwingTimer > 0 ? "attack" : "walk";

    if (node.spriteKey !== desiredKey) {
      node.spriteKey = desiredKey;
      node.animState = null;
      if (node.sprite) {
        node.root.removeChild(node.sprite);
        node.sprite.destroy({ children: true });
        node.sprite = null;
      }
      const def = getLevelDef(u.level);
      const scaleMul = u.bossId
        ? (BOSS_SPECS.find((b) => b.id === u.bossId)?.scale ?? 2.0)
        : def.scale * (u.isCommander ? 1.15 : 1.0);
      const targetH = 54 * scaleMul;

      const walkFrames = this.art.animations[`${prefix}_walk`];
      const staticTex = this.art.textures[desiredKey] ?? this.art.textures[`${prefix}_walk_0`];

      if (walkFrames && walkFrames.length > 0) {
        const actor = new ArtActor(walkFrames, {
          height: targetH,
          fps: 7.5,
          blend: 0.2,
          bob: 0.01,
        });
        node.sprite = actor;
        node.animState = "walk";
        node.root.addChildAt(actor, 1);
        node.bodyGfx.visible = false;
      } else if (staticTex) {
        const sp = new Sprite(staticTex);
        sp.anchor.set(0.5, 0.88);
        sp.scale.set(targetH / Math.max(1, staticTex.height));
        node.sprite = sp;
        node.root.addChildAt(sp, 1);
        node.bodyGfx.visible = false;
      } else {
        node.bodyGfx.visible = true;
      }

      // Optional painted Crown emblem for Commanders or Skull emblem for Bosses
      if (node.emblem) {
        node.root.removeChild(node.emblem);
        node.emblem.destroy();
        node.emblem = null;
      }
      const emblemTex = u.isCommander
        ? this.art.textures.vfx_crown
        : u.bossId
          ? this.art.textures.vfx_skull
          : undefined;
      if (emblemTex) {
        const em = new Sprite(emblemTex);
        em.anchor.set(0.5, 1);
        em.scale.set((u.bossId ? 28 : 22) / Math.max(1, emblemTex.height));
        node.emblem = em;
        node.root.addChild(em);
      }
    }

    // Switch ArtActor animation strip seamlessly between walk, attack, and kneel
    if (node.sprite instanceof ArtActor && node.animState !== desiredAnim) {
      const nextFrames =
        desiredAnim === "attack"
          ? this.art.animations[`${prefix}_attack`]
          : desiredAnim === "kneel"
            ? this.art.textures[`${prefix}_kneel`]
              ? [this.art.textures[`${prefix}_kneel`]]
              : undefined
            : this.art.animations[`${prefix}_walk`];
      if (nextFrames && nextFrames.length > 0) {
        node.sprite.setFrames(nextFrames);
        if (desiredAnim === "attack") node.sprite.restart();
        node.animState = desiredAnim;
      }
    }

    return node;
  }

  /** Call right before each fixed sim step so render() can interpolate. */
  capturePrev(m: MatchState): void {
    this.prevPos.clear();
    for (const u of m.units) this.prevPos.set(u.id, { x: u.x, y: u.y });
  }

  private lerpPos(u: Unit, alpha: number): { x: number; y: number } {
    const p = this.prevPos.get(u.id);
    // Skip interpolation for new units and teleports (merges, spawns)
    if (!p || Math.abs(u.x - p.x) + Math.abs(u.y - p.y) > 80) return { x: u.x, y: u.y };
    return { x: p.x + (u.x - p.x) * alpha, y: p.y + (u.y - p.y) * alpha };
  }

  /** `alpha` = fraction of a fixed step elapsed since the last sim step (0..1). */
  render(m: MatchState, dt: number, alpha = 1): void {
    if (!this.ready || this.destroyed) return;

    const w = this.app.renderer.width;
    const h = this.app.renderer.height;

    // 1. Camera tracking & dynamic zoom (PRD Section 4.3).
    // Follow the *interpolated* commander position with frame-rate independent
    // smoothing; following the raw 20 Hz sim position made the view judder.
    const playerCmd = m.units.find((u) => u.factionId === PLAYER_FACTION_ID && u.isCommander);
    const killerCmd = m.killerFactionId
      ? m.units.find((u) => u.factionId === m.killerFactionId && u.isCommander)
      : null;

    const focus = playerCmd ?? killerCmd;
    if (focus) {
      const fp = this.lerpPos(focus, alpha);
      if (!this.camInitialized) {
        this.camX = fp.x;
        this.camY = fp.y;
        this.camInitialized = true;
      } else {
        const camLerp = 1 - Math.exp(-dt * 5);
        this.camX += (fp.x - this.camX) * camLerp;
        this.camY += (fp.y - this.camY) * camLerp;
      }
    }

    let playerCount = 0;
    let playerMaxLvl = 1;
    for (const u of m.units) {
      if (u.factionId === PLAYER_FACTION_ID) {
        playerCount++;
        if (u.level > playerMaxLvl) playerMaxLvl = u.level;
      }
    }
    // Quantise the zoom target so every single recruit or loss doesn't nudge the view.
    const rawZoom =
      m.phase === "defeat-cinematic" ? 0.42 : targetCameraZoom(playerCount, playerMaxLvl);
    const desiredZoom = Math.round(rawZoom * 25) / 25;
    this.camZoom += (desiredZoom - this.camZoom) * (1 - Math.exp(-dt * 1.2));

    // Rare, gentle shake: smooth low-frequency wobble that decays by time, not by frame.
    let sx = 0;
    let sy = 0;
    if (this.shakeAmp > 0.2) {
      this.shakeTime += dt;
      sx = Math.sin(this.shakeTime * 38) * this.shakeAmp;
      sy = Math.cos(this.shakeTime * 31) * this.shakeAmp * 0.7;
      this.shakeAmp *= Math.exp(-dt * 9);
    } else {
      this.shakeAmp = 0;
      this.shakeTime = 0;
    }

    this.world.scale.set(this.camZoom);
    this.world.x = Math.round(w * 0.5 - this.camX * this.camZoom + sx);
    this.world.y = Math.round(h * 0.5 - this.camY * this.camZoom + sy);

    // Viewport culling bounds in world coordinates
    const halfW = (w / this.camZoom) * 0.65;
    const halfH = (h / this.camZoom) * 0.65;
    const nowSec = performance.now() / 1000;

    // 2. Terrain, atmosphere and landmarks
    this.ensureTerrain(m);
    this.terrain?.update(
      this.camX - halfW - 200,
      this.camY - halfH - 200,
      this.camX + halfW + 200,
      this.camY + halfH + 200,
      this.terrainWarm ? 2 : 12,
    );
    this.terrainWarm = true;
    this.updateAtmosphere(dt, halfW, halfH, nowSec);
    this.drawLandmarks(m.landmarks, m, halfW, halfH, nowSec);

    // Legion Power per faction, for army threat colours and arrows
    const powers = new Map<string, number>();
    for (const u of m.units) {
      if (u.factionId === NEUTRAL_FACTION_ID || u.state === "CONVERTING") continue;
      const pv = getLevelDef(u.level).powerValue * (u.isCommander ? 1.8 : 1);
      powers.set(u.factionId, (powers.get(u.factionId) ?? 0) + pv);
    }
    this.lastPowers = powers;
    const myPower = Math.max(1, powers.get(PLAYER_FACTION_ID) ?? 1);

    // 3. Units
    const seenIds = new Set<number>();

    for (const u of m.units) {
      // Cull units well outside camera view for buttery 60 FPS
      if (Math.abs(u.x - this.camX) > halfW + 180 || Math.abs(u.y - this.camY) > halfH + 180) {
        continue;
      }
      seenIds.add(u.id);
      const node = this.getOrCreateNode(u, m);
      const faction = m.factions[u.factionId];
      const fColor = faction?.colorHex ?? 0xe5e7eb;
      const def = getLevelDef(u.level);
      const tColor = TIER_COLORS[def.tier].hex;

      // Interpolate between the last two fixed sim steps (no lag, no 20 Hz stepping)
      const rp = this.lerpPos(u, alpha);
      const moved = Math.hypot(rp.x - node.renderX, rp.y - node.renderY);
      node.renderX = rp.x;
      node.renderY = rp.y;
      node.root.position.set(node.renderX, node.renderY);
      node.root.zIndex = Math.round(node.renderY);

      // Walk cycle from real on-screen speed with hysteresis, so crowd shoving
      // doesn't flicker units between standing and walking.
      const instSpeed = dt > 0 ? Math.min(600, moved / dt) : 0;
      node.walkSpeed += (instSpeed - node.walkSpeed) * (1 - Math.exp(-dt * 10));
      if (node.walking ? node.walkSpeed < 22 : node.walkSpeed > 48) {
        node.walking = !node.walking;
      }
      // Facing: follow the sim, but ignore one-tick flips
      if (u.facing !== node.shownFacing) {
        node.facingHold += dt;
        if (node.facingHold > 0.12 || u.attackSwingTimer > 0) {
          node.shownFacing = u.facing;
          node.facingHold = 0;
        }
      } else {
        node.facingHold = 0;
      }

      // Faction ground ring
      node.ring.clear();
      const ringR = u.radius + (u.isCommander ? 7 : 3);
      if (u.state === "CONVERTING") {
        const pendingCol =
          (u.pendingFactionId && m.factions[u.pendingFactionId]?.colorHex) || 0xf4c430;
        const pulse = 1 + Math.sin(nowSec * 24) * 0.14;
        node.ring
          .ellipse(0, 2, ringR * pulse, ringR * 0.52 * pulse)
          .fill({ color: pendingCol, alpha: 0.35 })
          .stroke({ color: pendingCol, width: 3.5 });
      } else {
        node.ring.ellipse(0, 3, ringR * 1.05, ringR * 0.45).fill({ color: 0x000000, alpha: 0.28 });
        node.ring
          .ellipse(0, 2, ringR, ringR * 0.5)
          .fill({ color: fColor, alpha: u.isCommander ? 0.28 : 0.16 })
          .stroke({
            color: fColor,
            width: u.isCommander ? 3.5 : u.factionId === NEUTRAL_FACTION_ID ? 1.5 : 2.2,
            alpha: 0.9,
          });
        // Enemy Commanders: pulsing threat halo; the bounty leader gets a gold double ring
        if (u.isCommander && u.factionId !== PLAYER_FACTION_ID) {
          const ratio = (powers.get(u.factionId) ?? 1) / myPower;
          const pulse = 0.55 + Math.sin(nowSec * 5 + u.id) * 0.3;
          node.ring.ellipse(0, 2, ringR + 9, (ringR + 9) * 0.5).stroke({
            color: ArenaView.armyThreatColor(ratio),
            width: 3,
            alpha: pulse,
          });
          if (u.factionId === m.bountyFactionId) {
            node.ring
              .ellipse(0, 2, ringR + 17, (ringR + 17) * 0.5)
              .stroke({ color: 0xf4c430, width: 4, alpha: 0.6 + pulse * 0.4 });
          }
        }
      }

      // Body (sprite or fallback) — animate walk only on intentional movement, not idle separation
      const isWalking = node.walking;
      const bob = isWalking ? Math.abs(Math.sin(nowSec * 9 + u.id)) * 2.2 : 0;
      if (node.sprite instanceof ArtActor) {
        node.sprite.moving = u.state === "CONVERTING" ? false : isWalking || u.attackSwingTimer > 0;
        node.sprite.scale.x = node.shownFacing;
        node.sprite.alpha = u.state === "CONVERTING" ? 0.65 : 1;
      } else if (node.sprite) {
        node.sprite.y = -bob;
        node.sprite.scale.x = Math.abs(node.sprite.scale.x) * node.shownFacing;
        node.sprite.tint = u.hurtTimer > 0 ? 0xffaaaa : 0xffffff;
        node.sprite.alpha = u.state === "CONVERTING" ? 0.65 : 1;
      } else {
        node.bodyGfx.y = -bob;
        node.bodyGfx.alpha = u.state === "CONVERTING" ? 0.65 : 1;
        this.drawFallbackUnit(node.bodyGfx, u, fColor, tColor);
      }

      // Level badge pill (tier-colored)
      const topY = -Math.round(38 * Math.min(2.8, def.scale) + (u.isCommander ? 16 : 6));
      // Badge outline tells you at a glance whether this unit is prey or a threat
      const isMine = u.factionId === PLAYER_FACTION_ID;
      const threat = isMine ? 0x0b0e14 : ArenaView.threatColor(u.level - playerMaxLvl);
      const badgeKey = `${u.level}|${threat}`;
      if (node.badgeKey !== badgeKey) {
        node.badgeKey = badgeKey;
        node.lastLevel = u.level;
        node.badgeTxt.text = u.bossId ? `B${u.level}` : String(u.level);
        node.badgeBg.clear();
        const bw = u.level >= 10 || u.bossId ? 24 : 18;
        node.badgeBg
          .roundRect(-bw / 2, -8, bw, 16, 4)
          .fill({ color: tColor })
          .stroke({ color: threat, width: isMine ? 1.5 : 2.6 });
      }
      node.badgeBg.position.set(0, topY);
      node.badgeTxt.position.set(0, topY);
      if (node.emblem) {
        node.emblem.position.set(0, topY - 10);
      }

      // HP bar (shown when damaged or for Commanders/Bosses)
      node.hpBar.clear();
      if (u.hp < u.maxHp || u.isCommander || u.bossId) {
        const barW = u.isCommander || u.bossId ? 44 : 28;
        const barY = topY + 12;
        const ratio = Math.max(0, Math.min(1, u.hp / u.maxHp));
        node.hpBar.roundRect(-barW / 2, barY, barW, 4, 2).fill({ color: 0x0b0e14, alpha: 0.7 });
        node.hpBar
          .roundRect(-barW / 2, barY, barW * ratio, 4, 2)
          .fill({ color: ratio > 0.35 ? fColor : 0xef4444 });
      }
    }

    this.unitLayer.sortableChildren = true;

    // Remove stale/culled unit nodes
    for (const [id, node] of this.unitNodes.entries()) {
      if (!seenIds.has(id)) {
        node.root.parent?.removeChild(node.root);
        node.root.destroy({ children: true });
        this.unitNodes.delete(id);
      }
    }

    // 4. VFX layer
    const fg = this.fxLayer;
    fg.clear();
    for (const item of this.fx) {
      item.age += dt;
      const t = Math.min(1, item.age / item.maxAge);
      const alpha = 1 - t;
      if (item.kind === "ring") {
        fg.circle(item.x, item.y, item.radius * (0.3 + 0.7 * t)).stroke({
          color: item.color,
          width: 4 * alpha,
          alpha,
        });
      } else if (item.kind === "cleave") {
        fg.arc(item.x, item.y - 12, item.radius, -1.0 + t * 0.4, 1.0 + t * 0.4).stroke({
          color: item.color,
          width: 5 * alpha,
          alpha,
        });
      } else if (item.kind === "pillar") {
        const pw = item.radius * (1 - t * 0.5);
        fg.rect(item.x - pw * 0.5, item.y - 240, pw, 250).fill({
          color: item.color,
          alpha: alpha * 0.42,
        });
        fg.circle(item.x, item.y, item.radius * (0.4 + t * 0.8)).stroke({
          color: item.color,
          width: 4 * alpha,
          alpha,
        });
      } else if (item.kind === "lightning" && item.x2 !== undefined && item.y2 !== undefined) {
        const mx = (item.x + item.x2) * 0.5 + (Math.random() - 0.5) * 18;
        const my = (item.y + item.y2) * 0.5 + (Math.random() - 0.5) * 18;
        fg.moveTo(item.x, item.y - 16)
          .lineTo(mx, my - 16)
          .lineTo(item.x2, item.y2 - 16)
          .stroke({ color: item.color, width: 3.5 * alpha, alpha });
      }
    }
    this.fx = this.fx.filter((f) => f.age < f.maxAge);

    // 4b. Animated sprite VFX update (vfx_convert, vfx_cleave, vfx_merge)
    for (let i = this.fxSprites.length - 1; i >= 0; i--) {
      const fxSp = this.fxSprites[i];
      fxSp.age += dt;
      const frac = fxSp.age / fxSp.maxAge;
      if (frac >= 1) {
        fxSp.sprite.parent?.removeChild(fxSp.sprite);
        fxSp.sprite.destroy();
        this.fxSprites.splice(i, 1);
      } else {
        const frameIdx = Math.min(fxSp.frames.length - 1, Math.floor(frac * fxSp.frames.length));
        fxSp.sprite.texture = fxSp.frames[frameIdx];
        fxSp.sprite.alpha = frac > 0.7 ? Math.max(0, (1 - frac) / 0.3) : 1;
      }
    }

    // 5. Floating popups update
    for (let i = this.popups.length - 1; i >= 0; i--) {
      const p = this.popups[i];
      p.age += dt;
      p.text.y += p.vy * dt;
      p.text.alpha = Math.max(0, 1 - p.age / p.maxAge);
      if (p.age >= p.maxAge) {
        p.text.parent?.removeChild(p.text);
        p.text.destroy();
        this.popups.splice(i, 1);
      }
    }

    // 6. Off-screen directional arrows to nearest ready Shrine & nearest Mini-Boss
    const og = this.hudOverlayLayer;
    og.clear();
    if (m.phase === "playing" && playerCmd) {
      const drawEdgePointer = (tx: number, ty: number, color: number, size = 1) => {
        const sx = (tx - this.camX) * this.camZoom + w * 0.5;
        const sy = (ty - this.camY) * this.camZoom + h * 0.5;
        if (sx > 36 && sx < w - 36 && sy > 36 && sy < h - 36) return;
        const angle = Math.atan2(sy - h * 0.5, sx - w * 0.5);
        const pad = 34;
        const ex = Math.max(pad, Math.min(w - pad, w * 0.5 + Math.cos(angle) * (w * 0.44)));
        const ey = Math.max(pad, Math.min(h - pad, h * 0.5 + Math.sin(angle) * (h * 0.44)));
        const tipX = ex + Math.cos(angle) * 12 * size;
        const tipY = ey + Math.sin(angle) * 12 * size;
        const leftX = ex + Math.cos(angle + 2.4) * 9 * size;
        const leftY = ey + Math.sin(angle + 2.4) * 9 * size;
        const rightX = ex + Math.cos(angle - 2.4) * 9 * size;
        const rightY = ey + Math.sin(angle - 2.4) * 9 * size;
        og.poly([tipX, tipY, leftX, leftY, rightX, rightY])
          .fill({ color, alpha: 0.9 })
          .stroke({ color: 0x0b0e14, width: 2 });
      };

      // Nearest ready Ascend Shrine (gold)
      let bestShrine: Landmark | null = null;
      let bestSD = Number.POSITIVE_INFINITY;
      for (const lm of m.landmarks) {
        if (lm.kind === "ascend-shrine" && lm.shrineCooldown <= 0) {
          const d = Math.hypot(lm.x - playerCmd.x, lm.y - playerCmd.y);
          if (d < bestSD) {
            bestSD = d;
            bestShrine = lm;
          }
        }
      }
      if (bestShrine) drawEdgePointer(bestShrine.x, bestShrine.y, 0xf4c430);

      // Nearest Neutral Mini-Boss (orange-red)
      let bestBoss: Unit | null = null;
      let bestBD = Number.POSITIVE_INFINITY;
      for (const u of m.units) {
        if (!u.bossId) continue;
        const d = Math.hypot(u.x - playerCmd.x, u.y - playerCmd.y);
        if (d < bestBD) {
          bestBD = d;
          bestBoss = u;
        }
      }
      if (bestBoss) drawEdgePointer(bestBoss.x, bestBoss.y, 0xf97316);

      // Nearby enemy Commanders, coloured prey (green) to threat (red); bounty leader in gold
      const myPow = Math.max(1, this.lastPowers.get(PLAYER_FACTION_ID) ?? 1);
      const nearby: { u: Unit; d: number }[] = [];
      for (const u of m.units) {
        if (!u.isCommander || u.factionId === PLAYER_FACTION_ID) continue;
        const d = Math.hypot(u.x - playerCmd.x, u.y - playerCmd.y);
        if (u.factionId === m.bountyFactionId) {
          drawEdgePointer(u.x, u.y, 0xf4c430, 1.5);
          continue;
        }
        if (d < 4200) nearby.push({ u, d });
      }
      nearby.sort((a, b) => a.d - b.d);
      for (const { u } of nearby.slice(0, 5)) {
        const ratio = (this.lastPowers.get(u.factionId) ?? 1) / myPow;
        drawEdgePointer(u.x, u.y, ArenaView.armyThreatColor(ratio), 1.15);
      }
    }

    // 7. Floating virtual joystick indicator (screen space)
    const jg = this.joystickLayer;
    jg.clear();
    if (this.joyPointerId !== null) {
      jg.circle(this.joyOriginX, this.joyOriginY, 52)
        .fill({ color: 0x0f172a, alpha: 0.25 })
        .stroke({ color: 0x22d3ee, width: 2, alpha: 0.55 });
      jg.circle(this.joyCurX, this.joyCurY, 20)
        .fill({ color: 0x22d3ee, alpha: 0.65 })
        .stroke({ color: 0xffffff, width: 2, alpha: 0.8 });
    }
  }

  destroy(): void {
    this.destroyed = true;
    this.terrain?.destroy();
    this.terrain = null;
    this.ro?.disconnect();
    this.ro = null;
    if (this.ready) this.app.destroy(true);
  }
}
