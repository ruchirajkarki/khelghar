import {
  getLevelDef,
  type Landmark,
  type MatchState,
  NEUTRAL_FACTION_ID,
  PLAYER_FACTION_ID,
  SHRINE_CAPTURE_SECONDS,
  type SimEvent,
  targetCameraZoom,
  type Unit,
  WORLD_SIZE,
} from "@khelghar/legion-claim";
import {
  Application,
  BitmapFont,
  BitmapText,
  Container,
  Graphics,
  Sprite,
  type Texture,
} from "pixi.js";
import { Joystick, type JoystickCallbacks } from "./joystick";
import { buildMarkerTextures, type MarkerTextures, WAVE_R } from "./marker-textures";
import { EMPTY_ART, isTouchDevice, type LegionArt } from "./sprites";
import { buildDecoTextures, type DecoKey, radialTexture, TerrainLayer } from "./terrain";
import { armyThreatColor, UnitLayer } from "./unit-layer";

const POPUP_FONT = "legion-claim-popup";
const POPUP_FONT_SIZE = 44;
/** The font lives in Pixi's global cache, so one install serves every match. */
let popupFontInstalled = false;
const MAX_WAVES = 48;
const MAX_ANIM_FX = 40;
/** Give up waiting for the ground after this long and start anyway. */
const PREPARE_TIMEOUT_MS = 6000;

interface Cloud {
  sprite: Sprite;
  vx: number;
  vy: number;
}

interface Mote {
  sprite: Sprite;
  vx: number;
  vy: number;
  size: number;
  phase: number;
}

/** Effects drawn as shapes: rare, or only used while a picture is missing. */
interface FxItem {
  kind: "cleave" | "pillar" | "lightning";
  x: number;
  y: number;
  x2?: number;
  y2?: number;
  radius: number;
  color: number;
  age: number;
  maxAge: number;
}

interface Wave {
  sprite: Sprite;
  radius: number;
  age: number;
  maxAge: number;
}

interface AnimatedFx {
  sprite: Sprite;
  frames: Texture[];
  age: number;
  maxAge: number;
}

interface Popup {
  text: BitmapText;
  age: number;
}

/** What the view needs to know about the armies; worked out once per sim step. */
interface Census {
  elapsed: number;
  powers: Map<string, number>;
  commanders: Unit[];
  bosses: Unit[];
  player: Unit | null;
  killer: Unit | null;
  playerCount: number;
  playerMaxLevel: number;
}

/**
 * Lowers the canvas resolution, then hides clouds and dust, when a device can't
 * keep up. A step that doesn't help is taken back: the screen itself may be
 * capped (a phone saving battery), and then a blurrier picture gains nothing.
 */
class QualityGovernor {
  level = 0;
  private frames = 0;
  private total = 0;
  private slowWindows = 0;
  private before = 0;
  private settled = false;

  /** Feed one frame time; true when `level` changed. */
  sample(dt: number): boolean {
    if (this.settled || dt <= 0 || dt > 0.25) return false;
    this.total += dt;
    if (++this.frames < 50) return false;
    const avg = this.total / this.frames;
    this.frames = 0;
    this.total = 0;
    if (this.before > 0) {
      const helped = avg < this.before * 0.92;
      this.before = 0;
      if (!helped) {
        this.level--;
        this.settled = true;
        return true;
      }
    }
    this.slowWindows = avg > 1 / 46 ? this.slowWindows + 1 : 0;
    if (this.slowWindows < 2 || this.level >= 3) return false;
    this.slowWindows = 0;
    this.before = avg;
    this.level++;
    return true;
  }
}

/** PixiJS renderer for the Legion Claim arena. */
export class ArenaView {
  private readonly app = new Application();
  private readonly touch = isTouchDevice();
  private ready = false;
  private destroyed = false;

  private readonly world = new Container();
  private readonly cloudLayer = new Container();
  private readonly moteLayer = new Container();
  private readonly landmarkLayer = new Container();
  private readonly landmarkGfx = new Graphics();
  private readonly waveLayer = new Container();
  private readonly fxLayer = new Graphics();
  private readonly fxSpriteLayer = new Container();
  private readonly popupLayer = new Container();
  private readonly arrowLayer = new Container();
  private vignette: Sprite | null = null;

  private art: LegionArt = EMPTY_ART;
  private markers: MarkerTextures | null = null;
  private decoTex: Record<DecoKey, Texture> | null = null;
  private terrain: TerrainLayer | null = null;
  private units: UnitLayer | null = null;
  private joystick: Joystick | null = null;
  private ro: ResizeObserver | null = null;
  private needsResize = false;

  private readonly clouds: Cloud[] = [];
  private readonly motes: Mote[] = [];
  private landmarkSpritesBuilt = false;
  private readonly shrineSprites = new Map<number, Sprite>();
  private fx: FxItem[] = [];
  private fxDrawn = false;
  private readonly waves: Wave[] = [];
  private readonly wavePool: Sprite[] = [];
  private readonly fxSprites: AnimatedFx[] = [];
  private readonly fxPool: Sprite[] = [];
  private readonly popups: Popup[] = [];
  private readonly popupPool: BitmapText[] = [];
  private readonly arrows: Graphics[] = [];
  private arrowsUsed = 0;
  private readonly quality = new QualityGovernor();
  private census: Census | null = null;

  // Camera state
  private camX = WORLD_SIZE / 2;
  private camY = WORLD_SIZE / 2;
  private camZoom = 0.85;
  private shakeAmp = 0;
  private shakeTime = 0;

  constructor(
    private readonly host: HTMLElement,
    private readonly callbacks: JoystickCallbacks,
  ) {}

  /**
   * Set everything up for a match: canvas, textures on the graphics card, and
   * the ground around your Commander. Nothing is shown half-finished; the page
   * keeps its loading screen up until this resolves. False if torn down meanwhile.
   */
  async prepare(m: MatchState, art: LegionArt): Promise<boolean> {
    await this.app.init({
      // Sprites have soft edges of their own; smoothing only costs phones frames
      antialias: !this.touch,
      autoDensity: true,
      autoStart: false,
      powerPreference: "high-performance",
      resolution: this.resolution(),
      backgroundColor: 0x161920,
      width: Math.max(1, this.host.clientWidth),
      height: Math.max(1, this.host.clientHeight),
    });
    if (this.destroyed) {
      this.app.destroy(true);
      return false;
    }
    this.ready = true;
    this.art = art;

    const canvas = this.app.canvas;
    canvas.style.width = "100%";
    canvas.style.height = "100%";
    canvas.style.display = "block";
    canvas.style.touchAction = "none";
    this.host.replaceChildren(canvas);
    // Input is handled by the joystick; Pixi needn't search the scene for clicks
    this.app.stage.eventMode = "none";

    this.markers = buildMarkerTextures();
    this.decoTex = buildDecoTextures(this.app.renderer, art.textures);
    this.terrain = new TerrainLayer(m, this.decoTex, this.touch ? 30 : 56);
    this.units = new UnitLayer(art, this.markers);
    if (!popupFontInstalled) {
      popupFontInstalled = true;
      BitmapFont.install({
        name: POPUP_FONT,
        chars: [["a", "z"], ["A", "Z"], ["0", "9"], " +-!().,'"],
        style: {
          fontFamily: "sans-serif",
          fontSize: POPUP_FONT_SIZE,
          fontWeight: "800",
          fill: 0xffffff,
          stroke: { color: 0x0b0e14, width: 9 },
        },
      });
    }

    this.world.addChild(
      this.terrain.root,
      this.cloudLayer,
      this.landmarkLayer,
      this.landmarkGfx,
      this.units.root,
      this.waveLayer,
      this.fxLayer,
      this.fxSpriteLayer,
      this.moteLayer,
      this.popupLayer,
    );
    this.joystick = new Joystick(canvas, this.callbacks);
    this.vignette = new Sprite(radialTexture(256, "rgba(0,0,0,0)", "rgba(4,6,10,0.62)"));
    this.app.stage.addChild(this.world, this.vignette, this.arrowLayer, this.joystick.view);

    const start = this.count(m).player;
    if (start) {
      this.camX = start.x;
      this.camY = start.y;
    }
    this.camZoom = this.wantedZoom(m);
    this.buildAtmosphere(this.markers.dot);
    this.ro = new ResizeObserver(() => {
      this.needsResize = true;
    });
    this.ro.observe(this.host);
    this.resize();

    // Send the big pictures to the graphics card now, not on first sight
    const renderer = this.app.renderer;
    if ("texture" in renderer && "initSource" in renderer.texture) {
      for (const source of new Set(Object.values(art.textures).map((t) => t.source))) {
        renderer.texture.initSource(source);
      }
    }

    const deadline = performance.now() + PREPARE_TIMEOUT_MS;
    while (!this.destroyed && performance.now() < deadline) {
      const { halfW, halfH } = this.viewHalf();
      const box = [
        this.camX - halfW,
        this.camY - halfH,
        this.camX + halfW,
        this.camY + halfH,
      ] as const;
      this.terrain?.update(...box);
      if (this.terrain?.covers(...box)) break;
      await new Promise((done) => setTimeout(done, 8));
    }
    if (this.destroyed) return false;
    this.render(m, 0, 1, null);
    return true;
  }

  /** Canvas px per CSS px: sharp, but never more pixels than the device can fill. */
  private resolution(): number {
    const w = Math.max(1, this.host.clientWidth);
    const h = Math.max(1, this.host.clientHeight);
    const budget = this.touch ? 1.5e6 : 4e6;
    const sharp = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(budget / (w * h)));
    return Math.max(0.75, sharp * 0.8 ** Math.min(2, this.quality.level));
  }

  private resize(): void {
    this.needsResize = false;
    const w = Math.max(1, this.host.clientWidth);
    const h = Math.max(1, this.host.clientHeight);
    this.app.renderer.resize(w, h, this.resolution());
    if (this.vignette) {
      // Overscan so the dark rim sits at the screen corners, not mid-edge
      this.vignette.setSize(w * 1.42, h * 1.42);
      this.vignette.position.set(-w * 0.21, -h * 0.21);
    }
  }

  /** Half the visible world, in world px. */
  private viewHalf(): { halfW: number; halfH: number } {
    const { width, height } = this.app.screen;
    return { halfW: width / this.camZoom / 2, halfH: height / this.camZoom / 2 };
  }

  private wantedZoom(m: MatchState): number {
    if (m.phase === "defeat-cinematic") return 0.42;
    const c = this.count(m);
    // Quantised so every single recruit or loss doesn't nudge the view
    return Math.round(targetCameraZoom(c.playerCount, c.playerMaxLevel) * 25) / 25;
  }

  /** One pass over the units per sim step, shared by everything drawn. */
  private count(m: MatchState): Census {
    if (this.census?.elapsed === m.elapsed) return this.census;
    const c: Census = {
      elapsed: m.elapsed,
      powers: new Map(),
      commanders: [],
      bosses: [],
      player: null,
      killer: null,
      playerCount: 0,
      playerMaxLevel: 1,
    };
    for (const u of m.units) {
      if (u.bossId) c.bosses.push(u);
      if (u.isCommander) {
        c.commanders.push(u);
        if (u.factionId === PLAYER_FACTION_ID) c.player = u;
        else if (u.factionId === m.killerFactionId) c.killer = u;
      }
      if (u.factionId === PLAYER_FACTION_ID) {
        c.playerCount++;
        if (u.level > c.playerMaxLevel) c.playerMaxLevel = u.level;
      }
      if (u.factionId === NEUTRAL_FACTION_ID || u.state === "CONVERTING") continue;
      const power = getLevelDef(u.level).powerValue * (u.isCommander ? 1.8 : 1);
      c.powers.set(u.factionId, (c.powers.get(u.factionId) ?? 0) + power);
    }
    this.census = c;
    return c;
  }

  private buildAtmosphere(dot: Texture): void {
    const cloudTex = radialTexture(128, "rgba(0,0,0,0.55)", "rgba(0,0,0,0)");
    for (let i = 0; i < (this.touch ? 5 : 9); i++) {
      const sprite = new Sprite(cloudTex);
      sprite.anchor.set(0.5);
      const w = 900 + Math.random() * 900;
      sprite.setSize(w, w * (0.45 + Math.random() * 0.25));
      sprite.alpha = 0.16 + Math.random() * 0.1;
      sprite.position.set(
        this.camX + (Math.random() - 0.5) * 4000,
        this.camY + (Math.random() - 0.5) * 3000,
      );
      this.cloudLayer.addChild(sprite);
      this.clouds.push({ sprite, vx: 26 + Math.random() * 14, vy: 8 + Math.random() * 6 });
    }
    for (let i = 0; i < (this.touch ? 36 : 90); i++) {
      const sprite = new Sprite(dot);
      sprite.anchor.set(0.5);
      sprite.position.set(
        this.camX + (Math.random() - 0.5) * 3000,
        this.camY + (Math.random() - 0.5) * 2000,
      );
      this.moteLayer.addChild(sprite);
      this.motes.push({
        sprite,
        vx: 8 + Math.random() * 16,
        vy: -6 - Math.random() * 12,
        size: 1 + Math.random() * 2.2,
        phase: Math.random() * Math.PI * 2,
      });
    }
  }

  /** Clouds and floating dust wrap around the camera so the air always moves. */
  private updateAtmosphere(dt: number, halfW: number, halfH: number, nowSec: number): void {
    const wrap = (sp: Sprite, spanX: number, spanY: number) => {
      if (sp.x > this.camX + spanX / 2) sp.x -= spanX;
      if (sp.x < this.camX - spanX / 2) sp.x += spanX;
      if (sp.y > this.camY + spanY / 2) sp.y -= spanY;
      if (sp.y < this.camY - spanY / 2) sp.y += spanY;
    };
    for (const c of this.clouds) {
      c.sprite.x += c.vx * dt;
      c.sprite.y += c.vy * dt;
      wrap(c.sprite, halfW * 2 + 2400, halfH * 2 + 1800);
    }
    const centre = Math.hypot(this.camX - WORLD_SIZE / 2, this.camY - WORLD_SIZE / 2);
    const ember = centre < WORLD_SIZE * 0.2;
    for (const p of this.motes) {
      const sp = p.sprite;
      sp.x += (p.vx + Math.sin(nowSec * 0.7 + p.phase) * 10) * dt;
      sp.y += p.vy * dt;
      wrap(sp, halfW * 2 + 200, halfH * 2 + 200);
      sp.setSize((p.size * 2.4) / Math.max(0.4, this.camZoom));
      sp.tint = ember ? 0xf97316 : 0xf5f0dc;
      sp.alpha = (0.35 + 0.35 * Math.sin(nowSec * 2 + p.phase)) * (ember ? 0.7 : 0.4);
    }
  }

  private popup(x: number, y: number, label: string, color: number, size = 14): void {
    if (!this.ready || this.popups.length > (this.touch ? 14 : 28)) return;
    let text = this.popupPool.pop();
    if (!text) {
      text = new BitmapText({
        text: label,
        style: { fontFamily: POPUP_FONT, fontSize: POPUP_FONT_SIZE },
        anchor: 0.5,
      });
      this.popupLayer.addChild(text);
    }
    text.text = label;
    text.tint = color;
    text.alpha = 1;
    text.visible = true;
    text.scale.set(size / POPUP_FONT_SIZE);
    text.position.set(x, y - 34);
    this.popups.push({ text, age: 0 });
  }

  private wave(x: number, y: number, radius: number, color: number, maxAge: number): void {
    if (!this.markers || this.waves.length >= MAX_WAVES) return;
    let sprite = this.wavePool.pop();
    if (!sprite) {
      sprite = new Sprite(this.markers.wave);
      sprite.anchor.set(0.5);
      this.waveLayer.addChild(sprite);
    }
    sprite.visible = true;
    sprite.tint = color;
    sprite.position.set(x, y);
    this.waves.push({ sprite, radius, age: 0, maxAge });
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
    if (this.fxSprites.length >= MAX_ANIM_FX) return true;
    let sprite = this.fxPool.pop();
    if (!sprite) {
      sprite = new Sprite();
      this.fxSpriteLayer.addChild(sprite);
    }
    sprite.visible = true;
    sprite.alpha = 1;
    sprite.texture = frames[0];
    sprite.anchor.set(0.5, anchorY);
    sprite.scale.set(height / Math.max(1, frames[0].height));
    sprite.position.set(x, y);
    this.fxSprites.push({ sprite, frames, age: 0, maxAge });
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
          this.wave(ev.x, ev.y, 38, ev.color, 0.55);
        }
      } else if (ev.type === "convert-done") {
        if (!this.isNearCamera(ev.x, ev.y, 820)) continue;
        this.wave(ev.x, ev.y, 56, ev.color, 0.45);
        if (ev.factionId === PLAYER_FACTION_ID) {
          this.popup(ev.x, ev.y, "+1 CLAIMED", 0x22d3ee, 13);
        }
      } else if (ev.type === "streak") {
        if (ev.factionId !== PLAYER_FACTION_ID) continue;
        this.popup(
          ev.x,
          ev.y - 30,
          `x${ev.count} CLAIM STREAK!`,
          0xf4c430,
          16 + Math.min(10, ev.count / 5),
        );
        this.wave(ev.x, ev.y, 120, 0xf4c430, 0.6);
      } else if (ev.type === "bounty") {
        if (!this.isNearCamera(ev.x, ev.y, 1200)) continue;
        this.popup(ev.x, ev.y - 40, `BOUNTY! +${ev.reward}`, 0xf4c430, 22);
        this.wave(ev.x, ev.y, 260, 0xf4c430, 1);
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
          this.popup(ev.x, ev.y - 14, `ASCENDED Lv ${lvl}!`, 0xf4c430, 17);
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
          this.popup(ev.x, ev.y, "CRIT!", 0xf4c430, 13);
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
        this.wave(ev.x, ev.y, 190, ev.type === "commander-killed" ? ev.killerColor : 0xf4c430, 0.9);
        if (this.isNearCamera(ev.x, ev.y, 420)) {
          this.shakeAmp = Math.max(this.shakeAmp, 3);
        }
        if (ev.type === "commander-killed") {
          this.popup(ev.x, ev.y - 20, `LEGION CLAIMED (+${ev.absorbedCount})`, ev.killerColor, 19);
        } else {
          this.popup(ev.x, ev.y - 20, `${ev.bossName.toUpperCase()} SLAIN!`, 0xf4c430, 18);
        }
      } else if (ev.type === "surge") {
        if (!this.isNearCamera(ev.x, ev.y, 760)) continue;
        this.wave(ev.x, ev.y, 95, 0x22d3ee, 0.45);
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

  private updateEffects(dt: number): void {
    for (let i = this.waves.length - 1; i >= 0; i--) {
      const w = this.waves[i];
      w.age += dt;
      const t = w.age / w.maxAge;
      if (t >= 1) {
        w.sprite.visible = false;
        this.wavePool.push(w.sprite);
        this.waves.splice(i, 1);
      } else {
        w.sprite.alpha = 1 - t;
        w.sprite.scale.set((w.radius * (0.3 + 0.7 * t)) / WAVE_R);
      }
    }

    for (let i = this.fxSprites.length - 1; i >= 0; i--) {
      const f = this.fxSprites[i];
      f.age += dt;
      const t = f.age / f.maxAge;
      if (t >= 1) {
        f.sprite.visible = false;
        this.fxPool.push(f.sprite);
        this.fxSprites.splice(i, 1);
      } else {
        f.sprite.texture = f.frames[Math.min(f.frames.length - 1, Math.floor(t * f.frames.length))];
        f.sprite.alpha = t > 0.7 ? (1 - t) / 0.3 : 1;
      }
    }

    for (let i = this.popups.length - 1; i >= 0; i--) {
      const p = this.popups[i];
      p.age += dt;
      p.text.y -= 46 * dt;
      p.text.alpha = Math.max(0, 1 - p.age / 0.95);
      if (p.age >= 0.95) {
        p.text.visible = false;
        this.popupPool.push(p.text);
        this.popups.splice(i, 1);
      }
    }

    if (this.fx.length === 0 && !this.fxDrawn) return;
    const g = this.fxLayer;
    g.clear();
    for (const item of this.fx) {
      item.age += dt;
      const t = Math.min(1, item.age / item.maxAge);
      const alpha = 1 - t;
      const { x, y, radius, color } = item;
      if (item.kind === "cleave") {
        g.arc(x, y - 12, radius, -1 + t * 0.4, 1 + t * 0.4).stroke({
          color,
          width: 5 * alpha,
          alpha,
        });
      } else if (item.kind === "pillar") {
        const w = radius * (1 - t * 0.5);
        g.rect(x - w * 0.5, y - 240, w, 250).fill({ color, alpha: alpha * 0.42 });
      } else if (item.x2 !== undefined && item.y2 !== undefined) {
        const mx = (x + item.x2) * 0.5 + (Math.random() - 0.5) * 18;
        const my = (y + item.y2) * 0.5 + (Math.random() - 0.5) * 18;
        g.moveTo(x, y - 16)
          .lineTo(mx, my - 16)
          .lineTo(item.x2, item.y2 - 16)
          .stroke({ color, width: 3.5 * alpha, alpha });
      }
    }
    this.fxDrawn = this.fx.length > 0;
    this.fx = this.fx.filter((f) => f.age < f.maxAge);
  }

  /** Arrow at the screen edge toward something out of view. */
  private pointAt(tx: number, ty: number, color: number, size = 1): void {
    const { width: w, height: h } = this.app.screen;
    const sx = (tx - this.camX) * this.camZoom + w * 0.5;
    const sy = (ty - this.camY) * this.camZoom + h * 0.5;
    if (sx > 36 && sx < w - 36 && sy > 36 && sy < h - 36) return;
    let g = this.arrows[this.arrowsUsed];
    if (!g) {
      const x = Math.cos(2.4) * 9;
      const y = Math.sin(2.4) * 9;
      g = new Graphics()
        .poly([12, 0, x, y, x, -y])
        .fill({ color: 0xffffff, alpha: 0.9 })
        .stroke({ color: 0x0b0e14, width: 2 });
      this.arrows.push(g);
      this.arrowLayer.addChild(g);
    }
    this.arrowsUsed++;
    const angle = Math.atan2(sy - h * 0.5, sx - w * 0.5);
    g.visible = true;
    g.tint = color;
    g.scale.set(size);
    g.rotation = angle;
    g.position.set(
      Math.max(34, Math.min(w - 34, w * 0.5 + Math.cos(angle) * w * 0.44)),
      Math.max(34, Math.min(h - 34, h * 0.5 + Math.sin(angle) * h * 0.44)),
    );
  }

  private updateArrows(m: MatchState, c: Census): void {
    this.arrowsUsed = 0;
    const me = c.player;
    if (m.phase === "playing" && me) {
      const away = (p: { x: number; y: number }) => Math.hypot(p.x - me.x, p.y - me.y);
      const nearest = <T extends { x: number; y: number }>(list: readonly T[]): T | null => {
        let best: T | null = null;
        for (const p of list) if (!best || away(p) < away(best)) best = p;
        return best;
      };
      const shrine = nearest(
        m.landmarks.filter((lm) => lm.kind === "ascend-shrine" && lm.shrineCooldown <= 0),
      );
      if (shrine) this.pointAt(shrine.x, shrine.y, 0xf4c430);
      const boss = nearest(c.bosses);
      if (boss) this.pointAt(boss.x, boss.y, 0xf97316);

      // Enemy Commanders, coloured prey (green) to threat (red); bounty leader in gold
      const mine = Math.max(1, c.powers.get(PLAYER_FACTION_ID) ?? 1);
      const nearby: Unit[] = [];
      for (const u of c.commanders) {
        if (u.factionId === PLAYER_FACTION_ID) continue;
        if (u.factionId === m.bountyFactionId) this.pointAt(u.x, u.y, 0xf4c430, 1.5);
        else if (away(u) < 4200) nearby.push(u);
      }
      nearby.sort((a, b) => away(a) - away(b));
      for (const u of nearby.slice(0, this.touch ? 3 : 5)) {
        this.pointAt(u.x, u.y, armyThreatColor((c.powers.get(u.factionId) ?? 1) / mine), 1.15);
      }
    }
    for (let i = this.arrowsUsed; i < this.arrows.length; i++) this.arrows[i].visible = false;
  }

  /** Call right before each fixed sim step so render() can interpolate. */
  capturePrev(): void {
    this.units?.capturePrev();
  }

  /**
   * Draw one frame. `alpha` is the fraction of a sim step since the last one
   * (0..1); `player` is where to draw your Commander.
   */
  render(m: MatchState, dt: number, alpha: number, player: { x: number; y: number } | null): void {
    if (!this.ready || this.destroyed || !this.units) return;
    if (this.quality.sample(dt)) {
      this.needsResize = true;
      const extras = this.quality.level < 2;
      this.cloudLayer.visible = extras;
      this.moteLayer.visible = extras;
    }
    if (this.needsResize) this.resize();

    const c = this.count(m);
    const focus = player ?? c.player ?? c.killer;
    if (focus) {
      // Close behind your own Commander, a slow pan when it flies to your killer
      const follow = 1 - Math.exp(-dt * (c.player ? 9 : 4));
      if (Math.hypot(focus.x - this.camX, focus.y - this.camY) > 2600) {
        this.camX = focus.x;
        this.camY = focus.y;
      }
      this.camX += (focus.x - this.camX) * follow;
      this.camY += (focus.y - this.camY) * follow;
    }
    this.camZoom += (this.wantedZoom(m) - this.camZoom) * (1 - Math.exp(-dt * 1.2));

    // Rare, gentle shake: a smooth wobble that decays by time, not by frame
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
    const { width, height } = this.app.screen;
    this.world.scale.set(this.camZoom);
    this.world.position.set(
      width * 0.5 - this.camX * this.camZoom + sx,
      height * 0.5 - this.camY * this.camZoom + sy,
    );

    const { halfW, halfH } = this.viewHalf();
    const nowSec = performance.now() / 1000;
    this.terrain?.update(
      this.camX - halfW - 40,
      this.camY - halfH - 40,
      this.camX + halfW + 40,
      this.camY + halfH + 40,
    );
    if (this.quality.level < 2) this.updateAtmosphere(dt, halfW, halfH, nowSec);
    this.drawLandmarks(m.landmarks, m, halfW, halfH, nowSec);
    this.units.render({
      m,
      dt,
      alpha,
      nowSec,
      camX: this.camX,
      camY: this.camY,
      halfW: halfW + 120,
      halfH: halfH + 160,
      powers: c.powers,
      playerMaxLevel: c.playerMaxLevel,
      player,
    });
    this.updateEffects(dt);
    this.updateArrows(m, c);
    this.app.renderer.render(this.app.stage);
  }

  destroy(): void {
    this.destroyed = true;
    this.ro?.disconnect();
    this.ro = null;
    if (!this.ready) return;
    this.ready = false;
    this.joystick?.destroy();
    this.terrain?.destroy();
    this.terrain = null;
    this.app.destroy(true);
    this.markers?.destroy();
  }
}
