/**
 * Genes. A wobblekin is a list of whole numbers from 0 to 31, one per gene, so
 * a whole creature fits in one letter per gene and a shared code is exact.
 */
export const GENE_MAX = 31;

export const GENES = [
  // Body
  "length",
  "chest",
  "rump",
  "density",
  "jelly",
  "legSets",
  "legFront",
  "legRear",
  "shin",
  "foot",
  "spread",
  "tail",
  // Rhythm
  "tempo",
  "swingFront",
  "swingRear",
  "leanFront",
  "leanRear",
  "lift",
  "liftPhase",
  "stagger",
  "lag",
  "wave",
  "wavePhase",
  // Looks
  "hue",
  "hue2",
  "pattern",
  "eyes",
  "ears",
] as const;

export type GeneName = (typeof GENES)[number];
export type Genome = readonly number[];
export const GENE_INDEX = Object.fromEntries(GENES.map((g, i) => [g, i])) as Record<
  GeneName,
  number
>;
export const FIRST_RHYTHM_GENE = GENE_INDEX.tempo;
export const FIRST_LOOK_GENE = GENE_INDEX.hue;

export const clampGene = (n: number) =>
  Math.max(0, Math.min(GENE_MAX, Number.isFinite(n) ? Math.round(n) : 0));

export function isGenome(x: unknown): x is Genome {
  return (
    Array.isArray(x) &&
    x.length === GENES.length &&
    x.every((n) => Number.isInteger(n) && n >= 0 && n <= GENE_MAX)
  );
}

/** What the genes mean, in metres, turns and hertz. */
export interface Traits {
  length: number;
  chest: number;
  rump: number;
  /** Weight for its size. Water is 1, so anything lighter floats. */
  density: number;
  /** 0 firm, 1 very wobbly. */
  jelly: number;
  legSets: number;
  legFront: number;
  legRear: number;
  /** Shin as a share of the whole leg. */
  shin: number;
  foot: number;
  /** How far apart the first and last legs sit, as a share of the body. */
  spread: number;
  tail: number;
  tempo: number;
  swingFront: number;
  swingRear: number;
  leanFront: number;
  leanRear: number;
  lift: number;
  liftPhase: number;
  stagger: number;
  lag: number;
  wave: number;
  wavePhase: number;
  hue: number;
  hue2: number;
  pattern: number;
  eyes: number;
  ears: number;
}

const RANGE: Record<GeneName, readonly [number, number]> = {
  length: [0.62, 1.95],
  chest: [0.3, 0.86],
  rump: [0.3, 0.86],
  density: [0.45, 1.6],
  jelly: [0, 1],
  legSets: [1, 3.999],
  legFront: [0.18, 1.15],
  legRear: [0.18, 1.15],
  shin: [0.35, 0.65],
  foot: [0.05, 0.17],
  spread: [0.3, 1],
  tail: [0, 0.85],
  tempo: [0.7, 2.9],
  swingFront: [0.02, 0.17],
  swingRear: [0.02, 0.17],
  leanFront: [-0.07, 0.07],
  leanRear: [-0.07, 0.07],
  lift: [0, 0.24],
  liftPhase: [0, 1],
  stagger: [0, 0.5],
  lag: [0, 1],
  wave: [0, 0.26],
  wavePhase: [0, 1],
  hue: [0, 1],
  hue2: [0, 1],
  pattern: [0, 1],
  eyes: [0, 1],
  ears: [0, 1],
};

export function traitsOf(genome: Genome): Traits {
  const out = {} as Record<GeneName, number>;
  GENES.forEach((name, i) => {
    const [lo, hi] = RANGE[name];
    out[name] = lo + ((hi - lo) * genome[i]) / GENE_MAX;
  });
  out.legSets = Math.floor(out.legSets);
  return out;
}

/** Genes that go round in a circle: one step past the end is the beginning. */
export const isCircular = (i: number) =>
  i === GENE_INDEX.liftPhase ||
  i === GENE_INDEX.lag ||
  i === GENE_INDEX.wavePhase ||
  i === GENE_INDEX.hue ||
  i === GENE_INDEX.hue2;
