/**
 * Optional picture slots for game art. A game asks for a slot (say
 * "baghchal/tiger"); if its game has a sprite atlas listed in ART_ATLASES
 * and the atlas has a frame with that name, the picture is used; if not,
 * the game keeps drawing its own art in code. So pictures can be dropped in
 * one game at a time without touching the game.
 *
 * Atlases: one PNG/WebP plus a PixiJS spritesheet JSON per game in
 * apps/web/public/art/<game>/ (one file pair per game keeps the file count
 * low). Frames are named after the slot ("tiger", "board"); an animation is
 * listed under `animations` in the JSON ("climber-walk": [frames...]).
 * Sheets made in Gemini on magenta are cut out and packed with
 * scripts/art/pack-sheet.mjs. Every atlas needs a line in lib/credits.ts.
 */
import { Assets, type Spritesheet, type Texture } from "pixi.js";

/** Games that have an atlas, and where its JSON is. */
export const ART_ATLASES: Record<string, string> = Object.fromEntries(
  [
    "akshar",
    "antakshari",
    "baghchal",
    "carrom",
    "chariot-pull",
    "chiya",
    "chungi",
    "dandi-biyo",
    "draw-guess",
    "everest",
    "holi",
    "khukuri-kingdoms",
    "lakhe-chase",
    "langur-burja",
    "lukamari",
    "map-pin",
    "mask-dance",
    "mokshapat",
    "momo-shop",
    "paragliding",
    "ping",
    "pottery",
    "quiz",
    "rafting",
    "rmcs",
    "safari",
    "teahouse-trail",
    "tihar-lights",
    "yatra",
  ].map((g) => [g, `/art/${g}/atlas.json`]),
);

/**
 * Whole boards, mats and backdrops in the pictures are painted in one look
 * (stone and warm wood), so they only stand in for drawn art on the default
 * theme; other themes keep their own drawn boards. Pieces, people, animals and
 * props are used on every theme.
 */
export function boardPictureFits(themeId: string) {
  return themeId === "temple-stone";
}

const sheets = new Map<string, Promise<Spritesheet | null>>();

function sheetFor(game: string): Promise<Spritesheet | null> {
  const url = ART_ATLASES[game];
  if (!url) return Promise.resolve(null);
  let p = sheets.get(game);
  if (!p) {
    p = Assets.load<Spritesheet>(url).catch(() => null);
    sheets.set(game, p);
  }
  return p;
}

function split(slot: string) {
  const i = slot.indexOf("/");
  return { game: slot.slice(0, i), name: slot.slice(i + 1) };
}

/** True when the slot's game has an atlas (the frame may still be missing). */
export function hasArt(slot: string) {
  return split(slot).game in ART_ATLASES;
}

/** The picture for a slot, or null if there is none or it fails to load. */
export async function loadArt(slot: string): Promise<Texture | null> {
  const { game, name } = split(slot);
  const sheet = await sheetFor(game);
  return sheet?.textures[name] ?? null;
}

/** Animation frames for a slot ("everest/climber-walk"), or null. */
export async function loadArtFrames(slot: string): Promise<Texture[] | null> {
  const { game, name } = split(slot);
  const sheet = await sheetFor(game);
  const frames = sheet?.animations[name];
  return frames && frames.length ? frames : null;
}

/** Several slots at once, by name; missing ones come back null. */
export async function loadArtSet<K extends string>(
  game: string,
  names: readonly K[],
): Promise<Record<K, Texture | null>> {
  const sheet = await sheetFor(game);
  const out = {} as Record<K, Texture | null>;
  for (const n of names) out[n] = sheet?.textures[n] ?? null;
  return out;
}

/** Animation frames by name for one game; missing ones come back null. */
export async function loadArtAnims<K extends string>(
  game: string,
  names: readonly K[],
): Promise<Record<K, Texture[] | null>> {
  const sheet = await sheetFor(game);
  const out = {} as Record<K, Texture[] | null>;
  for (const n of names) {
    const f = sheet?.animations[n];
    out[n] = f && f.length ? f : null;
  }
  return out;
}
