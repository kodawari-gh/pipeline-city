// The window's box on screen (`view.ts`): where the city's picture goes in the frame, and how far it has moved since the last one.
import { Vector3, Vector4 } from 'three';
import type * as threeTypes from 'three';

/** The window's corners on screen (-1 to 1), how near the nearest one is, and whether one stands behind the camera. */
export interface ScreenBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  nearest: number;
  behind: boolean;
}

/** The frame's pixels the window covers: left, right, top, bottom. */
export interface Crop {
  rx: number;
  rr: number;
  ry: number;
  rb: number;
}

/** The frame's size, and whether the eye has moved since the last frame. */
export interface FrameSize {
  fw: number;
  fh: number;
  moved: boolean;
}

const CORNERS = [
  [-1, -1],
  [1, -1],
  [1, 1],
  [-1, 1],
] as const;

export function screenBox(
  mesh: threeTypes.Mesh<threeTypes.PlaneGeometry>,
  camera: threeTypes.PerspectiveCamera,
): ScreenBox {
  const p = mesh.geometry.parameters,
    v = new Vector3(),
    view = new Vector4();
  const box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity, nearest: Infinity, behind: false };
  for (const [sx, sy] of CORNERS) {
    v.set((sx * p.width) / 2, (sy * p.height) / 2, 0)
      .applyMatrix4(mesh.matrixWorld)
      .applyMatrix4(camera.matrixWorldInverse);
    if (-v.z < camera.near) {
      box.behind = true;
      continue;
    }
    box.nearest = Math.min(box.nearest, -v.z);
    view.set(v.x, v.y, v.z, 1).applyMatrix4(camera.projectionMatrix);
    const nx = view.x / view.w,
      ny = view.y / view.w;
    box.x0 = Math.min(box.x0, nx);
    box.x1 = Math.max(box.x1, nx);
    box.y0 = Math.min(box.y0, ny);
    box.y1 = Math.max(box.y1, ny);
  }
  return box.behind ? { x0: -1, y0: -1, x1: 1, y1: 1, nearest: 0, behind: true } : box;
}

/** The box in the frame's pixels, a little wider; null when it covers none. */
export function cropOf({ x0, y0, x1, y1 }: ScreenBox, { fw, fh }: FrameSize): Crop | null {
  const rx = Math.max(0, Math.floor(((x0 + 1) / 2) * fw) - 2),
    rr = Math.min(fw, Math.ceil(((x1 + 1) / 2) * fw) + 2);
  const ry = Math.max(0, Math.floor(((1 - y1) / 2) * fh) - 2),
    rb = Math.min(fh, Math.ceil(((1 - y0) / 2) * fh) + 2);
  return rr - rx < 1 || rb - ry < 1 ? null : { rx, rr, ry, rb };
}

/** How far (the frame's pixels) the box has moved from `last` (x0, y0, x1, y1). */
export function driftOf(box: ScreenBox, last: Vector4, { fw, fh, moved }: FrameSize): number {
  if (box.behind) {
    return moved ? Infinity : 0;
  }
  const { x0, y0, x1, y1 } = box;
  return (
    Math.max(
      Math.abs(x0 - last.x) * fw,
      Math.abs(x1 - last.z) * fw,
      Math.abs(y0 - last.y) * fh,
      Math.abs(y1 - last.w) * fh,
    ) / 2
  );
}

/** Two views the same to the eye: a view that has settled still creeps by far less than this (its ease never quite ends), a move soon adds up past it. */
export const nearly = (a: threeTypes.Matrix4, b: threeTypes.Matrix4): boolean =>
  a.elements.every((x, i) => Math.abs(x - (b.elements[i] ?? 0)) < 1e-4);
