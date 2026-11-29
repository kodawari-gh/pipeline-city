// The fade of a group (`artlod.ts`): a lid or a shroud fades away to show what is under it.
import type * as threeTypes from 'three';

/** An object that is drawn with materials: a mesh, a line, a sprite. */
type Drawn = threeTypes.Object3D & { material: threeTypes.Material | threeTypes.Material[] };

const isDrawn = (o: threeTypes.Object3D): o is Drawn => 'material' in o && Boolean(o.material);

/** A material's own look, before any fade. */
interface Base {
  opacity: number;
  transparent: boolean;
  depthWrite: boolean;
}

const isBase = (b: unknown): b is Base => typeof b === 'object' && b !== null && 'opacity' in b;

/** The look `m` had before its first fade, kept in `userData.base` (a clone of `m` takes it along). */
function baseOf(m: threeTypes.Material): Base {
  const kept: unknown = m.userData['base'];
  if (isBase(kept)) {
    return kept;
  }
  const base: Base = { opacity: m.opacity, transparent: m.transparent, depthWrite: m.depthWrite };
  m.userData['base'] = base;
  return base;
}

function fadeMaterial(m: threeTypes.Material, a: number): void {
  const base = baseOf(m),
    clear = a < 0.999,
    tr = base.transparent || clear;
  if (m.transparent !== tr) {
    m.transparent = tr;
    m.needsUpdate = true;
  }
  m.opacity = base.opacity * a;
  m.depthWrite = clear ? false : base.depthWrite;
}

/** Fade a group (a cooler, a lid, a shroud) to `a`; at 0 it is hidden, so it neither draws nor stops a ray. */
export function fadeTree(o: threeTypes.Object3D, a: number): void {
  const on = a > 0.01;
  o.visible = on;
  if (!on) {
    return;
  }
  o.traverse((x) => {
    if (!isDrawn(x)) {
      return;
    }
    for (const m of Array.isArray(x.material) ? x.material : [x.material]) {
      fadeMaterial(m, a);
    }
  });
}

/**
 * Give every mesh under `o` materials of its own (copies, their textures shared), so that fading `o` (`fadeTree`) leaves alone the other meshes that share a cached material with it
 * (every moulded chip of a board shares one black epoxy).
 */
export function ownMaterials(o: threeTypes.Object3D): void {
  o.traverse((x) => {
    if (isDrawn(x)) {
      x.material = Array.isArray(x.material) ? x.material.map((c) => c.clone()) : x.material.clone();
    }
  });
}

/** Is `o` drawn (it and every parent visible)? */
export function shown(o: threeTypes.Object3D): boolean {
  for (let p: threeTypes.Object3D | null = o; p; p = p.parent) {
    if (!p.visible) {
      return false;
    }
  }
  return true;
}
