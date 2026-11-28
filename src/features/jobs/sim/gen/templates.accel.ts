// The accelerator templates (templates.ts): the render and inference jobs, and one job per card kernel and per depth of network (docs/JOBS.md).

import { GPU_TASK_KERNELS } from '@/features/gpu/sim/kernels';
import type { TemplateFn } from './build';
import { gpuJob } from './templates.gpu';
import { npuJob } from './templates.npu';

export { gpuRender } from './templates.gpu';
export { npuInfer } from './templates.npu';

export const KERNEL_TEMPLATES: Record<string, TemplateFn> = {
  ...Object.fromEntries(
    GPU_TASK_KERNELS.map((k): [string, TemplateFn] => [
      `gpu.${k}`,
      (rng, p) => gpuJob(rng, p, { name: k, header: `gpu.${k} request` }),
    ]),
  ),
  'npu.perceptron': (rng, p) => npuJob(rng, p, { layers: Math.min(2, p.scale), header: 'npu.perceptron request' }),
  'npu.deep': (rng, p) => npuJob(rng, p, { layers: Math.min(6, 1 + 2 * p.scale), header: 'npu.deep request' }),
};
