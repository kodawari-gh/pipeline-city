import type { ComponentChildren, JSX } from 'preact';
import { Icon } from '@/core/ui/kit/Icons';
import type * as bench from '@/features/sandbox/sim/benchtasks';
import { barPct, deltaPct, deltaText, secondsText, whyShort } from './benchhud';

interface RowProps {
  task: bench.BenchTask;
  /** What the machine lacks to run it (null: nothing). */
  why: string | null;
  /** The benchmark's code has loaded: `why` is known. */
  ready: boolean;
  result: bench.TaskResult | undefined;
  was: bench.TaskResult | undefined;
  /** It runs now. */
  live: boolean;
  checked: boolean;
  locked: boolean;
  onCheck: (on: boolean) => void;
  onRun: () => void;
}

/** The tooltip of a scored task's time: what the time includes. */
function timeTitle({ crashed, slowed }: bench.TaskResult): string {
  if (crashed !== undefined && crashed !== null && crashed !== '') {
    return `The machine crashed (${crashed}) and restarted: the time includes it`;
  }
  return slowed !== undefined && slowed !== null && slowed !== ''
    ? `${slowed}. The time includes it.`
    : 'Simulated time the job took';
}

/** A scored task: time, bar, score and change. */
function Scored({ result, was }: { result: bench.TaskResult; was: bench.TaskResult | undefined }) {
  const d = deltaPct(result.score, was?.score);
  return (
    <span class="bench-out">
      <span class="bench-time" title={timeTitle(result)}>
        {(Boolean(result.crashed) || Boolean(result.slowed)) && <Icon name="warn" size={11} />}
        {secondsText(result.seconds ?? 0)}
      </span>
      {/* oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- a drawn bar, not an image file: the span and its styles stay */}
      <span class="bench-meter" role="img" aria-label={`Score ${result.score} of a par of 1000`}>
        <i style={{ width: `${barPct(result.score)}%` }} />
      </span>
      <b class="bench-score">{result.score}</b>
      <em class={`bench-delta ${d !== null && d > 0 ? 'up' : 'down'}`}>{deltaText(d)}</em>
    </span>
  );
}

function Why({ title, children }: { title: string | undefined; children: ComponentChildren }) {
  return (
    <span class="bench-why" title={title}>
      <Icon name="warn" size={11} />
      {children}
    </span>
  );
}

/** The middle of a row: what the machine lacks, the run, the score, or what the task will do. */
function Outcome({ row: { task, why, result, was, live } }: { row: RowProps }) {
  if (why !== null) {
    return <Why title={why}>{whyShort(why)}</Why>;
  }
  if (live) {
    return (
      // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- the span and its styles stay
      <span class="bench-wait" role="status">
        <i aria-hidden="true" />
        Running…
      </span>
    );
  }
  const scored = Boolean(result?.score);
  if (result && scored) {
    return <Scored result={result} was={was} />;
  }
  if (result) {
    return <Why title={result.note}>{whyShort(result.note ?? 'No score')}</Why>;
  }
  const sized = Boolean(task.template);
  return (
    <span class="bench-idle" title={sized ? 'The size the job is run at' : 'Reads from the drive'}>
      {sized ? `size ${task.scale}` : 'reads'}
    </span>
  );
}

/** The class of a row: off, live, done. */
function rowClass({ why, live, result }: RowProps): string {
  const scored = Boolean(result?.score);
  return `bench-row ${why === null ? '' : 'off'} ${live ? 'live' : ''} ${scored ? 'done' : ''}`;
}

export interface ListProps {
  group: bench.BenchGroup;
  /** What the machine lacks for each task (null: the benchmark's code has not loaded). */
  issues: ReadonlyMap<string, string | null> | null;
  now: Readonly<Record<string, bench.TaskResult>>;
  was: Readonly<Record<string, bench.TaskResult>>;
  running: string | null;
  can: (t: bench.BenchTask) => boolean;
  picked: ReadonlySet<string>;
  pick: (ids: readonly string[]) => void;
  locked: boolean;
  run: (id: string) => void;
}

/** The rows of the open group. */
export function BenchList({ list }: { list: ListProps }): JSX.Element {
  const { group, issues, now, was, running, can, picked, pick, locked, run } = list;
  return (
    <ul class="bench-list" style={{ '--g': group.color }} aria-label={`${group.name} tasks`}>
      {group.tasks.map((t) => (
        <Row
          key={t.id}
          task={t}
          why={issues ? (issues.get(t.id) ?? null) : null}
          ready={Boolean(issues)}
          result={now[t.id]}
          was={was[t.id]}
          live={running === t.id}
          checked={picked.has(t.id) && can(t)}
          locked={locked}
          onCheck={(on) => {
            pick(on ? [...picked, t.id] : [...picked].filter((id) => id !== t.id));
          }}
          onRun={() => {
            run(t.id);
          }}
        />
      ))}
    </ul>
  );
}

/** One task: its box, its name and what it leans on, then what it did (time, bar, score, change) or what it lacks, and a button to run it alone. */
function Row(props: RowProps): JSX.Element {
  const { task, why, ready, checked, locked, onCheck, onRun } = props;
  const disabled = why !== null || !ready || locked;
  return (
    <li class={rowClass(props)}>
      <label class="bench-pick" title={why ?? `Pick ${task.name}`}>
        <input
          type="checkbox"
          checked={checked}
          disabled={disabled}
          aria-label={`Pick ${task.name}`}
          onChange={(e) => {
            onCheck(e.currentTarget.checked);
          }}
        />
      </label>
      <span class="bench-name" title={task.blurb}>
        <b>{task.name}</b>
        <em>{task.stresses.slice(0, 2).join(' · ')}</em>
      </span>
      <Outcome row={props} />
      <button
        type="button"
        class="bench-one"
        disabled={disabled}
        aria-label={`Run ${task.name} alone`}
        title={why ?? `Run ${task.name} alone`}
        onClick={onRun}
      >
        <Icon name="play" size={11} />
      </button>
    </li>
  );
}
