/** A creature as text: one letter per gene, two for its name, two to catch typing slips. */
import { GENES, type Genome } from "./genes";
import type { Name } from "./names";

const LETTERS = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

export const packGenes = (g: readonly number[]) => g.map((n) => LETTERS[n]).join("");

export function unpackGenes(text: string): number[] | null {
  const out = [...text].map((c) => LETTERS.indexOf(c));
  return out.includes(-1) ? null : out;
}

function check(values: readonly number[]): number[] {
  let a = 7;
  let b = 13;
  for (const v of values) {
    a = (a * 5 + v + 1) % 1021;
    b = (b * 11 + a) % 1019;
  }
  return [a % 32, b % 32];
}

/** 32 letters in groups of four. */
export function shareCode(genome: Genome, name: Name): string {
  const body = [...genome, name[0], name[1]];
  return (packGenes([...body, ...check(body)]).match(/.{4}/g) as string[]).join("-");
}

/** Reads a code typed or pasted any old way, or a link with one in it. Null if it isn't one. */
export function readCode(text: string): { genome: Genome; name: Name } | null {
  const inLink = /[?&#]friend=([^&#\s]+)/i.exec(text)?.[1] ?? text;
  const clean = inLink
    .toUpperCase()
    .replace(/O/g, "0")
    .replace(/[IL]/g, "1")
    .replace(/[^0-9A-Z]/g, "");
  if (clean.length !== GENES.length + 4) return null;
  const all = unpackGenes(clean);
  if (!all) return null;
  const body = all.slice(0, GENES.length + 2);
  const [a, b] = check(body);
  if (all[GENES.length + 2] !== a || all[GENES.length + 3] !== b) return null;
  return {
    genome: body.slice(0, GENES.length),
    name: [body[GENES.length], body[GENES.length + 1]],
  };
}
