// Units the room's props share (`props3d.ts`).

/** Room units per millimetre. */
export const MM = 18.7;

/** A prop's spot on the desk: x and the depth z in world units, `deskY` the desk top's height (2D y down). */
export interface DeskSpot {
  x: number;
  deskY: number;
  z: number;
}
