// A PCB's solder-mask top (docs/PC_PARTS.md "Detail"): the mask painted with traces, vias, pads and silkscreen, laid on the board as a decal.
import type { Mesh } from 'three';
import type * as threeTypes from 'three';
import type * as geometryTypes from '@/core/render/three/geometry';
import { mat } from '@/core/render/three/materials';
import { decal, tex } from './casekit3d';
import { maskPen, paintContacts, paintRouted, paintSeeded } from './pcbcopper3d';
import type * as copperTypes from './pcbcopper3d';

/** Layout units a millimetre (the case's scale; pcbkit3d's `MM`, which imports this file). */
const MM = 23;

/** What a PCB top shows besides its mask: silkscreen outlines round the parts, reference designators and text, pads, the holes it lacks. */
export interface MaskArt {
  /** The mask's colour, its traces' (a shade lighter: copper under the mask). */
  mask: string;
  trace: string;
  /** Parts outlined in silkscreen (layout rects), with their designators. */
  parts?: { r: geometryTypes.RectLike; ref?: string }[];
  /** Silkscreen text (layout point, text, size in mm). */
  text?: { x: number; y: number; s: string; mm: number; rot?: boolean }[];
  /** Bare pads: layout rects, and their finish (default gold, ENIG; a tin colour for a HASL board). */
  pads?: geometryTypes.RectLike[];
  pad?: string;
  /** Bare laminate with no mask on it (the edge fingers' strip): layout rects. */
  bare?: geometryTypes.RectLike[];
  /** Areas that are not board (a notch, a key, a chamfered corner): cut out of the texture (the slab has its own outline). */
  cuts?: { circle?: [number, number, number]; rect?: geometryTypes.RectLike; poly?: [number, number][] }[];
  /** A seed for the traces and vias, so every copy of a part shows the same routing. */
  seed: number;
  /** A routed board's own copper: painted in place of the seeded traces and vias. */
  copper?: copperTypes.MaskCopper;
}

/** A decal's material: drawn over the face it lies on (no fight with it at any distance). */
export const decalMat = (
  map: threeTypes.Texture | null,
  o: { rough?: number; metal?: number; cut?: boolean } = {},
): threeTypes.MeshStandardMaterial =>
  mat(0xff_ff_ff, {
    map,
    roughness: o.rough ?? 0.5,
    metalness: o.metal ?? 0.08,
    alphaTest: o.cut === true ? 0.5 : 0,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

/** The bare laminate, then the SMD lands in their finish, the contacts and fiducials. */
function paintBare(p: copperTypes.MaskPen, a: MaskArt): void {
  const finish = a.pad ?? '#c9a85e';
  p.c.fillStyle = '#2b2a24';
  for (const q of a.bare ?? []) {
    p.c.fillRect(...p.box(q));
  }
  p.c.fillStyle = finish;
  for (const q of a.pads ?? []) {
    p.c.fillRect(...p.box(q));
  }
  paintContacts(p, a.copper, finish);
}

/** The silkscreen: the pin-1 dots, the parts' outlines and designators, the text. */
function paintSilk(p: copperTypes.MaskPen, a: MaskArt): void {
  const { c, sx, sy } = p;
  c.strokeStyle = '#d9dbe0';
  c.fillStyle = '#d9dbe0';
  c.lineWidth = Math.max(1.5, 0.15 * MM * sx);
  for (const d of a.copper?.dots ?? []) {
    p.disc(d, d.r, '#d9dbe0');
  }
  c.fillStyle = '#d9dbe0';
  for (const part of a.parts ?? []) {
    const e = 0.35 * MM,
      [bx, by, bw, bh] = p.box({ x: part.r.x - e, y: part.r.y - e, w: part.r.w + 2 * e, h: part.r.h + 2 * e });
    c.strokeRect(bx, by, bw, bh);
    if (part.ref !== undefined && part.ref !== '') {
      c.font = `600 ${0.9 * MM * sy}px "Consolas", monospace`;
      c.textBaseline = 'bottom';
      c.fillText(part.ref, bx, by - 2);
    }
  }
  for (const tx of a.text ?? []) {
    c.save();
    c.translate(p.X(tx.x), p.Y(tx.y));
    if (tx.rot === true) {
      c.rotate(-Math.PI / 2);
    }
    c.font = `600 ${tx.mm * MM * sy}px "Segoe UI", "DejaVu Sans", sans-serif`;
    c.textBaseline = 'middle';
    c.fillText(tx.s, 0, 0);
    c.restore();
  }
}

function paintCut(p: copperTypes.MaskPen, cut: NonNullable<MaskArt['cuts']>[number]): void {
  const { c, X, Y } = p;
  if (cut.circle) {
    const [x, y, rr] = cut.circle;
    p.disc({ x, y }, rr, '#000');
  }
  if (cut.rect) {
    c.fillRect(...p.box(cut.rect));
  }
  if (cut.poly) {
    c.beginPath();
    for (const [i, [x, y]] of cut.poly.entries()) {
      if (i === 0) {
        c.moveTo(X(x), Y(y));
      } else {
        c.lineTo(X(x), Y(y));
      }
    }
    c.closePath();
    c.fill();
  }
}

/** The areas that are not board, cut out of the picture. */
function paintCuts(p: copperTypes.MaskPen, a: MaskArt): void {
  p.c.save();
  p.c.globalCompositeOperation = 'destination-out';
  p.c.fillStyle = '#000';
  for (const cut of a.cuts ?? []) {
    paintCut(p, cut);
  }
  p.c.restore();
}

function paintMask(p: copperTypes.MaskPen, a: MaskArt): void {
  const { c, W, H } = p;
  c.fillStyle = a.mask;
  c.fillRect(0, 0, W, H);
  c.lineCap = 'round';
  c.lineJoin = 'round';
  if (a.copper) {
    paintRouted(p, a.copper, a);
  } else {
    paintSeeded(p, a.seed, a.trace);
  }
  paintBare(p, a);
  paintSilk(p, a);
  paintCuts(p, a);
}

/** Where a mask top lies: its layout rect at depth z (`under`: its underside, facing down, at the PCB's bottom z), `px` its pixels a mm. */
export interface MaskFace {
  r: geometryTypes.RectLike;
  z: number;
  rough?: number;
  under?: boolean;
  px?: number;
}

/**
 * A PCB's top face: the mask with the copper traces under it (runs at 0 and 45 degrees between the parts), vias, test points, the silkscreen,
 * the pads. `key` caches the painting (one per part model).
 */
export function maskTop(key: string, face: MaskFace, a: MaskArt): Mesh {
  const { r, z, under = false } = face,
    k = (face.px ?? 26) / MM,
    W = Math.min(4096, Math.round(r.w * k)),
    H = Math.min(4096, Math.round(r.h * k));
  // (the underside is the face turned over about x: its picture's top row lies along the PCB's south edge)
  const t = tex(`mask:${key}`, W, H, (c) => {
    paintMask(maskPen(c, r, { W, H, under }), a);
  });
  const d = decal(r, under ? z - 0.3 : z + 0.3, decalMat(t, { rough: face.rough ?? 0.6, metal: 0.02, cut: true }));
  if (under) {
    d.rotation.x = Math.PI;
  }
  return d;
}
