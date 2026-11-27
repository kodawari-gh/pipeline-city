// The benchmark row at the foot of the machine tab (`BuildMachine`).
import type { JSX } from 'preact';
import { Icon } from '@/core/ui/kit/Icons';
import { QUICK_TASKS } from '@/features/sandbox/sim/benchtasks';
import { deltaText, overallOfRuns } from './benchhud';
import { plural } from './buildhud';
import type * as buildmode3d from '../render/three/buildmode3d';

type Stage = buildmode3d.BuildStage;

/** What the row says: what is running, the overall score once it is known, or its name. */
function benchState(stage: Stage) {
  const sum = overallOfRuns(stage.bench.value, stage.benchWas.value),
    run = stage.benching.value;
  if (run) {
    return run.total ? `Running ${run.n} of ${run.total}` : 'Running…';
  }
  if (sum.n === 0) {
    return 'Benchmark';
  }
  const delta = deltaText(sum.delta);
  return (
    <span class="bld-overall" title={`The mean of ${plural(sum.n, 'score')}: 1000 is par`}>
      <b>{sum.overall}</b>
      {delta && <em class={(sum.delta ?? 0) > 0 ? 'up' : 'down'}>{delta}</em>}
    </span>
  );
}

/**
 * The benchmark at the panel's foot: one row, the overall score (and its change from the machine before) or what is running, then Quick run and Open.
 * The scores per group and per task are on the benchmark screen (`BuildBench`); the quick run starts the six tasks that cover each kind of work and opens it.
 */
export function BenchFoot({ stage, busy, onOpen }: { stage: Stage; busy: boolean; onOpen: () => void }): JSX.Element {
  const run = stage.benching.value;
  return (
    <section class="bld-bench" aria-label="Benchmark">
      <span class="bld-bh" title="Score this machine on the almanac's jobs. 1000 is par.">
        <Icon name="gauge" size={12} />
        {benchState(stage)}
      </span>
      <span class="bld-bacts">
        <button
          type="button"
          class="primary"
          disabled={busy || Boolean(run)}
          title="Run one task of each kind on a copy of this machine"
          onClick={() => {
            void stage.runBenchmark(QUICK_TASKS);
            onOpen();
          }}
        >
          <Icon name="play" size={11} />
          Quick run
        </button>
        <button type="button" title="Pick the tasks to run, and see every score" onClick={onOpen}>
          Open
        </button>
      </span>
    </section>
  );
}
