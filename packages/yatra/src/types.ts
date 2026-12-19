/** Things you gather and build with. */
export const RESOURCES = ["wood", "stone", "clay", "straw"] as const;
export type Resource = (typeof RESOURCES)[number];

export const RESOURCE_INFO: Record<Resource, { label: string; np: string; icon: string }> = {
  wood: { label: "Wood", np: "दाउरा", icon: "🪵" },
  stone: { label: "Stone", np: "ढुङ्गा", icon: "🪨" },
  clay: { label: "Clay", np: "माटो", icon: "🟤" },
  straw: { label: "Straw", np: "पराल", icon: "🌾" },
};

export type Bag = Record<Resource, number>;

export const emptyBag = (): Bag => ({ wood: 0, stone: 0, clay: 0, straw: 0 });

/** A cost or a gift: only the resources it names. */
export type Cost = Partial<Bag>;

export interface Vec2 {
  x: number;
  z: number;
}

/** A spot the player stands on: position plus the way they face (radians, 0 = +z). */
export interface Pose extends Vec2 {
  facing: number;
}
