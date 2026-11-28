// The router's fading shell (`router3d.ts`): the body and its bezel, the legend, the lights, the slots, the top, the aerials and the rack ears.
import { Mesh, SphereGeometry } from 'three';
import type * as threeTypes from 'three';
import { BRAND_FONT, MAKER } from '@/core/render/brands';
import { drum, place, rectBox, rod, SEG, softBox } from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import type { V3 } from '@/core/render/three/rope';
import { debossMat, decal, decalTop, outlinePts, shapeOf, slab, tex } from './casekit3d';
import { CAGE, lay, ROUTER_UNDER, routerJack, RJ, SEAM, qsfpPorts } from './routerdims3d';

/** The colours of the tiers' lights. */
const NEON = 0x3b_e3_ff,
  AZURE = 0x4a_a8_ff;

/** How a tier is made:the shell's and the front's paint, the colour of its lights, the corner round, the lights on its front (a row of `dots` at `step`). */
export interface Look {
  tone: number;
  metal: number;
  rough: number;
  plate: number;
  pMetal: number;
  pRough: number;
  led: number;
  r: number;
  dots: number;
  step: number;
}
export const LOOK: Readonly<Record<number, Look>> = {
  // (soft-touch black plastic)
  1: {
    tone: 0x1d_1e_22,
    metal: 0.1,
    rough: 0.55,
    plate: 0x1d_1e_22,
    pMetal: 0.1,
    pRough: 0.55,
    led: NEON,
    r: 90,
    dots: 4,
    step: 330,
  },
  // (satin paint over a graphite front)
  2: {
    tone: 0x13_15_18,
    metal: 0.05,
    rough: 0.6,
    plate: 0x2a_2d_32,
    pMetal: 0.4,
    pRough: 0.45,
    led: NEON,
    r: 90,
    dots: 6,
    step: 300,
  },
  // (dark anodised aluminium)
  3: {
    tone: 0x2a_2d_32,
    metal: 0.3,
    rough: 0.55,
    plate: 0x1d_1e_22,
    pMetal: 0.4,
    pRough: 0.5,
    led: AZURE,
    r: 70,
    dots: 8,
    step: 250,
  },
  // (a steel rack unit)
  4: {
    tone: 0x1d_1e_22,
    metal: 0.3,
    rough: 0.55,
    plate: 0x2a_2d_32,
    pMetal: 0.35,
    pRough: 0.55,
    led: AZURE,
    r: 50,
    dots: 8,
    step: 190,
  },
};

/** What the shell's parts are built from: the tier, its look, the body's size and the materials. */
export interface ShellCtx {
  t: number;
  L: Look;
  w: number;
  h: number;
  D: number;
  front: threeTypes.MeshStandardMaterial;
  shell: threeTypes.MeshStandardMaterial;
  dark: threeTypes.MeshStandardMaterial;
  lens: threeTypes.MeshStandardMaterial;
  led: threeTypes.MeshStandardMaterial;
}

/** The body: the shell behind, the front bezel (open at each jack) in front of it. */
export function body(sh: threeTypes.Group, { t, L, w, h, D, shell, front }: ShellCtx): void {
  const box = lay([-w, 0], [ROUTER_UNDER, h]);
  sh.add(softBox(box, -D, -SEAM, shell, L.r));
  const outline = outlinePts(box, L.r, undefined, SEG.cornerCoarse),
    face = shapeOf(outline, jackHoles(t));
  sh.add(slab(face, -SEAM, 0, front));
}

/** An opening for each RJ45 jack; the edge router's QSFP+ cages stand in one, a hair apart as in a ganged cage. */
function jackHoles(t: number) {
  const nq = qsfpPorts(t),
    holes = [0, 1, 2, 3, 4]
      .filter((k) => k >= nq)
      .map((k) => {
        const [x, y] = routerJack(k),
          opening = lay([x - RJ.w / 2, x + RJ.w / 2], [y - RJ.h / 2, y + RJ.h / 2]);
        return outlinePts(opening, 0);
      });
  if (nq) {
    const a = routerJack(nq - 1),
      b = routerJack(0),
      m = 6;
    const row = lay([a[0] - CAGE.w / 2 - m, b[0] + CAGE.w / 2 + m], [b[1] - CAGE.h / 2 - m, b[1] + CAGE.h / 2 + m]);
    holes.push(outlinePts(row, 0));
  }
  return holes;
}

/** The port legend under the jacks (WAN, LAN 1 to 4): one tone on a clear ground; null where there is no canvas (the tests). */
function legend(): { t: threeTypes.Texture; x0: number; x1: number } | null {
  const x0 = routerJack(4)[0] - 220,
    x1 = routerJack(0)[0] + 220;
  const t = tex('router-legend', Math.round((x1 - x0) / 2), 48, (c, W, H) => {
    c.clearRect(0, 0, W, H);
    c.fillStyle = '#8d939c';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = `600 21px ${BRAND_FONT}`;
    for (let k = 0; k < 5; k++) {
      c.fillText(k === 4 ? 'WAN' : `LAN ${k + 1}`, (routerJack(k)[0] - x0) / 2, H / 2 + 1);
    }
  });
  return t ? { t, x0, x1 } : null;
}

/** A print: a painted sheet on a clear ground, over the surface it lies on. */
const print = (map: threeTypes.Texture): threeTypes.MeshStandardMaterial =>
  mat(0xff_ff_ff, {
    map,
    transparent: true,
    depthWrite: false,
    roughness: 0.6,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

/** The legend under the jacks, where there is a canvas. */
export function legendDecal(sh: threeTypes.Group): void {
  const lg = legend();
  if (lg) {
    const sheet = lay([lg.x0, lg.x1], [118, 170]);
    sh.add(decal(sheet, 0.8, print(lg.t)));
  }
}

/** The front's status lights, in a smoked strip: a row (two on the edge router) of `dots`. */
export function statusLights(sh: threeTypes.Group, { t, L, w, h, lens, led }: ShellCtx): void {
  const rows = t === 4 ? [h - 210, h - 140] : [h - 100],
    xs = Array.from({ length: L.dots }, (_, k) => -w + 420 + k * L.step);
  const first = t === 4 ? h - 210 : h - 100,
    last = t === 4 ? h - 140 : h - 100,
    xStart = -w + 420,
    xEnd = xStart + (L.dots - 1) * L.step;
  const strip = lay([xStart - 150, xEnd + 150], [last - 46, first + 46]);
  sh.add(softBox(strip, -10, 8, lens, 28));
  for (const y of rows) {
    for (const x of xs) {
      sh.add(drum({ x, y: -y, z0: 2, z1: 12, r: t === 4 ? 22 : 26, sides: SEG.part }, led));
    }
  }
}

/** How high the front's slots reach, by tier. */
const SLOT_TOP: Readonly<Record<number, number>> = { 2: 430, 3: 520, 4: 640 };

/** The wider tiers have room west of the WAN jack: slots that breathe. */
export function breathingSlots(sh: threeTypes.Group, { t, w, dark }: ShellCtx): void {
  if (t < 2) {
    return;
  }
  const x1 = routerJack(4)[0] - (qsfpPorts(t) > 4 ? CAGE.w : RJ.w) / 2 - 120,
    top = SLOT_TOP[t] ?? 640;
  for (let x = -w + 140; x + 44 <= x1; x += 90) {
    const slot = lay([x, x + 44], [200, top]);
    sh.add(rectBox(slot, -3, 5, dark));
  }
}

/** The 10G router's fins on the top. */
function fins(sh: threeTypes.Group, { w, h, D }: ShellCtx): void {
  const fz0 = -D + 220,
    fz1 = -0.45 * D,
    fin = mat(0x1d_1e_22, { metalness: 0.5, roughness: 0.5 });
  if (fz1 - fz0 > 300) {
    for (let x = -w + 500; x <= -500; x += 200) {
      const blade = lay([x, x + 60], [h - 10, h + 50]);
      sh.add(softBox(blade, fz0, fz1, fin, 12));
    }
  }
}

/** The vents on the top of the other tiers. */
function vents(sh: threeTypes.Group, { w, h, D, dark }: ShellCtx): void {
  const z0 = -D + 300,
    z1 = Math.min(-D + 1000, -SEAM - 100);
  if (z1 - z0 > 250) {
    for (let x = -w + 500; x + 90 <= -500; x += 240) {
      const vent = lay([x, x + 90], [h - 3, h + 3]);
      sh.add(rectBox(vent, z0, z1, dark));
    }
  }
}

/** The top: the lit bar (10G and core), the fins (10G), the vents, and the maker's lockup debossed in it. */
export function topDetail(sh: threeTypes.Group, c: ShellCtx): void {
  const { t, w, h, led } = c;
  if (t >= 3) {
    const bar = lay([-w + 420, -420], [h - 5, h + 3]);
    sh.add(rectBox(bar, -240, -170, led));
  }
  (t === 3 ? fins : vents)(sh, c);
  const mark = debossMat('router-top', MAKER.router, 1024, 256),
    zc = t >= 3 ? -520 : -250;
  if ('map' in mark && mark.map !== null && mark.map !== undefined) {
    sh.add(decalTop(-(h + 0.8), -w / 2 - 480, -w / 2 + 480, zc - 120, zc + 120, mark));
  } else {
    mark.dispose();
  }
}

/** The point `d` along the way from `a` to `b`. */
const along = (a: V3, b: V3, d: number): V3 => {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  return [a[0] + ((b[0] - a[0]) * d) / l, a[1] + ((b[1] - a[1]) * d) / l, a[2] + ((b[2] - a[2]) * d) / l];
};

/** The aerials (home and gigabit): a hinge on the back corner, a boot, the rod and its round tip, leaning out. */
export function aerials(sh: threeTypes.Group, { t, w, h, D }: ShellCtx): void {
  if (t > 2) {
    return;
  }
  const aerial = mat(0x2a_2d_32, { roughness: 0.45 }),
    boot = mat(0x13_15_18, { roughness: 0.8 }),
    rad = t === 2 ? 105 : 85,
    len = t === 2 ? 2800 : 2400;
  for (const [ax, lean] of [
    [-w + 260, -0.14],
    [-260, 0.14],
  ] as const) {
    const b: V3 = [ax, h + 40, -D + 240],
      tip: V3 = [ax + Math.sin(lean) * len, h + 40 + Math.cos(lean) * len, -D + 90];
    const knuckle = ball(rad * 1.5, aerial),
      cap = ball(rad, aerial);
    knuckle.position.set(...b);
    cap.position.set(...tip);
    const base = lay([ax - 150, ax + 150], [h - 30, h + 70]),
      neck = along(b, tip, 340);
    sh.add(
      softBox(base, -D + 110, -D + 380, boot, 24),
      knuckle,
      rod({ a: b, b: tip, r: rad, sides: SEG.rod }, aerial),
      rod({ a: b, b: neck, r: rad * 1.45, sides: SEG.rod }, aerial),
      cap,
    );
  }
}

/** A ball of radius `r`. */
function ball(r: number, material: threeTypes.Material): Mesh {
  const geometry = new SphereGeometry(r, SEG.part, SEG.rings);
  return place(new Mesh(geometry, material));
}

/** The edge router: a rack unit, ears bolted at the sides, each with its slot. */
export function ears(sh: threeTypes.Group, { t, w, h, front }: ShellCtx): void {
  if (t !== 4) {
    return;
  }
  for (const [a, b] of [
    [-w - 200, -w],
    [0, 200],
  ] as const) {
    const c = (a + b) / 2,
      slot = outlinePts(lay([c - 55, c + 55], [h / 2 - 150, h / 2 + 150]), 55);
    const outline = outlinePts(lay([a, b], [ROUTER_UNDER, h]), 30, undefined, SEG.cornerCoarse),
      ear = shapeOf(outline, [slot]);
    sh.add(slab(ear, -110, 0, front));
  }
}
