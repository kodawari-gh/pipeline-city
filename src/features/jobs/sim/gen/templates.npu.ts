/* oxlint-disable typescript/no-non-null-assertion -- every index is taken modulo the length of its buffers */
// The inference jobs (`npu.perceptron`, `npu.infer`, `npu.deep`): the same network on an NPU, a GPU or the CPU.

import type { Prng } from '@/core/sim/prng';
import { GPU_MEM, GPU_REG, NPU_MEM, NPU_REG } from '@/core/sim/memmap';
import { copyWords, roundUp16 } from '@/features/gpu/sim/kernels';
import {
  cpuLayer,
  GPU_NET_LAYOUT,
  gpuLayerCode,
  M as NET_M,
  makeNetwork,
  networkChecksum,
  NPU_LAYOUT,
  npuBytes,
  npuProgram,
} from '@/features/npu/sim/kernels';
import type * as npuKernelTypes from '@/features/npu/sim/kernels';
import { BUF_BASE, Builder } from './build';
import type * as buildTypes from './build';
import * as K from './kernels';
import { closeLine, openLine, rawWords } from './lines';
import { launchAsm, pollAsm } from './templates.gpu';

type Network = npuKernelTypes.Network;

/** The labels of the network's data in the program: the inputs, the weights and the biases. */
interface NetLabels {
  x: string;
  w: string;
  b: string;
}

const netData = (net: Network, at: NetLabels): string[] => [
  ...rawWords(at.x, net.x0),
  ...rawWords(at.w, net.w.flat()),
  ...rawWords(at.b, net.b.flat()),
];

/** Copy the network's data into the card's memory window, with the copy kernel `copy`. */
function copyNet(
  b: Builder,
  { copy, win, layers }: { copy: string; win: number; layers: number },
  at: { labels: NetLabels; x: number; w: number; b: number },
): void {
  const { labels } = at;
  b.emit(`li a0, ${win + at.x}`, `la a1, ${labels.x}`, `li a2, ${NET_M * NET_M * 4}`, `call ${copy}`);
  b.emit(`li a0, ${win + at.w}`, `la a1, ${labels.w}`, `li a2, ${layers * NET_M * NET_M * 4}`, `call ${copy}`);
  b.emit(`li a0, ${win + at.b}`, `la a1, ${labels.b}`, `li a2, ${layers * NET_M * 4}`, `call ${copy}`);
}

/** The network to run, where its data is and the kernel that copies it to a card. */
interface NetJob {
  net: Network;
  labels: NetLabels;
}

/** One Layer descriptor per layer in card memory, one launch. Returns where the final activations are. */
function runOnNpu(b: Builder, npu: buildTypes.NpuTarget, { net, labels }: NetJob): number {
  const copy = b.add(copyWords(b.ns('copy')));
  const win = npu.base + NPU_MEM;
  const d = npuProgram(net),
    dD = b.ns('desc');
  const at = { labels, x: NPU_LAYOUT.x[0], w: NPU_LAYOUT.w, b: NPU_LAYOUT.b };
  copyNet(b, { copy, win, layers: net.w.length }, at);
  b.emit(`li a0, ${win + NPU_LAYOUT.desc}`, `la a1, ${dD}`, `li a2, ${roundUp16(d.words.length * 4)}`, `call ${copy}`);
  b.emit(
    `li t0, ${npu.base}`,
    `li t1, ${NPU_LAYOUT.desc}`,
    `sw t1, ${NPU_REG.DESC}(t0)`,
    `li t1, ${d.count}`,
    `sw t1, ${NPU_REG.COUNT}(t0)`,
    'li t1, 1',
    `sw t1, ${NPU_REG.CMD}(t0)`,
  );
  const poll = b.ns('poll');
  b.emit(...pollAsm(poll, NPU_REG.STATUS));
  b.addData([...netData(net, labels), ...rawWords(dD, d.words)]);
  return win + d.finalAt;
}

/** One kernel launch per layer. Returns where the final activations are. */
function runOnGpu(b: Builder, gpu: buildTypes.GpuTarget, { net, labels }: NetJob): number {
  const copy = b.add(copyWords(b.ns('copy')));
  const layers = net.w.length;
  const win = gpu.base + GPU_MEM,
    L = GPU_NET_LAYOUT,
    code = gpuLayerCode(gpu.lanes),
    dK = b.ns('kernel');
  b.emit(`li a0, ${win}`, `la a1, ${dK}`, `li a2, ${roundUp16(code.length * 4)}`, `call ${copy}`);
  copyNet(b, { copy, win, layers }, { labels, x: L.x[0], w: L.w, b: L.b });
  for (let l = 0; l < layers; l++) {
    const args = [L.w + l * NET_M * NET_M * 4, L.x[l % 2]!, L.x[(l + 1) % 2]!, L.b + l * NET_M * 4];
    b.emit(`li t0, ${win}`);
    for (const [k, v] of args.entries()) {
      b.emit(`li t1, ${v}`, `sw t1, ${L.args + 4 * k}(t0)`);
    }
    b.emit(...launchAsm(gpu.base));
    const poll = b.ns('poll');
    b.emit(...pollAsm(poll, GPU_REG.STATUS));
  }
  b.addData([...rawWords(dK, code), ...netData(net, labels)]);
  return win + L.x[layers % 2]!;
}

/** A loop per layer on the CPU, the activations alternating between two buffers. Returns where the final ones are. */
function runOnCpu(b: Builder, { net, labels }: NetJob): number {
  const layers = net.w.length;
  const layer = b.add(cpuLayer(b.ns('layer')), 3 * 256);
  const buf = [BUF_BASE, BUF_BASE + 256];
  for (let l = 0; l < layers; l++) {
    b.emit(`la a0, ${labels.w}`, `addi a0, a0, ${l * NET_M * NET_M * 4}`);
    b.emit(l === 0 ? `la a1, ${labels.x}` : `li a1, ${buf[(l - 1) % 2]}`);
    b.emit(`li a2, ${buf[l % 2]}`, `la a3, ${labels.b}`, `addi a3, a3, ${l * NET_M * 4}`, `call ${layer}`);
  }
  b.addData(netData(net, labels));
  return buf[(layers - 1) % 2]!;
}

const fitsNpu = (npu: buildTypes.NpuTarget, net: Network): boolean =>
  NET_M % npu.grid === 0 && npu.memBytes >= npuBytes(net);

const fitsGpu = (gpu: buildTypes.GpuTarget, layers: number): boolean =>
  (NET_M * NET_M) % gpu.lanes === 0 && gpu.lanes <= 32 && gpu.memBytes >= GPU_NET_LAYOUT.b + layers * NET_M * 4;

/** Run the network on the best device that can hold it. Returns where the final activations are. */
function runNet(b: Builder, p: buildTypes.ResolvedParams, job: NetJob): number {
  const { npu, gpu } = p;
  if (npu !== undefined && fitsNpu(npu, job.net)) {
    return runOnNpu(b, npu, job);
  }
  if (gpu !== undefined && fitsGpu(gpu, job.net.w.length)) {
    return runOnGpu(b, gpu, job);
  }
  return runOnCpu(b, job);
}

/** The inference job for a given depth (the jobs `npu.perceptron`, `npu.infer` and `npu.deep` differ only in how many layers they run). */
export function npuJob(
  rng: Prng,
  p: buildTypes.ResolvedParams,
  { layers, header }: { layers: number; header: string },
): buildTypes.Built {
  const b = new Builder();
  const net = makeNetwork(rng, layers);
  const label = `${header.replace(/^npu\./u, '').replace(/ request$/u, '')} `;
  const labels = { x: b.ns('x'), w: b.ns('w'), b: b.ns('b') };
  const o = openLine(b, p, { label, digits: 2 });
  const sumAt = runNet(b, p, { net, labels });
  const sum = b.add(K.arraySum(b.ns('array_sum'), 4), 4 * NET_M * NET_M);
  b.emit(`li a0, ${sumAt}`, `li a1, ${NET_M * NET_M}`, `call ${sum}`);
  return closeLine(o, header, networkChecksum(net));
}

/**
 * Inference job (docs/ACCEL.md "Job classes"): a few dense layers, X <- relu(W X + b), over an 8 x 8 batch with seeded weights, printing the
 * sum of the final activations. The fallback chain is the NPU (descriptors in card memory), then a GPU (one kernel launch per layer),
 * then the CPU (a loop per layer): the same line and the same pay on every path, and the speed gap down the chain is what a card sells.
 */
export const npuInfer: buildTypes.TemplateFn = (rng, p) =>
  npuJob(rng, p, { layers: Math.min(6, 1 + p.scale), header: 'npu.infer request' });
