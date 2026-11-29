// The front wall (casedetail3d.ts) and each kind's intake over the front fans.
import { Group } from 'three';
import { softBox } from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import { seeThrough } from '@/core/render/three/pick';
import { frontFanRects } from '@/features/room/render/desk/props/case';
import { FAN_MAX, FAN_ZC } from '@/features/room/render/three/roomplan';
import type { CaseKind } from '@/features/room/render/shell/casedecor';
import { brushed, decalX, perfMat, tiled, wallX } from '../casekit3d';
import type * as casekit3dTypes from '../casekit3d';
import { glowMat, light } from '../fans3d';
import type * as fans3dTypes from '../fans3d';
import { black, boxW } from './common';
import type * as commonTypes from './common';

/** The span of the front fans (layout y), and the depth their opening needs. */
function frontSpan(): casekit3dTypes.Span {
  const rs = frontFanRects(),
    y0 = Math.min(...rs.map((r) => r.y)),
    y1 = Math.max(...rs.map((r) => r.y + r.h)),
    d = Math.min(...rs.map((r) => Math.min(r.h, FAN_MAX)));
  return { y0: y0 - 20, y1: y1 + 20, z0: FAN_ZC - d / 2 - 50, z1: FAN_ZC + d / 2 + 50, r: 40 };
}

/** What an intake is added to: the front's group, the case's frame, the wall's outer x, and the lights that live. */
interface Front {
  g: Group;
  f: commonTypes.Frame;
  ex: number;
  spins: fans3dTypes.Spin[];
}

/** The gaming case: mesh from top to bottom between two light bars. */
function meshIntake({ g, f, ex, spins }: Front): void {
  const face: casekit3dTypes.Span = {
    y0: f.yTop - 200,
    y1: f.yBot + 60,
    z0: f.z0 + 140,
    z1: f.z1 - 140,
  };
  const mesh = perfMat('mesh', face.z1 - face.z0, face.y1 - face.y0, 34, 0x2a_30_42, {
    metal: 0.5,
    rough: 0.45,
  });
  g.add(decalX(ex + 3, face, 1, mesh));
  for (const z of [f.z0 + 70, f.z1 - 70]) {
    const m = glowMat(0xa6_8b_ff, 0x15_12_1f); // (the PC's one violet, art-style v3)
    const bar = boxW({ x: [ex - 4, ex + 14], y: [-(f.yBot - 100), -(f.yTop + 60)], z: [z - 26, z + 26] }, m);
    g.add(seeThrough(bar));
    spins.push(light(m));
  }
}

/** The showcase: a hex mesh in a silver frame. */
function hexIntake({ g, f, ex }: Front): void {
  const silver = mat(0x2a_2d_32, { map: tiled(brushed(), 4, 1), metalness: 0.6, roughness: 0.4 }),
    face: casekit3dTypes.Span = { y0: f.yTop - 120, y1: f.yBot, z0: f.z0 + 160, z1: f.z1 - 160 };
  const frame = wallX(
    ex,
    ex + 30,
    { ...face, y0: face.y0 - 60, y1: face.y1 + 60, z0: face.z0 - 80, z1: face.z1 + 80 },
    [{ ...face, r: 30 }],
    silver,
    6,
  );
  const hex = perfMat('hex', face.z1 - face.z0, face.y1 - face.y0, 52, 0x4a_4f_58, {
    metal: 0.6,
    rough: 0.4,
  });
  g.add(frame, decalX(ex + 8, face, 1, hex));
}

/** The Micro: the front plate stands off the body; the air comes in through a perforated gap down each side. */
function sideGaps({ g, f, ex }: Front): void {
  const plate = { x: ex + 30, y: f.yTop - 300, w: 40, h: f.yBot + 110 - (f.yTop - 300) };
  g.add(softBox(plate, f.z0 + 190, f.z1 - 190, f.body, 14));
  // the stand-off brackets' shadow line
  for (const z of [f.z0 + 190, f.z1 - 190]) {
    const y = [-(f.yBot + 60), -(f.yTop - 240)] as const;
    g.add(boxW({ x: [ex, ex + 30], y, z: [z - 12, z + 12] }, black()));
  }
  for (const [za, zb] of [
    [f.z0 + 30, f.z0 + 180],
    [f.z1 - 180, f.z1 - 30],
  ] as const) {
    const sp: casekit3dTypes.Span = { y0: f.yTop - 200, y1: f.yBot, z0: za, z1: zb };
    const slots = perfMat('slot', zb - za, sp.y1 - sp.y0, 44, 0x3a_3d_45, {
      metal: 0.2,
      rough: 0.7,
    });
    g.add(decalX(ex + 1, sp, 1, black()), decalX(ex + 3, sp, 1, slots));
  }
}

/** Each kind's intake; the Mini's plastic front (case3d.ts) carries its own grille. */
const INTAKES: Partial<Record<CaseKind, (front: Front) => void>> = {
  gamer: meshIntake,
  show: hexIntake,
  matte: sideGaps,
};

/**
 * The front wall (east) with an opening in front of the fans on every case, and its intake: the gaming case is mesh from top to bottom between
 * two light bars; the showcase has a hex mesh in a silver frame; the Micro's solid front stands off the body with a perforated gap down each side;
 * the Mini's plastic front (case3d.ts) carries its own grille.
 */
export function frontWall(f: commonTypes.Frame, spins: fans3dTypes.Spin[], ex: number): Group {
  const g = new Group(),
    x0 = ex - 160,
    s: casekit3dTypes.Span = { y0: f.yTop, y1: f.yBot, z0: f.z0, z1: f.z1 };
  g.add(wallX(x0, ex, s, [frontSpan()], f.body));
  INTAKES[f.kind]?.({ g, f, ex, spins });
  return g;
}
