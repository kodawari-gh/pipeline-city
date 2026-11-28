// The centrifugal impeller of an AI card's blower (see npu3d.ts).
import { BoxGeometry, CylinderGeometry, DoubleSide, Group, Mesh } from 'three';
import type * as threeTypes from 'three';
import { SEG, extrude, fanSides, instanced, place } from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import { shapeOf } from './casekit3d';
import { circle, hubSticker } from './gpukit3d';
import { MM } from './pcbkit3d';

/** A cylinder about the holder's z, from `z0` to `z0 + h`, its radius `r` at the near end and `far` at the other. */
function disc(
  size: { r: number; far?: number; h: number; z0: number; sides: number },
  m: threeTypes.Material | threeTypes.Material[],
): Mesh {
  const { r, far = r, h, z0, sides } = size;
  const geometry = new CylinderGeometry(r, far, h, sides).rotateX(Math.PI / 2);
  geometry.translate(0, 0, z0 + h / 2);
  return place(new Mesh(geometry, m));
}

/** The blades: straight vanes from the cup's rim to the tips, leaned back from the radius. */
function blades(r: number, span: { t: number; h: number }, m: threeTypes.Material): threeTypes.Object3D {
  const { t, h } = span,
    n = 33,
    r0 = r * 0.62,
    r1 = r * 0.97,
    rm = (r0 + r1) / 2,
    bh = h - t - 0.5 * MM;
  const at = Array.from({ length: n }, (_, k) => {
    const a = (k / n) * Math.PI * 2;
    return {
      x: Math.cos(a) * rm,
      y: Math.sin(a) * rm,
      z: t + bh / 2,
      sx: r1 - r0,
      sy: 0.45 * MM,
      sz: bh,
      rz: a + 0.42,
    };
  });
  return instanced(new BoxGeometry(1, 1, 1), m, at);
}

/** The ring tying the blades' tops at the intake. */
function tipRing(r: number, h: number, m: threeTypes.Material): Mesh {
  const outer = circle({ x: 0, y: 0, r: r * 0.99 }, 72),
    inner = circle({ x: 0, y: 0, r: r * 0.82 }, 72);
  const geometry = extrude(shapeOf(outer, [inner]), { depth: 0.5 * MM, bevelEnabled: false });
  geometry.translate(0, 0, h - 0.5 * MM);
  return place(new Mesh(geometry, m));
}

/**
 * The impeller, its back disc at the holder's z = 0 and its intake side at `h`: 33 blades round the motor's cup with the maker's sticker on it, a
 * ring tying the blades' tops at the intake. Turns about its z.
 */
export function impeller(r: number, h: number): Group {
  const rotor = new Group(),
    discM = mat(0x13_15_18, { roughness: 0.5 }),
    bladeM = mat(0x1d_1e_22, { roughness: 0.44, side: DoubleSide }),
    hubM = mat(0x1d_1e_22, { roughness: 0.42 });
  const t = 0.8 * MM;
  rotor.add(disc({ r: r * 0.99, h: t, z0: 0, sides: fanSides((2 * r) / MM) }, discM));
  // the motor's cup and its sticker
  const cup = h * 0.72;
  rotor.add(disc({ r: r * 0.5, far: r * 0.53, h: cup, z0: 0, sides: SEG.drum }, hubM));
  const face = mat(0xff_ff_ff, { map: hubSticker('synapta'), roughness: 0.5 });
  const sticker = { r: r * 0.43, h: 0.15 * MM, z0: cup - 0.005 * MM, sides: SEG.drum };
  rotor.add(disc(sticker, [hubM, face, hubM]));
  rotor.add(blades(r, { t, h }, bladeM));
  rotor.add(tipRing(r, h, bladeM));
  return rotor;
}
