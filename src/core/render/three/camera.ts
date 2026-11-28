// The 3D camera (docs/THREE_SETUP.md): one perspective camera on an orbit. A view is a target, two angles, the world height it shows at the
// target and a field of view; the distance follows from those, so a narrow fov reads nearly orthographic (the board view) and a tween of the fov is
// a dolly zoom with no jump. The maths is pure and tested; only `applyView` touches Three. What the room allows of a view is in sight.ts.
import type { PerspectiveCamera } from 'three';

export interface OrbitView {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  height: number;
  fov: number;
}
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

// (`heightMin`: the die is drawn at 0.7 of its own frame, so the closest view shows 90 of that frame's units)
export const LIMITS = { yaw: 1.1, pitchMin: -0.08, pitchMax: 0.75, heightMin: 63, heightMax: 34_000 };
/** Share of the gap to the goal that remains after one second. */
const EASE_LEFT = 0.002;

export const distanceOf = (v: Pick<OrbitView, 'height' | 'fov'>): number =>
  v.height / (2 * Math.tan((v.fov * Math.PI) / 360));

export function eyeOf(v: OrbitView): { x: number; y: number; z: number } {
  const d = distanceOf(v),
    c = Math.cos(v.pitch);
  return { x: v.x + d * Math.sin(v.yaw) * c, y: v.y + d * Math.sin(v.pitch), z: v.z + d * Math.cos(v.yaw) * c };
}

export function clampView(v: OrbitView): OrbitView {
  return {
    ...v,
    yaw: Math.max(-LIMITS.yaw, Math.min(LIMITS.yaw, v.yaw)),
    pitch: Math.max(LIMITS.pitchMin, Math.min(LIMITS.pitchMax, v.pitch)),
    height: Math.max(LIMITS.heightMin, Math.min(LIMITS.heightMax, v.height)),
  };
}

/** A box of the world (y up): the eye stays in it (`keepInside`), or out of it (a block: a piece of furniture). */
export interface Room {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  z0: number;
  z1: number;
}

/** The near plane's distance, as a share of the eye's distance to the target (`applyView`). */
export const NEAR = 0.04;

/** The view height that fits a `w` by `h` box on a screen of this aspect, with the margin (1 fills the screen). */
export const fitHeight = ({ w, h }: { w: number; h: number }, aspect: number, margin = 0.92): number =>
  Math.max(h, w / aspect) / margin;

/** Show a rect of the layout (y down, the 2D world) on the plane z, on a screen of this aspect, seen `from` these angles and fov. */
export function fitRect(
  r: Box,
  z: number,
  { aspect, from, margin }: { aspect: number; from: Pick<OrbitView, 'yaw' | 'pitch' | 'fov'>; margin?: number },
): OrbitView {
  return clampView({ ...from, x: r.x + r.w / 2, y: -(r.y + r.h / 2), z, height: fitHeight(r, aspect, margin) });
}

/** Zoom by `k` (under 1 closer), keeping the point at (nx, ny) on the screen (-1..1, y up) where it is. */
export function zoomAt(
  v: OrbitView,
  k: number,
  { nx, ny, aspect }: { nx: number; ny: number; aspect: number },
): OrbitView {
  const height = Math.max(LIMITS.heightMin, Math.min(LIMITS.heightMax, v.height * k)),
    shift = (v.height - height) / 2;
  return panBy({ ...v, height }, nx * shift * aspect, ny * shift);
}

/** Move the target by (dx, dy) world units along the screen's right and up axes. */
export function panBy(v: OrbitView, dx: number, dy: number): OrbitView {
  const sy = Math.sin(v.yaw),
    cy = Math.cos(v.yaw),
    sp = Math.sin(v.pitch),
    cp = Math.cos(v.pitch);
  return { ...v, x: v.x + dx * cy - dy * sp * sy, y: v.y + dy * cp, z: v.z - dx * sy - dy * sp * cy };
}

/**
 * `v` frames a small target in the middle of the band the HUD leaves free (`top` and `bottom`: its insets in px, on a screen `screen` px tall). A tall
 * card at the bottom lifts that band's middle toward the top, and the eye with it: from up there furniture in front of the desk (the hoodie on the chair)
 * hides what stands on the desk. The target goes down to the middle of the screen instead, no lower than the band lets all of it show (`h`: its height in
 * world units, `margin` px round it): the eye moves no further than the HUD forces.
 */
export function lowerInBand(
  v: OrbitView,
  inset: { top: number; bottom: number },
  { screen, h, margin = 24 }: { screen: number; h: number; margin?: number },
): OrbitView {
  const k = v.height / screen,
    half = h / k / 2 + margin;
  const at = Math.min(Math.max(screen / 2, inset.top + half), screen - inset.bottom - half),
    mid = (inset.top + screen - inset.bottom) / 2;
  return panBy(v, 0, (at - mid) * k);
}

export function orbitBy(v: OrbitView, dYaw: number, dPitch: number): OrbitView {
  return clampView({ ...v, yaw: v.yaw + dYaw, pitch: v.pitch + dPitch });
}

/** The eye's distance to the plane at depth z along its line of sight (to the target's own plane: `distanceOf`). */
const sightTo = (v: OrbitView, z: number): number => distanceOf(v) + (v.z - z) / (Math.cos(v.yaw) * Math.cos(v.pitch));

/** The world height a view shows at depth z, where its line of sight meets that plane: it depends on the picture only, not on the target. */
export const heightAt = (v: OrbitView, z: number): number =>
  Math.max(1e-6, sightTo(v, z)) * 2 * Math.tan((v.fov * Math.PI) / 360);

/** The same picture with its target slid along the line of sight onto the plane at depth z (the eye stays): a zoom or a turn then keeps that plane still. */
export function retarget(v: OrbitView, z: number): OrbitView {
  const k = distanceOf(v) - sightTo(v, z),
    c = Math.cos(v.pitch);
  return { ...v, x: v.x + k * Math.sin(v.yaw) * c, y: v.y + k * Math.sin(v.pitch), z, height: heightAt(v, z) };
}

/**
 * Zoom by `k` (under 1 closer) about the world point p (the surface under the pointer): the eye moves straight toward p, so p stays where it is
 * on the screen, and the target comes onto p's depth. The height limits hold there, at the surface: a target that floats in front of it would
 * stop the zoom short of it, and slow it down on the way.
 */
export function zoomOn(v: OrbitView, p: { x: number; y: number; z: number }, k: number): OrbitView {
  const r = retarget(v, p.z),
    height = zoomed(r.height, k, { min: LIMITS.heightMin, max: LIMITS.heightMax }),
    s = height / r.height;
  return { ...r, x: p.x + (r.x - p.x) * s, y: p.y + (r.y - p.y) * s, height };
}

/**
 * The height after a zoom by `k` from `h`, held in [min, max] and never against the way asked: a surface that already lies past a limit (a part
 * that stands out in front of the target's plane) stays where it is, and a zoom back toward the range goes on. A plain clamp backed off from it.
 */
const zoomed = (h: number, k: number, { min, max }: { min: number; max: number }): number =>
  k < 1 ? Math.min(h, Math.max(min, h * k)) : Math.max(h, Math.min(max, h * k));

/**
 * `zoomOn` for a view that turns all the way round (the shop's viewer): a plane of constant depth z runs along the line of sight from the side. Here the
 * plane that holds still is the one through p that faces the eye. The eye moves straight toward p, p stays where it is on the screen, and the
 * target comes onto that plane. `lim`: the height limits, at that plane.
 */
export function zoomAbout(
  v: OrbitView,
  p: { x: number; y: number; z: number },
  { k, lim }: { k: number; lim: { min: number; max: number } },
): OrbitView {
  const e = eyeOf(v),
    c = Math.cos(v.pitch),
    tan = 2 * Math.tan((v.fov * Math.PI) / 360);
  // (the line of sight, a unit vector from the eye to the target)
  const fx = -Math.sin(v.yaw) * c,
    fy = -Math.sin(v.pitch),
    fz = -Math.cos(v.yaw) * c;
  const depth = Math.max(1e-6, (p.x - e.x) * fx + (p.y - e.y) * fy + (p.z - e.z) * fz);
  const height = zoomed(depth * tan, k, lim),
    s = height / (depth * tan);
  // (the target on the line of sight at p's depth, drawn toward p by the same share as the eye)
  return {
    ...v,
    x: p.x + (e.x + fx * depth - p.x) * s,
    y: p.y + (e.y + fy * depth - p.y) * s,
    z: p.z + (e.z + fz * depth - p.z) * s,
    height,
  };
}

/** One frame of easing toward `goal`. Height eases by ratio, so a long zoom feels even. Independent of the frame rate. */
export function stepView(v: OrbitView, goal: OrbitView, dt: number): OrbitView {
  const t = 1 - EASE_LEFT ** Math.max(0, dt),
    mix = (a: number, b: number) => a + (b - a) * t;
  return {
    x: mix(v.x, goal.x),
    y: mix(v.y, goal.y),
    z: mix(v.z, goal.z),
    yaw: mix(v.yaw, goal.yaw),
    pitch: mix(v.pitch, goal.pitch),
    fov: mix(v.fov, goal.fov),
    height: Math.exp(mix(Math.log(v.height), Math.log(goal.height))),
  };
}

/** Has the view as good as reached its goal? (`stepView`'s ease never quite ends.) */
export function settled(v: OrbitView, goal: OrbitView): boolean {
  const far = goal.height * 1e-3;
  return (
    Math.abs(v.x - goal.x) < far &&
    Math.abs(v.y - goal.y) < far &&
    Math.abs(v.z - goal.z) < far &&
    Math.abs(v.height - goal.height) < far &&
    Math.abs(v.yaw - goal.yaw) < 1e-3 &&
    Math.abs(v.pitch - goal.pitch) < 1e-3 &&
    Math.abs(v.fov - goal.fov) < 1e-2
  );
}

export function applyView(camera: PerspectiveCamera, v: OrbitView, aspect: number): void {
  const eye = eyeOf(v),
    d = distanceOf(v);
  camera.position.set(eye.x, eye.y, eye.z);
  camera.lookAt(v.x, v.y, v.z);
  camera.fov = v.fov;
  camera.aspect = aspect;
  // the depth range follows the distance: a close look at a die keeps its precision
  camera.near = Math.max(4, d * NEAR);
  camera.far = d + 120_000;
  camera.updateProjectionMatrix();
}
