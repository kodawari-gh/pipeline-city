// The plugs a QSFP+ cage takes (plugs3d.ts): the direct attach lead's plug, and the adapter an RJ45 patch lead plugs into.
import { Group } from 'three';
import type * as threeTypes from 'three';
import { softBox } from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import { bootAt, box, boxes, pullTab, relief, taper } from './plugkit3d';
import { ADAPTER, QSFPM, adapterLength, bootScale, rj45Jack } from './plugspec3d';
import type * as specTypes from './plugspec3d';
import { rj45Plug } from './rj45plug3d';

type Body = specTypes.QsfpFit['body'];

const zincMat = (): threeTypes.Material => mat(0x95_9a_a3, { metalness: 0.85, roughness: 0.42 });
const tabMat = (): threeTypes.Material => mat(0x16_29_4d, { roughness: 0.5 });

/** A QSFP+ module's nose, ahead of the cage's mouth (at z = `zf`): the dark recess in its face with the two rows of gold fingers of its card edge in it. */
function qsfpNose(g: Group, B: Body, { k, zf }: { k: number; zf: number }): void {
  const dark = mat(0x05_06_08, { roughness: 0.7 }),
    goldM = mat(0xd4_af_5f, { metalness: 0.9, roughness: 0.3 });
  const iw = B.w - 2.4 * k,
    ih = 3.4 * k,
    pitch = 0.8 * k,
    fingers = [];
  g.add(box({ x: [-iw / 2, iw / 2], y: [-ih / 2, ih / 2], z: [zf - 0.08 * k, zf + 0.3 * k] }, dark));
  for (const s of [-1, 1]) {
    for (let i = 0; i < 19; i++) {
      fingers.push({ x: (i - 9) * pitch, y: s * 0.95 * k, z: zf - 0.1 * k, sx: 0.42 * k, sy: 1.1 * k, sz: 0.1 * k });
    }
  }
  g.add(boxes(goldM, fingers));
}

/** The grip: four ribs across each broad face, on the part that stands out of the cage (at `z0`; `s` units a mm along it). */
function gripRibs(
  B: Body,
  k: number,
  { z0, s }: { z0: number; s: number },
): { x: number; y: number; z: number; sx: number; sy: number; sz: number }[] {
  const hy = B.h / 2,
    ribs = [];
  for (let i = 0; i < 4; i++) {
    for (const side of [-1, 1]) {
      ribs.push({
        x: 0,
        y: side * (hy + 0.12 * k),
        z: z0 + (2.6 + i * 2.5) * s,
        sx: B.w * 0.72,
        sy: 0.4 * k,
        sz: 0.7 * k,
      });
    }
  }
  return ribs;
}

/** The pull tab: a strip with its top face at `top`, from its root on the housing's keyed side. */
function tab(g: Group, { body: B, k }: specTypes.QsfpFit, { zr, top }: { zr: number; top: number }): void {
  const A = QSFPM.tab,
    tw = A.w * k,
    hy = B.h / 2,
    tabM = tabMat();
  g.add(pullTab({ w: tw, z0: zr, z1: zr + A.l * k, ring: A.ring * k, t: A.t * k, y: top }, tabM));
  g.add(box({ x: [-tw / 2, tw / 2], y: [top - A.t * k, -hy + 0.3 * k], z: [zr, zr + 2.2 * k] }, tabM));
}

/** The collar, the boot (from the housing's end at `zo`) with its ribs, the strain relief. Returns the boot's height at the collar. */
function backEnd(
  g: Group,
  { body: B, k, cable, tone }: specTypes.QsfpFit,
  { zo, b }: { zo: number; b: number },
): number {
  const T = QSFPM.boot,
    boot = mat(tone, { roughness: 0.55 }),
    hx = B.w / 2,
    hy = B.h / 2,
    bh = T.h * b,
    z1 = zo + 1.2 * b,
    z2 = zo + (1.2 + T.l) * b,
    ribs = [];
  g.add(
    softBox(
      { x: -(hx + 0.2 * k), y: -(hy + 0.2 * k), w: B.w + 0.4 * k, h: B.h + 0.4 * k },
      zo - 0.2 * b,
      z1 + 0.4 * b,
      boot,
      0.6 * k,
    ),
  );
  const size = { w0: T.w * b, h0: bh, w1: T.w1 * b, h1: T.h1 * b };
  g.add(taper(size, { z0: z1, z1: z2, r: 2.4 * b, bev: 1.1 * b }, boot));
  for (let i = 0; i < 5; i++) {
    const z = z1 + (4 + i * 3.6) * b,
      { w, h } = bootAt(T, { z, z0: z1, z1: z2, b });
    for (const s of [-1, 1]) {
      ribs.push({ x: 0, y: s * (h / 2 + 0.05 * b), z, sx: w * 0.62, sy: 0.5 * b, sz: 0.6 * b });
    }
  }
  g.add(boxes(boot, ribs));
  const r1 = cable + 0.3 * b,
    r0 = Math.max(r1 + 0.3 * b, Math.min(4.6 * b, cable + 1.6 * b));
  g.add(relief({ z0: z2 - 0.6 * b, z1: 0, r0, r1, pitch: 1.8 * b, rib: 0.25 * b }, boot));
  return bh;
}

/**
 * A QSFP+ plug: the module's satin housing (its nose with the dark recess and the two rows of gold fingers of its card edge, the grip ribs across both broad faces out of the cage), the collar, the
 * moulded boot in the cable's colour with its ribs, the strain relief down to the cable, and the blue pull tab on the keyed side (-y) with its ring.
 */
export function qsfpPlug(f: specTypes.QsfpFit): { body: Group; l: number } {
  const { k, body: B, cable } = f,
    Q = QSFPM,
    b = bootScale(k, cable, { h: Q.boot.h, share: 0.6 }),
    l = Q.l * b,
    g = new Group();
  const zinc = zincMat(),
    hx = B.w / 2,
    hy = B.h / 2,
    zf = -l - Q.in * k,
    zo = -l + Q.out * b;
  // the housing, from its nose to the collar, and the nose's recess with the card edge's fingers in it
  g.add(softBox({ x: -hx, y: -hy, w: B.w, h: B.h }, zf, zo, zinc, 0.5 * k));
  qsfpNose(g, B, { k, zf });
  g.add(boxes(zinc, gripRibs(B, k, { z0: -l, s: b })));
  const bh = backEnd(g, f, { zo, b });
  // the pull tab: a strip just under the boot, its root on the housing's keyed side
  tab(g, f, { zr: -l + Q.tab.root * k, top: -(bh / 2 + 0.25 * k) });
  g.userData['plug'] = 'qsfp';
  return { body: g, l };
}

/** The SFP+ module in the adapter's end (from `zq` to `zo`): a narrower body, and five fins across its top that join the grip's `ribs`. */
function sfpModule(
  g: Group,
  k: number,
  { zq, zo, ribs, zinc }: { zq: number; zo: number; ribs: ReturnType<typeof gripRibs>; zinc: threeTypes.Material },
): void {
  const A = ADAPTER,
    sw = A.sfp.w * k,
    sh = A.sfp.h * k;
  g.add(softBox({ x: -sw / 2, y: -sh / 2, w: sw, h: sh }, zq - 0.6 * k, zo, zinc, 0.4 * k));
  for (let i = 0; i < 5; i++) {
    ribs.push({ x: 0, y: sh / 2 + 0.12 * k, z: zq + (5 + i * 5.5) * k, sx: sw * 0.78, sy: 0.4 * k, sz: 1.6 * k });
  }
  g.add(boxes(zinc, ribs));
}

/**
 * A QSFP+ to RJ45 adapter with the lead's RJ45 plug in it (`ADAPTER`): the QSFP+ housing with its nose and grip ribs, the SFP+ module in its end with its fins and the RJ45 mouth in its face, the pull tab on the
 * keyed side under it, and the RJ45 plug (a plug for a compact jack at the cage's scale, its own boot) seated in the mouth. One part to the hand and the seat: its socket's mouth (the cage's) is at z = -l, the cable
 * leaves at 0.
 */
export function adapterPlug(f: specTypes.QsfpFit): { body: Group; l: number } {
  const { k, body: B, cable } = f,
    A = ADAPTER,
    rj = rj45Plug(rj45Jack(k, cable, f.tone)),
    l = adapterLength(f),
    g = new Group();
  const dark = mat(0x05_06_08, { roughness: 0.7 }),
    hx = B.w / 2,
    hy = B.h / 2,
    z0 = -l,
    zf = z0 - QSFPM.in * k,
    zq = z0 + A.qsa * k,
    zo = z0 + A.out * k,
    zinc = zincMat();
  // the QSFP+ housing, from its nose to its face, where the SFP+ module comes out of it
  g.add(softBox({ x: -hx, y: -hy, w: B.w, h: B.h }, zf, zq, zinc, 0.5 * k));
  qsfpNose(g, B, { k, zf });
  sfpModule(g, k, { zq, zo, ribs: gripRibs(B, k, { z0, s: k }), zinc });
  // the dark RJ45 mouth a hair proud of the module's face
  const mw = A.mouth.w * k,
    mh = A.mouth.h * k;
  g.add(box({ x: [-mw / 2, mw / 2], y: [-mh / 2, mh / 2], z: [zo - 0.05 * k, zo + 0.08 * k] }, dark));
  // the pull tab, as the QSFP+ plug's: its root on the housing's keyed side, the strip under the module
  tab(g, f, { zr: z0 + QSFPM.tab.root * k, top: -(hy + 0.35 * k) });
  // (the lead's own plug stands where its socket's mouth is the module's, 0.85 behind the face: its frame is the adapter's)
  g.add(rj.body);
  g.userData['plug'] = 'adapter';
  return { body: g, l };
}

/**
 * The plug a QSFP+ cage takes at one end of a lead whose other end is in a port of kind `far`: the QSFP+ plug of a direct attach lead for another cage (40GBASE-CR4), the adapter an RJ45 patch lead plugs into for an RJ45
 * jack. (An RJ45 jack takes an RJ45 plug whatever the far end is: the adapter is the cage's.)
 */
export const cagePlug = (f: specTypes.QsfpFit, far: specTypes.PortKind): { body: Group; l: number } =>
  far === 'qsfp' ? qsfpPlug(f) : adapterPlug(f);
