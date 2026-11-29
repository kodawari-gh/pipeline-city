// The cars' instanced meshes (`cars.ts`): making them, writing a car's matrix and paint into their arrays, and sending what was written.
import { BufferAttribute, Color, DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh } from 'three';
import type * as threeTypes from 'three';
import { CAR_COLOURS } from './plan';

/** A value that is there by construction (an index within its list, an attribute the geometry was made with). */
export function must<T>(v: T | null | undefined): T {
  if (v === null || v === undefined) {
    throw new Error('cars: a value is missing');
  }
  return v;
}

/** An attribute's array, one of floats (every one written here is). */
export function floats(a: { readonly array: unknown } | null | undefined): Float32Array {
  const { array } = must(a);
  if (array instanceof Float32Array) {
    return array;
  }
  throw new TypeError('cars: not a float attribute');
}

/** A geometry's attribute by name. */
export function attribute(g: threeTypes.BufferGeometry, name: string): threeTypes.BufferAttribute {
  const a = g.getAttribute(name);
  if (a instanceof BufferAttribute) {
    return a;
  }
  throw new TypeError(`cars: no attribute ${name}`);
}

/** Upload instances `from` to `from + n` of an attribute, what was written this draw (none: nothing to send). */
export function upload(a: threeTypes.BufferAttribute, from: number, n: number): void {
  if (n <= 0) {
    return;
  }
  a.clearUpdateRanges();
  a.addUpdateRange(from * a.itemSize, n * a.itemSize);
  a.needsUpdate = true;
}

/** An instanced mesh of up to `n` on a geometry of its own (its attributes shared), with its per-car paint and lamps; placed each draw (`Fleet.update`). */
export function fleetMesh(g: threeTypes.BufferGeometry, m: threeTypes.Material, n: number): InstancedMesh {
  const geo = g.clone();
  const lit = new InstancedBufferAttribute(new Float32Array(n * 2), 2);
  lit.setUsage(DynamicDrawUsage);
  geo.setAttribute('lit', lit);
  const im = new InstancedMesh(geo, m, n);
  im.instanceColor = new InstancedBufferAttribute(new Float32Array(n * 3), 3);
  im.instanceMatrix.setUsage(DynamicDrawUsage);
  im.instanceColor.setUsage(DynamicDrawUsage);
  im.frustumCulled = false;
  im.count = 0;
  return im;
}

/** Where a car stands on the road: at (x, 0, z), turned about y by the angle of cosine `c` and sine `s`. */
export interface Pose {
  x: number;
  z: number;
  c: number;
  s: number;
}

/** A car's matrix into an instance array. */
export function turned(a: Float32Array, i: number, { x, z, c, s }: Pose): void {
  const o = i * 16;
  a[o] = c;
  a[o + 1] = 0;
  a[o + 2] = -s;
  a[o + 3] = 0;
  a[o + 4] = 0;
  a[o + 5] = 1;
  a[o + 6] = 0;
  a[o + 7] = 0;
  a[o + 8] = s;
  a[o + 9] = 0;
  a[o + 10] = c;
  a[o + 11] = 0;
  a[o + 12] = x;
  a[o + 13] = 0;
  a[o + 14] = z;
  a[o + 15] = 1;
}

const PAINT = CAR_COLOURS.map((c) => new Color(c));
/** An instance's paint into a colour array. */
export function paint(a: Float32Array, k: number, colour: number): void {
  const c = must(PAINT[colour]);
  a[k * 3] = c.r;
  a[k * 3 + 1] = c.g;
  a[k * 3 + 2] = c.b;
}
