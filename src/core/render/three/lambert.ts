// The Lambert copy of a standard material, which the Low tier draws in its place (`cheapmaterials.ts`).
import { Color, MeshLambertMaterial } from 'three';
import type * as threeTypes from 'three';

/** A standard material, as `cheapMaterials` finds it. */
export type Std = threeTypes.MeshStandardMaterial & { isMeshStandardMaterial: true };

/**
 * The values a Lambert reads live from its source (no copy, no frame work). A write through the Lambert lands on the source, so a fade
 * (`fadeTree`) or a glow cap (`glowOnly`) reaches the material the game owns. `transparent` is among them: `sync` sees its change.
 */
const LIVE = [
  'emissiveIntensity',
  'opacity',
  'visible',
  'depthWrite',
  'map',
  'emissiveMap',
  'transparent',
  // (a decal or a label draws over the surface under it by its offset: a Lambert without it tears against that surface)
  'polygonOffset',
  'polygonOffsetFactor',
  'polygonOffsetUnits',
] as const;

/** A source at or under this metalness is paint or plastic: its Lambert keeps the source's own Color object. */
export const NON_METAL = 0.1;
/** The dark metal a metal's Lambert reads toward, from the darkest to the lightest (by the source's own lightness). */
export const DARK_METAL = [new Color(0x2a_2d_32), new Color(0x4e_53_60)] as const;
const HSL = { h: 0, s: 0, l: 0 };

/**
 * Is `c` a warm, saturated metal (copper, brass, gold)? Its colour is the metal's own, as seen in its reflections: a Lambert keeps it, where it
 * would turn a grey metal dark.
 */
const warmMetal = (c: Color): boolean => {
  c.getHSL(HSL);
  return HSL.s > 0.35 && (HSL.h < 0.18 || HSL.h > 0.97);
};

/**
 * What a Lambert of a metal reads as its colour: `src` mixed toward the dark metal range by `metalness`, as a metal has no diffuse of its own and
 * its look is the reflection that a Lambert cannot draw. The source's colour is not changed (High draws with it). Copper and gold keep theirs.
 */
function metalColor(src: Color, metalness: number, out: Color = new Color()): Color {
  const k = Math.min(1, Math.max(0, metalness));
  out.copy(src);
  if (k <= 0 || warmMetal(src)) {
    return out;
  }
  const t = Math.min(1, (0.2126 * src.r + 0.7152 * src.g + 0.0722 * src.b) ** (1 / 2.2));
  return out.lerp(new Color().copy(DARK_METAL[0]).lerp(DARK_METAL[1], t), k);
}

/**
 * A Color that reads `m`'s colour mixed by its metalness (`metalColor`) on each read, so a writer that tints the source (a part's state look)
 * still reaches the Lambert with no sync. A write to one channel lands on the source.
 */
function metalLive(m: Std): Color {
  const c = new Color(),
    seen = [Number.NaN, Number.NaN, Number.NaN, Number.NaN],
    mix = new Color();
  const fresh = (): Color => {
    const s = m.color,
      k = m.metalness;
    if (s.r !== seen[0] || s.g !== seen[1] || s.b !== seen[2] || k !== seen[3]) {
      seen[0] = s.r;
      seen[1] = s.g;
      seen[2] = s.b;
      seen[3] = k;
      metalColor(s, k, mix);
    }
    return mix;
  };
  for (const ch of ['r', 'g', 'b'] as const) {
    Object.defineProperty(c, ch, {
      configurable: true,
      enumerable: true,
      get: () => fresh()[ch],
      set(v: number) {
        m.color[ch] = v;
      },
    });
  }
  return c;
}

/**
 * A Lambert with the look of `m`. Its colors are the source's own Color objects (a metal's is read from the source's through `metalLive`), and its
 * live values are accessors on the source (see `LIVE`). Only the program-level state (see `sync` in `cheapMaterials`) is copied.
 */
export function lambertOf(m: Std): MeshLambertMaterial {
  const color = m.metalness > NON_METAL ? metalLive(m) : m.color;
  const l = new MeshLambertMaterial({
    color,
    emissive: m.emissive,
    vertexColors: m.vertexColors,
    transparent: m.transparent,
    side: m.side,
    alphaTest: m.alphaTest,
  });
  l.color = color;
  l.emissive = m.emissive;
  for (const k of LIVE) {
    Object.defineProperty(l, k, {
      configurable: true,
      enumerable: true,
      get: () => m[k],
      set(v: unknown) {
        Reflect.set(m, k, v);
      },
    });
  }
  l.userData = m.userData;
  l.name = m.name;
  return l;
}

/** What a Lambert's program depends on, as its source has it: `sync` compares it with the last one it saw. */
export interface Prog {
  transparent: boolean;
  side: threeTypes.Side;
  alpha: boolean;
  map: boolean;
  emap: boolean;
}
export const progOf = (s: Std): Prog => ({
  transparent: s.transparent,
  side: s.side,
  alpha: s.alphaTest > 0,
  map: Boolean(s.map),
  emap: Boolean(s.emissiveMap),
});
