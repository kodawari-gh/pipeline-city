// The 3D room's tones (sRGB), dark to sit with the game's dark interface: one slate for the walls, one charcoal board for the floor, the desk
// top and the bookcase (one material, `smokedOak` in `furniture/oak.ts`: the palette's `OAK` as its colour, its maps only shade it, so the
// lamps and the window light the three as one surface), charcoal flat-pack furniture, dark stoneware pots, muted cloth. The accents are one family each: terracotta for
// things (the runner, the print's sun), the PC's violet on the keyboard's accent keys, cyan for what glows in tech (the LED strips, the clock, the router's
// lights), a warm amber for lamp light. Modern and plain: the builders take their colours from here.

/** The walls' paint (their plaster texture is painted over this), the ceiling's, and the trim's (skirting, door, plinth). */
export const WALL = '#3a404c',
  CEILING = 0x4a_4f_59,
  TRIM = 0x3d_42_4c;
/**
 * Charcoal veneer (the bed, the bedside drawer, the shelf, the drawer unit): its ground and its grain. Art-style v3 "charcoal 2"
 * (docs/art-style.md, 3. Lighting): the sheen of the old ash veneer, no brown.
 */
export const VENEER = '#2a2d32',
  VENEER_GRAIN = '#1d1e22';
/**
 * The room's one board (the floor's planks, the desk top, the bookcase): its colour and its grain. Art-style v3 "charcoal 1", a matte
 * charcoal laminate in place of the smoked oak. It has no hue of its own: the window's cool light and the neon give it its colour, and a
 * warm lamp makes a small warm pool on it. (The names keep `OAK`: the builders and the bake's manifest use them.)
 */
export const OAK = '#1d1e22',
  OAK_GRAIN = '#04060f';
/** Powder-coated steel (legs, frames, the key stand, the desk lamp, the clock, the router) and black plastic. */
export const STEEL = 0x1c_1d_20;
/** Bedding: the fitted sheet and the front pillows, the duvet and the back pillows, the runner across the foot. */
export const SHEET = '#b4b7bd',
  DUVET = '#434a5c',
  RUNNER = '#7a4434';
/** The rug (a charcoal flatweave) and its border line; the bench's stone. */
export const RUG_WOOL = '#3b3d42',
  RUG_LINE = '#7a7c82',
  STONE = 0x4a_4c_51;
/** Dark stoneware (every plant pot): its glaze and its speckle. */
export const STONEWARE = '#3d3e40',
  SPECKLE = '205,198,184';
/** Paper (a page block, an envelope, a label) and manila (the darker envelope). */
export const PAPER = 0xe6_e2_d8,
  MANILA = 0xdc_cf_b4;
/** Opal glass and a bulb, unlit (a lamp's shade or globe; its light is its emissive). */
export const OPAL = 0xff_f3_dc;
/** The plants: bark, a green stem, potting soil. The mug's green tea. */
export const BARK = 0x70_58_4a,
  STEM = 0x6d_8a_46,
  SOIL = 0x7a_5a_40,
  TEA = 0x8d_8a_34;
/** The keyboard's accent keys: the PC's violet, a step darker (as keycap plastic). */
export const KEY_ACCENT = 0x8f_7b_d6;
/** The camera's white balance (K): a lamp's colour is a black body's seen against it (`kelvin`), so a 2700 K bulb reads warm, the noon sky pale blue. */
export const WHITE_K = 4500;

/** A linear channel (0 to 1) as sRGB (0 to 255). */
const enc = (v: number): number => Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055));

/** An sRGB channel (0 to 255) as linear (0 to 1). */
const lin = (v: number): number => {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};

/**
 * The colour of a black body at `k` kelvin (a bulb, the sun) as the camera sees it against `WHITE_K`, its brightest channel full, as `0xrrggbb`
 * (sRGB): Kim et al.'s fit of the Planckian locus (CIE xy, 1667 to 25000 K), to linear sRGB, divided by the white's.
 */
export function kelvin(k: number): number {
  const [wr, wg, wb] = planck(WHITE_K),
    [pr, pg, pb] = planck(k);
  const r = Math.max(0, pr / wr),
    g = Math.max(0, pg / wg),
    b = Math.max(0, pb / wb),
    m = Math.max(r, g, b);
  return (enc(r / m) << 16) | (enc(g / m) << 8) | enc(b / m);
}

/** The chromaticity y of a black body at `k` kelvin, from its x. */
function planckY(k: number, x: number): number {
  if (k <= 2222) {
    return -1.1063814 * x ** 3 - 1.3481102 * x ** 2 + 2.18555832 * x - 0.20219683;
  }
  if (k <= 4000) {
    return -0.9549476 * x ** 3 - 1.37418593 * x ** 2 + 2.09137015 * x - 0.16748867;
  }
  return 3.081758 * x ** 3 - 5.8733867 * x ** 2 + 3.75112997 * x - 0.37001483;
}

/** A black body's colour at `k` kelvin in linear sRGB (Y = 1). */
function planck(k: number): [number, number, number] {
  const t = 1000 / Math.min(25_000, Math.max(1667, k));
  const x =
    k <= 4000
      ? -0.2661239 * t ** 3 - 0.2343589 * t ** 2 + 0.8776956 * t + 0.17991
      : -3.0258469 * t ** 3 + 2.1070379 * t ** 2 + 0.2226347 * t + 0.24039;
  const y = planckY(k, x);
  const X = x / y,
    Z = (1 - x - y) / y;
  return [
    3.2404542 * X - 1.5371385 - 0.4985314 * Z,
    -0.969266 * X + 1.8760108 + 0.041556 * Z,
    0.0556434 * X - 0.2040259 + 1.0572252 * Z,
  ];
}

/** What glows in tech (the LED strips, the clock's digits, the router's lights: the game's own cyan) and the paper lantern's warm glow (2700 K). */
export const NEON = 0x3b_e3_ff,
  LANTERN = kelvin(2700);
/** The light the LED strips cast on what is round them: their cyan, paler, so it reads as an accent and not a flood (the strip itself keeps `NEON`). */
export const NEON_WASH = 0x8f_d9_e6;

/** The channel of a `#rrggbb` tone that starts at character `i` (0 to 255). */
const channel = (hex: string, i: number): number => Number.parseInt(hex.slice(i, i + 2), 16);

/** A `#rrggbb` tone as [r, g, b] (0 to 255). */
export const rgbOf = (hex: string): [number, number, number] => [channel(hex, 1), channel(hex, 3), channel(hex, 5)];

/** One channel of `shadeOf`, as two hex digits: `v` as a shade of `over` (both 0 to 255). */
const shadeChannel = (v: number, over: number): string => {
  const under = Math.max(1e-4, lin(over)),
    ratio = Math.min(1, lin(v) / under);
  return enc(ratio).toString(16).padStart(2, '0');
};

/**
 * `tone` as a shade of `over` (both `#rrggbb`), as `#rrggbb`: what a map holds where a material of colour `over` shows `tone` (the light
 * multiplies in linear, so the ratio is taken there). Each channel at most white.
 */
export function shadeOf(tone: string, over: string): string {
  const [r, g, b] = rgbOf(tone),
    [overR, overG, overB] = rgbOf(over);
  return `#${shadeChannel(r, overR)}${shadeChannel(g, overG)}${shadeChannel(b, overB)}`;
}
