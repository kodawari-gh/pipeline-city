// A fan's rotor and flange. `geometry.ts` re-exports them.
import {
  BufferGeometry,
  CylinderGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  Path,
  Shape,
  SphereGeometry,
  Vector2,
} from 'three';
import type * as threeTypes from 'three';
import { fanSides, SEG } from '@/core/render/three/lowpoly';
import { extrude, place } from '@/core/render/three/shapebase';

/**
 * One fan blade round the z axis, from radius `r0` to `r1`: a thin plate whose chord runs along the turn, tilted out of the plane by its pitch
 * (steep at the root, flatter at the tip), swept forward toward a rounded tip and cupped across the chord. One surface: draw it double-sided.
 */
function fanBlade(
  [r0, r1]: [number, number],
  chord: number,
  o: { sweep?: number; pitch?: number; cup?: number; seg?: number } = {},
): BufferGeometry {
  const seg = o.seg ?? 10,
    sweep = o.sweep ?? 0.5,
    pitch = o.pitch ?? 0.6,
    cup = o.cup ?? 0.12,
    across = 5;
  const pos: number[] = [],
    idx: number[] = [];
  for (let i = 0; i <= seg; i++) {
    const t = i / seg,
      R = r0 + (r1 - r0) * t,
      th = sweep * t * t,
      p = pitch * (1 - 0.45 * t);
    const c = chord * (0.75 + 0.5 * t) * Math.sqrt(Math.max(0.08, 1 - (Math.max(0, t - 0.75) / 0.25) ** 2));
    const ux = Math.cos(th),
      uy = Math.sin(th);
    for (let j = 0; j < across; j++) {
      const s = j / (across - 1) - 0.5,
        along = s * c,
        lift = cup * c * (0.25 - s * s);
      pos.push(R * ux - uy * along * Math.cos(p), R * uy + ux * along * Math.cos(p), along * Math.sin(p) + lift);
    }
  }
  for (let i = 0; i < seg; i++) {
    for (let j = 0; j < across - 1; j++) {
      const a = i * across + j,
        c = a + across;
      idx.push(a, c, a + 1, a + 1, c, c + 1);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/**
 * A fan's rotor round the z axis (radius `r`, `n` blades): a domed hub with a badge ring and curved blades. It spins by its `rotation.z`.
 * `chord`: the blades' width in parts of `r`; `pitch`: their tilt (`fanBlade`). The hub's sides come from the rotor's own diameter (`fanSides`).
 */
export function fanRotor(
  r: number,
  n: number,
  o: {
    blade: threeTypes.Material;
    hub: threeTypes.Material;
    chord?: number;
    pitch?: number;
    sides?: number;
    rings?: number;
  },
): Group {
  const { blade, hub } = o,
    rotor = new Group(),
    hr = r * 0.3,
    sides = o.sides ?? fanSides((2 * r) / 23);
  const hubM = new Mesh(new CylinderGeometry(hr, hr, r * 0.22, sides).rotateX(Math.PI / 2), hub);
  const dome = new Mesh(
    new SphereGeometry(hr, sides, o.rings ?? SEG.rings, 0, Math.PI * 2, 0, Math.PI / 2)
      .rotateX(Math.PI / 2)
      .scale(1, 1, 0.35),
    hub,
  );
  dome.position.z = r * 0.11;
  // (no uv, as the blades: a hub and blades of one program merge into one mesh)
  hubM.geometry.deleteAttribute('uv');
  dome.geometry.deleteAttribute('uv');
  rotor.add(place(hubM), place(dome));
  const g = fanBlade([hr * 0.92, r * 0.97], r * (o.chord ?? 0.62), o.pitch === undefined ? {} : { pitch: o.pitch });
  for (let k = 0; k < n; k++) {
    const b = place(new Mesh(g, blade));
    b.rotation.z = (k / n) * Math.PI * 2;
    rotor.add(b);
  }
  return rotor;
}

/** A fan's throat radius and how far off its axis its four screws stand (along x and y), in parts of its width: the same on every size, as on a real fan. */
export const FAN_THROAT = 0.475,
  FAN_SCREW = 0.4375;

/** `k` steps along the circle at (`cx`, `cy`) of radius `r`, from the angle `a0` to `a1`: `k + 1` points. */
const arc = ([cx, cy, r]: [number, number, number], [a0, a1]: [number, number], k: number): Vector2[] =>
  Array.from({ length: k + 1 }, (_, i) => {
    const a = a0 + ((a1 - a0) * i) / k;
    return new Vector2(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  });

/**
 * A fan's flange round the z axis (centred, `t` thick), for a fan `d` wide: a square plate with rounded corners, a round throat and a screw hole in
 * each corner. A case's fan mount is the same plate, `w` wide, so its holes meet the fan's.
 * `sides`: the throat's sides, for a lower detail level (`fanPart`); the default is the fan's own (`fanSides`).
 */
export function fanFlange(
  d: number,
  t: number,
  { w = d, sides = fanSides(d / 23), low = false }: { w?: number; sides?: number; low?: boolean } = {},
): BufferGeometry {
  const h = w / 2,
    c = w * 0.07,
    b = Math.min(t * 0.2, d * 0.006);
  // each round takes its sides from the fan's size (the segment table): the throat a full `fanSides`, a corner a quarter of it, a screw hole 8
  const n = sides;
  const q = Math.max(2, n / 4),
    P = Math.PI;
  const s = new Shape([
    ...arc([h - c, -h + c, c], [-P / 2, 0], q),
    ...arc([h - c, h - c, c], [0, P / 2], q),
    ...arc([-h + c, h - c, c], [P / 2, P], q),
    ...arc([-h + c, -h + c, c], [P, P * 1.5], q),
  ]);
  const round = (circle: [number, number, number], k: number): Path =>
    new Path(arc(circle, [0, -2 * P * (1 - 1 / k)], k - 1));
  s.holes.push(round([0, 0, d * FAN_THROAT], n));
  for (const [x, y] of [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ] as const) {
    s.holes.push(round([x * d * FAN_SCREW, y * d * FAN_SCREW, d * 0.022], low ? 6 : SEG.smallDisc));
  }
  return extrude(s, {
    depth: t - 2 * b,
    bevelEnabled: true,
    bevelSize: b,
    bevelThickness: b,
    bevelOffset: -b,
    bevelSegments: low ? 1 : SEG.bevel,
    curveSegments: SEG.curveFlat,
  }).translate(0, 0, -t / 2 + b);
}
