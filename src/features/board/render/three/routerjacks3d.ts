// The jacks of a router's front, built into rows turned so their mouths open toward +z: RJ45 jacks (`rj45jack3d.ts`) and QSFP+ cages (`qsfp3d.ts`).
import { Group } from 'three';
import { qsfpFace, qsfpLamps } from './qsfp3d';
import type * as qsfp3dTypes from './qsfp3d';
import { jackFace } from './rj45jack3d';
import type * as rj45jack3dTypes from './rj45jack3d';
import { CAGE, RJ } from './routerdims3d';

/** Where a jack stands in a front: its middle (`x`, `y`) and its face's z (`face`). */
export interface JackSpot {
  x: number;
  y: number;
  face: number;
}

/** The group the jacks of a front are built in: a jack is built as a wall across x, turned so its mouth opens toward +z. One group for all of them puts their parts under one parent, so a merge takes them in a few draws. */
export const jackRow = (): Group => {
  const row = new Group();
  row.rotation.y = Math.PI / 2;
  return row;
};

/** A jack in a `jackRow`, its latch slot down. */
export const jackIn = (
  row: Group,
  { x, y, face }: JackSpot,
  { look, fine }: { look: rj45jack3dTypes.JackLook; fine: boolean },
): void => {
  const span = { y0: -(y + RJ.h / 2), y1: -(y - RJ.h / 2), z0: x - RJ.w / 2, z1: x + RJ.w / 2 };
  jackFace(row, { x: -face, span }, { deep: RJ.deep, look, fine });
};

/** The span a cage's face takes on a front, its middle at (`x`, `y`). */
const cageSpan = (x: number, y: number) => ({
  y0: -(y + CAGE.h / 2),
  y1: -(y - CAGE.h / 2),
  z0: x - CAGE.w / 2,
  z1: x + CAGE.w / 2,
});

/**
 * A QSFP+ cage in a `jackRow`, its two lights over it in the bezel (lenses on the front: the bezel's face is z = 0, so they stand on it, not on the cage's face).
 */
export const cageIn = (
  row: Group,
  { x, y, face }: JackSpot,
  { look, lamps, fine }: { look: qsfp3dTypes.QsfpLook; lamps: rj45jack3dTypes.JackLamps; fine: boolean },
): void => {
  const span = cageSpan(x, y);
  qsfpFace(row, { x: -face, span }, { deep: CAGE.deep, look, fine });
  qsfpLamps(row, { x: 0, span }, { up: '-y', lamps, look, block: false });
};

/** A jack in a front facing the viewer, in a row of its own. */
export function jackAt(
  into: Group,
  spot: JackSpot,
  { look, fine = true }: { look: rj45jack3dTypes.JackLook; fine?: boolean },
): void {
  const row = jackRow();
  jackIn(row, spot, { look, fine });
  into.add(row);
}

/** A QSFP+ cage in a front facing the viewer, in a row of its own (a wall plate's: no lights). */
export function cageAt(
  into: Group,
  { x, y, face }: JackSpot,
  { look, fine = true }: { look: qsfp3dTypes.QsfpLook; fine?: boolean },
): void {
  const row = jackRow(),
    span = cageSpan(x, y);
  qsfpFace(row, { x: -face, span }, { deep: CAGE.deep, look, fine });
  into.add(row);
}
