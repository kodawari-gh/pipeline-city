// The fans of the 3D machine (docs/render/three.md): each is built round its own z axis (a frame or a shroud, the motor on its
// struts, a rotor of curved blades), then turned into place. The live frame spins the rotor round its z and drives the light (`Spin`).
// A fan part (`fanPart`) has one model: the case, a heatsink, a radiator and the shop all show it, each at the size its spot gives. Its air goes in at
// its +z face (the rotor's hub) and out at its -z face (the motor's struts). Its still shapes are in fanframe3d.ts.
import { BoxGeometry, CircleGeometry, Color, CylinderGeometry, DoubleSide, Group, Mesh, TorusGeometry } from 'three';
import type * as threeTypes from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { FAN_THROAT, SEG, fanRotor, fanSides, place } from '@/core/render/three/geometry';
import type * as geometryTypes from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import { seeThrough } from '@/core/render/three/pick';
import type { FanSpec } from '@/features/board/sim/specs';
import { badgeTex } from './casekit3d';
import { housing, pads } from './fanframe3d';

/**
 * What the live frame drives: a rotor it spins round its local z, a light that follows the fans, the cable the fan needs to run. `fixed`: the
 * light keeps this colour instead of cycling; `gain`: its full brightness (a wide diffuser glows softer than a thin ring).
 */
export interface Spin {
  rotor: threeTypes.Object3D;
  ring: threeTypes.MeshStandardMaterial | null;
  needs: string | null;
  fixed?: number;
  gain?: number;
}

/** A fan fitted to its host: the device's id, its spot (a case mount's id, or `<host's slot>.fan<k>`) and its spec. */
export interface FanFit {
  id: string;
  slot: string;
  spec: FanSpec;
}

/** A light alone (a strip, a ring): it follows the fans but has nothing to spin. */
export const light = (ring: threeTypes.MeshStandardMaterial, fixed?: number, gain?: number): Spin => ({
  rotor: new Group(),
  ring,
  needs: null,
  ...(fixed === undefined ? {} : { fixed }),
  ...(gain === undefined ? {} : { gain }),
});

/** An emissive part that is dark until the machine runs. `base`: the colour it shows switched off. */
export const glowMat = (color: number, base = 0x11_11_11): threeTypes.MeshStandardMaterial =>
  mat(base, { emissive: new Color(color), emissiveIntensity: 0, roughness: 0.4 });

const blades = (tone = 0x2c_2e_34) => mat(tone, { roughness: 0.45, side: DoubleSide });
// (two-sided as the blades are: the rotor's hub, blades and label rim draw as one mesh)
const hubM = () => mat(0x2a_2d_32, { roughness: 0.4, side: DoubleSide });

/** Units per millimetre (23): a fan's size in units becomes its diameter in mm for `fanSides`. */
const UNITS_PER_MM = 23;

/** A fan's motor mount behind its rotor (round z, `depth` deep): a hub plate on `n` struts to the frame. `sides`: the hub's round count. */
export function motor(
  holder: Group,
  r: number,
  { depth, n = 3, sides = SEG.drum }: { depth: number; n?: number; sides?: number },
): void {
  const m = mat(0x1d_1e_22, { roughness: 0.55 }),
    z = -depth * 0.42;
  const drum = new CylinderGeometry(r * 0.32, r * 0.32, depth * 0.16, sides),
    hub = place(new Mesh(drum.rotateX(Math.PI / 2), m));
  hub.position.z = z;
  holder.add(hub);
  for (let k = 0; k < n; k++) {
    const s = place(new Mesh(new BoxGeometry(r * 0.72, r * 0.05, depth * 0.1), m)),
      a = (k / n) * Math.PI * 2 + 0.5;
    s.position.set(Math.cos(a) * r * 0.66, Math.sin(a) * r * 0.66, z);
    s.rotation.z = a;
    holder.add(s);
  }
}

/** A fan's real depth: a 25 mm frame, the 40 mm fan's 10 mm (23 units a millimetre, `fanLen`). */
export const fanDepth = (size: number): number => (size > 40 ? 25 : 10) * 23;

/** A fan's detail level (LOD-01): 0 full, 1 for a bbox diagonal of 60 to 120 px on the screen, 2 for 24 to 60 px. */
export type FanLevel = 0 | 1 | 2;
/** The switch sizes: the bbox diagonal (px) under which level 1 and level 2 stand for the level above. */
export const FAN_LOD_PX = [120, 60] as const;
/** The venturi's steps on each side of its waist, by level. */
const FAN_STEPS = [10, 4, 2] as const;
/** The sides of a fan round at a level: all, three quarters, a half; even, and never under 8. A 120 mm fan: 32, 24, 16. */
export const fanLodSides = (sides: number, level: FanLevel): number =>
  level === 0 ? sides : Math.max(8, 2 * Math.round((sides * (level === 1 ? 0.75 : 0.5)) / 2));

/**
 * The maker's label on the hub: its colour tells the grade. Two meshes for the rotor: the rim in the hub's material (it merges with the hub)
 * and the printed face, one draw.
 */
function hubLabel(R: number, { fast, small, edge }: { fast: boolean; small: number; edge: threeTypes.Material }) {
  const face = mat(0xff_ff_ff, {
    map: badgeTex(
      fast ? 'fan-fast' : 'fan',
      128,
      128,
      'fujin',
      fast ? '#e9e6f5' : '#8a8f99',
      fast ? '#a68bff' : null,
      fast ? '#1d1830' : '#191a1e',
      { word: false, h: 0.6 },
    ),
    roughness: 0.55,
  });
  return labelDisc(R * 0.18, { t: R * 0.03, z: R * 0.203, sides: small }, { edge, face });
}

/** A printed disc round z, `t` thick, centred `z` high: its open rim (`edge`) and its face (`face`, the print upright as on a cylinder's cap). */
export function labelDisc(
  r: number,
  { t, z, sides }: { t: number; z: number; sides: number },
  { edge, face }: { edge: threeTypes.Material; face: threeTypes.Material },
): Mesh[] {
  const wall = new CylinderGeometry(r, r, t, sides, 1, true).rotateX(Math.PI / 2),
    rim = new Mesh(wall.translate(0, 0, z), edge);
  rim.geometry.deleteAttribute('uv'); // (as the hub and the blades: one mesh)
  const disc = new CircleGeometry(r, sides).rotateZ(-Math.PI / 2),
    top = new Mesh(disc.translate(0, 0, z + t / 2), face);
  return [place(rim), place(top)];
}

/** A fan part's build: its width and depth, its level and its round counts. */
interface FanBuild {
  d: number;
  depth: number;
  level: FanLevel;
  full: number;
  sides: number;
  small: number;
}

/** The housing of the full part, carrying the level 1 housing (`lowOf`). */
function fullHousing({ d, depth, full, sides, small }: FanBuild, frame: threeTypes.Material): Mesh {
  const body = place(new Mesh(housing(d, depth, { sides, small }), frame));
  const low = fanLodSides(full, 1);
  body.geometry.userData['low'] = housing(d, depth, { sides: low, small: Math.max(8, low / 2), steps: FAN_STEPS[1] });
  return body;
}

/** A low level's still parts as one mesh: the housing and the motor's meshes, each in the fan's space. */
function stillFrame({ d, depth, level, sides, small }: FanBuild, frame: threeTypes.Material): Mesh {
  const hold = new Group();
  motor(hold, d * 0.47, { depth, n: 4, sides: small });
  const still = [
    housing(d, depth, { sides, small, steps: FAN_STEPS[level] }),
    ...hold.children
      .filter((c): c is threeTypes.Mesh => c instanceof Mesh)
      .map((m) => {
        m.updateMatrix();
        return m.geometry.toNonIndexed().applyMatrix4(m.matrix);
      }),
  ];
  const merged = mergeGeometries(still, false);
  return place(new Mesh(merged, frame));
}

/** The rotor with its label: seven blades, or nine wider ones at a steeper pitch (`fast`), inside the frame's depth. */
function bladeRotor({ d, depth, level, sides, small }: FanBuild, fast: boolean): Group {
  const R = d * 0.462,
    hub = hubM();
  const rotor = fanRotor(R, fast ? 9 : 7, {
    blade: blades(fast ? 0x3a_3c_46 : 0x2c_2e_34),
    hub,
    ...(fast ? { chord: 0.6, pitch: 0.85 } : { chord: 0.66 }),
    ...(level ? { sides, rings: level === 1 ? 4 : 2 } : {}),
  });
  rotor.add(...hubLabel(R, { fast, small, edge: hub }));
  // the blades and the hub stay inside the frame's depth: a thin fan has flatter blades
  rotor.scale.z = Math.min(1, (depth * 0.42) / (R * 0.22));
  rotor.position.z = depth * 0.04;
  return rotor;
}

/** The light round a case fan's throat, on the face `ringSide`. */
function throatRing(root: Group, { d, depth, level, sides }: FanBuild, ringSide: 1 | -1) {
  const ring = glowMat(0xa6_8b_ff);
  const t = new Mesh(new TorusGeometry(d * (FAN_THROAT + 0.006), d * 0.011, level ? 4 : 8, sides), ring);
  t.position.z = (ringSide * depth) / 2;
  root.add(seeThrough(t));
  return ring;
}

/**
 * A fan part round its own z, `d` wide and `depth` deep, as its spot fits it. The basic grade is all black, with seven blades. High-airflow has nine
 * wider blades at a steeper pitch, soft pads at its corners and a violet mark on its hub. A case fan has a light round its throat on the face
 * `ringSide` (+1 the +z face); the 40 mm fan has none.
 * `level` (LOD-01, docs/render/lod.md): 0 the full part. 1 and 2 are the same builder with fewer sides (`fanLodSides`), a venturi of fewer
 * steps and a flatter hub dome; their still parts (the housing and the motor) are one mesh. The full part's housing carries the level 1
 * housing (`lowOf`, palettemesh.ts): the machine's overview stand-in draws that one, at no added draw.
 */
export function fanPart(
  spec: Pick<FanSpec, 'size' | 'tier'>,
  d: number,
  { depth, ringSide = 1, level = 0 }: { depth: number; ringSide?: 1 | -1; level?: FanLevel },
): { root: Group; spin: Spin } {
  const root = new Group(),
    fast = spec.tier > 0;
  const full = fanSides(d / UNITS_PER_MM),
    sides = fanLodSides(full, level),
    build: FanBuild = { d, depth, level, full, sides, small: Math.max(8, sides / 2) };
  const frame = mat(0x1d_1e_22, { roughness: 0.62 });
  root.add(level === 0 ? fullHousing(build, frame) : stillFrame(build, frame));
  if (fast) {
    const rubber = mat(0x4e_53_60, { roughness: 0.85 });
    const soft = pads(d, depth, build.small);
    root.add(place(new Mesh(soft, rubber)));
  }
  if (level === 0) {
    motor(root, d * 0.47, { depth, n: 4, sides: build.small });
  }
  const rotor = bladeRotor(build, fast);
  root.add(rotor);
  const ring = spec.size > 40 ? throatRing(root, build, ringSide) : null;
  return { root, spin: { rotor, ring, needs: null } };
}

/**
 * A fan on a case mount (`side`, its rect seen from the glass), centred `zc` deep. It turns so its air goes in at the front and out at the rear and the
 * top; its light is on the face that looks into the case.
 */
export function caseFan(
  fit: Pick<FanFit, 'slot' | 'spec'>,
  side: 'front' | 'top' | 'rear',
  { rect: r, zc, maxD }: { rect: geometryTypes.RectLike; zc: number; maxD: number },
): { root: Group; spin: Spin } {
  const axis: 'x' | 'y' = side === 'top' ? 'y' : 'x';
  const d = Math.min(axis === 'x' ? r.h : r.w, maxD),
    depth = axis === 'x' ? r.w : r.h;
  // built round z, then turned: its +z to world +x (the front's outside, the rear's inside) or to world -y (the top's inside)
  const f = fanPart(fit.spec, d, { depth, ringSide: side === 'front' ? -1 : 1 });
  f.root.position.set(r.x + r.w / 2, -(r.y + r.h / 2), zc);
  if (axis === 'x') {
    f.root.rotation.y = Math.PI / 2;
  } else {
    f.root.rotation.x = Math.PI / 2;
  }
  return { root: f.root, spin: { ...f.spin, needs: `fan:${fit.slot}` } };
}
