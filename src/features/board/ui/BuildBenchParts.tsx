import type { JSX } from 'preact';
import { Icon } from '@/core/ui/kit/Icons';
import { BENCH_GROUPS, BENCH_TASKS, benchTask } from '@/features/sandbox/sim/benchtasks';
import type * as bench from '@/features/sandbox/sim/benchtasks';
import { deltaText, groupScore } from './benchhud';
import type * as benchhud from './benchhud';
import type * as buildmode3d from '../render/three/buildmode3d';

type Stage = buildmode3d.BuildStage;
type Pick = (ids: readonly string[]) => void;

export function BenchHead({
  sum,
  onClose,
}: {
  sum: ReturnType<typeof benchhud.overallOfRuns>;
  onClose: () => void;
}): JSX.Element {
  return (
    <header class="bench-head">
      <div class="mode-head">
        <span class="mode-eyebrow">The almanac&apos;s jobs, run on a copy of this machine</span>
        <b>Benchmark</b>
      </div>
      {/* oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- the div and its styles stay */}
      <div class="bench-total" role="status" aria-label="Overall score">
        {sum.n > 0 && <b>{sum.overall}</b>}
        <span>{sum.n ? `overall · ${sum.n} task${sum.n === 1 ? '' : 's'}` : 'no scores yet'}</span>
        {sum.delta !== null && sum.delta !== 0 && (
          <em
            class={`bench-delta ${sum.delta > 0 ? 'up' : 'down'}`}
            title="Against the last machine that was scored, on the tasks both ran"
          >
            {deltaText(sum.delta)} on the last machine
          </em>
        )}
      </div>
      <button type="button" class="bench-close" aria-label="Close the benchmark" title="Close (Esc)" onClick={onClose}>
        <Icon name="close" size={12} />
      </button>
    </header>
  );
}

export interface BarProps {
  locked: boolean;
  /** The ids of the quick set, of every task the machine can run, and of the picked ones among those. */
  quick: readonly string[];
  runnable: readonly string[];
  chosen: number;
  picked: ReadonlySet<string>;
  /** The open group's name, and the ids of its tasks the machine can run. */
  group: string;
  here: readonly string[];
  pick: Pick;
}

/** The presets, the count, and the button that picks or clears the open group. */
export function BenchBar({ locked, quick, runnable, chosen, picked, group, here, pick }: BarProps): JSX.Element {
  const missing = BENCH_TASKS.length - runnable.length;
  const allHere = here.length > 0 && here.every((id) => picked.has(id));
  const toggleHere = (): void => {
    pick(allHere ? [...picked].filter((id) => !here.includes(id)) : [...picked, ...here]);
  };
  return (
    <div class="bench-bar">
      {/* oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- a fieldset brings its own box styles */}
      <div class="bld-presets" role="group" aria-label="Pick tasks">
        <button
          type="button"
          disabled={locked}
          title="One task of each kind: compute, memory, drive, network, graphics, AI"
          onClick={() => {
            pick(quick);
          }}
        >
          Quick <em>{quick.length}</em>
        </button>
        <button
          type="button"
          disabled={locked}
          title="Every task this machine can run"
          onClick={() => {
            pick(runnable);
          }}
        >
          All <em>{runnable.length}</em>
        </button>
        <button
          type="button"
          disabled={locked}
          onClick={() => {
            pick([]);
          }}
        >
          None
        </button>
      </div>
      <span class="mode-hint">
        {chosen} picked{missing > 0 ? ` · ${missing} need what this machine lacks` : ''}
      </span>
      <button type="button" class="bench-grp" disabled={locked || here.length === 0} onClick={toggleHere}>
        {allHere ? 'Clear' : 'Pick'} {group}
      </button>
    </div>
  );
}

/** What a group's tab shows beside its name: its score, or else how many of its tasks are picked. */
function TabCount({ score, n }: { score: number; n: number }) {
  if (score > 0) {
    return <b title="The mean score of this group's tasks">{score}</b>;
  }
  return n > 0 ? <em title={`${n} picked`}>{n}</em> : null;
}

interface TabsProps {
  now: Parameters<typeof groupScore>[1];
  /** A task is picked and the machine can run it. */
  counted: (t: bench.BenchTask) => boolean;
  open: string;
  setTab: (id: string) => void;
}

export function BenchTabs({ now, counted, open, setTab }: TabsProps): JSX.Element {
  return (
    <div class="bench-tabs" role="tablist" aria-label="Groups of tasks">
      {BENCH_GROUPS.map((g) => (
        <button
          type="button"
          key={g.id}
          role="tab"
          aria-selected={g.id === open}
          class={g.id === open ? 'on' : ''}
          style={{ '--g': g.color }}
          onClick={() => {
            setTab(g.id);
          }}
        >
          <i aria-hidden="true" />
          <span>{g.name}</span>
          <TabCount score={groupScore(g, now)} n={g.tasks.filter((t) => counted(t)).length} />
        </button>
      ))}
    </div>
  );
}

type Run = NonNullable<Stage['benching']['value']>;

/** The foot while a run goes on: how far it is, and Stop. */
function Progress({ stage, run }: { stage: Stage; run: Run }) {
  // (no id yet: the run is getting ready)
  const id = run.id ?? '';
  return (
    <>
      {/* oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- the div and its styles stay */}
      <div class="bench-progress" role="status" aria-live="polite">
        <span>
          {id === '' ? (
            'Getting ready…'
          ) : (
            <>
              Running <b>{benchTask(id)?.name}</b> · {run.n} of {run.total}
            </>
          )}
        </span>
        <span class="bld-bar">
          <i style={{ width: `${run.total ? ((run.n - 1) / run.total) * 100 : 0}%` }} />
        </span>
      </div>
      <button
        type="button"
        class="bench-stop"
        onClick={() => {
          stage.stopBenchmark();
        }}
      >
        <Icon name="stop" size={12} />
        Stop
      </button>
    </>
  );
}

interface FootProps {
  stage: Stage;
  run: Run | null;
  locked: boolean;
  runnable: number;
  chosen: readonly bench.BenchTask[];
}

export function BenchRunFoot({ stage, run, locked, runnable, chosen }: FootProps): JSX.Element {
  if (run) {
    return (
      <footer class="bench-foot">
        <Progress stage={stage} run={run} />
      </footer>
    );
  }
  return (
    <footer class="bench-foot">
      <span class="mode-hint bench-note">1000 is par: the machine built for each job. Higher is faster.</span>
      <button
        type="button"
        class="bench-all"
        disabled={locked || runnable === 0}
        title="Run every task this machine can"
        onClick={() => {
          void stage.runBenchmark();
        }}
      >
        Run all<em>{runnable}</em>
      </button>
      <button
        type="button"
        class="bench-go primary"
        disabled={locked || chosen.length === 0}
        title="Run the picked tasks"
        onClick={() => {
          void stage.runBenchmark(chosen.map((t) => t.id));
        }}
      >
        <Icon name="play" size={12} />
        Run picked<em>{chosen.length}</em>
      </button>
    </footer>
  );
}
