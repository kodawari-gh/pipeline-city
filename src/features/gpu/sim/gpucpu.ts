// The picture kernels on the CPU (the job's path when no card is installed): each kernel of gpupicture.ts in the CPU's assembly.

import type { Kernel } from '../../jobs/sim/gen/kernels';
import * as picture from './gpupicture';

const { CPU_PARAM, MANDEL } = picture;

const kernel = (head: Pick<Kernel, 'name' | 'ns' | 'mix'>, body: string[]): Kernel => ({
  ...head,
  footprintBytes: 0,
  asm: [`${head.ns}:`, ...body.map((l) => `  ${l}`)].join('\n'),
});

const cTri = (z: string): string[] => [
  `andi ${z}, ${z}, 63`,
  `addi ${z}, ${z}, -32`,
  `srai t4, ${z}, 31`,
  `xor ${z}, ${z}, t4`,
  `sub ${z}, ${z}, t4`,
];
/** The scene at element `I` into `S`; a2 holds the phase; t0, t1 and t4 are scratch. */
function cScene(I: string, S: string): string[] {
  return [
    `srli t0, ${I}, 6`,
    'slli t0, t0, 1',
    'sub t0, t0, a2',
    ...cTri('t0'),
    `mv ${S}, t0`,
    `andi t1, ${I}, 63`,
    'slli t0, t1, 1',
    'add t0, t0, t1',
    'add t0, t0, a2',
    ...cTri('t0'),
    `add ${S}, ${S}, t0`,
    `srli t0, ${I}, 6`,
    'add t0, t0, t1',
    'add t0, t0, a2',
    'add t0, t0, a2',
    ...cTri('t0'),
    `add ${S}, ${S}, t0`,
    `slli ${S}, ${S}, 1`,
  ];
}
const cClamp = (r: string, ns: string): string[] => [
  `bge ${r}, zero, ${ns}_c0`,
  `li ${r}, 0`,
  `${ns}_c0:`,
  'li t0, 255',
  `bge t0, ${r}, ${ns}_c1`,
  `mv ${r}, t0`,
  `${ns}_c1:`,
];

/** What one kernel's body is built from: its namespace and the element count. */
interface Build {
  ns: string;
  len: number;
}

/** An image kernel: the parameters, then per element the `step` (it leaves the pixel in t3), stored to the output. */
const image = ({ ns, len }: Build, step: string[]): string[] => [
  `li t0, ${CPU_PARAM}`,
  'lw a2, 0(t0)',
  'lw a3, 4(t0)',
  'li a1, 0',
  `${ns}_o:`,
  ...step,
  `sw t3, 0(a0)`,
  'addi a0, a0, 4',
  'addi a1, a1, 1',
  `li t0, ${len}`,
  `bne a1, t0, ${ns}_o`,
  'ret',
];

const vadd = (b: Build): string[] => image(b, [...cScene('a1', 't3'), 'add t3, t3, a3', ...cClamp('t3', b.ns)]);

const saxpy = (b: Build): string[] =>
  image(b, [
    ...cScene('a1', 't3'),
    'addi t3, t3, -96',
    'mul t3, t3, a3',
    'srai t3, t3, 3',
    'addi t3, t3, 96',
    ...cClamp('t3', b.ns),
  ]);

const thresh = (b: Build): string[] =>
  image(b, [...cScene('a1', 't3'), 'li t2, 0', `blt t3, a3, ${b.ns}_s`, 'li t2, 255', `${b.ns}_s:`, 'mv t3, t2']);

const poly = (b: Build): string[] =>
  image(b, [
    ...cScene('a1', 't3'),
    'mul t2, t3, t3',
    'srai t2, t2, 8',
    'mul t2, t2, a3',
    'li t1, 256',
    'sub t1, t1, a3',
    'mul t1, t1, t3',
    'add t3, t2, t1',
    'srai t3, t3, 8',
  ]);

const blur3 = (b: Build): string[] =>
  image(b, [
    'sub t2, a1, a3',
    ...cScene('t2', 't3'),
    'sw t3, 0(a0)',
    ...cScene('a1', 't3'),
    'lw t2, 0(a0)',
    'add t3, t3, t2',
    'sw t3, 0(a0)',
    'add t2, a1, a3',
    ...cScene('t2', 't3'),
    'lw t2, 0(a0)',
    'add t3, t3, t2',
    'li t2, 21846',
    'mul t3, t3, t2',
    'srli t3, t3, 16',
  ]);

/** sphere: the point's place on its ball (t0, t1), d2 into t2, the sliding coordinate into t3. */
const SPHERE_PLACE = [
  'andi t0, a1, 15',
  'slli t0, t0, 1',
  'addi t0, t0, -15',
  'srli t1, a1, 6',
  'li a2, 205',
  'mul t4, t1, a2',
  'srli t4, t4, 12',
  'li a2, 20',
  'mul a2, t4, a2',
  'sub t1, t1, a2',
  'slli t1, t1, 1',
  'addi t1, t1, -19',
  'li a2, 205',
  'mul t1, t1, a2',
  'srai t1, t1, 8',
  'mul t2, t0, t0',
  'mul a2, t1, t1',
  'add t2, t2, a2',
  'mul t3, t0, t2',
  'srai t3, t3, 8',
  'add t3, t3, t0',
];
/** sphere: the checker of the texture, into t3. */
const SPHERE_TEXTURE = [
  'srli t4, a1, 6',
  'li a2, 205',
  'mul t4, t4, a2',
  'srli t4, t4, 12',
  'slli t4, t4, 1',
  'srli a2, a1, 4',
  'andi a2, a2, 3',
  'add t4, t4, a2',
  'li a2, 21',
  'mul t4, t4, a2',
  'add t3, t3, t4',
  'add t3, t3, a3',
  'srai t3, t3, 3',
  'srai t4, t1, 3',
  'xor t3, t3, t4',
  'andi t3, t3, 1',
];
/** sphere: the light, black off the ball. */
const sphereLight = (ns: string): string[] => [
  'li a2, 36',
  'mul t3, t3, a2',
  'sub t3, t3, t0',
  'sub t3, t3, t1',
  'addi t3, t3, 40',
  'li a2, 225',
  'sub a2, a2, t2',
  `bge zero, a2, ${ns}_z`,
  'srli a2, a2, 2',
  'add t3, t3, a2',
  `beq zero, zero, ${ns}_s`,
  `${ns}_z:`,
  'li t3, 0',
  `${ns}_s:`,
];

const sphere = ({ ns, len }: Build): string[] => [
  `li t0, ${CPU_PARAM}`,
  'lw a3, 0(t0)',
  'li a1, 0',
  `${ns}_o:`,
  ...SPHERE_PLACE,
  ...SPHERE_TEXTURE,
  ...sphereLight(ns),
  'sw t3, 0(a0)',
  'addi a0, a0, 4',
  'addi a1, a1, 1',
  `li a2, ${len}`,
  `bne a1, a2, ${ns}_o`,
  'ret',
];

/** mandel: the escape loop of one point, the count in t3. */
const mandelLoop = (ns: string): string[] => [
  `${ns}_n:`,
  'mul t4, t1, t1',
  'srai t4, t4, 12',
  'mul a3, t2, t2',
  'srai a3, a3, 12',
  'add a2, t4, a3',
  'srli a2, a2, 14',
  `bne a2, zero, ${ns}_d`,
  'mul t2, t1, t2',
  'srai t2, t2, 11',
  'srli a2, a1, 6',
  'slli a2, a2, 6',
  'add t2, t2, a2',
  'slli a2, a2, 1',
  'add t2, t2, a2',
  `addi t2, t2, ${MANDEL.yMin}`,
  'sub t1, t4, a3',
  'add t1, t1, t0',
  'addi t3, t3, 1',
  `li a2, ${CPU_PARAM + 4}`,
  'lw a2, 0(a2)',
  `bne t3, a2, ${ns}_n`,
  `${ns}_d:`,
];

const mandel = ({ ns, len }: Build): string[] => [
  'li a1, 0',
  `${ns}_o:`,
  'andi t0, a1, 63',
  `li t4, ${MANDEL.dx}`,
  'mul t0, t0, t4',
  `li t4, ${MANDEL.xMin}`,
  'add t0, t0, t4',
  'li t1, 0',
  'li t2, 0',
  'li t3, 0',
  ...mandelLoop(ns),
  'slli t3, t3, 4',
  'sw t3, 0(a0)',
  'addi a0, a0, 4',
  'addi a1, a1, 1',
  `li a2, ${len}`,
  `bne a1, a2, ${ns}_o`,
  'ret',
];

const ALU: Kernel['mix'] = ['mem', 'alu', 'branch'];
const MUL: Kernel['mix'] = ['mem', 'mul', 'alu', 'branch'];

const KERNELS: Record<picture.GpuKernelName, { mix: Kernel['mix']; body: (b: Build) => string[] }> = {
  vadd: { mix: ALU, body: vadd },
  saxpy: { mix: MUL, body: saxpy },
  thresh: { mix: ALU, body: thresh },
  poly: { mix: MUL, body: poly },
  blur3: { mix: MUL, body: blur3 },
  sphere: { mix: MUL, body: sphere },
  mandel: { mix: MUL, body: mandel },
};

/**
 * The CPU version of a kernel, a leaf following the kernel call convention (kernels.ts): a0 = the output, the count is baked in, the phase and the level
 * are read from the two words at `CPU_PARAM`. It clobbers only a0-a3 and t0-t4.
 */
export function cpuKernel(name: picture.GpuKernelName, ns: string, p: picture.GpuKernelParams): Kernel {
  const { mix, body } = KERNELS[name];
  return kernel({ name: `gpu_${name}`, ns, mix: [...mix] }, body({ ns, len: p.len }));
}
