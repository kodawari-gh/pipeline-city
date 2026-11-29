import type { JSX } from 'preact';
import { airflowLens, powerLens } from '@/app/hover';
import { openSettings } from '@/core/ui/state';
import { Icon } from '@/core/ui/kit/Icons';
import { OFF, RUN_SPEEDS } from '@/features/board/sim/buildrun';
import { playCue } from '@/app/audio/engine';
import { overallOfRuns } from './benchhud';
import { FootHint, ToolsBar, ViewsBar } from './BuildFootBars';
import type * as buildmode3d from '../render/three/buildmode3d';

type Stage = buildmode3d.BuildStage;
type HintProps = Parameters<typeof FootHint>[0];
/** The phone's panes: the parts shelf, the machine tab, the run and tools bars. */
export type BuildPane = 'parts' | 'machine' | 'run';

interface RunProps {
  stage: Stage | null;
  busy: boolean;
  /** There is no board to switch on. */
  bare: boolean;
}

const PANES: readonly [BuildPane, string][] = [
  ['parts', 'Parts'],
  ['machine', 'Machine'],
  ['run', 'Run'],
];

/**
 * The lens tab: the overlays on the machine (the game's P and A), Graphics (its settings, SPEC 5.7), and the benchmark, which opens its screen. Its label shows the score once it is known.
 */
export function ViewOptions(props: { ready: boolean; stage: Stage | null; onBench: () => void }): JSX.Element {
  const { ready, stage, onBench } = props;
  // (plain calls, not components: the buttons are in this tree)
  return (
    <div class="mode-bar bld-lens" role="toolbar" aria-label="View options">
      {lensButton(powerLens, ready, { title: 'Power view (P)', icon: 'bolt', label: 'Power' })}
      {lensButton(airflowLens, ready, { title: 'Airflow view (A)', icon: 'wind', label: 'Airflow' })}
      <button
        type="button"
        class="bld-gfx"
        aria-haspopup="dialog"
        title="Picture, light and detail settings"
        onClick={() => {
          openSettings('studio');
        }}
      >
        <Icon name="sliders" size={12} />
        Graphics
      </button>
      <i class="mode-sep" aria-hidden="true" />
      <button
        type="button"
        class="bld-bench-btn"
        aria-haspopup="dialog"
        title="Run the almanac's jobs on this machine and score them: one, a set, or all. 1000 is par."
        onClick={onBench}
      >
        <Icon name="gauge" size={13} />
        {benchLabel(stage)}
      </button>
    </div>
  );
}

interface Lens {
  title: string;
  icon: 'bolt' | 'wind';
  label: string;
}

/** One overlay's toggle. */
function lensButton(lens: typeof powerLens, ready: boolean, { title, icon, label }: Lens) {
  return (
    <button
      type="button"
      class={lens.value ? 'on' : ''}
      aria-pressed={lens.value}
      disabled={!ready}
      title={title}
      onClick={() => {
        lens.value = !lens.value;
      }}
    >
      <Icon name={icon} size={12} />
      {label}
    </button>
  );
}

/** The benchmark button's label: the run's progress, the score once it is known, or its name. */
function benchLabel(stage: Stage | null) {
  const score = overallOfRuns(stage?.bench.value ?? {}, {}),
    running = stage?.benching.value;
  if (running) {
    return running.total ? `Running ${running.n}/${running.total}` : 'Running…';
  }
  return score.n ? (
    <>
      Score <b>{score.overall}</b>
    </>
  ) : (
    'Benchmark'
  );
}

/** "Resident OS 1.0" as the button says it: "Resident 1.0". */
const shortOs = (name: string): string => name.replace(' OS ', ' ');

/**
 * The machine's life: the power button, what it is doing (the chip), how fast it runs (the game's own speed, a tick a second at 1x) and the OS sheet. The
 * button works as the game's does: a hard switch, off to on needs a supply with its main cable. `bare`: there is no board to switch on.
 */
export function RunControls({ stage, busy, bare }: RunProps): JSX.Element {
  const run = stage?.state.value ?? OFF;
  // (plain calls, not components: the buttons are in this tree)
  return (
    <>
      {powerButton({ stage, busy, bare }, run.on)}
      {/* oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- an output element brings no box of its own: the chip keeps its element */}
      <span class={`bld-chip ${run.tone}`} role="status" aria-live="polite" title={run.why ?? run.text}>
        <i aria-hidden="true" />
        {run.text}
      </span>
      <MachineSpeeds stage={stage} on={run.on} />
    </>
  );
}

function powerTitle({ busy, bare }: RunProps, on: boolean): string {
  if (bare) {
    return 'There is no machine to switch on: fit a case, a board and its parts';
  }
  if (on) {
    return 'Switch the machine off. A job that runs is lost, as in the game.';
  }
  return busy
    ? 'A step is playing: this skips it (Space). Then switch the machine on.'
    : 'Switch the machine on (it needs a power supply with its main cable). It boots, then runs at the speed beside it.';
}

function powerButton(p: RunProps, on: boolean) {
  const { stage, busy, bare } = p;
  return (
    <button
      type="button"
      class={`bld-pow ${on ? 'on' : 'primary'}`}
      aria-pressed={on}
      disabled={!stage || bare || (busy && on)}
      data-cue="silent"
      title={powerTitle(p, on)}
      onClick={() => {
        if (busy && !on) {
          stage?.skip();
        } else {
          stage?.power();
        }
      }}
    >
      <Icon name="power" size={13} />
      {on ? 'Power off' : 'Power on'}
    </button>
  );
}

function setSimSpeed(stage: Stage, x: Stage['simSpeed']['value']): void {
  const cur = stage.simSpeed.peek();
  if (x !== cur) {
    playCue(x > cur ? 'speed_up' : 'speed_down');
  }
  stage.simSpeed.value = x;
}

function MachineSpeeds({ stage, on }: { stage: Stage | null; on: boolean }) {
  const speed = stage?.simSpeed.value;
  return (
    <div
      class="seg"
      // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- a fieldset brings its own box styles
      role="group"
      aria-label="Speed of the machine"
      title="How fast the machine runs: 1x is the game's own speed, a tick a second"
    >
      {RUN_SPEEDS.map((x) => (
        <button
          type="button"
          key={x}
          class={speed === x ? 'on' : ''}
          aria-pressed={speed === x}
          disabled={!on}
          data-cue="silent"
          onClick={() => {
            if (stage) {
              setSimSpeed(stage, x);
            }
          }}
        >
          {x}x
        </button>
      ))}
    </div>
  );
}

function RunBar({ stage, busy, bare, onOs }: { stage: Stage | null; busy: boolean; bare: boolean; onOs: () => void }) {
  const os = stage && !bare ? (stage.signals.snapshot.peek().os?.name ?? null) : null;
  return (
    <div class="mode-bar bld-run" role="toolbar" aria-label="Run the machine">
      <RunControls stage={stage} busy={busy} bare={bare} />
      <i class="mode-sep" aria-hidden="true" />
      <button
        type="button"
        class="bld-os"
        aria-haspopup="dialog"
        disabled={!stage || bare}
        title="The operating system: install another one, watch what it does with the cores"
        onClick={onOs}
      >
        <Icon name="cpu" size={13} />
        OS<em>{os !== null && os !== '' ? shortOs(os) : 'none'}</em>
      </button>
    </div>
  );
}

/**
 * The bottom: the one line that says what to do now (or the step that plays, with its Skip), then three bars: the machine's life (power, speed, the OS), the
 * machine (the side panel, undo and redo, the speed of the steps) and the camera (the views, and the picked part).
 */
export function Foot(
  props: Omit<HintProps, 'busy'> & {
    /** Opens the OS sheet. */
    onOs: () => void;
    /** Phone only: the pane that shows. */
    pane: BuildPane;
    onPane: (p: BuildPane) => void;
  },
): JSX.Element {
  const { stage, hint, undo, warn, onOs, pane, onPane } = props;
  const busy = Boolean(stage?.status.value?.busy);
  return (
    <div class="bld-foot">
      <FootHint stage={stage} busy={busy} hint={hint} undo={undo} warn={warn} />
      <div class="bld-dock">
        <div class="mode-bar bld-panes" role="tablist" aria-label="Pane">
          {PANES.map(([k, label]) => (
            <button
              type="button"
              key={k}
              role="tab"
              aria-selected={pane === k}
              class={pane === k ? 'on' : ''}
              onClick={() => {
                onPane(k);
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <RunBar stage={stage} busy={busy} bare={!stage || stage.shown.value !== 'machine'} onOs={onOs} />
        <ToolsBar stage={stage} busy={busy} />
        <ViewsBar stage={stage} />
      </div>
    </div>
  );
}
