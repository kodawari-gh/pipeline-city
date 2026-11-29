/* oxlint-disable import/max-dependencies -- one model: the module's parts, its art and its copper */
// The secure module as a real TPM daughterboard (docs/PC_PARTS.md "TPM"), the same in the case, in Build my PC and in the gallery: an 18 x 13 mm
// board, 1 mm thick, lying flat on the 7 mm female connector that takes the board's keyed 14-1 header. The connector's 13 contacts come up through
// the board's south end, soldered on top (their tails cut short in their fillets). North of them the TPM chip, bare as on every real module: a
// TSSOP-28 at its real size, turned half round so its LPC row faces the header, its gull-wing legs on their pads, the caps and resistors on its
// nets, and the status LED by the east edge. The copper is routed (`tpmCopper`: every leg to its contact, part or via, ground pours on both
// faces). Both modules talk LPC, as the board's TPM header does. The TPM 1.2 is a green board with tinned (HASL) pads; the TPM 2.0 a black one
// with gold (ENIG) pads and a newer chip. Up close the die fades in over the chip's top, as the case's view draws it (chips3d.ts: `TpmView`
// bare); the LED is lit red there while protected mode is on. The board and what stands on it: tpmboard3d.ts.
import { MeshStandardMaterial } from 'three';
import type * as threeTypes from 'three';
import { Container, Graphics } from 'pixi.js';
import { headerRect, tpmHeader, tpmRect } from '@/core/render/accelart';
import { dieShow } from '@/core/render/lod/lod';
import { FINISH, fadeTree } from '@/core/render/three/artlod';
import type * as geometryTypes from '@/core/render/three/geometry';
import type { Theme } from '@/core/render/theme';
import { BOARD_Z } from '@/features/room/render/three/roomplan';
import { tpmFar, tpmNear } from '@/features/tpm/render/tpmart';
import { tpmCopper } from '@/features/tpm/render/tpmcopper';
import type * as tpmcopperTypes from '@/features/tpm/render/tpmcopper';
import { tpmGeo } from '@/features/tpm/render/tpmlayout';
import { GEO } from '../layout/layout';
import { grow } from './casekit3d';
import { LV_DIE } from './artset3d';
import type * as artset3dTypes from './artset3d';
import { must } from '@/core/render/must';
import { passives, pkg } from './pcbkit3d';
import type * as pcbkit3dTypes from './pcbkit3d';
import { pcbSlab } from './pcbshape3d';
import { LOOK, boardOutline, chipLegs, connector, led, solderTails, tpmMasks } from './tpmboard3d';

type RectLike = geometryTypes.RectLike;

/** The module's depths: the connector's mating face (down on the header's base), the board's underside and top. */
export const TPM_Z = { mate: BOARD_Z + 120, pcb: BOARD_Z + 290, top: BOARD_Z + 312 } as const;

/** What the die's still is painted from: the art's baker, the theme and the module. */
export interface TpmDie {
  art: artset3dTypes.ArtSet;
  T: Theme;
  visual: string;
}

/** A face the case's view draws on, by its rect (layout): the die over the chip's top, or the LED's light over its lens. */
export type TpmFace = geometryTypes.RectLike & { part: 'die' | 'lens' };

/**
 * The die of the module as the 2D view draws it at rest (`TpmView`): the plate, the blocks' wires and cells, the labels, in board units over the
 * die's rect (`tpmGeo`). Null: the board has no header.
 */
function tpmDieArt(T: Theme, visual: string): Container | null {
  const h = tpmHeader(GEO.tier);
  if (!h) {
    return null;
  }
  const geo = tpmGeo(visual, headerRect(h)),
    die = new Container(),
    plate = new Graphics();
  die.position.set(geo.die.x, geo.die.y);
  die.scale.set(geo.scale);
  tpmFar(plate, T, geo.plan);
  const near = tpmNear(T, geo.plan);
  die.addChild(plate, near.wires, near.cells, near.names, near.subs);
  return die;
}

/** The die's still baked over `at.r` at depth `at.z` on `top` (`tpmDieArt`): the gallery's and Build my PC's die, where no live view runs. Its root fades with `tpmDieFade`. */
export function tpmDieFace(die: TpmDie, top: threeTypes.Object3D, at: { r: RectLike; z: number }): threeTypes.Object3D {
  const { art, T, visual } = die;
  const b = art.baker(() => tpmDieArt(T, visual) ?? new Container());
  return art.surface(top, b.bake, at.r, at.z, LV_DIE, FINISH.die).root;
}

/** The die fades in as the camera comes in, over the band every chip's lid uses (`dieShow`); `zoom`: screen pixels per unit, `side`: the die's width in that unit (the die rect's `w`). */
export function tpmDieFade(face: threeTypes.Object3D, zoom: number, side: number): void {
  fadeTree(face, dieShow(zoom, side));
}

/**
 * The chip: a TSSOP-28 at its real size, 1 mm thick on a 0.1 mm stand-off, 14 legs a side on 0.65 mm reaching 0.85 mm out to their pads. It
 * lies turned half round, as on the real modules: its LPC row faces the header, pin 1 and its dimple at the north-east, its marking upside down.
 * Returns the depth of its top.
 */
function tpmChip(
  g: threeTypes.Group,
  chip: { body: RectLike; lines: readonly string[] },
  cu: tpmcopperTypes.TpmCopper,
): number {
  const { body, lines } = chip,
    z1 = TPM_Z.top,
    pads = cu.pads.filter((q) => q.id.startsWith('U1.'));
  pkg(g, body, { z: z1 + 2, h: 22, lines, dot: true, bevel: 4, pin1: 'sw', flip: true });
  chipLegs(g, { body, pads }, z1);
  return z1 + 2 + 22;
}

/**
 * The parts on the chip's nets: the main rail's bulk cap by contact 1 and a 100 nF cap each side of the trunk at the chip's west end, the standby
 * rail's cap by contact 14, the PP pull-down and the LED's resistor by the chip's east end, the LED (`at`) by the east edge.
 */
function tpmParts(g: threeTypes.Group, cu: tpmcopperTypes.TpmCopper, at: { x: number; y: number }): void {
  const items = cu.parts.flatMap((q): pcbkit3dTypes.Passive[] =>
    q.kind === 'led' ? [] : [{ x: q.x, y: q.y, pkg: q.pkg, kind: q.kind, turn: q.turn }],
  );
  passives(g, items, TPM_Z.top);
  led(g, at, TPM_Z.top);
}

const isLook = (visual: string): visual is keyof typeof LOOK => Object.hasOwn(LOOK, visual);

/**
 * The module on this tier's header (`GEO`) into `g`. `onFace`: each face the case's view draws on, under its parent, by its rect (layout, with
 * its `part`) and depth: the die over the chip's top, the LED's light over its lens. Returns the board's material, or null: the board has no header.
 */
export function tpmModel(
  g: threeTypes.Group,
  visual: string,
  onFace?: (top: threeTypes.Group, face: TpmFace, z: number) => void,
): threeTypes.MeshStandardMaterial | null {
  const p = tpmRect(GEO.tier),
    h = tpmHeader(GEO.tier);
  if (!p || !h) {
    return null;
  }
  const hr = headerRect(h),
    geo = tpmGeo(visual, hr),
    look = isLook(visual) ? LOOK[visual] : LOOK['tpm-1'];
  const z0 = TPM_Z.pcb,
    z1 = TPM_Z.top;
  const pcb = pcbSlab(boardOutline(p), { z0, z1 }, { mask: look.mask });
  pcb.name = 'tpm-pcb';
  g.add(pcb);
  const cu = tpmCopper(geo, hr),
    pins = cu.holes.map((q): [number, number] => [q.x, q.y]);
  connector(g, { cols: h.cols, rows: h.rows, r: hr, pins }, { mate: TPM_Z.mate, top: z0 });
  const chipTop = tpmChip(g, { body: geo.chip, lines: look.mark }, cu);
  const lamp = cu.parts.find((q) => q.kind === 'led'),
    L = must(lamp, 'TPM LED');
  tpmParts(g, cu, L);
  solderTails(g, pins, z1);
  tpmMasks(g, { visual, look, p, cu, body: geo.chip }, { z0, z1 });
  // the faces the case's view draws on: the die over the chip, the LED's light over its lens
  onFace?.(g, { ...grow(geo.die, 2), part: 'die' }, chipTop);
  onFace?.(g, { x: L.x - 24, y: L.y - 32, w: 48, h: 64, part: 'lens' }, z1 + 14);
  const [face] = [pcb.material].flat();
  return face instanceof MeshStandardMaterial ? face : null;
}
