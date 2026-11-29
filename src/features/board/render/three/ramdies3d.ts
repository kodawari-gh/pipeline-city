// The dies on a memory stick's data chips (ram3d.ts): each chip face wears the die's plan, and the data chips' east faces carry the live
// memory map (rammap3d.ts).
import { Group, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry, Vector3 } from 'three';
import { FINISH } from '@/core/render/three/artlod';
import type { Theme } from '@/core/render/theme';
import { ramDieArt, ramDiePlan } from '@/features/memory/render/ramdie';
import type * as ramdieTypes from '@/features/memory/render/ramdie';
import { LV_DIE } from './artset3d';
import type * as artset3dTypes from './artset3d';
import { chipMid } from './ramboard3d';
import type * as ramboard3dTypes from './ramboard3d';
import { CHIP_T, PCB_T } from './ramspec3d';

/** What a stick needs to show its chips' dies: the set that bakes the art, the palette, and the banks of the stick's generation. */
export interface RamDies {
  art: artset3dTypes.ArtSet;
  T: Theme;
  spec: ramdieTypes.RamDieSpec;
}

/** The dies of a stick (see `Stick`). */
export interface StickDies {
  mapFaces: Mesh[];
  dies: Group[];
  plan: ramdieTypes.RamDiePlan | null;
}

/** The gap between a chip's face and the art on it, and the live map over the art. */
const DIE_OFF = 0.3,
  MAP_OFF = 2;

/**
 * A frame on a chip's face (`side`: east 1, west -1) in which a plan drawn from its top left corner reads upright from outside the face, centred at (x, y, z). Its z is out of the face.
 * `inner` is the plan's own frame; `k` scales it (a smaller chip carries the same die smaller).
 */
function faceFrame(
  plan: ramdieTypes.RamDiePlan,
  side: 1 | -1,
  at: { x: number; y: number; z: number; k?: number },
): { frame: Group; inner: Group } {
  const frame = new Group(),
    inner = new Group();
  frame.position.set(at.x, at.y, at.z);
  frame.scale.setScalar(at.k ?? 1);
  const out = new Vector3(side, 0, 0);
  frame.setRotationFromMatrix(new Matrix4().makeBasis(new Vector3(0, side, 0), new Vector3(0, 0, 1), out));
  inner.position.set(-plan.w / 2, plan.h / 2, 0);
  frame.add(inner);
  return { frame, inner };
}

/** A plane over a die's plan for the live map, hidden until the map is painted and the camera is close. */
function mapFace(plan: ramdieTypes.RamDiePlan): Mesh {
  const m = new MeshBasicMaterial({ transparent: true, toneMapped: false }),
    f = new Mesh(new PlaneGeometry(plan.w, plan.h), m);
  f.position.set(plan.w / 2, -plan.h / 2, 0);
  f.visible = false;
  return f;
}

/**
 * The dies: each DRAM chip's two faces wear the die's plan (one bake for the stick, `ramDieArt`; the parity chip of an ECC stick is the same
 * die, smaller); the data chips' east face also carries the live map.
 */
export function stickDies(root: Group, s: ramboard3dTypes.StickPlan, dies: RamDies | undefined): StickDies {
  const mapFaces: Mesh[] = [],
    dieFrames: Group[] = [],
    plan = dies ? ramDiePlan(dies.spec) : null;
  if (!dies || !plan) {
    return { mapFaces, dies: dieFrames, plan };
  }
  const bake = dies.art.baker(() => ramDieArt(dies.T, plan)),
    out = PCB_T / 2 + CHIP_T,
    data = s.chips.filter((c) => c.kind === 'dram').length;
  for (const [i, c] of s.chips.slice(0, data + (s.ecc ? 1 : 0)).entries()) {
    for (const sd of [1, -1] as const) {
      const x = s.cx + sd * out,
        y = chipMid(s, c),
        z = (c.z0 + c.z1) / 2,
        k = Math.min(1, (c.h - 6) / plan.w, (c.z1 - c.z0 - 6) / plan.h);
      const art = faceFrame(plan, sd, { x: x + sd * DIE_OFF, y, z, k }),
        rect = { x: 0, y: 0, w: plan.w, h: plan.h };
      dies.art.surface(art.inner, bake.bake, rect, 0, LV_DIE, FINISH.die);
      dieFrames.push(art.frame);
      root.add(art.frame);
      if (sd < 0 || i >= data) {
        continue;
      }
      const live = faceFrame(plan, sd, { x: x + sd * MAP_OFF, y, z }),
        f = mapFace(plan);
      live.inner.add(f);
      root.add(live.frame);
      mapFaces.push(f);
    }
  }
  return { mapFaces, dies: dieFrames, plan };
}
