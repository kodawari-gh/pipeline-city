// The parts of the router's board (routerboard3d.ts), each built onto its plate: the SoC under its lid, the memory, the flash, the PHYs, the
// radio and the power. The board itself and the label: routerprint3d.ts.
import { Group } from 'three';
import { drum, SEG, softBox } from '@/core/render/three/geometry';
import type * as geometryTypes from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import { tag } from '@/core/render/three/pick';
import { ROUTER_DIE, fmtSize } from '@/features/network/render/router/routerplan';
import type * as routerplanTypes from '@/features/network/render/router/routerplan';
import type { DieFloor } from './nicchip3d';
import { crystal, inductor, lidBase, passives, pkg } from './pcbkit3d';
import type * as pcbkit3dTypes from './pcbkit3d';
import { hull, mm } from './routerboardfit3d';
import type * as fitTypes from './routerboardfit3d';
import { dcJack, legs, mains, qfnLeads } from './routerchips3d';

export { bareBoard, labelPart } from './routerprint3d';

/** The board being built: its tier, layout and parts' places, the plate they stand on, and how a part joins it and is listed as a body. */
export interface Bench {
  t: number;
  spec: fitTypes.Spec;
  input: ReturnType<typeof routerplanTypes.routerInput>;
  fit: fitTypes.BoardFit;
  plate: Group;
  tin: ReturnType<typeof mat>;
  /** A part's group on the plate, tagged `id`. */
  part: (id: string) => Group;
  /** Lists a body: its id, its rectangle and its height over the component side. */
  own: (id: string, r: geometryTypes.RectLike, h: number) => void;
}

/** A body on the plate: its id, its rectangle and its height over the component side. */
export interface Placed {
  id: string;
  r: geometryTypes.RectLike;
  h: number;
}

/** A bench over an empty plate, and the list its bodies go on. */
export function benchOn(
  plate: Group,
  built: Pick<Bench, 't' | 'spec' | 'fit' | 'input'>,
): { bench: Bench; placed: Placed[] } {
  const placed: Placed[] = [];
  const bench: Bench = {
    ...built,
    plate,
    tin: mat(0xb9_ba_bf, { metalness: 0.9, roughness: 0.32 }),
    part: (id) => {
      const g = tag(new Group(), id);
      plate.add(g);
      return g;
    },
    own: (id, r, h) => {
      placed.push({ id, r, h });
    },
  };
  return { bench, placed };
}

const DIE_NAMES: Record<number, string[]> = {
  1: ['RL-R110', '1C 400MHz', 'A1 2241'],
  2: ['RL-R210', '2C 880MHz', 'A2 2244'],
  3: ['RL-R510', '4C 1.4GHz', 'B0 2248'],
  4: ['RL-R740', '8C 2.0GHz', 'B1 2251'],
};

/** The decoupling capacitors along the SoC's edges. */
function decoupling({ fit, plate }: Bench): void {
  const caps: pcbkit3dTypes.Passive[] = [];
  for (let k = 0; k < 6; k++) {
    const x = fit.soc.x + mm(1.8) + k * ((fit.soc.w - mm(3.6)) / 5);
    caps.push(
      { x, y: fit.soc.y - mm(1.3), pkg: '0402', kind: 'cap' },
      { x, y: fit.soc.y + fit.soc.h + mm(1.3), pkg: '0402', kind: k % 3 === 2 ? 'res' : 'cap' },
    );
  }
  passives(plate, caps, 0);
}

/** The SoC as built: its lid, the die's top, its floorplan (null with none) and how many units a plan unit is. */
export interface SocBuild {
  lid: Group;
  dieTop: number;
  scale: number;
  made: ReturnType<DieFloor> | undefined;
}

/** The SoC: a substrate with its die (flip-chip) under a nickel lid that fades as the camera comes in; the die wears the floorplan. */
export function socPart(b: Bench, floor: DieFloor | undefined): SocBuild {
  const { t, fit } = b,
    soc = b.part('router.soc'),
    lid = new Group(),
    cx = fit.soc.x + fit.soc.w / 2,
    cy = fit.soc.y + fit.soc.h / 2,
    h = mm(2.4),
    base = lidBase(h);
  const silicon = mat(0x1d_1e_22, { metalness: 0.35, roughness: 0.3 });
  soc.add(
    softBox(fit.soc, 0, base, mat(0x17_3d_29, { roughness: 0.55 }), 2),
    softBox(fit.die, base, base + mm(0.8), silicon, 2),
  );
  pkg(lid, fit.soc, { z: 0, h, lines: DIE_NAMES[t] ?? [], lid: true, lidOnly: true });
  soc.add(lid);
  const dieTop = base + mm(0.8),
    scale = fit.die.w / ROUTER_DIE.w,
    frame = new Group();
  frame.position.set(cx - (scale * ROUTER_DIE.w) / 2, -cy + (scale * ROUTER_DIE.h) / 2, dieTop);
  frame.scale.setScalar(scale);
  const made = floor?.(frame, scale);
  if (made) {
    soc.add(frame);
    made.root.visible = false;
  }
  b.own('router.soc', fit.soc, h);
  decoupling(b);
  return { lid, dieTop, scale, made };
}

/** The memory: FBGA packages with their marking, one to four of them. */
export function memoryPart(b: Bench): void {
  const { fit, input: i } = b,
    dram = b.part('router.dram'),
    size = i.dram.mb / i.dram.chips;
  for (const [k, r] of fit.dram.entries()) {
    const lines = [`H5${i.dram.kind.slice(0, 4)}${k + 1}`, `${fmtSize(size)} ${i.dram.kind}`, 'RELAY 2243'];
    pkg(dram, r, { z: 0, h: mm(1.2), lines, pin1: 'nw' });
  }
  b.own('router.dram', hull(fit.dram), mm(1.2));
}

/** The flash: a SOIC-8 on its gull wings (NOR), or a TSOP-48 (NAND). */
export function flashPart(b: Bench): void {
  const { fit, input: i, tin } = b,
    { tsop } = b.spec,
    flash = b.part('router.flash'),
    h = mm(tsop ? 1.1 : 1.75),
    lines = tsop
      ? [`MX30${i.flash.mb}`, `${fmtSize(i.flash.mb)} NAND`, 'RELAY 2245']
      : [`25Q${i.flash.mb * 8}`, `${fmtSize(i.flash.mb)} NOR`];
  pkg(flash, fit.flash, { z: 0, h, lines, pin1: 'nw' });
  legs(flash, fit.flash, { n: tsop ? 24 : 4, pitch: tsop ? mm(0.5) * 1.6 : mm(1.27), tin });
  b.own('router.flash', fit.flash, h);
}

/** The PHYs over the jacks they serve: the WAN's alone, the LAN's four ports in one switch chip; a QFN each (the 10G and core switch a BGA). */
export function phyParts(b: Bench): void {
  const { t, fit, input: i, tin } = b,
    wan = b.part('router.wanphy'),
    lan = b.part('router.lanphy'),
    bga = t >= 3,
    h = mm(bga ? 1.6 : 0.9);
  pkg(wan, fit.wanphy, { z: 0, h: mm(0.9), lines: ['RL-P1', i.std], pin1: 'nw' });
  qfnLeads(wan, fit.wanphy, { pitch: mm(0.5), tin });
  pkg(lan, fit.lanphy, { z: 0, h, lines: [bga ? 'RL-S4X' : 'RL-S4', `${i.lan} PORT`], pin1: 'nw' });
  if (!bga) {
    qfnLeads(lan, fit.lanphy, { pitch: mm(0.5), tin });
  }
  b.own('router.wanphy', fit.wanphy, mm(0.9));
  b.own('router.lanphy', fit.lanphy, h);
}

/** The radio (home and gigabit routers): a shielded module, the two aerials' sockets beside it. */
export function radioPart(b: Bench): void {
  const { t, fit, input: i } = b;
  if (!fit.radio || !i.radio) {
    return;
  }
  const radio = b.part('router.radio'),
    can = mat(0xb9_ba_bf, { metalness: 0.85, roughness: 0.3 }),
    hole = mat(0x05_06_08, { roughness: 0.8 });
  const lines = [`RL-W${t}10`, i.radio.bands];
  pkg(radio, fit.radio, { z: 0, h: mm(2), lines, mould: 0x4e_53_60, bevel: 6, dot: false });
  for (const r of fit.ufl) {
    radio.add(
      drum({ x: r.x + r.w / 2, y: r.y + r.h / 2, z0: 0, z1: mm(1.2), r: mm(1.15), sides: SEG.part }, can),
      drum({ x: r.x + r.w / 2, y: r.y + r.h / 2, z0: mm(1.2), z1: mm(1.3), r: mm(0.6), sides: SEG.part }, hole),
    );
  }
  b.own('router.radio', hull([fit.radio, ...fit.ufl]), mm(2));
}

/** The power: the barrel jack (the home, gigabit and 10G routers) or the edge router's mains inlet over its supply, the regulator, its inductors and the crystal beside the SoC. */
export function powerPart(b: Bench): void {
  const { fit, plate } = b,
    power = b.part('router.power');
  if (fit.psu) {
    mains(power, fit.power, fit.psu);
  } else {
    dcJack(power, fit.power, mm(11));
  }
  pkg(power, fit.reg, { z: 0, h: mm(0.85), lines: ['PL3A'], pin1: 'nw' });
  for (const [k, r] of fit.coils.entries()) {
    inductor(power, r, { z: 0, h: mm(2), value: k > 0 ? '1R0' : 'R47' });
  }
  const all = fit.psu ? [fit.power, fit.psu] : [fit.power, fit.reg, ...fit.coils];
  b.own('router.power', hull(all), mm(fit.psu ? 19.5 : 12.4));
  crystal(plate, fit.xtal, { z: 0, h: mm(0.8), value: '25.000' });
}
