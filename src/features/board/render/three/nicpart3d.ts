// A network card's small parts (nic3d.ts): the solder joints, the spring coils, the flash, the capacitors, the crystal and the regulator.
import { BoxGeometry, CatmullRomCurve3, Group, LatheGeometry, TubeGeometry, Vector2, Vector3 } from 'three';
import type * as threeTypes from 'three';
import { must } from '@/core/render/must';
import { drum, instanced, rectBox, SEG, tube, withLow } from '@/core/render/three/geometry';
import type * as geometryTypes from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import { tag } from '@/core/render/three/pick';
import type { NicCopper } from './niccopper';
import { CAN_H } from './nicspec3d';
import { crystal, inductor, MM, pkg } from './pcbkit3d';

/**
 * A solder joint: the fillet from the pad up to the tail's rounded tip (tpm3d's), lathed on `SEG.joint` sides. Its profile is sampled to
 * `SEG.jointRings` bands (the base and the tip kept), so the outer size stays the same. Its lower level (LOD-05): one band, the same base
 * and tip, so the same outer size.
 */
export function solderFillet(): LatheGeometry {
  const P: [number, number][] = [
    [15, 0],
    [13, 1],
    [10.6, 2.6],
    [9, 4.6],
    [8, 7.2],
    [7.4, 10.5],
    [7.2, 15],
    [6.6, 18],
    [5, 20],
    [2.6, 21],
    [0, 21.3],
  ];
  const last = P.length - 1;
  const lathe = (rings: number): LatheGeometry => {
    const profile = Array.from({ length: rings + 1 }, (_, k) => {
      const [r, z] = must(P[Math.round((k * last) / rings)], 'a fillet ring');
      return new Vector2(r, z);
    });
    return new LatheGeometry(profile, SEG.joint).rotateX(Math.PI / 2);
  };
  return withLow(lathe(SEG.jointRings), () => lathe(SEG.jointRingsLow));
}

/** A pin's spring coil: four turns of wire round the pin at (px, py), from height `b1` up `rise` (3.2 mm). Its lower level: fewer steps and sides (LOD-05). */
export function pinCoil(
  { px, py, b1, rise = 3.2 * MM }: { px: number; py: number; b1: number; rise?: number },
  m: threeTypes.Material,
): threeTypes.Mesh {
  const coil: [number, number, number][] = [];
  for (let k = 0; k <= 72; k++) {
    const a = (k / 72) * Math.PI * 2 * 4;
    coil.push([px + Math.cos(a) * 1.6 * MM, py + Math.sin(a) * 1.6 * MM, b1 + 0.2 * MM + (k / 72) * rise]);
  }
  const o = tube(coil, { r: 0.18 * MM, sides: SEG.cord }, m),
    points = coil.map((p) => new Vector3(p[0], p[1], p[2])),
    curve = new CatmullRomCurve3(points, false, 'centripetal');
  withLow(o.geometry, () => new TubeGeometry(curve, SEG.coilStepsLow, 0.18 * MM, SEG.coilSidesLow));
  return o;
}

/**
 * A SOIC-8 (the SPI flash) on the PCB's face at `z`: its body over the layout rect `r` (pin 1 at its north-west), four gull-wing
 * legs down each of its west and east sides onto their pads.
 */
function soic8(g: Group, r: geometryTypes.RectLike, { z, tin }: { z: number; tin: threeTypes.Material }): void {
  pkg(g, r, { z: z + 0.12 * MM, h: 1.33 * MM, lines: ['25Q32JV', 'SIQ 2240'] });
  const legs: { x: number; y: number; z: number; sx: number; sy: number; sz: number }[] = [];
  for (let k = 0; k < 4; k++) {
    const ly = -(r.y + r.h / 2 + (k - 1.5) * 1.27 * MM);
    for (const s of [-1, 1]) {
      const edge = s < 0 ? r.x : r.x + r.w;
      // out of the body at half height, down, and the foot on its pad
      legs.push(
        { x: edge + s * 0.35 * MM, y: ly, z: z + 0.75 * MM, sx: 0.7 * MM, sy: 0.42 * MM, sz: 0.2 * MM },
        { x: edge + s * 0.7 * MM, y: ly, z: z + 0.45 * MM, sx: 0.2 * MM, sy: 0.42 * MM, sz: 0.62 * MM },
        { x: edge + s * MM, y: ly, z: z + 0.1 * MM, sx: 0.7 * MM, sy: 0.42 * MM, sz: 0.2 * MM },
      );
    }
  }
  const unit = new BoxGeometry(1, 1, 1);
  g.add(instanced(unit, tin, legs));
}

interface CapMats {
  seat: threeTypes.Material;
  sleeve: threeTypes.Material;
  can: threeTypes.Material;
  vent: threeTypes.Material;
}

/** A polymer capacitor: an aluminium can in its sleeve on a black seat, the vent's cross pressed in its top; at layout (x, y), on the PCB's face at `z`. */
function polyCap(g: Group, { x, y, r, z }: { x: number; y: number; r: number; z: number }, M: CapMats): void {
  const h = CAN_H,
    seat = { x: x - r - 0.2 * MM, y: y - r - 0.2 * MM, w: 2 * r + 0.4 * MM, h: 2 * r + 0.4 * MM };
  g.add(rectBox(seat, z, z + 0.5 * MM, M.seat));
  g.add(
    drum({ x, y, z0: z + 0.5 * MM, z1: z + h - 0.5 * MM, r, sides: SEG.canister }, M.sleeve),
    drum({ x, y, z0: z + h - 0.5 * MM, z1: z + h, r: r * 0.94, sides: SEG.canister }, M.can),
  );
  const unit = new BoxGeometry(1, 1, 1);
  const cross = [0, Math.PI / 2].map((rz) => ({
    x,
    y: -y,
    z: z + h + 0.02 * MM,
    sx: r * 1.3,
    sy: 0.22 * MM,
    sz: 0.06 * MM,
    rz,
  }));
  g.add(instanced(unit, M.vent, cross));
}

/**
 * The crystal between the jacks and the controller, the flash east of it, the regulator (a dual buck) with its two inductors and the polymer capacitors past them, each on its lands
 * (`nicCopper`), into the top face's group at height `zu`; the crystal, the flash and the regulator are each a group tagged with its part's id (`id`).
 */
export function nicSupport(
  top: Group,
  a: NicCopper['at'],
  { zu, tin, id }: { zu: number; tin: threeTypes.Material; id: (part: string) => string },
): void {
  const xtal = tag(new Group(), id('xtal')),
    nvm = tag(new Group(), id('nvm')),
    vreg = tag(new Group(), id('vreg'));
  crystal(xtal, a.crystal, { z: zu, h: 0.8 * MM, value: '25.000' });
  soic8(nvm, a.flash, { z: zu, tin });
  pkg(vreg, a.reg, { z: zu, h: 0.85 * MM, lines: ['PL3A'] });
  for (const [k, r] of a.inductors.entries()) {
    inductor(vreg, r, { z: zu, h: 2 * MM, value: k === 0 ? 'R47' : '1R0' });
  }
  const capMs: CapMats = {
    seat: mat(0x13_15_18, { roughness: 0.6 }),
    sleeve: mat(0x16_29_4d, { roughness: 0.45, metalness: 0.2 }),
    can: mat(0xb9_ba_bf, { metalness: 0.85, roughness: 0.3 }),
    vent: mat(0x4e_53_60, { metalness: 0.6, roughness: 0.5 }),
  };
  for (const c of a.cans) {
    polyCap(vreg, { x: c.x, y: c.y, r: c.r, z: zu }, capMs);
  }
  top.add(xtal, nvm, vreg);
}
