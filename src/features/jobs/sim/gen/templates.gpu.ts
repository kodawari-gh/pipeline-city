/* oxlint-disable typescript/no-non-null-assertion -- a job has at least one frame, and the kernel number is drawn below the length of the list */
// The GPU picture jobs (`gpu.render` and one per kernel) and what the almanac needs to preview them.

import { assembleGpu } from '@/features/gpu/sim/isa/asm';
import { Prng } from '@/core/sim/prng';
import { GPU_MEM, GPU_REG } from '@/core/sim/memmap';
import {
  copyWords,
  roundUp16,
  cpuKernel,
  GPU_KERNEL_NAMES,
  GPU_TASK_KERNELS,
  CPU_PARAM,
  framesOf,
  frameParams,
  PICTURE_LEN,
  gpuKernelExpected,
  gpuKernelSource,
  KERNEL_LAYOUT,
  outputChecksum,
} from '@/features/gpu/sim/kernels';
import type * as kernelsTypes from '@/features/gpu/sim/kernels';
import { BUF_BASE, Builder } from './build';
import type * as buildTypes from './build';
import * as K from './kernels';
import { closeLine, openLine, rawWords } from './lines';

/** What a GPU job runs: its kernel, the parameters that stay the same and those of each frame. */
interface GpuWork {
  name: kernelsTypes.GpuKernelName;
  len: number;
  kp: kernelsTypes.GpuKernelParams;
  frames: readonly { phase: number; level: number }[];
}

/** Start the kernel already in card memory on the card at `base`; leaves the card's address in t0. */
export const launchAsm = (base: number): string[] => [
  `li t0, ${base}`,
  `sw zero, ${GPU_REG.KERNEL}(t0)`,
  `sw zero, ${GPU_REG.LANES}(t0)`,
  'li t1, 1',
  `sw t1, ${GPU_REG.CMD}(t0)`,
];

/** Wait at `label` while the card at t0 says it is busy in its register `reg`. */
export const pollAsm = (label: string, reg: number): string[] => [
  `${label}:`,
  `lw t1, ${reg}(t0)`,
  'andi t1, t1, 1',
  `bne t1, zero, ${label}`,
];

const paramsAsm = (base: number, f: { phase: number; level: number }): string[] => [
  `li t0, ${base}`,
  `li t1, ${f.phase}`,
  'sw t1, 0(t0)',
  `li t1, ${f.level}`,
  'sw t1, 4(t0)',
];

/** The card can run the job: its lanes divide the picture and the output fits its memory. */
function fitsCard(gpu: buildTypes.GpuTarget, len: number): boolean {
  return len % gpu.lanes === 0 && gpu.lanes <= 32 && gpu.memBytes >= KERNEL_LAYOUT.out + 4 * len + 4;
}

/** Copy the kernel into card memory, then per frame write its parameters, launch and poll. Returns where the picture is. */
function runOnCard(b: Builder, gpu: buildTypes.GpuTarget, { name, kp, frames }: GpuWork): number {
  const L = KERNEL_LAYOUT;
  const code = assembleGpu(gpuKernelSource(name, { ...kp, lanes: gpu.lanes })).program;
  if (code.length * 4 > L.param - 4) {
    throw new RangeError('gpu kernel too large');
  }
  const kData = b.ns('kernel');
  const win = gpu.base + GPU_MEM;
  const copy = b.add(copyWords(b.ns('copy')), 0);
  b.emit(`li a0, ${win + L.code}`, `la a1, ${kData}`, `li a2, ${roundUp16(code.length * 4)}`, `call ${copy}`);
  for (const [k, f] of frames.entries()) {
    const poll = b.ns(`poll${k}`);
    b.emit(...paramsAsm(win + L.param, f));
    b.emit(...launchAsm(gpu.base));
    b.emit(...pollAsm(poll, GPU_REG.STATUS));
  }
  b.addData(rawWords(kData, code));
  return win + L.out;
}

/** The same frames in a loop on the CPU. Returns where the picture is. */
function runOnCpu(b: Builder, { name, len, kp, frames }: GpuWork): number {
  const kern = b.add(cpuKernel(name, b.ns('cpu'), kp), 4 * len);
  for (const f of frames) {
    b.emit(...paramsAsm(CPU_PARAM, f), `li a0, ${BUF_BASE}`, `call ${kern}`);
  }
  return BUF_BASE;
}

/** What the seed decides about a GPU job: where its scene starts and the frames (phase and level of each). The program is built from it and the almanac draws the frames (`gpuPicture`). */
function gpuPlan(rng: Prng, jobScale: number, name: kernelsTypes.GpuKernelName): GpuWork {
  const phase0 = rng.nextInt(64);
  const n = framesOf(jobScale);
  const frames = Array.from({ length: n }, (_, k) => frameParams(name, phase0, { k, frames: n }));
  const kp: kernelsTypes.GpuKernelParams = { lanes: 1, len: PICTURE_LEN }; // results do not depend on the lane count
  return { name, len: PICTURE_LEN, kp, frames };
}

/** The GPU job for one named kernel (the mixed job below picks it from the seed; the single-kernel jobs `gpu.<kernel>` fix it). */
export function gpuJob(
  rng: Prng,
  p: buildTypes.ResolvedParams,
  { name, header }: { name: kernelsTypes.GpuKernelName; header: string },
): buildTypes.Built {
  const b = new Builder();
  const work = gpuPlan(rng, p.scale, name);
  const { len, kp, frames } = work;
  const expected = outputChecksum(gpuKernelExpected(name, { ...kp, ...frames.at(-1)! }));
  const o = openLine(b, p, { label: `${name} `, digits: 2 });
  const sumAt = p.gpu && fitsCard(p.gpu, len) ? runOnCard(b, p.gpu, work) : runOnCpu(b, work);
  const sum = b.add(K.arraySum(b.ns('array_sum'), 4), 4 * len);
  b.emit(`li a0, ${sumAt}`, `li a1, ${len}`, `call ${sum}`);
  return closeLine(o, header, expected);
}

/**
 * GPU picture job (docs/ACCEL.md "Job classes"): one of the kernels vadd (brightness), saxpy (contrast), blur3, mandel over a 64 x 40 picture, a few frames of
 * it, printing the sum of the last picture. With a card the CPU copies the kernel into card memory, then per frame writes the frame's two parameter words,
 * launches and polls; without one it runs the same work in a loop on the CPU. Both print the same line (the seed alone picks the answer, never the hardware).
 */
export const gpuRender: buildTypes.TemplateFn = (rng, p) =>
  gpuJob(rng, p, { name: GPU_KERNEL_NAMES[rng.nextInt(GPU_KERNEL_NAMES.length)]!, header: 'gpu.render request' });

/** The pictures a GPU job leaves in the card's output region for a seed, frame by frame (what a display on the card shows): the almanac's preview of the job. */
export function gpuPicture(template: string, seed: number, jobScale: number): number[][] | null {
  const name = GPU_TASK_KERNELS.find((k) => template === `gpu.${k}`);
  if (!name) {
    return null;
  }
  const rng = new Prng(seed);
  rng.nextInt(100); // the job number, as `generate` draws it first
  const { kp, frames } = gpuPlan(rng, jobScale, name);
  return frames.map((f) => gpuKernelExpected(name, { ...kp, ...f }));
}
