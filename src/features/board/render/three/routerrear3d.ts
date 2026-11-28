// The router's back panel (`router3d.ts`), seen from the gallery's turntable.
import type { Group, MeshStandardMaterial } from 'three';
import { drum, rectBox, SEG } from '@/core/render/three/geometry';
import { outlinePts, shapeOf, slab } from './casekit3d';
import { lay } from './routerdims3d';

/** The materials the back panel is made of. */
export interface RearMats {
  dark: MeshStandardMaterial;
  steel: MeshStandardMaterial;
  plinth: MeshStandardMaterial;
}

/** The tier, the body's width and depth. */
export interface RearBody {
  t: number;
  w: number;
  D: number;
}

/** The ports' height on the back. */
const PORT_Y = 320;

/**
 * The back panel, the ports along y = 320 from the east: the power input, the console jack and two cages (10G and core), then the reset pinhole and
 * the power button west; the edge router adds a mains inlet and a grille over them.
 */
export function rearPanel(g: Group, { t, w, D }: RearBody, m: RearMats): void {
  const z = -D,
    y = PORT_Y;
  // the DC input: a barrel with its bore
  const { part } = SEG;
  g.add(
    drum({ x: -420, y: -y, z0: z - 30, z1: z + 6, r: 66, sides: part }, m.plinth),
    drum({ x: -420, y: -y, z0: z - 31, z1: z - 29, r: 40, sides: part }, m.dark),
  );
  // the power button (a ring and its cap) and the reset pinhole
  g.add(
    drum({ x: -w + 520, y: -y, z0: z - 24, z1: z + 6, r: 74, sides: part }, m.plinth),
    drum({ x: -w + 520, y: -y, z0: z - 28, z1: z - 20, r: 46, sides: part }, m.steel),
    drum({ x: -w + 840, y: -y, z0: z - 3, z1: z + 2, r: 16, sides: 6 }, m.dark),
  );
  if (t >= 3) {
    rearPorts(g, z, m);
  }
  if (t === 4) {
    mainsAndGrille(g, { w, z }, m);
  }
}

/** The console port and two cages: each a steel frame round a dark mouth (the body's back is solid: a jack's insert would have nothing to sit in). */
function rearPorts(g: Group, z: number, m: RearMats): void {
  const y = PORT_Y;
  for (const [x, hw, hh] of [
    [-1100, 150, 115],
    [-1700, 165, 98],
    [-2140, 165, 98],
  ] as const) {
    const rim = lay([x - hw, x + hw], [y - hh, y + hh]),
      mouth = lay([x - hw + 30, x + hw - 30], [y - hh + 30, y + hh - 30]);
    const outer = outlinePts(rim, 14, undefined, SEG.cornerCoarse),
      inner = outlinePts(mouth, 8, undefined, SEG.cornerCoarse),
      frame = shapeOf(outer, [inner]);
    g.add(slab(frame, z - 6, z + 5, m.steel));
    g.add(rectBox(mouth, z - 3, z - 1, m.dark));
  }
}

/** The mains inlet (a shroud with its three pins), west and high, and a grille of slots along the top. */
function mainsAndGrille(g: Group, { w, z }: { w: number; z: number }, m: RearMats): void {
  const shroud = lay([-w + 500, -w + 1120], [560, 900]),
    face = lay([-w + 560, -w + 1060], [610, 850]);
  g.add(rectBox(shroud, z - 70, z + 10, m.dark), rectBox(face, z - 76, z - 60, m.plinth));
  for (const x of [-w + 700, -w + 810, -w + 920]) {
    const pin = lay([x - 25, x + 25], [660, 800]);
    g.add(rectBox(pin, z - 90, z - 70, m.steel));
  }
  for (let x = -400; x >= -2400; x -= 110) {
    const slot = lay([x, x + 50], [620, 880]);
    g.add(rectBox(slot, z - 4, z + 4, m.dark));
  }
}
