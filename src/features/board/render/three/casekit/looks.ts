// One set of looks across a case (casekit3d.ts): each plain material goes to a family colour and its finish.
import type * as threeTypes from 'three';

/** The approved base colours a case may use (docs/3D_STYLE.md "Asset standard" §1): families 1, 2, 4 and 5, the dark PCB mask, and the void behind a hole. */
const FAMILY = [
  0x05_06_08, 0x13_15_18, 0x1d_1e_22, 0x2a_2d_32, 0x4e_53_60, 0x95_9a_a3, 0xb9_ba_bf, 0xd4_af_5f, 0xc0_79_3a,
];
/** A colour this near a family colour (RGB distance, 0–255) is that family colour. */
const FAMILY_NEAR = 45;
/** Each family colour's one finish on a case: [metalness, roughness]. Matte plastic for the darks, satin paint, brushed metal, gold plate. */
const FINISH: Record<number, readonly [number, number]> = {
  0x05_06_08: [0.05, 0.9],
  0x13_15_18: [0.05, 0.9],
  0x1d_1e_22: [0.7, 0.38],
  0x2a_2d_32: [0.4, 0.5],
  0x4e_53_60: [0.7, 0.38],
  0x95_9a_a3: [0.7, 0.38],
  0xb9_ba_bf: [0.7, 0.38],
  0xd4_af_5f: [0.7, 0.5],
  0xc0_79_3a: [0.7, 0.38],
};
const step = (v: number, steps: readonly number[]): number => {
  let [best = v] = steps;
  for (const s of steps) {
    if (Math.abs(s - v) < Math.abs(best - v)) {
      best = s;
    }
  }
  return best;
};

type FoldMat = threeTypes.Material & {
  color?: { getHex: () => number; setHex: (h: number) => void };
  emissive?: { getHex: () => number };
  metalness?: number;
  roughness?: number;
};
/** A material with a colour and a finish. */
type Shaded = FoldMat & Required<Pick<FoldMat, 'color' | 'metalness' | 'roughness'>>;

const isShaded = (m: FoldMat): m is Shaded =>
  m.color !== undefined && m.metalness !== undefined && m.roughness !== undefined;

/** A lit material (its emissive is written live), a see-through one, and a printed one (a white base under its map). */
const keepsLook = (m: Shaded): boolean =>
  m.transparent || (m.emissive !== undefined && m.emissive.getHex() !== 0) || m.color.getHex() === 0xff_ff_ff;

/** The family colour nearest `c`, or `c` where none is near. */
function nearestFamily(c: number): number {
  const r = c >> 16,
    g = (c >> 8) & 255,
    b = c & 255;
  let best = c,
    near = FAMILY_NEAR;
  for (const f of FAMILY) {
    const d = Math.hypot(r - (f >> 16), g - ((f >> 8) & 255), b - (f & 255));
    if (d < near) {
      near = d;
      best = f;
    }
  }
  return best;
}

const isCream = (c: number): boolean => {
  const r = c >> 16,
    g = (c >> 8) & 255,
    b = c & 255;
  return r > 120 && r >= g && g > b && r - b >= 15 && r - b <= 70;
};

/** The colour a plain material takes. */
function familyColour(m: Shaded): number {
  const c = m.color.getHex();
  let best = nearestFamily(c);
  // the old OEM cream (an anti-reference, ASR1) is the satin metal: the pale creams the bright one, the darker ones the brushed one
  if (best === c && isCream(c)) {
    best = c >> 16 > 190 ? 0xb9_ba_bf : 0x95_9a_a3;
  }
  // a matte plastic part in a charcoal goes to the dark mask (the charcoals are the painted and anodised metal); a perforated sheet has one tone
  if ((best === 0x1d_1e_22 || best === 0x2a_2d_32) && m.metalness < 0.2 && m.roughness > 0.7) {
    best = 0x13_15_18;
  }
  // (a dark one; a perforated sheet in the light satin metal is the pressed vent of a light panel, and keeps the panel's colour)
  if (m.alphaTest > 0 && FINISH[best] && best !== 0xb9_ba_bf && best !== 0x95_9a_a3) {
    best = 0x2a_2d_32;
  }
  return best;
}

function fold(m: Shaded): void {
  const best = familyColour(m);
  m.color.setHex(best);
  const f = FINISH[best];
  // one finish per family colour; a colour outside the families (a port's plastic, a button) keeps a stepped finish of its own
  m.metalness = f ? f[0] : step(m.metalness, [0.05, 0.4, 0.7]);
  m.roughness = f ? f[1] : step(m.roughness, [0.38, 0.5, 0.9]);
}

const isMesh = (o: threeTypes.Object3D): o is threeTypes.Mesh => 'isMesh' in o && o.isMesh === true;

/**
 * One look per family across a case (§2, the material cap): each plain material's colour goes to the nearest family colour, and its metalness and
 * roughness to a few steps, so near-duplicates become the same look and the machine's material share folds them. Left as built: a lit
 * material (its emissive is written live), a see-through one, and a printed one (a white base under its map).
 */
export function foldCaseLooks(root: threeTypes.Group): void {
  const seen = new Set<threeTypes.Material>();
  root.traverse((o) => {
    if (!isMesh(o)) {
      return;
    }
    for (const m of [o.material].flat()) {
      const s: FoldMat = m;
      if (seen.has(m) || !isShaded(s)) {
        continue;
      }
      seen.add(m);
      if (!keepsLook(s)) {
        fold(s);
      }
    }
  });
}
