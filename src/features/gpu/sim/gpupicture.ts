// The GPU jobs (docs/ACCEL.md "GPU"): every one draws a 64 x 40 picture (16:10) on the graphics display, several frames of it. The scene is made by a small
// integer shader from the element number alone (no input arrays, so a picture is 10 KB of card memory and fits the smallest card), then the job's own step
// is applied to it: brightness (`vadd`), contrast (`saxpy`), blur (`blur3`), a threshold mask (`thresh`), a tone curve (`poly`). `mandel` and `sphere` are
// the shaders themselves. Each kernel exists three times that must agree: the GPU assembly (gpusource.ts), the CPU twin (gpucpu.ts, the job's path with no
// card) and the plain-JS `pixel` here. A frame is one launch; the program sets the two parameter words (`phase`: how far the scene has moved, `level`: the
// job's own number) before it.
//
// Every kernel walks the picture in chunks of `lanes` elements (lane l of chunk k handles element k*lanes + l) and ends with `halt`.
// Register convention: v1 is the element index; fixed point is Q12; pixel values are 0..255 (what the display scales to).

import { must } from './must';

export const GPU_KERNEL_NAMES = ['vadd', 'saxpy', 'blur3', 'mandel'] as const;
/** Every kernel a GPU job can be about: the four the mixed `gpu.render` job picks from, and three more that only their own jobs use. */
export const GPU_TASK_KERNELS = [...GPU_KERNEL_NAMES, 'thresh', 'poly', 'sphere'] as const;
export type GpuKernelName = (typeof GPU_TASK_KERNELS)[number];

/** The picture: 64 x 40 words, 16:10. */
const PICTURE_COLS = 64;
const PICTURE_ROWS = 40;
export const PICTURE_LEN = PICTURE_COLS * PICTURE_ROWS;
/** Byte addresses in card memory: the code, the two parameter words (phase, level), the picture (to 0x3000, inside the smallest card's 16K). */
export const KERNEL_LAYOUT = { code: 0, param: 0x7_00, out: 0x8_00, maxPicture: PICTURE_LEN } as const;
/** Where the CPU twins find the same two words in RAM (below the thread sync page, above the scan buffer the picture uses). */
export const CPU_PARAM = 0x70_00;

export interface GpuKernelParams {
  /** Lanes of the card the kernel runs on. */
  lanes: number;
  /** Elements to draw: a multiple of `lanes`, at most `PICTURE_LEN`. */
  len: number;
  /** How far the scene has moved (the card kernels read it from `param`, the CPU twins from `CPU_PARAM`). */
  phase?: number;
  /** The job's own number for this frame: brightness, gain, blur width, threshold, curve, iteration budget. */
  level?: number;
}

// ---------- the animation: frames, and what changes from one to the next ----------

/** Frames of a job: a request of scale 1 shows two, the others four. */
export const framesOf = (scale: number): number => (scale < 2 ? 2 : 4);
/** The level of each of four frames, a sweep of the job's own number. */
const LEVELS: Record<GpuKernelName, readonly number[]> = {
  vadd: [-60, -20, 20, 60],
  saxpy: [8, 12, 18, 24],
  blur3: [1, 2, 3, 4],
  thresh: [60, 90, 120, 150],
  poly: [0, 80, 160, 240],
  mandel: [3, 6, 10, 15],
  sphere: [0, 0, 0, 0],
};
/** Frame `k` of `frames`: the scene moves a whole loop over the frames (the plasma repeats every 64, the checker of a ball every 16) and the level sweeps. */
export function frameParams(
  name: GpuKernelName,
  phase0: number,
  { k, frames }: { k: number; frames: number },
): { phase: number; level: number } {
  const loop = name === 'sphere' ? 16 : 64;
  return { phase: phase0 + (loop / frames) * k, level: must(LEVELS[name][frames === 4 ? k : k * 3], 'frame level') };
}

// ---------- the scene and the shaders, in plain JS ----------

const tri = (a: number): number => Math.abs((a & 63) - 32);
/** The scene the image jobs work on, 0..192: three moving triangle waves, a plasma. */
function scene(i: number, phase: number): number {
  const x = i & 63,
    y = i >> 6;
  return 2 * (tri(2 * y - phase) + tri(3 * x + phase) + tri(x + y + 2 * phase));
}

/** mandel: Q12 window, real part from `xMin` in steps of `dx`, imaginary part from `yMin` in steps of `dy` (the rows are centred on the real axis, off it by half a step). */
export const MANDEL = { xMin: -2 * 4096, dx: 192, yMin: -20 * 192 + 96, dy: 192 } as const;

/** Escape count of point i within `maxIter` rounds, with the kernel's exact fixed-point steps. */
export function mandelCount(i: number, maxIter: number): number {
  const m = MANDEL;
  /* oxlint-disable unicorn/prefer-math-trunc -- `| 0` wraps a sum to int32 as the kernel does; Math.trunc does not */
  const cx = (Math.imul(i & 63, m.dx) + m.xMin) | 0;
  const cy = (Math.imul(i >> 6, m.dy) + m.yMin) | 0;
  let zr = 0,
    zi = 0,
    count = 0;
  for (;;) {
    const zr2 = Math.imul(zr, zr) >> 12,
      zi2 = Math.imul(zi, zi) >> 12;
    if ((zr2 + zi2) >>> 14 !== 0) {
      return count; // escaped before this step
    }
    zi = ((Math.imul(zr, zi) >> 11) + cy) | 0;
    zr = (zr2 - zi2 + cx) | 0;
    /* oxlint-enable unicorn/prefer-math-trunc */
    count++;
    if (count >= maxIter) {
      return count;
    }
  }
}

/**
 * sphere: eight shaded balls, two bands of four (each 16 columns by 20 rows). A point's place on its ball is (x, y) in half cells, -15..15; it is on the ball
 * when `225 - x*x - y*y` is above 0. `(row * 205) >> 12` is row / 20 without a divide. Mirrors the kernel exactly.
 */
export function ballPixel(i: number, phase: number): number {
  const col = i & 63,
    r = i >> 6,
    band = (r * 205) >> 12,
    row = r - 20 * band;
  const ball = (col >> 4) + 2 * band;
  const x = 2 * (col & 15) - 15,
    y = ((2 * row - 19) * 205) >> 8;
  const d2 = x * x + y * y,
    hp = Math.max(225 - d2, 0);
  const s = x + ((x * d2) >> 8) + phase + ball * 21; // the texture slides faster toward the rim, as it does on a sphere
  const chk = ((s >> 3) ^ (y >> 3)) & 1;
  return hp > 0 ? 40 + 36 * chk - x - y + (hp >> 2) : 0; // a checker, lit from the upper left, brightest at the middle
}

const clamp255 = (v: number): number => Math.max(0, Math.min(255, v));

/** What changes from one frame to the next. */
interface Frame {
  phase: number;
  level: number;
}

/** One pixel of a frame, per kernel. */
const PIXELS: Record<GpuKernelName, (i: number, f: Frame) => number> = {
  // brightness
  vadd: (i, { phase, level }) => clamp255(scene(i, phase) + level),
  // contrast: gain level/8 around the middle grey
  saxpy: (i, { phase, level }) => clamp255((((scene(i, phase) - 96) * level) >> 3) + 96),
  // a box blur `level` wide
  blur3: (i, { phase, level }) =>
    Math.imul(scene(i - level, phase) + scene(i, phase) + scene(i + level, phase), 21_846) >>> 16,
  // a mask
  thresh: (i, { phase, level }) => (scene(i, phase) >= level ? 255 : 0),
  // blend toward the square: darker midtones
  poly: (i, { phase, level }) => {
    const v = scene(i, phase);
    return (v * (256 - level) + ((v * v) >> 8) * level) >> 8;
  },
  mandel: (i, { level }) => mandelCount(i, level) << 4,
  sphere: (i, { phase }) => ballPixel(i, phase),
};

/** Throws a RangeError for a launch the kernels cannot run. */
export function checkParams(p: GpuKernelParams): void {
  if (!Number.isInteger(p.lanes) || p.lanes < 1 || p.lanes > 32) {
    throw new RangeError(`lanes ${p.lanes}`);
  }
  if (!Number.isInteger(p.len) || p.len < p.lanes || p.len % p.lanes !== 0 || p.len > PICTURE_LEN) {
    throw new RangeError(`len ${p.len}`);
  }
}

/** What the kernel computes for one frame, in plain JS (the same integer arithmetic). */
export function gpuKernelExpected(name: GpuKernelName, p: GpuKernelParams): number[] {
  checkParams(p);
  const frame: Frame = { phase: p.phase ?? 0, level: p.level ?? 0 };
  return Array.from({ length: p.len }, (_, i) => PIXELS[name](i, frame));
}

/** A checksum of a frame: what the CPU fallback and the card must both reach. */
export function outputChecksum(xs: readonly number[]): number {
  let s = 0;
  for (const x of xs) {
    // oxlint-disable-next-line unicorn/prefer-math-trunc -- `| 0` wraps the sum to int32; Math.trunc does not
    s = (s + x) | 0;
  }
  return s & 63;
}

/** tpm_cmd, copy_words and roundUp16 stay in gpukernels.ts with the other helpers the GPU jobs share. */
