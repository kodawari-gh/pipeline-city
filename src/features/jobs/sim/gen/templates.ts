// Scenario templates: kernels + seeded parameters -> one assembly program.
//
// A template is `(rng, params) => Built`. Milestone 1 has the "CLI request" family (log / calc / checksum / scan,
// plus "cli" which picks a family from the seed). To add a scenario (web request, GPU render, secure execution, ...):
// write a TemplateFn, add it to TEMPLATES below, and document it in docs/GEN.md. Nothing else needs to change.
//
// The CLI jobs are in `templates.cli.ts`, the index and signing jobs in `templates.data.ts`, the card jobs in
// `templates.gpu.ts` and `templates.npu.ts`, the other classes in the `tasks.*.ts` files.

import { GPU_TASK_KERNELS } from '@/features/gpu/sim/kernels';
import { EVERYDAY_TEMPLATES } from './tasks.everyday';
import { HPC_TEMPLATES } from './tasks.hpc';
import { MEMORY_TEMPLATES } from './tasks.memory';
import { TRUST_TEMPLATES } from './tasks.trust';
import { WEB_TEMPLATES } from './tasks.web';
import { CLI_TEMPLATES } from './templates.cli';
import { dbIndex, secureSign } from './templates.data';
import { gpuJob, gpuRender } from './templates.gpu';
import { npuInfer, npuJob } from './templates.npu';
import { MAX_CODE_BYTES } from './build';
import type * as buildTypes from './build';

export { MAX_CODE_BYTES };
export type { GpuTarget, NpuTarget } from './build';
export { indexBytes } from './templates.data';
export { gpuPicture } from './templates.gpu';

export const TEMPLATES: Record<string, buildTypes.TemplateFn> = {
  ...CLI_TEMPLATES,
  'db.index': dbIndex,
  'gpu.render': gpuRender,
  'secure.sign': secureSign,
  'npu.infer': npuInfer,
  ...EVERYDAY_TEMPLATES,
  ...MEMORY_TEMPLATES,
  ...WEB_TEMPLATES,
  ...HPC_TEMPLATES,
  ...TRUST_TEMPLATES,
  // The accelerator jobs, one per kernel and one per depth of network (docs/JOBS.md).
  ...Object.fromEntries(
    GPU_TASK_KERNELS.map((k): [string, buildTypes.TemplateFn] => [
      `gpu.${k}`,
      (rng, p) => gpuJob(rng, p, { name: k, header: `gpu.${k} request` }),
    ]),
  ),
  'npu.perceptron': (rng, p) => npuJob(rng, p, { layers: Math.min(2, p.scale), header: 'npu.perceptron request' }),
  'npu.deep': (rng, p) => npuJob(rng, p, { layers: Math.min(6, 1 + 2 * p.scale), header: 'npu.deep request' }),
  // Later: GPU render, secure execution, ... (see docs/GEN.md "Adding a template").
};
