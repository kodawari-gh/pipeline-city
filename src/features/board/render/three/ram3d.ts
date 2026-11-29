/* oxlint-disable import/max-dependencies -- one model: the stick's parts, its art and its materials */
// The memory sticks in 3D as real DIMMs (docs/render/three.md). The 2D draws a stick flat, its face seen from above;
// here it stands in its socket: the gold fingers down in the groove, the chips on both faces, a latch clipped into the notch at each end. The
// look follows the tier, one linear ladder (`RUNGS`, ramspec3d.ts): a bare green stick, then one straight plate that grows, gains a light bar, a groove line and a better metal at each rung. Up close the spreaders fade to the chips (the shared lid band, `dieShow`); the camera never turns by itself, so the
// faces are read by turning the view, or from the angled view a double click flies to (`RAM_FACE_YAW`). The chips sit where the 2D chips are along the stick, so the live memory map can land on them.
// The board and its chips: ramboard3d.ts; the dies: ramdies3d.ts; the spreaders: ramcover3d.ts; the bare stick's sticker: ramlabel3d.ts; the socket: ramslot3d.ts.
import { Group } from 'three';
import type * as threeTypes from 'three';
import { rectBox } from '@/core/render/three/geometry';
import type * as geometryTypes from '@/core/render/three/geometry';
import { dieShow, dieZoom } from '@/core/render/lod/lod';
import { fadeTree } from '@/core/render/three/artlod';
import { mat } from '@/core/render/three/materials';
import { unseen } from '@/core/render/three/pick';
import { RAM_DIE } from '@/features/memory/render/ramdie';
import type * as ramdieTypes from '@/features/memory/render/ramdie';
import { BOARD_Z } from '@/features/room/render/three/roomplan';
import { DIMM_H } from '../layout/layout';
import { ramNotch } from '../devices';
import type * as fans3dTypes from './fans3d';
import { capacitors, packages, pcb, stickChips } from './ramboard3d';
import type * as ramboard3dTypes from './ramboard3d';
import { spreaderOf } from './ramcover3d';
import { sticker } from './ramlabel3d';
import { stickDies } from './ramdies3d';
import type * as ramdies3dTypes from './ramdies3d';
import { END, stickLook, stickTop } from './ramspec3d';

export { dimmSlot } from './ramslot3d';
export { SLOT_H, SLOT_W, STICK, STICK_MM, stickLook, stickTier, stickTop } from './ramspec3d';

/** The yaw and the pitch (radians) of the view a double click on the sticks flies to, to read their faces in a row (the faces look east; from above, the eye clears the drive cages). */
export const RAM_FACE_YAW = 0.5,
  RAM_FACE_PITCH = 0.35;
/** The depth over the board (layout units) the view of the sticks' faces is aimed at: about the middle of their chips (a stick's chips stand 320 to 500 over its socket). */
export const RAM_FACE_AT = 450;

// ------------------------------------------------------------------ the stick
export interface Stick {
  root: Group;
  /** The spreader (and its light bar): it fades in the RAM band to show the chips. */
  spreader: Group;
  /** An unseen box over the 2D rect: the thin stick is easy to click from the glass. */
  hit: threeTypes.Mesh;
  /** The data chips' faces toward the leaning camera (east), in the 2D chips' order, each over its die: the live memory map is painted on them (`RamMap3D`), in the die's banks. */
  mapFaces: threeTypes.Mesh[];
  /** The dies on the data chips' two faces (`ramDieArt`): they fade in as the spreader goes (`fadeTree`). Empty without a plan (`dies`). */
  dies: Group[];
  /** The plan of the dies: where the banks lie on a chip's face. Null without a plan. */
  plan: ramdieTypes.RamDiePlan | null;
  spins: fans3dTypes.Spin[];
  /** The materials that follow the part's state (`PartSkin`). */
  skin: threeTypes.MeshStandardMaterial[];
}

/** A stick's cover goes and its dies come in, `f` from 0 to 1 (`dieShown`). */
export function stickFade(st: Stick, f: number): void {
  fadeTree(st.spreader, 1 - f);
  for (const die of st.dies) {
    fadeTree(die, f);
  }
}

/** How far a stick has shown its dies at `zoom` (screen pixels per unit): 0 to 1 over the band every chip's lid uses (`dieShow`, lod.ts), read on a chip's die. */
export const dieShown = (zoom: number): number => dieShow(zoom, RAM_DIE.w);

/** The zoom a flight to the sticks ends at: where a chip's die is wholly shown. */
export const RAM_DIE_ZOOM = dieZoom(RAM_DIE.w);

/** What a stick has besides its generation: ECC, the model printed on it, and what its dies need. */
interface StickOptions {
  ecc?: boolean;
  label?: string;
  dies?: ramdies3dTypes.RamDies | undefined;
}

/** The unseen box a click hits: the whole 2D rect, up to the stick's top. */
function hitBox(r: geometryTypes.RectLike, visual: string): threeTypes.Mesh {
  return unseen(rectBox(r, BOARD_Z, stickTop(visual), mat(0, { transparent: true, opacity: 0, depthWrite: false })));
}

/** One stick standing in the socket over `r`, `label` (its model) printed on its spreader or on a sticker over its chips. `dies`: each data chip then shows its die as the spreader goes. */
export function ramStick(visual: string, r: geometryTypes.RectLike, options: StickOptions = {}): Stick {
  const { ecc = false, label = '' } = options,
    L = r.h - 2 * END,
    root = new Group(),
    spreader = new Group();
  const plan: ramboard3dTypes.StickPlan = {
    visual,
    ecc,
    label,
    chips: stickChips(visual, ecc),
    cx: r.x + r.w / 2,
    ys: -(r.y + r.h - END),
    L,
    // the key notch where the 2D stick's finger row has its gap (`ramArt`), measured from the south end
    notchU: L - (70 + (ramNotch(visual) / 24) * (DIMM_H - 140) - END),
    wy: (y) => -(r.y + y),
  };
  const bare = stickLook(visual) === 'bare';
  const edge = pcb(root, bare, plan);
  packages(root, plan);
  const dies = stickDies(root, plan, options.dies);
  capacitors(root, plan);
  let cover: ReturnType<typeof spreaderOf> = { skin: [edge], spins: [] };
  if (!bare) {
    cover = spreaderOf(spreader, plan);
  } else if (label) {
    sticker(spreader, plan);
  }
  root.add(spreader);
  return { root, spreader, hit: hitBox(r, visual), ...cover, ...dies };
}
