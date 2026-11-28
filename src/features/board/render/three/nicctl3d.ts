// A network card's controller on its top face (nic3d.ts): its die and lid (nicchip3d.ts), a QFN's terminals or a BGA's sink.
import { BoxGeometry, Group } from 'three';
import type * as threeTypes from 'three';
import { must } from '@/core/render/must';
import { drum, instanced, rectBox, SEG } from '@/core/render/three/geometry';
import type * as geometryTypes from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import { tag } from '@/core/render/three/pick';
import type * as niccopperTypes from './niccopper';
import { mirror, nicChip } from './nicchip3d';
import type * as nicchip3dTypes from './nicchip3d';
import { pinCoil } from './nicpart3d';
import { NIC_TOP } from './nicspec3d';
import type * as nicspec3dTypes from './nicspec3d';
import { MM } from './pcbkit3d';

/** A QFN's terminals along its four edges at a 0.5 mm pitch, each over its pad. */
function qfnPads(
  ctl: Group,
  chip: geometryTypes.RectLike,
  { zu, tin }: { zu: number; tin: threeTypes.Material },
): void {
  const cs = chip.w,
    z = zu + 0.1 * MM,
    along = { sx: 0.25 * MM, sy: 0.3 * MM, sz: 0.2 * MM },
    across = { sx: 0.3 * MM, sy: 0.25 * MM, sz: 0.2 * MM };
  const pads = Array.from({ length: 16 }, (_, k) => {
    const o = (k - 7.5) * 0.5 * MM;
    return [
      { x: chip.x + cs / 2 + o, y: -(chip.y - 0.12 * MM), z, ...along },
      { x: chip.x + cs / 2 + o, y: -(chip.y + cs + 0.12 * MM), z, ...along },
      { x: chip.x - 0.12 * MM, y: -(chip.y + cs / 2 + o), z, ...across },
      { x: chip.x + cs + 0.12 * MM, y: -(chip.y + cs / 2 + o), z, ...across },
    ];
  }).flat();
  const unit = new BoxGeometry(1, 1, 1);
  ctl.add(instanced(unit, tin, pads));
}

/** A low sink on a thermal pad: a plate, fins along the card on it, the push pins through two opposite corners: all of it goes with the lid. */
function bgaSink(lid: Group, sink: geometryTypes.RectLike, { zu, C }: { zu: number; C: nicspec3dTypes.Ctrl }): void {
  const { x: sx, y: sy, w: ss } = sink;
  const sinkM = mat(C.sinkHex, { metalness: C.sinkHex > 0x80_80_80 ? 0.75 : 0.45, roughness: 0.4 }),
    b0 = zu + 2.5 * MM,
    b1 = b0 + 0.7 * MM;
  lid.add(rectBox({ x: sx, y: sy, w: ss, h: ss }, b0, b1, sinkM));
  const pins = [
      [sx + 3 * MM, sy + 3 * MM],
      [sx + ss - 3 * MM, sy + ss - 3 * MM],
    ] as const,
    fins = [];
  for (let y = sy + 1.2 * MM; y < sy + ss - 0.8 * MM; y += 2.6 * MM) {
    const from = Math.abs(y - pins[0][1]) < 3 * MM ? sx + 6.2 * MM : sx,
      to = Math.abs(y - pins[1][1]) < 3 * MM ? sx + ss - 6.2 * MM : sx + ss;
    fins.push({
      x: (from + to) / 2,
      y: -y,
      z: (b1 + zu + NIC_TOP) / 2,
      sx: to - from,
      sy: 0.9 * MM,
      sz: zu + NIC_TOP - b1,
    });
  }
  const unit = new BoxGeometry(1, 1, 1);
  lid.add(instanced(unit, sinkM, fins));
  // (a push pin's post, its spring pressed nearly flat, its head: the sink is too low for the tall pin of a high one)
  const pinM = mat(C.pinHex, { roughness: 0.55 }),
    spring = mat(0xb9_ba_bf, { metalness: 0.85, roughness: 0.3 });
  for (const [px, py] of pins) {
    lid.add(
      drum({ x: px, y: py, z0: b1, z1: b1 + 0.8 * MM, r: 1.1 * MM, sides: SEG.post }, pinM),
      drum({ x: px, y: py, z0: b1 + 0.8 * MM, z1: b1 + 1.1 * MM, r: 2.3 * MM, sides: SEG.drum }, pinM),
    );
    lid.add(pinCoil({ px, py: -py, b1, rise: 0.6 * MM }, spring));
  }
}

/** The controller into the top face's group (tagged `id`): a QFN on the gigabit card, a lidded BGA under its sink on the faster ones. */
export function nicController(
  top: Group,
  a: niccopperTypes.NicCopper['at'],
  o: {
    id: string;
    zu: number;
    C: nicspec3dTypes.Ctrl;
    tin: threeTypes.Material;
    plan: geometryTypes.RectLike;
    floor?: nicchip3dTypes.DieFloor | undefined;
  },
): nicchip3dTypes.NicChip {
  const ctl = tag(new Group(), o.id),
    rect = mirror(a.chip),
    made = nicChip(ctl, rect, { qfn: a.qfn, zu: o.zu, mark: o.C.mark, U: mirror, plan: o.plan, floor: o.floor }),
    core: nicchip3dTypes.NicChip = { ...made, rect: mirror(made.rect) };
  top.add(ctl);
  if (a.qfn) {
    qfnPads(ctl, a.chip, o);
  } else {
    bgaSink(made.lid, must(a.sink, 'the sink'), o);
  }
  return core;
}
