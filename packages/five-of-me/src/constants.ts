/**
 * All positions and speeds are whole numbers: 1024 units to a tile, one step
 * every 1/60 s. Whole numbers mean a replay lands on exactly the same spot
 * every time, on every machine.
 */
export const TILE = 1024;
export const HZ = 60;
/** At most this many of you in a room. */
export const SLOTS = 5;

/** A caretaker's size. Not quite a tile, so it fits through one-tile gaps. */
export const BODY_W = 700;
export const BODY_H = 920;

export const WALK = 72;
export const ACCEL = 14;
export const GRAVITY = 7;
/** Clears one tile, never two. */
export const JUMP = 146;
/** With a cog in your arms you can only hop: no steps, no three-tile gaps. */
export const JUMP_CARRYING = 76;
export const MAX_FALL = 190;
/** You can still jump this long after walking off an edge. */
export const COYOTE = 4;
/** A jump pressed this early still counts on landing. */
export const JUMP_BUFFER = 6;

export const ITEM = 512;
/** Letting go sooner than this sets the cog down; later throws it. */
export const SET_DOWN = 9;
/** Holding this long gives the longest throw. */
export const FULL_CHARGE = 45;

/** A platform is this thick; the rest of its tile is open. */
export const DECK = 360;
/** Gates run up quickly and drop faster. */
export const GATE_UP = 150;
export const GATE_DOWN = 220;
/** Pans on a chain move this fast. */
export const PAN_SPEED = 22;
/** A cracked slab drops this long after the first foot on it. */
export const CRUMBLE_DELAY = 22;

export const LEFT = 1;
export const RIGHT = 2;
export const JUMP_KEY = 4;
export const GRAB_KEY = 8;
