// A network card's solder side and its bracket (nic3d.ts).
import { Group } from 'three';
import type * as threeTypes from 'three';
import { drum, instanced, rectBox, SEG } from '@/core/render/three/geometry';
import type * as geometryTypes from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import type { CardFrame } from './gpu3d';
import type * as niccopperTypes from './niccopper';
import { serialSticker } from './niclabel3d';
import { backMask, tabMask } from './nicmask3d';
import { solderFillet } from './nicpart3d';
import { ctrlOf } from './nicspec3d';
import { MM, passives } from './pcbkit3d';
import type * as pcbkit3dTypes from './pcbkit3d';

/** A layout rect in the turned-over group's frame (layout y as the negative of its y). */
const turned = (r: geometryTypes.RectLike): geometryTypes.RectLike => ({ x: r.x, y: -(r.y + r.h), w: r.w, h: r.h });

/** A BGA's push pins' barbed tips, split, through the sink's corners. */
function pinTips(d: Group, cu: niccopperTypes.NicCopper, { zd, pinHex, slit }: Tips & { pinHex: number }): void {
  const pinM = mat(pinHex, { roughness: 0.55 });
  for (const h of cu.at.sink ? cu.npth.slice(-2) : []) {
    const r = h.r - 0.15 * MM,
      t = 1.2 * MM;
    d.add(
      drum({ x: h.x, y: -h.y, z0: zd, z1: zd + t, r, sides: SEG.disc }, pinM),
      drum({ x: h.x, y: -h.y, z0: zd + t, z1: zd + t + 0.4 * MM, r: r * 0.75, sides: SEG.disc }, pinM),
    );
    const cut = turned({ x: h.x - r - 0.05 * MM, y: h.y - 0.2 * MM, w: 2 * r + 0.1 * MM, h: 0.4 * MM });
    d.add(rectBox(cut, zd + 0.2 * MM, zd + t + 0.45 * MM, slit));
  }
}

interface Tips {
  zd: number;
  slit: threeTypes.Material;
}

/** The tails of the jacks' through-hole pins, cut short in solder (a fillet over each ring, sized to the ring), and their plastic pegs, split, just through the board. */
function jackTails(d: Group, cu: niccopperTypes.NicCopper, { zd, slit }: Tips): void {
  const solder = mat(0xb9_ba_bf, { metalness: 0.92, roughness: 0.22 }),
    tails = cu.holes.map((h) => ({ x: h.x, y: h.y, z: zd, sx: h.ring / 16, sy: h.ring / 16 }));
  const fillet = solderFillet();
  d.add(instanced(fillet, solder, tails));
  const peg = mat(0x13_15_18, { roughness: 0.6 });
  for (const h of cu.npth.slice(0, cu.npth.length - (cu.at.sink ? 2 : 0))) {
    const r = h.r - 0.15 * MM,
      t = 0.8 * MM,
      cut = turned({ x: h.x - r - 0.05 * MM, y: h.y - 0.2 * MM, w: 2 * r + 0.1 * MM, h: 0.4 * MM });
    d.add(
      drum({ x: h.x, y: -h.y, z0: zd, z1: zd + t, r, sides: SEG.disc }, peg),
      rectBox(cut, zd + 0.2 * MM, zd + t + 0.05 * MM, slit),
    );
  }
}

/**
 * The NIC's back (its solder side, the underside, `Zp` its depth): the mask over its copper (the transmit pairs' capacitors by the fingers, the jacks'
 * centre taps', a BGA's decoupling field under it, the ground pour and its stitching), the passives under it, the tails of the jacks' through-hole pins in solder and their plastic
 * pegs, the sink's push pins' tips through their holes, the serial label and the silkscreen.
 */
export function nicBack(
  g: Group,
  visual: string,
  spec: { f: CardFrame; Zp: number; cu: niccopperTypes.NicCopper },
): void {
  const { f, Zp, cu } = spec;
  g.add(backMask(visual, spec));
  g.add(tabMask(cu, f, { face: 'bottom', z: Zp }));
  // the rest stands on the underside: a group turned over (layout y as its y, depth off the PCB as its z)
  const d = new Group(),
    zd = -Zp;
  d.rotation.x = Math.PI;
  g.add(d);
  passives(
    d,
    cu.parts
      .filter((p) => p.face === 'bottom')
      .map((p): pcbkit3dTypes.Passive => ({ x: p.x, y: -p.y, pkg: p.pkg, kind: p.kind, turn: p.turn })),
    zd,
  );
  const slit = mat(0x05_06_08, { roughness: 0.9 });
  pinTips(d, cu, { zd, slit, pinHex: ctrlOf(visual).pinHex });
  // the jacks stand on the other face
  jackTails(d, cu, { zd, slit });
  serialSticker(d, visual, { r: turned(cu.at.serial), z: zd + 0.15 * MM });
}
