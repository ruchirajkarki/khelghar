/** Eggs. A child takes each gene from one parent or between the two, with a few surprises. */
import {
  clampGene,
  FIRST_LOOK_GENE,
  FIRST_RHYTHM_GENE,
  GENE_MAX,
  GENES,
  type Genome,
  isCircular,
} from "./genes";
import type { Rng } from "./random";

export const CLUTCH = 4;

/** How far each egg in a nest strays from its parents: two close, one bold, one wild. */
const DARING = [0.35, 0.8, 1.3, 2.2];

const bell = (rng: Rng) => rng() + rng() + rng() - 1.5;

export function child(mum: Genome, dad: Genome, rng: Rng, daring = 1): Genome {
  // Which parent leads the body and which the rhythm: a whole gait survives the cross.
  const leadBody = rng() < 0.5 ? mum : dad;
  const leadBeat = rng() < 0.5 ? mum : dad;
  return GENES.map((_, i) => {
    const beat = i >= FIRST_RHYTHM_GENE && i < FIRST_LOOK_GENE;
    const lead = i >= FIRST_LOOK_GENE ? (rng() < 0.5 ? mum : dad) : beat ? leadBeat : leadBody;
    const other = lead === mum ? dad : mum;
    let g = lead[i];
    const roll = rng();
    if (roll < 0.18) g = other[i];
    else if (roll < 0.42 && !isCircular(i)) g = (lead[i] + other[i]) / 2;
    // Looks wander more than bodies do, so brothers and sisters can be told apart.
    if (i >= FIRST_LOOK_GENE) {
      if (rng() < 0.45) g += bell(rng) * 12;
    } else if (rng() < 0.16 + 0.16 * daring) g += bell(rng) * 7 * daring;
    if (isCircular(i)) return (Math.round(g) + 64 * (GENE_MAX + 1)) % (GENE_MAX + 1);
    return clampGene(g);
  });
}

export const clutch = (mum: Genome, dad: Genome, rng: Rng): Genome[] =>
  Array.from({ length: CLUTCH }, (_, i) => child(mum, dad, rng, DARING[i]));

export const randomGenome = (rng: Rng): Genome =>
  GENES.map(() => Math.floor(rng() * (GENE_MAX + 1)));
