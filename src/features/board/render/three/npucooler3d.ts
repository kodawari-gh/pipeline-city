// An AI card's blower cooler under its PCB (see npu3d.ts): the shroud (npushroud3d.ts), the impeller in its scroll and the fin block.
import { BoxGeometry, Group } from 'three';
import type * as threeTypes from 'three';
import { instanced, rectBox } from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import type * as fans3dTypes from './fans3d';
import type * as gpu3dTypes from './gpu3d';
import { npuLook, npuPlan } from './npu3d';
import { impeller } from './npufan3d';
import { shroudDepths, shroudEdge, shroudFace, shroudWalls } from './npushroud3d';
import type * as npushroud3dTypes from './npushroud3d';
import { MM } from './pcbkit3d';

/** The impeller, its back to the PCB, its intake under the plate's hole. */
function blower(g: Group, spins: fans3dTypes.Spin[], s: npushroud3dTypes.NpuShroud): void {
  const { fx, cy, r } = s.P;
  const holder = new Group(),
    h = s.zTop - 0.4 * MM - (s.zI + 0.5 * MM),
    rotor = impeller(r, h);
  holder.position.set(fx, -cy, s.zTop - 0.4 * MM);
  holder.rotation.x = Math.PI;
  holder.add(rotor);
  g.add(holder);
  spins.push({ rotor, ring: null, needs: null });
}

/** The vapour chamber over the die and its fin block: plates along the card, 1.8 mm apart, the air runs between them to the bracket. */
function finBlock(g: Group, s: npushroud3dTypes.NpuShroud, Zp: number): void {
  const F = s.P.fins,
    { zI } = s,
    base = Zp - 2.8 * MM,
    copper = mat(0xc0_79_3a, { metalness: 0.9, roughness: 0.3 }),
    finM = mat(0xb9_ba_bf, { metalness: 0.8, roughness: 0.32 });
  g.add(rectBox({ x: F.x0, y: F.y0, w: F.x1 - F.x0, h: F.y1 - F.y0 }, base, s.zTop, copper));
  const plates = [];
  for (let y = F.y0 + 0.4 * MM; y < F.y1 - 0.2 * MM; y += 1.8 * MM) {
    plates.push({
      x: (F.x0 + F.x1) / 2,
      y: -y,
      z: (zI + 0.3 * MM + base) / 2,
      sx: F.x1 - F.x0,
      sy: 0.3 * MM,
      sz: base - zI - 0.3 * MM,
    });
  }
  g.add(instanced(new BoxGeometry(1, 1, 1), finM, plates));
}

/**
 * The cooler under the PCB, from the plateau's face at `Zp - ct` to the PCB's underside `Zp`: the shroud (its face plate with the intake, the
 * raised plateau and the intake's bezel, the walls closed but at the bracket), the impeller in its scroll, the fin block on its vapour chamber, the
 * name and the violet line along the top edge. Returns the shroud's material (`PartSkin`).
 */
export function npuCooler(
  g: Group,
  spins: fans3dTypes.Spin[],
  spec: { visual: string; f: gpu3dTypes.CardFrame; Zp: number; ct: number },
): threeTypes.MeshStandardMaterial {
  const { visual, f, Zp, ct } = spec,
    L = npuLook(visual),
    m = mat(L.shroud, { metalness: 0.4, roughness: 0.46 });
  const s = { P: npuPlan(f), ...shroudDepths(Zp, ct), m };
  shroudFace(g, s, L);
  shroudWalls(g, s);
  blower(g, spins, s);
  finBlock(g, s, Zp);
  shroudEdge(g, s);
  return m;
}
