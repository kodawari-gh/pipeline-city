// What a hanging cable is made of (rope.ts): its ends, what it keeps off, and how it is hung.

export type V3 = [number, number, number];

/** A cable end: where it is and the way the cable leaves it (a unit vector, out of the plug into the cable). */
export interface RopeEnd {
  at: V3;
  dir: V3;
}

/** Keep the points on the side of the plane where dot(p, n) >= d (the floor, a desk top, the tray, the glass). */
export interface Plane {
  n: V3;
  d: number;
}

/** Keep the points out of this box (world min and max corners). */
export interface Solid {
  min: V3;
  max: V3;
}

export interface RopeSpec {
  a: RopeEnd;
  /** The other end, or null: it hangs free from `a`. */
  b: RopeEnd | null;
  /** The cable's length (at least the distance between the ends, or it is pulled taut). */
  length: number;
  /** The cable's radius: it keeps this far off the planes and the boxes. */
  r?: number;
  /** How many points (more: rounder). */
  n?: number;
  /** 0 a limp cord, 1 a stiff hose or a fat bundle: how strongly it holds its bends to even arcs. */
  stiff?: number;
  planes?: Plane[];
  solids?: Solid[];
  /** Down, in the world (default -y). */
  down?: V3;
  /** How far the straight lead out of each plug runs before the cable may bend (default one segment). */
  lead?: number;
  /** How much of its weight pulls it (default 1): a lead combed into place holds its arcs, a loose cord sags fully. */
  sag?: number;
  /** The start curve's handles, in gaps (default: at least half the length): longer handles round a U-turn out of two parallel plugs. */
  handle?: number;
}
