// The still parts of the studio's wall (studiowall3d.ts): the wall itself, the mains plate, the plan's lamps and the router's shelf.
import { MeshStandardMaterial } from 'three';
import type * as threeTypes from 'three';
import { drum, rectBox, SEG, softBox } from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import { tripleSocket } from '../swisssocket3d';
import { ISP, MM, ROUTER_DEPTH, routerSize } from './plan';
import type * as planTypes from './plan';
import { lay, plateMaterial } from './plate';

const WALL = 0x26_2b_38,
  STEEL = 0x1c_1d_20,
  NEON = 0x3b_e3_ff;

const glow = (c: number): MeshStandardMaterial =>
  new MeshStandardMaterial({ color: 0x13_15_18, emissive: c, emissiveIntensity: 0, roughness: 0.3 });

/** The wall, a slab behind its face, and its skirting along the floor. */
function addSlab(root: threeTypes.Group, { face: f }: planTypes.WallPlan): void {
  const wall = mat(WALL, { roughness: 0.92 }),
    skirt = mat(0x1d_1e_22, { roughness: 0.7 });
  root.add(rectBox(lay(f), f.z - 600, f.z, wall), softBox(lay({ ...f, y1: f.y0 + 1800 }), f.z, f.z + 180, skirt, 40));
}

/** The mains plate: a Swiss triple socket round its screw (three recesses, each with its three contact holes). */
function addMains(root: threeTypes.Group, { face, mains: m }: planTypes.WallPlan): void {
  const steel = mat(0xb9_ba_bf, { metalness: 0.9, roughness: 0.3 }),
    black = mat(0x05_06_08, { roughness: 0.9 });
  const look = { plate: plateMaterial(), black, steel };
  tripleSocket(root, { x: m.screw[0], y: m.screw[1], z: face.z, face: m.z, look });
}

/** A lamp for each tier of the plan along the foot of the ISP's plate (`ispPlate`: a slab with its port's opening, the port in it, as the plan's). */
function addLamps(root: threeTypes.Group, { isp: t }: planTypes.WallPlan): MeshStandardMaterial[] {
  return Array.from({ length: 5 }, (_, k) => {
    const lamp = glow(NEON);
    const at = { x: t.x0 + ISP.w * (0.2 + k * 0.15), y: -(t.y0 + ISP.h * 0.2) };
    root.add(drum({ ...at, z0: t.z - 2, z1: t.z + 14, r: 0.9 * MM, sides: SEG.part }, lamp));
    return lamp;
  });
}

/** The shelf under the router: a board on two brackets. */
function addShelf(root: threeTypes.Group, { face, router: r }: planTypes.WallPlan): void {
  const { z } = face,
    shelf = mat(0x2a_2d_32, { roughness: 0.5 }),
    w = routerSize(4).w + 400;
  const top = lay({ x0: r.east - w + 200, x1: r.east + 200, y0: r.base - 160, y1: r.base });
  root.add(softBox(top, z, r.front + 200, shelf, 30));
  for (const bx of [r.east - w + 520, r.east - 320]) {
    const bracket = lay({ x0: bx - 80, x1: bx + 80, y0: r.base - 1100, y1: r.base - 160 });
    root.add(rectBox(bracket, z, z + ROUTER_DEPTH * 0.7, mat(STEEL, { roughness: 0.5 })));
  }
}

/** Builds the still parts into `root` and gives the lamps of the plan's tier. */
export function buildStill(root: threeTypes.Group, plan: planTypes.WallPlan): MeshStandardMaterial[] {
  addSlab(root, plan);
  addMains(root, plan);
  const lamps = addLamps(root, plan);
  addShelf(root, plan);
  return lamps;
}
