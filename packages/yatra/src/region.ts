import type { Pose, Resource, Vec2 } from "./types";

/** A place you gather from. Each gather gives `yield`; after `uses` gathers it is empty until it refills. */
export interface ResourceNode extends Vec2 {
  id: string;
  kind: Resource;
  /** What the player sees, e.g. "Fallen sal branches". */
  label: string;
  yield: number;
  uses: number;
  /** Real milliseconds until an empty node is full again. */
  refillMs: number;
}

/** Kinds of fixed village buildings. The view decides how each kind looks. */
export type BuildingKind = "town-house" | "teahouse" | "shop" | "shrine" | "chautari" | "shed";

/** A fixed building in the region (not part of the player's home). Width runs along `rot`, depth across it. */
export interface Building extends Vec2 {
  id: string;
  kind: BuildingKind;
  w: number;
  d: number;
  /** Radians around the vertical axis. The front faces +z when rot = 0. */
  rot: number;
  floors: number;
  /** Picks a colour variation in the view. */
  variant: number;
}

export interface Tree extends Vec2 {
  kind: "pine" | "broadleaf" | "pipal" | "banana";
  scale: number;
}

/** A doorway to one of Khelghar's mini games (the teahouse carrom board, ...). */
export interface GameSpot extends Vec2 {
  id: string;
  label: string;
  /** Site route of the mini game. */
  href: string;
}

export type Surface = "street" | "path" | "yard" | "field" | "fallow" | "wall" | "grass" | "water";

/** A region of Nepal you can live in or travel to. Bandipur is the first. */
export interface Region {
  id: string;
  name: string;
  nameNp: string;
  /** Half the width of the square world, in metres. */
  half: number;
  spawn: Pose;
  /** The plot where your home village grows. */
  home: Vec2 & { radius: number };
  nodes: ResourceNode[];
  buildings: Building[];
  trees: Tree[];
  spots: GameSpot[];
  /** Who lives here and where they stand (people are defined in villagers.ts). */
  villagers: (Vec2 & { id: string })[];
  /** Ponds: you can't walk in them; the view draws water at `level`. */
  water: (Vec2 & { radius: number; level: number })[];
  /** Ground height at a point, metres. Walking and drawing both use it. */
  height(x: number, z: number): number;
  surface(x: number, z: number): Surface;
}
