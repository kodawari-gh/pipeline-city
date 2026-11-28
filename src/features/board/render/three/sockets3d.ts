// The board's power and SATA sockets in 3D, modelled with their cavities, and the plugs that seat in them (`wires3d.ts` hangs their cables).
import { BoxGeometry, Group } from 'three';
import type * as threeTypes from 'three';
import { instanced, rectBox, softBox } from '@/core/render/three/geometry';
import type * as geometryTypes from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import type * as ropeTypes from '@/core/render/three/rope';
import { BOARD_Z } from '@/features/room/render/three/roomplan';
import { plugBody } from './cables3d';
import { outlinePts, shapeOf, slab, wallPt, wallX } from './casekit3d';
import type * as casekit3dTypes from './casekit3d';

const hex = (c: string): number => Number.parseInt(c.slice(1), 16);
const housingM = () => mat(0x1d_1e_22, { roughness: 0.5 });
const darkM = () => mat(0x05_06_08, { roughness: 0.9 });
const tinM = () => mat(0x95_9a_a3, { metalness: 0.7, roughness: 0.5 });
/** The accent's plastic on a plug. */
const accentM = (accent: string) => mat(hex(accent), { roughness: 0.45 });
/** How deep a socket's mouth plate is: its cavities are holes through it, a contact sleeve stands in each, on a dark floor. */
const MOUTH = 26;

/** A box of one contact among many instanced ones. */
interface Contact {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
}

/** The unit boxes at `at`, of `material`, one mesh. */
const contacts = (material: threeTypes.Material, at: Contact[]) => instanced(new BoxGeometry(1, 1, 1), material, at);

/**
 * A power socket keys its cavities as a real one does: square and rounded ones in turn (a plug fits one way), each a hole through the mouth
 * plate with its tinned contact sleeve inside. The rounding of cavity `k`, as a share of its size.
 */
const keyed = (k: number): number => (k % 2 === 0 ? 0.06 : 0.34);

/**
 * The 24-pin socket on the board's east edge, a right-angle housing over its 2D rect: its mouth on the east face, two rows of twelve keyed
 * cavities with a contact in each, the latch ridge over the mouth.
 */
export function atxSocket(r: geometryTypes.RectLike, h = 170): Group {
  const g = new Group(),
    pitch = (r.h - 60) / 12,
    x1 = r.x + r.w,
    x0 = x1 - MOUTH,
    Z = BOARD_Z;
  g.add(softBox({ ...r, w: r.w - MOUTH }, Z, Z + h, housingM(), 10));
  const holes: casekit3dTypes.Span[] = [],
    sleeves: Contact[] = [];
  for (let i = 0; i < 12; i++) {
    for (let j = 0; j < 2; j++) {
      const cy = r.y + 30 + (i + 0.5) * pitch,
        cz = Z + h * (0.32 + j * 0.36),
        hy = pitch * 0.31,
        hz = h * 0.13,
        s = Math.min(hy, hz) * 2;
      holes.push({ y0: cy - hy, y1: cy + hy, z0: cz - hz, z1: cz + hz, r: s * keyed(i + j) });
      sleeves.push({ x: x0 + 6, y: -cy, z: cz, sx: 12, sy: hy * 0.7, sz: hz * 0.7 });
    }
  }
  g.add(wallX(x0, x1, { y0: r.y, y1: r.y + r.h, z0: Z, z1: Z + h, r: 10 }, holes, housingM(), 2));
  g.add(rectBox({ x: x0 - 2, y: r.y + 20, w: 3, h: r.h - 40 }, Z + 16, Z + h - 16, darkM()), contacts(tinM(), sleeves));
  g.add(rectBox({ x: r.x + r.w - 60, y: r.y + r.h * 0.42, w: 60, h: r.h * 0.16 }, Z + h, Z + h + 14, housingM()));
  return g;
}

/** The 24-pin plug seated in the socket's mouth: its body east of the board, the latch hooked over the ridge. Returns where its strands leave (east face). */
export function atxPlug(
  r: geometryTypes.RectLike,
  accent: string,
  h = 170,
): { root: Group; strands: ropeTypes.RopeEnd[] } {
  const g = new Group(),
    x0 = r.x + r.w - 16,
    L = 230,
    body = { x: x0, y: r.y + 24, w: L, h: r.h - 48 };
  g.add(softBox(body, BOARD_Z + 10, BOARD_Z + h - 10, housingM(), 12));
  const latch = { x: x0 - 40, y: r.y + r.h * 0.42, w: 120, h: r.h * 0.16 };
  g.add(rectBox(latch, BOARD_Z + h - 10, BOARD_Z + h + 30, housingM()));
  const collar = { x: x0 + L - 30, y: body.y - 4, w: 34, h: body.h + 8 },
    tint = accentM(accent);
  g.add(softBox(collar, BOARD_Z + 6, BOARD_Z + h - 6, tint, 8));
  const pitch = body.h / 12;
  const strands = Array.from({ length: 12 }, (_, i): ropeTypes.RopeEnd => ({
    at: [x0 + L + 4, -(body.y + (i + 0.5) * pitch), BOARD_Z + h / 2],
    dir: [1, 0, 0],
  }));
  return { root: g, strands };
}

/** The CPU's 8-pin socket over its 2D rect, standing up off the board: two rows of four keyed cavities face the glass, the latch on the north side. */
export function epsSocket(r: geometryTypes.RectLike, h = 160): Group {
  const g = new Group(),
    Z = BOARD_Z,
    top = Z + h,
    holes: threeTypes.Vector2[][] = [],
    sleeves: Contact[] = [];
  g.add(softBox(r, Z, top - MOUTH, housingM(), 10));
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 2; j++) {
      const cx = r.x + (i + 0.5) * (r.w / 4),
        cy = r.y + (j + 0.5) * (r.h / 2),
        w = (r.w / 4) * 0.6,
        d = (r.h / 2) * 0.58;
      // (the rounded cavities have their two corners on the latch's side cut)
      const k = keyed(i + j) > 0.1 ? Math.min(w, d) * 0.3 : 0;
      holes.push(outlinePts({ x: cx - w / 2, y: cy - d / 2, w, h: d }, 3, k ? [k, k, 0, 0] : [0, 0, 0, 0]));
      sleeves.push({ x: cx, y: -cy, z: top - MOUTH + 6, sx: w * 0.4, sy: d * 0.4, sz: 12 });
    }
  }
  const outline = outlinePts(r, 10),
    plate = shapeOf(outline, holes);
  g.add(slab(plate, top - MOUTH, top, housingM(), 3));
  g.add(
    rectBox({ x: r.x + 10, y: r.y + 10, w: r.w - 20, h: r.h - 20 }, top - MOUTH - 1, top - MOUTH + 1, darkM()),
    contacts(tinM(), sleeves),
  );
  g.add(rectBox({ x: r.x + r.w * 0.38, y: r.y - 24, w: r.w * 0.24, h: 24 }, Z + h * 0.5, top, housingM()));
  return g;
}

/** The CPU plug seated in its socket from the glass side: its strands leave its top, one per column. */
export function epsPlug(
  r: geometryTypes.RectLike,
  accent: string,
  h = 160,
): { root: Group; strands: ropeTypes.RopeEnd[]; top: number } {
  const g = new Group(),
    z0 = BOARD_Z + h - 30,
    top = BOARD_Z + h + 170,
    b = { x: r.x + 8, y: r.y + 8, w: r.w - 16, h: r.h - 16 };
  g.add(plugBody(b, { z0, z1: top }, accent));
  const latch = { x: r.x + r.w * 0.36, y: r.y - 34, w: r.w * 0.28, h: 30 };
  g.add(rectBox(latch, BOARD_Z + h * 0.4, z0 + 60, housingM()));
  const strands = Array.from({ length: 4 }, (_, i): ropeTypes.RopeEnd => ({
    at: [b.x + (i + 0.5) * (b.w / 4), -(b.y + b.h / 2), top + 4],
    dir: [0, 0, 1],
  }));
  return { root: g, strands, top };
}

/**
 * A right-angle SATA port on the board's east edge: the housing, its L-keyed mouth through the east face (the slot and the key's arm at its
 * north end), the plastic tongue inside with its seven contacts.
 */
export function sataPort(r: geometryTypes.RectLike): Group {
  const g = new Group(),
    h = 100,
    Z = BOARD_Z,
    x1 = r.x + r.w,
    x0 = x1 - MOUTH,
    ya = r.y + 16,
    yb = r.y + r.h - 16,
    arm = r.y + 38;
  g.add(softBox({ ...r, w: r.w - MOUTH }, Z, Z + h, housingM(), 8));
  const mouth = [
    wallPt(ya, Z + 34),
    wallPt(yb, Z + 34),
    wallPt(yb, Z + 62),
    wallPt(arm, Z + 62),
    wallPt(arm, Z + 80),
    wallPt(ya, Z + 80),
  ].toReversed();
  g.add(wallX(x0, x1, { y0: r.y, y1: r.y + r.h, z0: Z, z1: Z + h, r: 8 }, [mouth], housingM(), 2));
  g.add(rectBox({ x: x0 - 2, y: ya - 4, w: 3, h: yb - ya + 8 }, Z + 30, Z + 84, darkM()));
  const tongue = { x: x0 - 2, y: r.y + 28, w: MOUTH - 4, h: r.h - 56 },
    plastic = mat(0x2a_2d_32, { roughness: 0.5 });
  g.add(rectBox(tongue, Z + 40, Z + 52, plastic));
  const pins = Array.from({ length: 7 }, (_, k) => ({
    x: x1 - 15,
    y: -(r.y + 32 + (k * (r.h - 64)) / 6),
    z: Z + 53,
    sx: 16,
    sy: 4,
    sz: 2,
  }));
  g.add(contacts(mat(0xd4_af_5f, { metalness: 1, roughness: 0.25 }), pins));
  return g;
}

/** A SATA data plug seated in a port (dark, the L of its latch on top). Returns where its cable leaves (east). */
export function sataPlug(r: geometryTypes.RectLike): { root: Group; end: ropeTypes.RopeEnd } {
  const g = new Group(),
    body = mat(0x1d_1e_22, { roughness: 0.45 }),
    x0 = r.x + r.w - 6,
    L = 120;
  g.add(softBox({ x: x0, y: r.y + 10, w: L, h: r.h - 20 }, BOARD_Z + 16, BOARD_Z + 84, body, 8));
  const latch = { x: x0 + 20, y: r.y + 20, w: 60, h: r.h - 40 },
    steel = mat(0xb9_ba_bf, { metalness: 0.8, roughness: 0.3 });
  g.add(rectBox(latch, BOARD_Z + 84, BOARD_Z + 96, steel));
  return { root: g, end: { at: [x0 + L + 2, -(r.y + r.h / 2), BOARD_Z + 50], dir: [1, 0, 0] } };
}

/** A fan plug seated on a header (layout rect of its pins), standing over the pins from `z0` up `h`; its cord leaves the top. */
export function fanPlug(
  r: geometryTypes.RectLike,
  accent: string,
  { z0 = BOARD_Z + 150, h = 140 }: { z0?: number; h?: number } = {},
): { root: Group; end: ropeTypes.RopeEnd } {
  const g = new Group(),
    b = { x: r.x + 6, y: r.y + 6, w: r.w - 12, h: r.h - 12 };
  g.add(softBox(b, z0, z0 + h, housingM(), 8));
  const clip = { x: b.x, y: b.y + b.h - 10, w: b.w, h: 12 },
    tint = accentM(accent);
  g.add(rectBox(clip, z0 + h - 26, z0 + h + 2, tint));
  return { root: g, end: { at: [b.x + b.w / 2, -(b.y + b.h / 2), z0 + h + 2], dir: [0, 0, 1] } };
}
