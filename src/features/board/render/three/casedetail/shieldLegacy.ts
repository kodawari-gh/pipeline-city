// The older boards' legacy ports on the stamped I/O shield (shield.ts); look only.
import { CylinderGeometry, Mesh } from 'three';
import type * as threeTypes from 'three';
import { SEG, place } from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import { BOARD_Z } from '@/features/room/render/three/roomplan';
import { CASE } from '../../layout/layout';
import { IO_Z, legacyIo } from '../boardhw3d';
import { wallPt, wallX } from '../casekit3d';
import { black, boxW, drumX, steel } from './common';

/** The legacy ports' colours (PC 99): the PS/2 keyboard and mouse, serial, parallel, VGA, DVI. */
const LEGACY: Record<string, number> = {
  kb: 0x7a_4f_b0,
  mouse: 0x4c_af_50,
  serial: 0x13_a3_a3,
  parallel: 0xa0_30_6e,
  vga: 0x23_50_b4,
  dvi: 0xe6_e6_e6,
};
const toneOf = (t: string): number => LEGACY[t] ?? 0x99_99_99;

/** The shield's free column the legacy ports stand in, and their materials. */
interface Column {
  g: threeTypes.Group;
  x: number;
  zc: number;
  shell: threeTypes.Material;
  hole: threeTypes.Material;
  screw: threeTypes.Material;
  plateM: threeTypes.Material;
}

/** A PS/2 port at layout `y`, in its colour; a combo port has a second colour, `half`. */
function din({ g, x, zc, hole }: Column, y: number, look: { tone: number; half: number | undefined }): void {
  const { tone, half } = look;
  g.add(
    drumX({ x: x - 12, y: -y, z: zc }, { r: 40, len: 8 }, mat(tone, { roughness: 0.5 })),
    drumX({ x: x - 15, y: -y, z: zc }, { r: 27, len: 8 }, hole),
    boxW({ x: [x - 16, x - 12], y: [-y - 4, -y + 4], z: [zc + 14, zc + 27] }, mat(tone, { roughness: 0.5 })),
  );
  // (a combo port's ring is half each colour: the half over the ring's face, the mouth in front of it)
  if (half !== undefined) {
    const o = new Mesh(
      new CylinderGeometry(40, 40, 0.8, SEG.post, 1, false, 0, Math.PI).rotateZ(Math.PI / 2),
      mat(half, { roughness: 0.5 }),
    );
    o.position.set(x - 16.6, -y, zc);
    g.add(place(o));
  }
}

/** A D-sub `len` long at layout `y`: a steel shell with its D-shaped mouth, the coloured insert inside, a hex jack screw at each end. */
function dsub(col: Column, at: { y: number; len: number }, tone: number): void {
  const { g, x, zc, shell, hole, screw, plateM } = col,
    a = at.y - at.len / 2,
    b = at.y + at.len / 2,
    z0 = zc - 44,
    z1 = zc + 44,
    k = 22;
  const span = { y0: a - 16, y1: b + 16, z0: z0 - 16, z1: z1 + 16 },
    cut = [wallPt(a, z0), wallPt(a + k, z1), wallPt(b - k, z1), wallPt(b, z0)];
  g.add(wallX(x - 16, x - 8, span, [cut], shell));
  const insert = mat(tone, { roughness: 0.55 });
  g.add(boxW({ x: [x - 13, x - 9], y: [-b + 10, -a - 10], z: [z0 + 8, z1 - 8] }, insert));
  g.add(boxW({ x: [x - 14, x - 10], y: [-b + 26, -a - 26], z: [zc - 6, zc + 6] }, hole));
  for (const yy of [a - 60, b + 60]) {
    g.add(
      drumX({ x: x - 20, y: -yy, z: zc }, { r: 20, len: 14, sides: SEG.hexNut }, screw),
      drumX({ x: x - 28, y: -yy, z: zc }, { r: 8, len: 2, sides: SEG.smallDisc }, hole),
    );
  }
  g.add(boxW({ x: [x - 11, x - 8], y: [-(b + 90), -(a - 90)], z: [z0 - 30, z1 + 30] }, plateM));
}

/**
 * The older boards' legacy ports, in the stamped shield's free column beside the live ones (look only: the game's video lead keeps to HDMI). The
 * Starter has an old board's full set: the PS/2 keyboard and mouse, a serial and a parallel port. The Basic has one PS/2 combo port, VGA and DVI.
 * Each D-sub is a steel shell with its D-shaped mouth, the coloured insert inside, and a hex jack screw at each end; the long side runs down the
 * plate, as a tower's board stands.
 */
export function legacyPorts(g: threeTypes.Group, tier: number, plateM: threeTypes.Material): void {
  const col: Column = {
    g,
    x: CASE.x,
    zc: BOARD_Z + IO_Z.legacy,
    shell: steel(),
    hole: black(),
    screw: mat(0x95_9a_a3, { metalness: 0.8, roughness: 0.35 }),
    plateM,
  };
  for (const l of legacyIo(tier)) {
    if (l.kind === 'din') {
      const half = l.half === undefined || l.half === '' ? undefined : toneOf(l.half);
      din(col, l.y, { tone: toneOf(l.tone), half });
    } else {
      dsub(col, l, toneOf(l.tone));
    }
  }
}
