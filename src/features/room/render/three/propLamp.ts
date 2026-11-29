// The architect lamp on the desk (`props3d.ts`).
import { BackSide, Color, CylinderGeometry, Group, Mesh, SphereGeometry, TorusGeometry } from 'three';
import type * as threeTypes from 'three';
import { SEG, place, post, rod } from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import { seeThrough, tag } from '@/core/render/three/pick';
import type { V3 } from '@/core/render/three/rope';
import { OPAL, STEEL } from './palette';
import { MM } from './propUnits';

export interface Lamp {
  root: Group;
  bulb: threeTypes.MeshStandardMaterial;
  inner: threeTypes.MeshStandardMaterial;
  mouth: V3;
  dir: [number, number];
}

interface Point {
  x: number;
  y: number;
}

/** The lamp's joints in layout points: its base, elbow, head and shade mouth, at the depth z. */
export interface LampPose {
  base: Point;
  elbow: Point;
  head: Point;
  mouth: Point;
  z: number;
}

/** The paired arms from the base's joint through the elbow to the head, the spring, the three joints. */
function arms(
  g: Group,
  [b0, el, hd]: readonly [V3, V3, V3],
  { coat, joint }: { coat: threeTypes.Material; joint: threeTypes.Material },
): void {
  const [x0, y0, z] = b0;
  for (const dz of [-90, 90]) {
    g.add(rod({ a: [b0[0], b0[1], z + dz], b: [el[0], el[1], z + dz], r: 55 }, coat));
    g.add(rod({ a: [el[0], el[1], z + dz], b: [hd[0], hd[1], z + dz], r: 50 }, coat));
  }
  g.add(rod({ a: [x0 + 160, y0 + 250, z], b: [el[0] + 180, el[1] - 200, z], r: 22, sides: SEG.cord }, joint)); // the spring
  for (const p of [b0, el, hd]) {
    const j = place(new Mesh(new CylinderGeometry(120, 120, 300, SEG.post), joint));
    j.rotation.x = Math.PI / 2;
    j.position.set(...p);
    g.add(j);
  }
}

/** The shade's length from the head to its mouth. */
const SHADE_L = 1500;

/** The shade, hanging down -y from the head: its cone, opal inside, cap, lip, knob and bulb. */
function shadeOf(
  coat: threeTypes.Material,
  joint: threeTypes.Material,
): Pick<Lamp, 'bulb' | 'inner'> & { shade: Group } {
  const shade = new Group(),
    L = SHADE_L;
  const outer = place(new Mesh(new CylinderGeometry(300, 820, L, SEG.drum, 1, true), coat));
  const inner = mat(OPAL, { roughness: 0.6, side: BackSide, emissive: new Color(0xff_d9_a0), emissiveIntensity: 0 });
  const innerM = new Mesh(new CylinderGeometry(296, 812, L, SEG.drum, 1, true), inner);
  const cap = place(new Mesh(new SphereGeometry(300, SEG.disc, SEG.ringsMid, 0, Math.PI * 2, 0, Math.PI / 2), coat));
  innerM.position.y = -L / 2;
  outer.position.y = -L / 2;
  cap.position.y = 0;
  // the mouth's rolled lip, the head's knob that sets the shade's tilt
  const lip = place(new Mesh(new TorusGeometry(816, 40, SEG.rod, SEG.lathe), coat));
  lip.rotation.x = Math.PI / 2;
  lip.position.y = -L;
  const knob = place(new Mesh(new CylinderGeometry(150, 150, 220, SEG.knob), joint));
  knob.rotation.z = Math.PI / 2;
  knob.position.set(0, 120, 0);
  shade.add(lip, knob);
  const bulb = mat(OPAL, { emissive: new Color(0xff_e2_b0), emissiveIntensity: 0 });
  const bulbM = new Mesh(new SphereGeometry(240, SEG.disc, SEG.ringsFine), bulb);
  bulbM.position.y = -L + 380;
  shade.add(outer, innerM, cap, seeThrough(bulbM));
  return { shade, bulb, inner };
}

/**
 * An architect lamp in black powder-coated steel: a round weighted base, paired lower arms with a spring, an elbow, paired upper arms, a cone
 * shade pointing down at the desk, warm white inside.
 */
export function lamp({ base, elbow, head, mouth, z }: LampPose): Lamp {
  const coat = mat(STEEL, { roughness: 0.4, metalness: 0.3 }),
    joint = mat(0x4e_53_60, { metalness: 0.6, roughness: 0.3 });
  const g = tag(new Group(), 'lamp');
  // (its baked occlusion: the joints between the paired arms, the base under them; `vertexao.ts`)
  g.userData['ao'] = 30 * MM;
  g.add(post({ x: base.x, y: base.y, z, r: 950, h: 150, sides: SEG.ring, rTop: 880 }, coat));
  g.add(post({ x: base.x, y: base.y - 150, z, r: 230, h: 280, sides: SEG.disc, rTop: 200 }, coat));
  const b0: V3 = [base.x, -(base.y - 400), z],
    el: V3 = [elbow.x, -elbow.y, z],
    hd: V3 = [head.x, -head.y, z];
  arms(g, [b0, el, hd], { coat, joint });
  // the shade: its narrow end at the head, its mouth toward the desk
  const dx = mouth.x - head.x,
    dy = -(mouth.y - head.y),
    len = Math.hypot(dx, dy),
    ux = dx / len,
    uy = dy / len;
  const { shade, bulb, inner } = shadeOf(coat, joint);
  shade.position.set(...hd);
  shade.rotation.z = Math.atan2(ux, -uy);
  g.add(shade);
  const reach = SHADE_L - 300;
  return { root: g, bulb, inner, mouth: [hd[0] + ux * reach, hd[1] + uy * reach, z], dir: [ux, uy] };
}
