/**
 * The Legion Claim ground as PixiJS sprites. Chunks near the camera are painted
 * by a web worker (`terrain-worker.ts`), so walking never stalls the game while
 * new ground is drawn; a blurry picture of the whole world lies underneath in
 * case you outrun it. Browsers without OffscreenCanvas paint on the page, one
 * chunk per frame. Painting itself: `terrain-bake.ts`.
 *
 * Crisp decoration sprites (rocks, bushes, bones...) are scattered per chunk on
 * top. They use `deco_*` atlas art when present, else procedural textures.
 */
import { type MatchState, NEUTRAL_FACTION_ID, WORLD_SIZE } from "@khelghar/legion-claim";
import { Container, Graphics, ImageSource, type Renderer, Sprite, Texture } from "pixi.js";
import {
  type BakeReply,
  type BakeRequest,
  bakeChunk,
  bakeOverview,
  type Canvas,
  CHUNK,
  DECO_KEYS,
  type DecoItem,
  type DecoKey,
  type Feature,
} from "./terrain-bake";

export type { DecoKey } from "./terrain-bake";

const LAST_CHUNK = Math.ceil(WORLD_SIZE / CHUNK) - 1;
/** Chunks the worker may have in hand at once; few, so the nearest always goes first. */
const MAX_IN_FLIGHT = 2;

const INK = 0x14110f;

function drawDeco(key: DecoKey): Graphics {
  const g = new Graphics();
  const shadow = (w: number, h = w * 0.3) =>
    g.ellipse(0, 2, w, h).fill({ color: 0x000000, alpha: 0.28 });
  switch (key) {
    case "rock_a":
      shadow(22);
      g.poly([-20, 0, -16, -14, -4, -22, 12, -18, 20, -6, 16, 2])
        .fill({ color: 0x6f6a62 })
        .stroke({ color: INK, width: 2.5 });
      g.poly([-12, -12, -3, -19, 9, -15, 2, -8]).fill({ color: 0x9a948a });
      break;
    case "rock_b":
      shadow(14);
      g.poly([-12, 0, -9, -10, 2, -13, 12, -6, 10, 2])
        .fill({ color: 0x5f5b55 })
        .stroke({ color: INK, width: 2 });
      g.poly([-6, -8, 2, -11, 7, -6]).fill({ color: 0x8a857c });
      break;
    case "rock_c":
      shadow(30);
      g.poly([-30, 0, -26, -18, -10, -30, 10, -28, 26, -16, 30, 0])
        .fill({ color: 0x5a5650 })
        .stroke({ color: INK, width: 3 });
      g.poly([-18, -18, -6, -26, 8, -24, -2, -14]).fill({ color: 0x86817a });
      g.circle(14, -10, 5).fill({ color: 0x5c7a3e, alpha: 0.8 });
      break;
    case "bush_a":
      shadow(24);
      for (const [x, y, r, c] of [
        [-12, -10, 12, 0x2f5226],
        [10, -11, 13, 0x2f5226],
        [0, -20, 14, 0x3b6a2e],
        [-4, -8, 11, 0x467a34],
      ] as const) {
        g.circle(x, y, r).fill({ color: c }).stroke({ color: INK, width: 2 });
      }
      g.circle(-2, -22, 4).fill({ color: 0x74a85a, alpha: 0.8 });
      break;
    case "bush_b":
      shadow(18);
      for (const [x, y, r, c] of [
        [-8, -8, 10, 0x55602c],
        [8, -9, 10, 0x55602c],
        [0, -16, 11, 0x6b7436],
      ] as const) {
        g.circle(x, y, r).fill({ color: c }).stroke({ color: INK, width: 2 });
      }
      g.circle(4, -10, 2.2).fill({ color: 0xc0392b });
      g.circle(-5, -14, 2.2).fill({ color: 0xc0392b });
      break;
    case "skull":
      shadow(10);
      g.circle(0, -8, 8).fill({ color: 0xe8e0cc }).stroke({ color: INK, width: 2 });
      g.rect(-5, -3, 10, 5).fill({ color: 0xe8e0cc }).stroke({ color: INK, width: 1.5 });
      g.circle(-3, -9, 2.2).fill({ color: INK });
      g.circle(3, -9, 2.2).fill({ color: INK });
      break;
    case "bones":
      shadow(16);
      g.roundRect(-16, -4, 32, 4, 2).fill({ color: 0xded5bf }).stroke({ color: INK, width: 1.5 });
      g.roundRect(-4, -14, 4, 20, 2).fill({ color: 0xd6ccb4 }).stroke({ color: INK, width: 1.5 });
      g.circle(10, -8, 5).fill({ color: 0xe8e0cc }).stroke({ color: INK, width: 1.5 });
      break;
    case "sword":
      shadow(8, 3);
      g.poly([-2, 0, 2, 0, 2, -26, 0, -30, -2, -26])
        .fill({ color: 0xb8c0c8 })
        .stroke({ color: INK, width: 1.5 });
      g.rect(-7, -27, 14, 3).fill({ color: 0x8a6a3a }).stroke({ color: INK, width: 1.2 });
      g.rect(-1.5, -36, 3, 9).fill({ color: 0x5a4024 });
      break;
    case "stump":
      shadow(16);
      g.rect(-12, -14, 24, 14).fill({ color: 0x5a4028 }).stroke({ color: INK, width: 2 });
      g.ellipse(0, -14, 12, 5).fill({ color: 0xb08a5a }).stroke({ color: INK, width: 2 });
      g.ellipse(0, -14, 6, 2.5).stroke({ color: 0x7a5a36, width: 1 });
      break;
    case "mushroom":
      shadow(10);
      for (const [x, s] of [
        [-5, 1],
        [5, 0.7],
      ] as const) {
        g.rect(x - 1.5 * s, -8 * s, 3 * s, 8 * s).fill({ color: 0xeee6d0 });
        g.ellipse(x, -9 * s, 7 * s, 4.5 * s)
          .fill({ color: 0xb23a48 })
          .stroke({ color: INK, width: 1.5 });
        g.circle(x - 2 * s, -10 * s, 1.2 * s).fill({ color: 0xffffff });
      }
      break;
    case "flowers":
      for (let i = 0; i < 7; i++) {
        const a = i * 2.4;
        const x = Math.cos(a) * (4 + i * 1.6);
        const y = Math.sin(a) * (3 + i) - 4;
        g.moveTo(x, y + 6)
          .lineTo(x, y)
          .stroke({ color: 0x3f6b2e, width: 1.4 });
        g.circle(x, y, 2.6).fill({ color: [0xf4f1de, 0xf2cc5b, 0xe07a9a][i % 3] });
      }
      break;
    case "banner":
      shadow(8, 3);
      g.rect(-1.5, -48, 3, 48).fill({ color: 0x4a3420 }).stroke({ color: INK, width: 1 });
      g.poly([1.5, -46, 22, -42, 18, -34, 22, -26, 1.5, -28])
        .fill({ color: 0x7f1d1d })
        .stroke({ color: INK, width: 1.5 });
      break;
    case "camp":
      // Two hide tents, a log ring and a cold fire pit (the fire glow is animated separately)
      g.ellipse(0, 6, 70, 22).fill({ color: 0x000000, alpha: 0.22 });
      g.poly([-62, 0, -38, -40, -14, 0])
        .fill({ color: 0x8a6a44 })
        .stroke({ color: INK, width: 2.5 });
      g.poly([-38, -40, -30, 0, -46, 0]).fill({ color: 0x5c432a });
      g.poly([18, 4, 44, -44, 70, 4]).fill({ color: 0x7a5c3a }).stroke({ color: INK, width: 2.5 });
      g.poly([44, -44, 52, 4, 36, 4]).fill({ color: 0x4e3a24 });
      g.circle(0, 10, 13).fill({ color: 0x2a221c }).stroke({ color: 0x6b6458, width: 4 });
      g.roundRect(-20, 22, 40, 7, 3).fill({ color: 0x6b4a2a }).stroke({ color: INK, width: 1.5 });
      break;
  }
  return g;
}

export function buildDecoTextures(
  renderer: Renderer,
  art: Record<string, Texture>,
): Record<DecoKey, Texture> {
  const out = {} as Record<DecoKey, Texture>;
  for (const key of DECO_KEYS) {
    const painted = art[`deco_${key}`] ?? (key === "camp" ? art.prop_camp : undefined);
    if (painted) {
      out[key] = painted;
      continue;
    }
    const g = drawDeco(key);
    out[key] = renderer.generateTexture({ target: g, resolution: 2, antialias: true });
    g.destroy();
  }
  return out;
}

interface ChunkEntry {
  sprite: Sprite;
  decor: Container;
  lastUsed: number;
}

interface Baked {
  cx: number;
  cy: number;
  image: ImageBitmap | Canvas;
  deco: DecoItem[];
}

const chunkId = (cx: number, cy: number) => cy * (LAST_CHUNK + 1) + cx;

function imageTexture(image: ImageBitmap | Canvas): Texture {
  return new Texture({
    source: new ImageSource({ resource: image, alphaMode: "no-premultiply-alpha" }),
  });
}

/** Free a texture made by `imageTexture`, including the bitmap behind it. */
function freeImageSprite(sp: Sprite): void {
  const image = sp.texture.source.resource;
  sp.destroy({ texture: true, textureSource: true });
  if (typeof ImageBitmap !== "undefined" && image instanceof ImageBitmap) image.close();
}

/**
 * Camera-culled terrain. Add `root` to the world below the units and call
 * `update` every frame.
 */
export class TerrainLayer {
  /** Its own render group: the ground is only re-sent to the GPU when chunks change. */
  readonly root = new Container({ isRenderGroup: true });
  private readonly ground = new Container();
  private readonly decor = new Container();
  private readonly chunks = new Map<number, ChunkEntry>();
  private readonly features: Feature[] = [];
  private readonly pending = new Set<number>();
  private readonly arrived: Baked[] = [];
  private overview: Sprite | null = null;
  private worker: Worker | null = null;
  private frame = 0;
  private lastView = "";

  constructor(
    m: MatchState,
    private readonly deco: Record<DecoKey, Texture>,
    private readonly maxChunks: number,
  ) {
    for (const u of m.units) {
      if (u.bossId && u.factionId === NEUTRAL_FACTION_ID) {
        this.features.push({ kind: "scar", x: u.x, y: u.y, r: 260 + u.radius * 3 });
      }
    }
    for (const lm of m.landmarks) {
      if (lm.kind === "camp") this.features.push({ kind: "camp", x: lm.x, y: lm.y, r: 190 });
      else if (lm.kind === "ascend-shrine") {
        this.features.push({ kind: "plaza", x: lm.x, y: lm.y, r: lm.radius + 70 });
      }
    }
    this.root.addChild(this.ground, this.decor);
    this.startWorker();
    if (!this.worker) this.setOverview(bakeOverview(this.features));
  }

  private startWorker(): void {
    if (typeof Worker === "undefined" || typeof OffscreenCanvas === "undefined") return;
    try {
      // Safari had OffscreenCanvas without a 2D context for a while
      if (!new OffscreenCanvas(1, 1).getContext("2d")) return;
      const worker = new Worker(new URL("./terrain-worker.ts", import.meta.url), {
        type: "module",
      });
      worker.onmessage = (ev: MessageEvent<BakeReply>) => {
        const msg = ev.data;
        if (msg.type === "overview") this.setOverview(msg.image);
        else this.arrived.push(msg);
      };
      worker.onerror = () => {
        // Paint on the page instead
        worker.terminate();
        this.worker = null;
        this.pending.clear();
      };
      this.worker = worker;
      this.post({ type: "init", features: this.features });
      this.post({ type: "overview" });
    } catch {
      this.worker = null;
    }
  }

  private post(msg: BakeRequest): void {
    this.worker?.postMessage(msg);
  }

  private setOverview(image: ImageBitmap | Canvas): void {
    const sp = new Sprite(imageTexture(image));
    sp.width = WORLD_SIZE;
    sp.height = WORLD_SIZE;
    this.overview = sp;
    this.root.addChildAt(sp, 0);
  }

  /** True once every chunk touching this box is painted. */
  covers(left: number, top: number, right: number, bottom: number): boolean {
    const [cx0, cy0, cx1, cy1] = chunkBox(left, top, right, bottom);
    for (let cy = cy0; cy <= cy1; cy++) {
      for (let cx = cx0; cx <= cx1; cx++) if (!this.chunks.has(chunkId(cx, cy))) return false;
    }
    return true;
  }

  /**
   * Show the chunks in view, order missing ones (plus a margin, so ground is
   * ready before you reach it) nearest first, and add at most one new chunk.
   */
  update(left: number, top: number, right: number, bottom: number): void {
    this.frame++;
    const next = this.arrived.shift();
    if (next) this.add(next);

    const view = chunkBox(left, top, right, bottom);
    const viewKey = view.join();
    if (viewKey !== this.lastView || next) {
      this.lastView = viewKey;
      const [cx0, cy0, cx1, cy1] = view;
      for (const [id, c] of this.chunks) {
        const cx = id % (LAST_CHUNK + 1);
        const cy = Math.floor(id / (LAST_CHUNK + 1));
        const on = cx >= cx0 && cx <= cx1 && cy >= cy0 && cy <= cy1;
        c.sprite.visible = on;
        c.decor.visible = on;
      }
    }

    const margin = CHUNK * 0.75;
    const [cx0, cy0, cx1, cy1] = chunkBox(
      left - margin,
      top - margin,
      right + margin,
      bottom + margin,
    );
    const mx = (left + right) / 2 / CHUNK - 0.5;
    const my = (top + bottom) / 2 / CHUNK - 0.5;
    const free = this.pending.size < (this.worker ? MAX_IN_FLIGHT : 1);
    let bestD = Number.POSITIVE_INFINITY;
    let best: [number, number] | null = null;
    for (let cy = cy0; cy <= cy1; cy++) {
      for (let cx = cx0; cx <= cx1; cx++) {
        const id = chunkId(cx, cy);
        const entry = this.chunks.get(id);
        if (entry) entry.lastUsed = this.frame;
        else if (free && !this.pending.has(id)) {
          const d = (cx - mx) ** 2 + (cy - my) ** 2;
          if (d < bestD) {
            bestD = d;
            best = [cx, cy];
          }
        }
      }
    }
    if (best) {
      const [cx, cy] = best;
      if (this.worker) {
        this.pending.add(chunkId(cx, cy));
        this.post({ type: "chunk", cx, cy });
      } else {
        const { canvas, deco } = bakeChunk(cx, cy, this.features);
        this.arrived.push({ cx, cy, image: canvas, deco });
      }
    }
    if (this.chunks.size > this.maxChunks) this.evict();
  }

  private add({ cx, cy, image, deco }: Baked): void {
    const id = chunkId(cx, cy);
    this.pending.delete(id);
    if (this.chunks.has(id)) return;
    const sprite = new Sprite(imageTexture(image));
    sprite.position.set(cx * CHUNK, cy * CHUNK);
    sprite.setSize(CHUNK);
    this.ground.addChild(sprite);

    const decor = new Container();
    for (const item of deco) {
      const tex = this.deco[item.key];
      const sp = new Sprite(tex);
      sp.anchor.set(0.5, 0.88);
      sp.scale.set(item.height / Math.max(1, tex.height));
      if (item.flip) sp.scale.x *= -1;
      sp.position.set(item.x, item.y);
      decor.addChild(sp);
    }
    this.decor.addChild(decor);
    this.chunks.set(id, { sprite, decor, lastUsed: this.frame });
  }

  /** Drop the chunks unused for longest; never one near the camera. */
  private evict(): void {
    const old = [...this.chunks.entries()]
      .filter(([, c]) => c.lastUsed !== this.frame)
      .sort((a, b) => a[1].lastUsed - b[1].lastUsed)
      .slice(0, this.chunks.size - this.maxChunks);
    for (const [id, c] of old) {
      freeImageSprite(c.sprite);
      c.decor.destroy({ children: true });
      this.chunks.delete(id);
    }
  }

  destroy(): void {
    this.worker?.terminate();
    this.worker = null;
    for (const c of this.chunks.values()) freeImageSprite(c.sprite);
    this.chunks.clear();
    if (this.overview) freeImageSprite(this.overview);
    this.overview = null;
    this.root.destroy({ children: true });
  }
}

/** Chunk columns and rows touching a box in world px, kept inside the world. */
function chunkBox(
  left: number,
  top: number,
  right: number,
  bottom: number,
): [number, number, number, number] {
  return [
    Math.max(0, Math.floor(left / CHUNK)),
    Math.max(0, Math.floor(top / CHUNK)),
    Math.min(LAST_CHUNK, Math.floor(right / CHUNK)),
    Math.min(LAST_CHUNK, Math.floor(bottom / CHUNK)),
  ];
}

/** Soft radial texture (cloud shadows, vignette, glows). */
export function radialTexture(size: number, inner: string, outer: string): Texture {
  const cv = document.createElement("canvas");
  cv.width = size;
  cv.height = size;
  const ctx = cv.getContext("2d");
  if (ctx) {
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    g.addColorStop(0, inner);
    g.addColorStop(1, outer);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  return Texture.from(cv);
}
