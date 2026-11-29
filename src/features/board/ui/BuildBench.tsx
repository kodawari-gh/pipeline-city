import type { JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { BENCH_GROUPS, BENCH_TASKS, QUICK_TASKS, benchTask } from '@/features/sandbox/sim/benchtasks';
import type * as bench from '@/features/sandbox/sim/benchtasks';
import { overallOfRuns } from './benchhud';
import { BenchBar, BenchHead, BenchRunFoot, BenchTabs } from './BuildBenchParts';
import { BenchList } from './BuildBenchRow';
import type * as buildmode3d from '../render/three/buildmode3d';
import { requireDefined } from '../sim/requireDefined';

type Stage = buildmode3d.BuildStage;

const firstGroup = (): bench.BenchGroup => requireDefined(BENCH_GROUPS[0], 'benchmark group');

/** The open tab and the picked tasks; a run takes the list to the group it is in. */
function useBenchPicks(stage: Stage) {
  const [tab, setTab] = useState(() => firstGroup().id);
  const [picked, setPicked] = useState<ReadonlySet<string>>(() => new Set(QUICK_TASKS));
  useEffect(() => {
    void stage.loadBench();
  }, [stage]);
  const running = stage.benching.value?.id ?? null;
  useEffect(() => {
    const g = running === null ? undefined : benchTask(running)?.group;
    if (g !== undefined) {
      setTab(g);
    }
  }, [running]);
  const pick = (ids: readonly string[]): void => {
    setPicked(new Set(ids));
  };
  return { tab, setTab, picked, pick, running };
}

/** What the sheet works out from the machine's issues, the picks and the open tab. */
function benchLists(issues: Stage['benchIssues']['value'], picked: ReadonlySet<string>, tab: string) {
  // (until the benchmark's code has loaded nothing is known: every task shows as it is, none can run)
  const can = (t: bench.BenchTask): boolean => issues !== null && issues.get(t.id) === null;
  const runnable = BENCH_TASKS.filter((t) => can(t)),
    chosen = runnable.filter((t) => picked.has(t.id));
  const group = BENCH_GROUPS.find((g) => g.id === tab) ?? firstGroup();
  const quick = QUICK_TASKS.filter((id) => {
    const t = benchTask(id);
    return t !== undefined && can(t);
  });
  return { can, runnable, chosen, group, quick };
}

/**
 * The benchmark screen: a sheet over the stage with a tab for each group of the job almanac and a row for each task. Pick any of them (the presets pick a
 * quick set, all, or none) and run the picked ones, all, or one row on its own. Each task runs on a copy of the machine as it stands and lands as a time and
 * a score (1000 is par: the machine built for the job); a task the machine cannot run says what it lacks. A change to the machine empties the scores, and the
 * next run shows each change from the last machine that was scored.
 */
export function BuildBench({ stage, onClose }: { stage: Stage; onClose: () => void }): JSX.Element {
  const now = stage.bench.value,
    was = stage.benchWas.value,
    run = stage.benching.value,
    issues = stage.benchIssues.value;
  const locked = Boolean(run) || stage.status.value.busy;
  const { tab, setTab, picked, pick, running } = useBenchPicks(stage);
  const { can, runnable, chosen, group, quick } = benchLists(issues, picked, tab);
  const runOne = (id: string): void => {
    void stage.runBenchmark([id]);
  };

  return (
    <>
      {/* (a click beside the sheet closes it; a run goes on and the summary's button shows it) */}
      <div class="bench-scrim" aria-hidden="true" onClick={onClose} />
      <section class="bench mode-panel" aria-label="Benchmark">
        <BenchHead sum={overallOfRuns(now, was)} onClose={onClose} />
        <BenchBar
          locked={locked}
          quick={quick}
          runnable={runnable.map((t) => t.id)}
          chosen={chosen.length}
          picked={picked}
          group={group.name}
          here={group.tasks.filter((t) => can(t)).map((t) => t.id)}
          pick={pick}
        />
        <BenchTabs now={now} counted={(t) => can(t) && picked.has(t.id)} open={group.id} setTab={setTab} />
        <BenchList list={{ group, issues, now, was, running, can, picked, pick, locked, run: runOne }} />
        <BenchRunFoot stage={stage} run={run} locked={locked} runnable={runnable.length} chosen={chosen} />
      </section>
    </>
  );
}
