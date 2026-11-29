// Palette and state looks of the 3D parts (docs/3D_STYLE.md). `partLook` is pure: a part's state in, the colour factor and glow out.
// `shareMaterials` lets equal materials of a built tree become one (fewer uniform uploads per frame); `own` keeps a writer's material out of it.
import { Color, MeshPhysicalMaterial, MeshStandardMaterial } from 'three';
import type * as threeTypes from 'three';
import { must } from '../must';
import { hubHex, POWER_LIFT, powerHex, sourceHex, WARN } from './powerscale';
import type * as powerscaleTypes from './powerscale';
import { thermalHex } from './thermal';

export const GLOW = { burnt: 0xff_5a_78 } as const;

/** What a part's own look follows: whether it has power, and whether it burnt. A part that runs, runs hot or throttles looks as it always does (the lenses show those). */
export interface PartState {
  powered: boolean;
  burnt: boolean;
}
export interface PartLook {
  /** Multiplies the base colour. */ tint: number;
  glow: number;
  glowIntensity: number;
}

/** Mix two `0xrrggbb` colours, `t` of the way from `a` to `b`. */
export const lerpHex = (a: number, b: number, t: number): number => {
  const ch = (s: number) => Math.round(((a >> s) & 255) + (((b >> s) & 255) - ((a >> s) & 255)) * t);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
};

export function partLook(s: PartState): PartLook {
  if (s.burnt) {
    return { tint: 0.3, glow: GLOW.burnt, glowIntensity: 0.8 };
  }
  if (!s.powered) {
    return { tint: 0.5, glow: 0, glowIntensity: 0 };
  }
  return { tint: 1, glow: 0, glowIntensity: 0 };
}

/** The base colours of the asset standard (docs/3D_STYLE.md "Asset standard" §1): darks, satins, PCB masks, gold, copper. */
export const FAMILY: readonly number[] = [
  0x05_06_08, 0x13_15_18, 0x1d_1e_22, 0x2a_2d_32, 0x4e_53_60, 0x95_9a_a3, 0xb9_ba_bf, 0x16_29_4d, 0x17_3d_29,
  0xd4_af_5f, 0xc0_79_3a,
];
/**
 * Two real materials outside the families (docs/3D_STYLE.md "Asset standard" §1): natural nylon and PTFE (a standoff, a tie, a label's
 * base, a white plastic shell), and the ceramic of a chip capacitor.
 */
export const NYLON = 0xd6_d1_c2,
  CERAMIC = 0x9a_7a_52;
/** The edge of a PCB's laminate: glass-epoxy seen side-on (docs/3D_STYLE.md §1). */
export const LAMINATE = 0x45_44_3a;
/** A colour nearer than this to a family colour (sum of the channel differences) is that family colour: the eye sees no difference. */
const FAMILY_SNAP = 30;
// the first 7 family colours are the grey ladder; a grey is a colour of at most this chroma, no warmer than neutral, no lighter than this
const GREYS = 7,
  GREY_CHROMA = 28,
  GREY_TOP = 0xd8;
const GOLD = 0xd4_af_5f,
  GOLD_SNAP = 60;
const snapped = new Map<number, number>();

/** `color`, or the family colour it nearly is (ASR9): near-duplicates of one tone become one tone. */
function familyHex(color: number): number {
  let out = snapped.get(color);
  if (out !== undefined) {
    return out;
  }
  out = color;
  const r = color >> 16,
    g = (color >> 8) & 255,
    b = color & 255,
    hi = Math.max(r, g, b);
  // a neutral or cool grey below paper white has no tone of its own: it takes the nearest step of the grey ladder, however far
  const grey = hi - Math.min(r, g, b) <= GREY_CHROMA && b >= r - 4 && hi <= GREY_TOP;
  let best = grey ? Infinity : FAMILY_SNAP + 1;
  for (const f of grey ? FAMILY.slice(0, GREYS) : FAMILY) {
    const far = Math.abs((f >> 16) - r) + Math.abs(((f >> 8) & 255) - g) + Math.abs((f & 255) - b);
    // (a brass or a pale gold is the one gold: it snaps from farther)
    const d = f === GOLD ? far - (GOLD_SNAP - FAMILY_SNAP) : far;
    if (d < best) {
      best = d;
      out = f;
    }
  }
  snapped.set(color, out);
  return out;
}

export const mat = (color: number, o: threeTypes.MeshStandardMaterialParameters = {}): MeshStandardMaterial =>
  new MeshStandardMaterial({ color: familyHex(color), metalness: 0.05, roughness: 0.65, ...o });

/** Cloth (linen, wool, velvet): matte, with the soft sheen a weave catches at a grazing look, which roughness alone cannot give. */
export const cloth = (color: number, o: threeTypes.MeshPhysicalMaterialParameters = {}): MeshPhysicalMaterial =>
  new MeshPhysicalMaterial({
    color,
    metalness: 0,
    roughness: 0.92,
    sheen: 1,
    sheenRoughness: 0.6,
    sheenColor: 0x5a_56_50,
    ...o,
  });

/** The thermal view: how dark a part's own colour goes (it is the glow that shows), and the glow's strength at the cold end and the extra at the hot end. */
const THERMAL_BODY = 0.35,
  THERMAL_GLOW_MIN = 0.1,
  THERMAL_GLOW = 1.5;

/**
 * How a lens shows a part: the colour at a place on its scale, how dark the body goes, the glow's floor and the extra at the top (its place raised to `bend`),
 * and how far a skin's own `gain` (a card's wide shroud glows softer) counts, 0 (not at all) to 1.
 */
interface LensView {
  hex: (h: number) => number;
  body: number;
  floor: number;
  gain: number;
  bend: number;
  soft: number;
}
const THERMAL_VIEW: LensView = {
  hex: thermalHex,
  body: THERMAL_BODY,
  floor: THERMAL_GLOW_MIN,
  gain: THERMAL_GLOW,
  bend: 1.2,
  soft: 0,
};
/**
 * The power view. The veil does the dimming (it is very dark, `POWER_VEIL`), so the body goes less dark than in the thermal view and the glow is strong: both are lifted
 * by what the veil takes (`POWER_LIFT`), so a power part reads as it would under a plain veil while everything else goes nearly black. A part that draws nothing keeps a
 * dim glow (`floor`): it is a power part, and it is off.
 */
const POWER_GLOW = 2.5 * POWER_LIFT,
  POWER_BODY = 0.6 * POWER_LIFT,
  POWER_FLOOR = 0.45 * POWER_LIFT;
const POWER_VIEW: LensView = {
  hex: powerHex,
  body: POWER_BODY,
  floor: POWER_FLOOR,
  gain: POWER_GLOW,
  bend: 0.9,
  soft: 0.6,
};
const WARN_VIEW: LensView = {
  hex: () => WARN,
  body: POWER_BODY,
  floor: POWER_FLOOR,
  gain: POWER_GLOW,
  bend: 0.9,
  soft: 0.6,
};
/** A hub shows what flows through it in cyan, a source in white: the same glow as a use. */
const ROLE_VIEW: Readonly<Record<powerscaleTypes.Role, LensView>> = {
  use: POWER_VIEW,
  hub: { ...POWER_VIEW, hex: hubHex },
  source: { ...POWER_VIEW, hex: sourceHex },
};

/**
 * The materials of one part that follow its state, each eased toward the current look. `gain` scales the glow: a part with wide faces (a card's
 * shroud, a stick's spreader) glows softer, or the state's colour would cover its own. `follows` false: a skin of the thermal view alone (a radiator, a
 * heatsink, a hose); power and a burn do not touch it, so out of the airflow lens the part looks as it always did.
 */
export class PartSkin {
  private readonly base: Color[];
  private tint = 1;
  private readonly glow = new Color(0);
  private level = 0;
  private goal: PartLook = { tint: 1, glow: 0, glowIntensity: 0 };
  private readonly goalGlow = new Color(0);
  /** A lens's view (the airflow lens's, the power lens's): the place on its scale it is eased to (null: not shown), the place it is at, how far the look has gone over, and which view. */
  private goalHeat: number | null = null;
  private heat = 0;
  private over = 0;
  private lens: LensView = THERMAL_VIEW;
  private readonly shown = new Color(0);
  private readonly hot = new Color(0);

  constructor(
    readonly mats: MeshStandardMaterial[],
    private readonly gain = 1,
    private readonly follows = true,
  ) {
    this.base = mats.map((m) => own(m).color.clone());
  }

  set(state: PartState): void {
    if (!this.follows) {
      return;
    }
    this.goal = partLook(state);
    this.goalGlow.setHex(this.goal.glow);
  }

  /**
   * The thermal view: the part shows its temperature at place `heat` (0 to 1) on the thermal scale (`thermal.ts`) as a glow of the scale's colour on a darkened
   * body, and eases there. Null brings its own look back.
   */
  thermal(heat: number | null): void {
    this.goalHeat = heat;
    this.lens = THERMAL_VIEW;
  }

  /**
   * The power view: the part shows what it draws at place `level` (0 to 1) on the power scale (`powerscale.ts`): a part that draws nothing keeps a dim glow (it is a
   * power part), one that draws glows brighter with its draw, in its role's colour (`role`: a use is amber, a hub, a supply that hands the power on, cyan, a source
   * white). `warn`: the glow is the warning's red (a supply over its budget). Null brings its own look back.
   */
  electric(level: number | null, warn = false, role: powerscaleTypes.Role = 'use'): void {
    this.goalHeat = level;
    this.lens = warn ? WARN_VIEW : ROLE_VIEW[role];
  }

  /** Still on its way to the state's look (a frame drawn on demand, docs/render/load.md, keeps drawing meanwhile). */
  get easing(): boolean {
    const g = this.glow,
      w = this.goalGlow;
    return (
      Math.abs(this.goal.tint - this.tint) > 1e-3 ||
      Math.abs(this.goal.glowIntensity - this.level) > 1e-3 ||
      (this.goal.glowIntensity > 0 && Math.abs(g.r - w.r) + Math.abs(g.g - w.g) + Math.abs(g.b - w.b) > 1e-3) ||
      Math.abs((this.goalHeat === null ? 0 : 1) - this.over) > 1e-3 ||
      (this.goalHeat !== null && Math.abs(this.goalHeat - this.heat) > 1e-3)
    );
  }

  /** Ease over about half a second (3D_STYLE.md "State Transitions"). */
  frame(dt: number): void {
    const t = 1 - 0.002 ** dt;
    this.tint += (this.goal.tint - this.tint) * t;
    this.level += (this.goal.glowIntensity - this.level) * t;
    if (this.goal.glowIntensity > 0) {
      this.glow.lerp(this.goalGlow, t);
    }
    const goal = this.goalHeat;
    this.over += ((goal === null ? 0 : 1) - this.over) * t;
    if (goal !== null) {
      this.heat += (goal - this.heat) * t;
    }
    const k = this.over < 1e-3 ? 0 : this.over,
      v = this.lens,
      tint = this.tint + (v.body - this.tint) * k;
    this.shown.copy(this.glow);
    if (k > 0) {
      this.shown.lerp(this.hot.setHex(v.hex(this.heat)), k);
    }
    // (a part with wide faces glows softer in a lens that asks for it: `soft` is how far its `gain` counts there)
    const wide = 1 + (this.gain - 1) * v.soft;
    const level = this.level * this.gain * (1 - k) + (v.floor + v.gain * wide * this.heat ** v.bend) * k;
    for (const [i, m] of this.mats.entries()) {
      m.color.copy(must(this.base[i], 'base colour')).multiplyScalar(tint);
      m.emissive.copy(this.shown);
      m.emissiveIntensity = level;
    }
  }
}

// ---- what a share leaves alone (`sharing.ts`) ----

/** Materials a writer changes for its own meshes after the build: never shared, never replaced. */
const owned = new WeakSet<threeTypes.Material>();

/** Marks `m` as one a writer changes for its own meshes (a part's state look): `shareMaterials` leaves it as it is. */
export function own<T extends threeTypes.Material>(m: T): T {
  owned.add(m);
  return m;
}

/** A material no writer is known to change: not `own`, not see-through (fades), not glowing (each lamp and light sets its own glow). */
export function stillMaterial(m: threeTypes.Material): boolean {
  if (owned.has(m) || m.transparent || m.opacity !== 1 || !('emissive' in m)) {
    return false;
  }
  const { emissive } = m;
  return emissive instanceof Color && emissive.r + emissive.g + emissive.b === 0;
}
