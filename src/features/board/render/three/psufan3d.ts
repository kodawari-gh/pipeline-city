// The power supply's cooling (psu3d.ts): the fan on its underside behind a wire guard, or a passive unit's punched vents.
import { CylinderGeometry, DoubleSide, Mesh, PlaneGeometry, TorusGeometry, Vector2 } from 'three';
import type * as threeTypes from 'three';
import { SEG, fanRotor, fanSides, rectBox, rod, withLow } from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import type * as layoutTypes from '../layout/layout';
import { decalTop, perfMat, plateY, screws } from './casekit3d';
import type * as casekit3dTypes from './casekit3d';
import { MM, isAtx } from './psuform3d';
import type * as formTypes from './psuform3d';

/** The fan's place under the unit: its radius, its cavity's depth, the unit's underside and the middle. */
interface Well {
  fr: number;
  cav: number;
  yb: number;
  fx: number;
  fz: number;
}

/** A fan guard's ring of wire, `r` from the fan's centre, `wr` thick, lying flat (its axis is world y). Its lower level is fewer sides round and round the wire. */
export function guardRing(r: number, wr: number): threeTypes.BufferGeometry {
  const ring = (tube: number, n: number): TorusGeometry => new TorusGeometry(r, wr, tube, n).rotateX(Math.PI / 2);
  return withLow(ring(SEG.cord, SEG.fineRing), () => ring(SEG.ringTubeLow, SEG.fineRingLow));
}

/** The bottom plate with the fan's round opening, the skirt walls round the cavity, its dark ceiling. */
function fanCavity(g: threeTypes.Group, b: formTypes.PsuBox, { well, M }: { well: Well; M: formTypes.PsuMats }): void {
  const { fr, cav, yb, fx, fz } = well,
    t = 0.8 * MM;
  const hole = Array.from({ length: 64 }, (_, k) => {
    const a = (k / 64) * Math.PI * 2;
    return new Vector2(fx + Math.cos(a) * fr, fz + Math.sin(a) * fr);
  });
  g.add(plateY(b.x, b.x + b.w, b.z0, b.z1, yb - t, t, [hole], M.body));
  g.add(
    rectBox({ x: b.x, y: yb - cav, w: t, h: cav - t }, b.z0, b.z1, M.body),
    rectBox({ x: b.x + b.w - t, y: yb - cav, w: t, h: cav - t }, b.z0, b.z1, M.body),
  );
  g.add(
    rectBox({ x: b.x, y: yb - cav, w: b.w, h: cav - t }, b.z0, b.z0 + t, M.body),
    rectBox({ x: b.x, y: yb - cav, w: b.w, h: cav - t }, b.z1 - t, b.z1, M.body),
  );
  const ceil = new Mesh(new PlaneGeometry(b.w - 2 * t, b.z1 - b.z0 - 2 * t), M.black);
  ceil.rotation.x = Math.PI / 2;
  ceil.position.set(fx, -(yb - cav + 2), fz);
  g.add(ceil);
}

/** The fan: its frame's ring, the rotor (nine blades on the 120 mm fan, seven on the 92 mm), facing down. */
function fan(g: threeTypes.Group, { fr, cav, yb, fx, fz }: Well, blades: number): void {
  const t = 0.8 * MM;
  const frame = new Mesh(
    new CylinderGeometry(fr * 0.98, fr * 0.98, cav - 2 * t, fanSides((2 * fr) / MM), 1, true),
    mat(0x13_15_18, { roughness: 0.6, side: DoubleSide }),
  );
  frame.position.set(fx, -(yb - cav / 2), fz);
  const rotor = fanRotor(fr * 0.93, blades, {
    blade: mat(0x13_15_18, { roughness: 0.5 }),
    hub: mat(0x13_15_18, { roughness: 0.45 }),
  });
  // (a real one is 25 mm thick, deep inside the housing: its hub flattened here to the cavity's depth)
  rotor.rotation.x = Math.PI / 2;
  rotor.scale.z = 0.5;
  rotor.position.set(fx, -(yb - cav * 0.5), fz);
  g.add(frame, rotor);
}

/** The guard: rings and spokes of black wire just under the plate, a small disc at its middle. */
function guard(g: threeTypes.Group, { fr, yb, fx, fz }: Well): void {
  const wire = mat(0x1d_1e_22, { metalness: 0.55, roughness: 0.38 }),
    wr = 0.55 * MM,
    gy = -(yb + wr);
  for (const k of [0.24, 0.43, 0.62, 0.81, 1]) {
    const ring = new Mesh(guardRing(fr * k, wr), wire);
    ring.position.set(fx, gy, fz);
    g.add(ring);
  }
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2 + Math.PI / 4,
      c = Math.cos(a),
      s = Math.sin(a),
      from: [number, number, number] = [fx + c * fr * 0.18, gy, fz + s * fr * 0.18],
      to: [number, number, number] = [fx + c * fr, gy, fz + s * fr];
    g.add(rod({ a: from, b: to, r: wr, sides: SEG.cord }, wire));
  }
  const disc = new Mesh(new CylinderGeometry(fr * 0.19, fr * 0.19, 1.2 * MM, SEG.drum), wire);
  disc.position.set(fx, gy, fz);
  g.add(disc);
}

/** The fan on the underside: its cavity, the frame and rotor inside, the wire guard (rings, spokes, the middle disc) with its four screws. */
export function underFan(
  g: threeTypes.Group,
  b: formTypes.PsuBox,
  { F, M }: { F: layoutTypes.PsuForm; M: formTypes.PsuMats },
): void {
  const well: Well = {
    fr: (isAtx(F) ? 60 : 46) * MM,
    cav: 13 * MM,
    yb: b.y + b.h,
    fx: b.x + b.w / 2,
    fz: (b.z0 + b.z1) / 2,
  };
  fanCavity(g, b, { well, M });
  fan(g, well, isAtx(F) ? 9 : 7);
  guard(g, well);
  const sp = well.fr * 0.875,
    corners = [
      [-1, -1],
      [-1, 1],
      [1, -1],
      [1, 1],
    ] as const,
    spots: casekit3dTypes.Spot[] = corners.map(([a, c]) => ({
      x: well.fx + a * sp,
      y: -well.yb,
      z: well.fz + c * sp,
    }));
  g.add(screws(spots, 'y-', 2.6 * MM, M.screw));
}

/** A passive unit's punched vents: over a dark inside, on its underside and its top's east part (the label keeps the west part). */
export function passiveVents(
  g: threeTypes.Group,
  b: formTypes.PsuBox,
  { vx, M }: { vx: number; M: formTypes.PsuMats },
): void {
  const tone = 0x1c_1d_22,
    e = 6 * MM,
    yb = b.y + b.h,
    w = b.w - 2 * e,
    d = b.z1 - b.z0 - 2 * e,
    look = { metal: 0.4, rough: 0.55 };
  for (const [y, dark] of [
    [yb + 2, true],
    [yb + 5, false],
  ] as const) {
    const o = new Mesh(new PlaneGeometry(w, d), dark ? M.black : perfMat('round', w, d, 80, tone, look));
    o.rotation.x = Math.PI / 2;
    o.position.set(b.x + b.w / 2, -y, (b.z0 + b.z1) / 2);
    g.add(o);
  }
  const top = (y: number, m: threeTypes.Material): threeTypes.Object3D =>
    decalTop(y, vx, b.x + b.w - e, b.z0 + e, b.z1 - e, m);
  const holes = perfMat('round', b.x + b.w - e - vx, d, 80, tone, look);
  g.add(top(b.y - 2, M.black), top(b.y - 5, holes));
}
