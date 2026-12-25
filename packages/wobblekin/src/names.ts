/** Names in two halves, so a child can take one half from each parent. */
import type { Rng } from "./random";

// biome-ignore format: a word list
const FIRST = ["Bo", "Mim", "Pud", "Tol", "Wob", "Nuk", "Zub", "Fig", "Lum", "Kip", "Dob", "Moss", "Pip", "Ram", "Sog", "Tum", "Ged", "Hob", "Jib", "Olo", "Quil", "Rus", "Sprat", "Tig", "Um", "Vel", "Wim", "Yam", "Bax", "Cro", "Dil", "Fen"];
// biome-ignore format: a word list
const LAST = ["bo", "kin", "dle", "ble", "pa", "ster", "mo", "lu", "by", "ton", "nut", "wick", "ka", "ro", "zel", "fin", "bug", "let", "mump", "po", "gus", "ry", "sy", "tock", "wig", "doo", "ber", "nik", "sop", "ta", "vo", "zy"];

export type Name = readonly [number, number];

export const nameText = ([a, b]: Name) => FIRST[a % 32] + LAST[b % 32];

export const freshName = (rng: Rng): Name => [Math.floor(rng() * 32), Math.floor(rng() * 32)];

/** Half from each parent, and now and then a new half. `taken` keeps a brood's names apart. */
export function childName(mum: Name, dad: Name, taken: readonly Name[], rng: Rng): Name {
  for (let tries = 0; ; tries++) {
    const flip = rng() < 0.5;
    const fresh = freshName(rng);
    const odd = rng();
    const name: Name = [
      odd < 0.25 + tries * 0.1 ? fresh[0] : flip ? mum[0] : dad[0],
      odd > 0.75 - tries * 0.1 ? fresh[1] : flip ? dad[1] : mum[1],
    ];
    if (tries > 12 || !taken.some((t) => t[0] === name[0] && t[1] === name[1])) return name;
  }
}
