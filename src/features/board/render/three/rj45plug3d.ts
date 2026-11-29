// The RJ45 plug (plugs3d.ts).
import { BoxGeometry, CylinderGeometry, Group, Mesh } from 'three';
import type * as threeTypes from 'three';
import { place, SEG, softBox } from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import { bootAt, box, boxes, relief, taper } from './plugkit3d';
import { RJ45, bootScale } from './plugspec3d';
import type * as specTypes from './plugspec3d';

/** T568B: the eight wires' colours, pin 1 to 8 (white-orange, orange, white-green, blue, white-blue, green, white-brown, brown). */
const PAIRS = [0xf0_d7_bd, 0xe8_77_2b, 0xd3_e8_cf, 0x2f_63_c8, 0xd2_db_f1, 0x3a_9a_4a, 0xe3_d6_c6, 0x7a_4a_2a];

/** Where the plug's parts are: its front, the back of its body, the boot's scale and its length. */
interface Ends {
  zf: number;
  zb: number;
  b: number;
  l: number;
}

/** The wires and the jacket inside, then the blades, standing in their slots at the front with their tops at the contact face. */
function wiring(
  g: Group,
  { k, body: B, cable }: specTypes.Rj45Fit,
  { ends: { zf, zb, b }, boot }: { ends: Ends; boot: threeTypes.Material },
): void {
  const hy = B.h / 2,
    pitch = Math.min(1.02 * k, B.w / 11),
    wr = Math.min(0.35 * k, pitch * 0.42),
    jr = Math.min(cable, hy - 0.6 * k),
    wy = hy - 2.5 * k;
  for (const [i, c] of PAIRS.entries()) {
    const x = (i - 3.5) * pitch;
    g.add(box({ x: [x - wr, x + wr], y: [wy - wr, wy + wr], z: [zf + 2 * k, zb - 4 * b] }, mat(c, { roughness: 0.5 })));
  }
  const round = new CylinderGeometry(jr, jr, 6 * b, SEG.post).rotateX(Math.PI / 2),
    jacket = new Mesh(round, boot);
  jacket.position.set(0, 0, zb - 3 * b);
  g.add(place(jacket));
  const goldM = mat(0xd4_af_5f, { metalness: 0.9, roughness: 0.3 }),
    blades = [];
  for (let i = 0; i < 8; i++) {
    blades.push({
      x: (i - 3.5) * pitch,
      y: hy - 1.25 * k,
      z: zf + 2.1 * k,
      sx: Math.max(1, 0.3 * k),
      sy: 2.4 * k,
      sz: 3 * k,
    });
  }
  g.add(boxes(goldM, blades));
}

/**
 * The latch: from 3.5 mm behind the front, rising off the keyed side to `rise` at the mouth, on out past it to its thumb end; its shoulders, just
 * in from the mouth, and the thumb end's pad.
 */
function latchArm(
  g: Group,
  { k, body: B, latch }: specTypes.Rj45Fit,
  { ends: { zf, b, l }, lever }: { ends: Ends; lever: threeTypes.Material },
): void {
  const hy = B.h / 2,
    za = zf + 3.5 * k,
    zt = -l + 4 * Math.min(k, b),
    rise = (latch.rise * (zt - za)) / (-l - za),
    th = Math.max(2, 0.9 * k),
    L = Math.hypot(zt - za, rise);
  const arm = new Mesh(new BoxGeometry(latch.w * 0.62, th, L), lever);
  arm.rotation.x = Math.atan2(rise, zt - za);
  arm.position.set(0, -hy - rise / 2 + th / 2, (za + zt) / 2);
  g.add(place(arm));
  const at = (z: number): number => -hy - (latch.rise * (z - za)) / (-l - za);
  const s0 = -l - 3.5 * k,
    s1 = -l - 1.5 * k,
    end = at(zt);
  g.add(box({ x: [-latch.w / 2, latch.w / 2], y: [at(s1), -hy + 0.1], z: [s0, s1] }, lever));
  g.add(
    box(
      {
        x: [-latch.w * 0.31, latch.w * 0.31],
        y: [end - th * 0.6, end + th * 0.4],
        z: [zt - 1.6 * Math.min(k, b), zt],
      },
      lever,
    ),
  );
}

/** The boot, its ridges across the sides, the relief down to the cable. */
function backEnd(g: Group, cable: number, { ends: { zb, b }, boot }: { ends: Ends; boot: threeTypes.Material }): void {
  const R = RJ45.boot,
    z2 = zb + 9 * b,
    ridges = [],
    size = { w0: R.w * b, h0: R.h * b, w1: R.w1 * b, h1: R.h1 * b };
  g.add(taper(size, { z0: zb, z1: z2, r: 2 * b, bev: 0.9 * b }, boot));
  for (let i = 0; i < 4; i++) {
    const z = zb + (1.8 + i * 1.7) * b,
      { w, h } = bootAt(R, { z, z0: zb, z1: z2, b });
    for (const s of [-1, 1]) {
      ridges.push({ x: s * (w / 2 + 0.05 * b), y: 0, z, sx: 0.5 * b, sy: h * 0.66, sz: 0.6 * b });
    }
  }
  g.add(boxes(boot, ridges));
  const r1 = cable + 0.3 * b,
    r0 = Math.max(r1 + 0.3 * b, Math.min(3.9 * b, cable + 1.2 * b));
  g.add(relief({ z0: z2 - 0.5 * b, z1: 0, r0, r1, pitch: 1.5 * b, rib: 0.22 * b }, boot));
}

/**
 * An RJ45 plug: the clear polycarbonate body, the eight gold blades at 1.02 mm pitch in its front on the contact side, the eight wires (T568B) run
 * up to them and the cable's jacket crimped into its back, seen through it; the latch on the keyed side, its shoulders that catch in the jack, its
 * thumb end out past the mouth; the boot in the cable's colour with its grip ridges, tapering down to the cable.
 */
export function rj45Plug(f: specTypes.Rj45Fit): { body: Group; l: number } {
  const { k, body: B, cable } = f,
    b = bootScale(k, cable, { h: RJ45.boot.h, share: 0.62 }),
    l = RJ45.l * b,
    g = new Group();
  const clear = mat(0xff_ff_ff, { transparent: true, opacity: 0.4, roughness: 0.1, metalness: 0 }),
    lever = mat(0xff_ff_ff, { transparent: true, opacity: 0.6, roughness: 0.15 }),
    boot = mat(f.tone, { roughness: 0.55 });
  const ends: Ends = { zf: -l - RJ45.in * k, zb: -l + RJ45.out * b, b, l },
    hy = B.h / 2;
  // the wires and the jacket inside first (the clear body over them draws after)
  wiring(g, f, { ends, boot });
  const shell = softBox({ x: -B.w / 2, y: -hy, w: B.w, h: B.h }, ends.zf, ends.zb, clear, 0.6 * k);
  shell.renderOrder = 1;
  g.add(shell);
  latchArm(g, f, { ends, lever });
  backEnd(g, cable, { ends, boot });
  g.userData['plug'] = 'rj45';
  return { body: g, l };
}
