// The board's smaller hardware as real parts (docs/render/three.md), where the 2D drawing stands for a part seen from
// above: the M.2 standoff (the stick itself: nvme3d.ts), the chipset under its low heat sink, the coin cell in its holder (the SATA drives: drive3d.ts;
// the TPM module: tpm3d.ts).
// Each top still wears its 2D drawing (`Raise`: `ArtSet.raise`), so the 3D parts sit on their pictures.
import { CylinderGeometry, Group, Mesh } from 'three';
import type * as threeTypes from 'three';
import { SEG, drum, paint, place, rectBox, shareTex, softBox } from '@/core/render/three/geometry';
import type * as geometryTypes from '@/core/render/three/geometry';
import { NYLON, mat } from '@/core/render/three/materials';
import { BOARD_Z } from '@/features/room/render/three/roomplan';
import { pchFixings, pchPlateau } from '../boardArt';
import { m2Standoffs } from '../layout/pins';
import { hexNum, skinOf } from '../skins';
import { brushed, grow, NONE, outlinePts, shapeOf, slab, tiled } from './casekit3d';
import { must } from '@/core/render/must';

/** A box on `parent`, stood up from depth z0 to z1 over `r`, its sides in `side` (`bevel` rounds a moulded body). */
export interface RaisedBox {
  parent: Group;
  r: geometryTypes.RectLike;
  z0: number;
  z1: number;
  side: threeTypes.Material;
  bevel?: number;
}

/** Stand a box up, its top wearing the 2D drawing of its rect. */
export type Raise = (box: RaisedBox) => Group;

const brass = () => mat(0xd4_af_5f, { metalness: 0.9, roughness: 0.3 });
const steel = () => mat(0x95_9a_a3, { metalness: 0.85, roughness: 0.32 });

/** A pan-head screw from depth z, radius r: the head and its cross slot. */
function screw(g: Group, { x, y, z, r }: { x: number; y: number; z: number; r: number }) {
  g.add(drum({ x, y, z0: z, z1: z + r * 0.45, r, sides: SEG.disc }, steel()));
  const slot = mat(0x1d_1e_22, { roughness: 0.6 });
  g.add(
    rectBox({ x: x - r * 0.6, y: y - r * 0.1, w: r * 1.2, h: r * 0.2 }, z + r * 0.4, z + r * 0.47, slot),
    rectBox({ x: x - r * 0.1, y: y - r * 0.6, w: r * 0.2, h: r * 1.2 }, z + r * 0.4, z + r * 0.47, slot),
  );
}

// ------------------------------------------------------------------ M.2
/**
 * The M.2 slot's standoff for an 80 mm stick (the 2D disc), where the stick's notch is screwed down (nvme3d.ts): a brass hex, 4.5 mm across its
 * corners and as tall as the socket holds the stick, its M2 thread dark in its top.
 */
export function m2Standoff(m: geometryTypes.RectLike): Group {
  const [x, y] = must(m2Standoffs(m)[2], 'm2 standoff'),
    g = new Group();
  g.add(drum({ x, y, z0: BOARD_Z, z1: BOARD_Z + 42, r: 52, sides: SEG.lowDisc }, brass()));
  const hole = new Mesh(
    new CylinderGeometry(20, 20, 0.6, SEG.post).rotateX(Math.PI / 2),
    mat(0x1d_1e_22, { roughness: 0.8 }),
  );
  hole.position.set(x, -y, BOARD_Z + 41.7);
  g.add(hole);
  return g;
}

// ------------------------------------------------------------------ chipset
/** How far the chipset's heat sink runs on past the package, over its legs (the lanes go in under its edge, as real traces do). */
export const PCH_OVER = 44;

/** The depths of the chipset's heat sink: its base on the thermal pad, its top. */
interface SinkZ {
  pad: number;
  top: number;
}

/** The heat sink's plate over the package and its legs, and its plateau. */
function pchSink(
  g: Group,
  q: geometryTypes.RectLike,
  { tier, raise, pad, top }: SinkZ & { tier: number; raise: Raise },
): void {
  const facet = tier >= 2,
    s = grow(q, PCH_OVER),
    sk = skinOf(tier),
    body = facet
      ? mat(hexNum(sk.sink), { metalness: 0.55, roughness: 0.42, map: tiled(brushed(), 2, 2) })
      : mat(hexNum(sk.sink), { metalness: 0.35, roughness: 0.55 });
  // (the chamfers stay clear of the corner legs' tips: a leg row starts 30 in from the package's corner and its legs reach 22 out)
  const cut = 64,
    pts = outlinePts(s, facet ? 0 : 24, facet ? [cut, cut, cut, cut] : NONE);
  g.add(slab(shapeOf(pts), pad, top, body, facet ? 10 : 8));
  const pl = pchPlateau(q, tier),
    insert = sk.insert ?? '';
  raise({
    parent: g,
    r: pl,
    z0: top - 4,
    z1: top + (facet ? 38 : 14),
    side: insert === '' ? body : mat(hexNum(insert), { metalness: 0.6, roughness: 0.42 }),
    bevel: facet ? 8 : 4,
  });
}

/** What holds the sink: two spring screws on a faceted one, two push pins on the flat one. */
function pchHolders(g: Group, q: geometryTypes.RectLike, { tier, top }: { tier: number; top: number }): void {
  for (const [x, y] of pchFixings(q, tier)) {
    if (tier >= 2) {
      // a spring screw: the coil round the shank under the head
      const coil = mat(0x95_9a_a3, { metalness: 0.7, roughness: 0.4 });
      g.add(drum({ x, y, z0: top, z1: top + 26, r: 13, sides: SEG.chipRound }, coil));
      screw(g, { x, y, z: top + 26, r: 20 });
    } else {
      g.add(
        drum({ x, y, z0: top, z1: top + 10, r: 18, sides: SEG.roundCap }, mat(NYLON, { roughness: 0.6 })),
        drum({ x, y, z0: top + 10, z1: top + 18, r: 11, sides: SEG.chipRound }, mat(NYLON, { roughness: 0.6 })),
      );
    }
  }
}

/** The lit strip along the south face of the Enthusiast's sink; returns its material. */
function pchStrip(g: Group, q: geometryTypes.RectLike, { pad, top }: SinkZ): threeTypes.MeshStandardMaterial {
  const s = grow(q, PCH_OVER),
    glow = mat(0x1d_1e_22, { emissive: hexNum(skinOf(3).accent), emissiveIntensity: 0.9, roughness: 0.4 });
  g.add(rectBox({ x: s.x + 110, y: s.y + s.h - 3, w: s.w - 220, h: 8 }, pad + 30, top - 30, glow));
  return glow;
}

/**
 * The chipset over its 2D rect, by board tier, as real boards carry it. The Starter's bare moulded package. On the others a low heat sink over
 * the package and its legs, sitting on a thermal pad: a flat black anodised plate with a grooved plateau held by two push pins (Basic); a faceted
 * block, chamfered at every corner, with a raised brushed plateau and two spring screws on a diagonal (Mainstream: gunmetal; Enthusiast: graphite
 * with a silver plateau and a lit strip along its south face). The plateau wears the 2D drawing (`pchPlateau`). `glow`: the strip's material.
 */
export function chipset(
  q: geometryTypes.RectLike,
  tier: number,
  raise: Raise,
): { root: Group; glow: threeTypes.MeshStandardMaterial | null } {
  const g = new Group(),
    Z = BOARD_Z;
  if (tier === 0) {
    raise({ parent: g, r: q, z0: Z, z1: Z + 50, side: mat(0x05_06_08, { roughness: 0.62 }), bevel: 8 });
    return { root: g, glow: null };
  }
  // (the package's legs stand 30 high: the sink's base clears them by a hair, so from any angle its edge hides them)
  const pad = Z + 34,
    top = Z + (tier >= 2 ? 150 : 112);
  // the package under it (its sides show in the shadow gap) and the thermal pad's edge
  g.add(
    rectBox(q, Z, pad - 4, mat(0x05_06_08, { roughness: 0.6 })),
    rectBox(grow(q, -16), pad - 4, pad, mat(0x95_9a_a3, { roughness: 0.85 })),
  );
  pchSink(g, q, { tier, raise, pad, top });
  pchHolders(g, q, { tier, top });
  const glow = tier === 3 ? pchStrip(g, q, { pad, top }) : null;
  return { root: g, glow };
}

// ------------------------------------------------------------------ the coin cell
let cellTex: threeTypes.Texture | null | undefined;

/** The coin cell's top: brushed steel, the + and the type stamped in it. */
function cellTop(): threeTypes.Texture | null {
  if (cellTex !== undefined) {
    return cellTex;
  }
  return (cellTex = shareTex(
    paint({ w: 256, h: 256 }, (c, w, h) => {
      const g = c.createRadialGradient(w * 0.4, h * 0.35, 10, w / 2, h / 2, w / 2);
      g.addColorStop(0, '#dfe4ea');
      g.addColorStop(1, '#8d96a2');
      c.fillStyle = g;
      c.fillRect(0, 0, w, h);
      c.fillStyle = 'rgba(40,46,56,0.55)';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.font = '700 64px system-ui, sans-serif';
      c.fillText('+', w / 2, h * 0.34);
      c.font = '600 40px system-ui, sans-serif';
      c.fillText('CR2032', w / 2, h * 0.62);
    }),
  ));
}

/** The board's coin cell over its 2D rect: a dark holder, the cell in it, the spring clip across its top. */
export function coinCell(r: geometryTypes.RectLike): Group {
  const g = new Group(),
    cx = r.x + r.w / 2,
    cy = r.y + r.h / 2,
    R = Math.min(r.w, r.h) / 2;
  const holder = mat(0x1d_1e_22, { roughness: 0.55 });
  g.add(drum({ x: cx, y: cy, z0: BOARD_Z, z1: BOARD_Z + 26, r: R + 14, sides: SEG.bigDisc }, holder));
  // (a satin top: a mirror one flares white under the lamp up close)
  const side = mat(0xb9_ba_bf, { metalness: 0.8, roughness: 0.4 }),
    disc = new CylinderGeometry(R, R, 30, SEG.drum).rotateX(Math.PI / 2),
    faces = [side, mat(0xff_ff_ff, { map: cellTop(), metalness: 0.65, roughness: 0.48 }), side],
    cell = place(new Mesh(disc, faces));
  cell.position.set(cx, -cy, BOARD_Z + 34);
  cell.rotation.z = -Math.PI / 2; // the stamp reads across, as the board's text does
  g.add(cell);
  g.add(softBox({ x: cx - R - 22, y: cy - 16, w: R * 0.9, h: 32 }, BOARD_Z + 46, BOARD_Z + 56, steel(), 6));
  return g;
}
