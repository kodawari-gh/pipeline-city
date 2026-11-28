// The HDMI plug (plugs3d.ts).
import { Group, Mesh, Path, Shape } from 'three';
import type * as threeTypes from 'three';
import { extrude, place, SEG, softBox } from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import { bootAt, box, boxes, keyed, relief, taper } from './plugkit3d';
import { HDMI, bootScale } from './plugspec3d';
import type * as specTypes from './plugspec3d';

type Tip = specTypes.HdmiFit['tip'];

/** The shell, from its open front (`zf`) to inside the boot (`zs`), its wall `t` thick. */
function shell({ w, h, cut }: Tip, { zf, zs, t }: { zf: number; zs: number; t: number }, m: threeTypes.Material): Mesh {
  const iw = w - 2 * t,
    ih = h - 2 * t,
    out = keyed(new Shape(), { w, h }, cut);
  out.holes.push(keyed(new Path(), { w: iw, h: ih }, Math.max(0.5, cut - t * 0.6)));
  const sg = extrude(out, { depth: zs - zf, bevelEnabled: false, curveSegments: SEG.curveFlat });
  sg.translate(0, 0, zf);
  return place(new Mesh(sg, m));
}

/** The insulator: solid behind the slot, the slot's walls ahead of it (its front 0.8 mm in from the shell's), the contacts on the slot's walls. */
function insulator(
  g: Group,
  { tip, k }: specTypes.HdmiFit,
  { zf, zs, t }: { zf: number; zs: number; t: number },
): void {
  const black = mat(0x05_06_08, { roughness: 0.7 }),
    goldM = mat(0xd4_af_5f, { metalness: 0.9, roughness: 0.3 });
  const iw = tip.w - 2 * t,
    ih = tip.h - 2 * t,
    sw = tip.w * 0.74,
    sh = Math.min(ih * 0.4, Math.max(2, 1.4 * k)),
    zi = zf + 0.8 * k,
    zd = zf + 7 * k,
    ahead = [zi, zd] as const;
  g.add(box({ x: [-iw / 2, iw / 2], y: [-ih / 2, ih / 2], z: [zd, zs] }, black));
  g.add(
    box({ x: [-iw / 2, iw / 2], y: [sh / 2, ih / 2], z: ahead }, black),
    box({ x: [-iw / 2, iw / 2], y: [-ih / 2, -sh / 2], z: ahead }, black),
  );
  g.add(
    box({ x: [-iw / 2, -sw / 2], y: [-sh / 2, sh / 2], z: ahead }, black),
    box({ x: [sw / 2, iw / 2], y: [-sh / 2, sh / 2], z: ahead }, black),
  );
  const pitch = sw / 10.5,
    cw = pitch * 0.45,
    ct = Math.max(0.6, 0.1 * k),
    cl = 4.5 * k,
    cz = zi + 0.6 * k + cl / 2,
    pins = [];
  for (let i = 0; i < 10; i++) {
    pins.push({ x: (i - 4.5) * pitch, y: sh / 2 - ct / 2, z: cz, sx: cw, sy: ct, sz: cl });
  }
  for (let i = 0; i < 9; i++) {
    pins.push({ x: (i - 4) * pitch, y: -sh / 2 + ct / 2, z: cz, sx: cw, sy: ct, sz: cl });
  }
  g.add(boxes(goldM, pins));
}

/** The collar, the boot, its ribs and the strain relief, `b` units a mm, the plug `l` long. */
function backEnd(g: Group, { tip, cable }: specTypes.HdmiFit, { b, l }: { b: number; l: number }): void {
  const boot = mat(0x1d_1e_22, { roughness: 0.5 }),
    z0 = -l + 1.2 * b,
    z1 = -l + 2.4 * b,
    z2 = -l + 23.5 * b,
    B = HDMI.boot;
  g.add(
    softBox(
      { x: -(tip.w / 2 + 0.9 * b), y: -(tip.h / 2 + 0.9 * b), w: tip.w + 1.8 * b, h: tip.h + 1.8 * b },
      z0,
      z1 + 0.5 * b,
      boot,
      0.8 * b,
    ),
  );
  const size = { w0: B.w * b, h0: B.h * b, w1: B.w1 * b, h1: B.h1 * b };
  g.add(taper(size, { z0: z1, z1: z2, r: 2.4 * b, bev: 1.1 * b }, boot));
  const ribs = [];
  for (let i = 0; i < 6; i++) {
    const z = z1 + (4.5 + i * 1.7) * b,
      { w, h } = bootAt(B, { z, z0: z1, z1: z2, b });
    for (const s of [-1, 1]) {
      ribs.push({ x: 0, y: s * (h / 2 + 0.05 * b), z, sx: w * 0.62, sy: 0.5 * b, sz: 0.55 * b });
    }
  }
  g.add(boxes(boot, ribs));
  const r1 = cable + 0.35 * b,
    r0 = Math.max(r1 + 0.3 * b, Math.min(4.1 * b, cable + 1.2 * b));
  g.add(relief({ z0: z2 - 0.6 * b, z1: 0, r0, r1, pitch: 1.6 * b, rib: 0.25 * b }, boot));
}

/**
 * An HDMI plug: the nickel-plated keyed shell, open at its front, the black insulator in it with the slot the socket's tongue goes into and the
 * 19 gold contacts (ten on the slot's top, nine on its floor); the collar where the shell goes into the boot; the moulded boot, tapering back,
 * its grip ribs across both broad faces; the ribbed strain relief down to the cable.
 */
export function hdmiPlug(f: specTypes.HdmiFit): { body: Group; l: number } {
  const { k, tip, cable } = f,
    b = bootScale(k, cable, { h: HDMI.boot.h, share: 0.68 }),
    l = HDMI.l * b,
    g = new Group();
  const nickel = mat(0xb9_ba_bf, { metalness: 0.9, roughness: 0.26 }),
    ends = { zf: -l - HDMI.in * k, zs: -l + 3 * b, t: Math.max(2, 0.3 * k) };
  g.add(shell(tip, ends, nickel));
  insulator(g, f, ends);
  backEnd(g, f, { b, l });
  return { body: g, l };
}
