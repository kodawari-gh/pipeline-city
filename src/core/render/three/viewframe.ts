// How a camera frames a part in the showcase viewer (`viewer.ts`) and in a shop tile's still (`still.ts`).
import { PerspectiveCamera, Vector3 } from 'three';
import type * as threeTypes from 'three';
import { applyView } from './camera';
import type * as cameraTypes from './camera';

export const FOV = 28;
/** The first view: the table's turn and the pitch. */
export const START = { yaw: 0.6, pitch: 0.4 };
/** How much of its tile a still's part fills, edge to edge (its box's corners). */
const STILL_FILL = 0.9;

/** A part as a camera frames it: its box's size round its centre. */
export interface Part {
  size: Vector3;
  centre: Vector3;
}

/** How a view looks at a part: zoom, angles, and the height it shows at zoom 1. */
interface Look {
  zoom: number;
  yaw: number;
  pitch: number;
  base?: number;
}

/** A stage's size (`w` x `h`) and what the panels leave free of it (`fw` x `fh`), in CSS pixels. */
interface Stage {
  w: number;
  h: number;
  fw: number;
  fh: number;
}

/** The view that frames a part (`base`: the height it shows at zoom 1, by default the box's largest side plus a margin). */
export function frameView(
  { size, centre }: Part,
  { zoom, yaw, pitch, base = Math.max(size.x, size.y, size.z, 1) * 1.05 }: Look,
): cameraTypes.OrbitView {
  return { x: centre.x, y: centre.y, z: centre.z, yaw, pitch, fov: FOV, height: base * zoom };
}

/** Breathing room round a part that the turntable frames. */
const FIT = 1.08;
const probe = new PerspectiveCamera(FOV, 1, 1, 1e6),
  corner = new Vector3();
/** The eight corners of a box, in units of its size, from its centre. */
const CORNERS = Array.from(
  { length: 8 },
  (_, i) => [(i & 4 ? 1 : -1) / 2, (i & 2 ? 1 : -1) / 2, (i & 1 ? 1 : -1) / 2] as const,
);

/** How far a part's corners reach out of the free rectangle (1: its edge) over twelve turns of the table, seen at `height`. */
function widestCorner(
  { size, centre }: Part,
  { height, aspect }: { height: number; aspect: number },
  half: { w: number; h: number },
): number {
  let widest = 0;
  for (let k = 0; k < 12; k++) {
    applyView(
      probe,
      { x: centre.x, y: centre.y, z: centre.z, yaw: (k * Math.PI) / 6, pitch: START.pitch, fov: FOV, height },
      aspect,
    );
    probe.updateMatrixWorld(true);
    for (const [sx, sy, sz] of CORNERS) {
      corner.set(centre.x + sx * size.x, centre.y + sy * size.y, centre.z + sz * size.z).project(probe);
      widest = Math.max(widest, Math.abs(corner.x) / half.w, Math.abs(corner.y) / half.h);
    }
  }
  return widest;
}

/**
 * The height a view must show to hold a part in the free part of a stage. The box's corners are projected from twelve turns of the table at the
 * first pitch, and the height is set again until the widest just fits, so a tall box (a case) or a long one (a stick coming at the camera) is not
 * cut off at any angle of the turn.
 */
export function holdHeight(part: Part, { w, h, fw, fh }: Stage): number {
  const { size } = part;
  let height = Math.max(size.x, size.y, size.z, 1) * 2;
  // (the free rectangle's half-size in the stage's -1..1 space)
  const half = { w: Math.max(1, fw) / w, h: Math.max(1, fh) / h };
  for (let i = 0; i < 4; i++) {
    height *= Math.max(widestCorner(part, { height, aspect: w / h }, half), 0.05) * FIT;
  }
  return height;
}

/**
 * Aim a camera at a part. The depth range hugs the part: a near plane of 1 against a far plane of 100000 leaves the 24-bit depth about 10
 * units at the part, and its layers (panel, art, vents) fight.
 */
export function aim(
  camera: PerspectiveCamera,
  { view, aspect }: { view: cameraTypes.OrbitView; aspect: number },
  { size, centre }: Part,
): void {
  applyView(camera, view, aspect);
  const dist = camera.position.distanceTo(centre),
    reach = size.length();
  camera.near = Math.max(1, dist * 0.05, dist - reach);
  camera.far = dist + reach * 2;
  camera.updateProjectionMatrix();
}

/** How far the corners of the box `b` reach from the middle of an aimed camera's picture (1: its edge). */
function farthestCorner(camera: PerspectiveCamera, b: threeTypes.Box3): number {
  const v = new Vector3();
  let m = 0;
  for (const x of [b.min.x, b.max.x]) {
    for (const y of [b.min.y, b.max.y]) {
      for (const z of [b.min.z, b.max.z]) {
        v.set(x, y, z).project(camera);
        m = Math.max(m, Math.abs(v.x), Math.abs(v.y));
      }
    }
  }
  return m;
}

/** The showcase's first view of the box `b`, drawn in or out until it fills 90 % of the tile's height or width. Leaves the camera aimed. */
export function stillView(camera: PerspectiveCamera, aspect: number, b: threeTypes.Box3): cameraTypes.OrbitView {
  const part = { size: b.getSize(new Vector3()), centre: b.getCenter(new Vector3()) };
  const view = frameView(part, { zoom: 1, ...START });
  for (let i = 0; i < 4; i++) {
    aim(camera, { view, aspect }, part);
    view.height = (view.height * farthestCorner(camera, b)) / STILL_FILL;
  }
  aim(camera, { view, aspect }, part);
  return view;
}
