// The board's small parts stood up in 3D (docs/render/three.md). The 2D drawers report every part they draw (`Solid`,
// boardParts.ts) while the board art is built for the texture, so the 3D parts sit exactly on their drawings: capacitor cans, SMD passives with
// their metal ends, chip legs, header pins and the CPU socket's contacts. Each kind is one instanced mesh: a few thousand parts, a few draw calls.
import { BoxGeometry, CylinderGeometry, DoubleSide, ExtrudeGeometry, Group, Shape } from 'three';
import type * as threeTypes from 'three';
import { SEG, instanced, lowSides, paint, withLow } from '@/core/render/three/geometry';
import { CERAMIC, mat } from '@/core/render/three/materials';
import { BOARD_Z } from '@/features/room/render/three/roomplan';
import type { Solid } from '../boardParts';

interface Item {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  rz?: number;
}

/** A chip's moulded body is this high; its legs leave the body's sides below its top. */
export const CHIP_H = 46;

/** The turn round z that points a leg built toward +x out of its chip's side (north is up the screen: world +y). */
const LEG_TURN = { e: 0, n: Math.PI / 2, w: Math.PI, s: -Math.PI / 2 } as const;

/**
 * A gull-wing leg leaving a chip's edge (x = 0) toward +x: out of the body's side, bent down to a foot on its pad. `width` across, centred.
 * Its lower detail level (LOD-05) is the box round it: a leg is under a pixel wide from far, and the same from above.
 */
export function gullWing(width: number): threeTypes.BufferGeometry {
  const s = new Shape();
  s.moveTo(-10, 30)
    .lineTo(2, 30)
    .lineTo(7, 6)
    .lineTo(14, 6)
    .lineTo(14, 0)
    .lineTo(3, 0)
    .lineTo(-2, 24)
    .lineTo(-10, 24)
    .closePath();
  return withLow(
    new ExtrudeGeometry(s, { depth: width, bevelEnabled: false }).rotateX(Math.PI / 2).translate(0, width / 2, 0),
    () => new BoxGeometry(24, width, 30).translate(2, 0, 15),
  );
}

/** A can's height for its radius: the big filter caps are tall, the small polymer ones squat. */
const canHeight = (r: number): number => r * (r >= 50 ? 2.5 : 2.1);

/** The vent cross scored in a can's aluminium top, and its polarity mark. */
function canTop() {
  return paint({ w: 128, h: 128 }, (c, w, h) => {
    const g = c.createRadialGradient(w * 0.4, h * 0.35, 4, w / 2, h / 2, w / 2);
    g.addColorStop(0, '#e9edf2');
    g.addColorStop(1, '#9aa3ad');
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    c.strokeStyle = 'rgba(40,46,56,0.75)';
    c.lineWidth = 7;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(w * 0.3, h / 2);
    c.lineTo(w * 0.7, h / 2);
    c.moveTo(w / 2, h * 0.3);
    c.lineTo(w / 2, h * 0.7);
    c.stroke();
    c.fillStyle = 'rgba(30,34,40,0.55)';
    c.beginPath();
    c.arc(w / 2, h / 2, w * 0.47, 2.3, 3.9);
    c.arc(w / 2, h / 2, w * 0.38, 3.9, 2.3, true);
    c.fill();
  });
}

/** The instances of each kind of small part. */
type Items = Record<
  'caps' | 'capTops' | 'bands' | 'bodies' | 'ends' | 'legs' | 'pins' | 'lga' | 'washers' | 'heads',
  Item[]
>;

/** A round part the drawing reported: its middle and radius. */
interface Round {
  x: number;
  y: number;
  r: number;
}

/** A can, its aluminium top and the stripe down its sleeve (`sleeved`: taller). */
function addCap(it: Items, s: Round, sleeved: boolean): void {
  const y = -s.y,
    h = canHeight(s.r) * (sleeved ? 1.3 : 1);
  it.caps.push({ x: s.x, y, z: BOARD_Z + h / 2, sx: s.r, sy: s.r, sz: h });
  it.capTops.push({ x: s.x, y, z: BOARD_Z + h + 2, sx: s.r * 0.93, sy: s.r * 0.93, sz: 5 });
  it.bands.push({ x: s.x, y, z: BOARD_Z + h / 2 + 4, sx: s.r * 1.012, sy: s.r * 1.012, sz: h - 10 });
}

/** A ceramic body between two tinned ends, as high as it is narrow. */
function addSmd(it: Items, s: { x: number; y: number; w: number; h: number }): void {
  const y = -s.y,
    along = s.w >= s.h,
    L = along ? s.w : s.h,
    W = along ? s.h : s.w,
    t = Math.min(W * 0.75, 16),
    e = L * 0.24;
  it.bodies.push({ x: s.x, y, z: BOARD_Z + t / 2, sx: along ? L - 2 * e : W, sy: along ? W : L - 2 * e, sz: t });
  for (const k of [-1, 1]) {
    it.ends.push({
      x: s.x + (along ? (k * (L - e)) / 2 : 0),
      y: y + (along ? 0 : (k * (L - e)) / 2),
      z: BOARD_Z + t / 2,
      sx: along ? e : W,
      sy: along ? W : e,
      sz: t + 1,
    });
  }
}

/** The mounting screw over its standoff: a washer and a pan head with its cross slot. */
function addScrew(it: Items, s: Round): void {
  const y = -s.y;
  it.washers.push({ x: s.x, y, z: BOARD_Z + 5, sx: s.r * 0.78, sy: s.r * 0.78, sz: 10 });
  it.heads.push({ x: s.x, y, z: BOARD_Z + 22, sx: s.r * 0.58, sy: s.r * 0.58, sz: 24 });
}

/** The instances of one reported part (`buildSolids` tells what `socketEmpty` and `sleeved` mean). */
function addSolid(it: Items, s: Solid, { socketEmpty, sleeved }: { socketEmpty: boolean; sleeved: boolean }): void {
  const y = -s.y;
  // oxlint-disable-next-line typescript/switch-exhaustiveness-check -- chokes and power stages fall to the default: nothing is added for them
  switch (s.kind) {
    case 'cap': {
      addCap(it, s, sleeved);
      break;
    }
    case 'smd': {
      addSmd(it, s);
      break;
    }
    case 'leg': {
      it.legs.push({ x: s.x, y, z: BOARD_Z, sx: 1, sy: 1, sz: 1, rz: LEG_TURN[s.side] });
      break;
    }
    case 'pin': {
      it.pins.push({ x: s.x, y, z: BOARD_Z + 140, sx: s.s, sy: s.s, sz: 280 });
      break;
    }
    case 'lga': {
      if (socketEmpty) {
        it.lga.push({ x: s.x, y, z: BOARD_Z + 76, sx: s.s, sy: s.s, sz: 12 });
      }
      break;
    }
    case 'screw': {
      addScrew(it, s);
      break;
    }
    default: {
      break; // chokes and power stages are raised with their own art (machine3d.ts)
    }
  }
}

/** Adds one kind's instances (none: nothing). */
type Add = (items: Item[], g: threeTypes.BufferGeometry, m: ReturnType<typeof mat> | ReturnType<typeof mat>[]) => void;

/** The cans: their sleeves or bare sides, their tops and the polarity stripes. */
function addCans(
  add: Add,
  it: Items,
  { can, capSleeve }: { can: threeTypes.BufferGeometry; capSleeve: string | null },
) {
  const sleeve = capSleeve === null || capSleeve === '' ? null : Number.parseInt(capSleeve.slice(1), 16);
  add(
    it.caps,
    can,
    sleeve === null ? mat(0x95_9a_a3, { metalness: 0.6, roughness: 0.45 }) : mat(sleeve, { roughness: 0.32 }),
  );
  // (satin, as the coin cell's: a mirror top flares white under the lamp up close)
  add(it.capTops, can, mat(0xff_ff_ff, { map: canTop(), metalness: 0.65, roughness: 0.46 }));
  // the polarity stripe printed down the sleeve: a sliver of a slightly larger can
  add(
    it.bands,
    new CylinderGeometry(1, 1, 1, SEG.midRound, 1, true, 2.2, 0.8).rotateX(Math.PI / 2),
    mat(0xb9_ba_bf, { roughness: 0.4, side: DoubleSide }),
  );
}

/** The passives, the legs, the pins and the socket's contacts. */
function addMetal(add: Add, it: Items): void {
  const box = new BoxGeometry(1, 1, 1);
  // (satin: the legs and pins sit right under the lamp, mirror metal flares white there)
  const tinned = mat(0xb9_ba_bf, { metalness: 0.75, roughness: 0.42 }),
    gold = mat(0xd4_af_5f, { metalness: 0.9, roughness: 0.34 });
  add(it.bodies, box, mat(CERAMIC, { roughness: 0.55 }));
  add(it.ends, box, tinned);
  add(it.legs, gullWing(8), tinned);
  add(it.pins, box, gold);
  add(it.lga, box, gold);
}

/** The mounting screws: washers and pan heads. */
function addScrews(add: Add, it: Items, can: threeTypes.BufferGeometry): void {
  add(it.washers, can, mat(0x4e_53_60, { metalness: 0.8, roughness: 0.4 }));
  const side = mat(0x95_9a_a3, { metalness: 0.85, roughness: 0.32 });
  add(it.heads, new CylinderGeometry(1, 1, 1, SEG.drum).rotateX(Math.PI / 2), [
    side,
    mat(0xff_ff_ff, { map: screwTop(), metalness: 0.8, roughness: 0.35 }),
    side,
  ]);
}

/** A can's drum along z, of `sides` sides. */
function drumOf(sides: number): CylinderGeometry {
  return new CylinderGeometry(1, 1, 1, sides).rotateX(Math.PI / 2);
}

/**
 * Build the parts the board drawing reported. `socketEmpty`: the CPU socket's contacts show (a CPU covers them). `capSleeve`: the cheap boards'
 * electrolytic caps, taller, in a PVC sleeve of this colour; null: the better boards' solid polymer caps, bare aluminium cans (skins.ts).
 */
export function buildSolids(solids: readonly Solid[], socketEmpty: boolean, capSleeve: string | null = null): Group {
  const out = new Group();
  const it: Items = {
    caps: [],
    capTops: [],
    bands: [],
    bodies: [],
    ends: [],
    legs: [],
    pins: [],
    lga: [],
    washers: [],
    heads: [],
  };
  for (const s of solids) {
    addSolid(it, s, { socketEmpty, sleeved: Boolean(capSleeve) });
  }
  // (a can's lower detail level, LOD-05: half the sides)
  const can = withLow(drumOf(SEG.drum), () => drumOf(lowSides(SEG.drum)));
  const add: Add = (items, g, m) => {
    if (items.length > 0) {
      out.add(instanced(g, m, items));
    }
  };
  addCans(add, it, { can, capSleeve });
  addMetal(add, it);
  addScrews(add, it, can);
  return out;
}

/** A pan head's top: a lit dome with its cross slot. */
function screwTop() {
  return paint({ w: 64, h: 64 }, (c, w, h) => {
    const g = c.createRadialGradient(w * 0.38, h * 0.35, 2, w / 2, h / 2, w / 2);
    g.addColorStop(0, '#d5dbe3');
    g.addColorStop(1, '#6f7884');
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    c.strokeStyle = 'rgba(20,24,30,0.8)';
    c.lineWidth = 7;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(w * 0.24, h / 2);
    c.lineTo(w * 0.76, h / 2);
    c.moveTo(w / 2, h * 0.24);
    c.lineTo(w / 2, h * 0.76);
    c.stroke();
  });
}
