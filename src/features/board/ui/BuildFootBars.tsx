// The bottom of Build my PC: the hint line, and the bars of the machine (tools) and of the camera (views). `Foot` (BuildBars) lays them out.
import type { JSX } from 'preact';
import { Icon } from '@/core/ui/kit/Icons';
import type * as buildmode3d from '../render/three/buildmode3d';

type Stage = buildmode3d.BuildStage;

const SPEEDS = [0.5, 1, 2, 4];
const VIEWS = ['front', 'angle', 'side', 'top', 'wall'] as const;

export interface HintProps {
  stage: Stage | null;
  busy: boolean;
  hint: string;
  /** Set while the hint says what a start just did: puts the old machine back. */
  undo?: (() => void) | undefined;
  /** Set while the hint is a refusal (it shows amber): lets it go. */
  warn?: (() => void) | undefined;
}

/** The one line that says what to do now (or the step that plays, with its Skip). */
export function FootHint({ stage, busy, hint, undo, warn }: HintProps): JSX.Element {
  return (
    <div
      class={`bld-hint ${busy ? 'busy' : ''} ${undo ? 'did' : ''} ${warn ? 'warn' : ''}`}
      role={warn ? 'alert' : undefined}
      aria-live="polite"
    >
      <i aria-hidden="true" />
      <span>{hint}</span>
      {busy && (
        <button type="button" title="Fast-forward the steps that play (Space)" onClick={() => stage?.skip()}>
          <Icon name="skip" size={11} />
          Skip
        </button>
      )}
      {undo && (
        <button type="button" title="Put the machine that was here back (Ctrl+Z)" onClick={undo}>
          <Icon name="undo" size={11} />
          Undo
        </button>
      )}
      {warn && (
        <button type="button" class="bld-x" aria-label="Dismiss" title="Dismiss" onClick={warn}>
          <Icon name="close" size={10} />
        </button>
      )}
    </div>
  );
}

function DoorButton({ stage, busy }: { stage: Stage | null; busy: boolean }) {
  const open = stage?.open.value ?? false,
    noCase = stage?.shown.value === 'nothing';
  return (
    <button
      type="button"
      class={`bld-door ${open ? 'on' : ''}`}
      aria-pressed={open}
      disabled={busy || !stage || noCase}
      title={
        noCase
          ? 'There is no case yet: pick one from the shelf'
          : 'Open or shut the side panel (O): the parts inside are only in reach with it open'
      }
      onClick={() => stage?.openInside(!open)}
    >
      <Icon name="panel" size={13} />
      Side panel<em>{open ? 'open' : 'shut'}</em>
    </button>
  );
}

function StepSpeeds({ stage }: { stage: Stage | null }) {
  const speed = stage?.speed.value;
  return (
    // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- a fieldset brings its own box styles
    <div class="seg" role="group" aria-label="Speed of the steps">
      {SPEEDS.map((x) => (
        <button
          type="button"
          key={x}
          class={speed === x ? 'on' : ''}
          aria-pressed={speed === x}
          onClick={() => {
            if (stage) {
              stage.speed.value = x;
            }
          }}
        >
          {x}x
        </button>
      ))}
    </div>
  );
}

/** The machine's bar: the side panel, undo and redo, the speed of the steps. */
export function ToolsBar({ stage, busy }: { stage: Stage | null; busy: boolean }): JSX.Element {
  return (
    <div class="mode-bar bld-tools" role="toolbar" aria-label="Machine">
      <DoorButton stage={stage} busy={busy} />
      <i class="mode-sep" aria-hidden="true" />
      <button
        type="button"
        class="bld-ico"
        disabled={busy || stage?.signals.history.value.canUndo !== true}
        title="Undo the last fit or removal (Ctrl+Z)"
        aria-label="Undo"
        onClick={() => {
          void stage?.undo();
        }}
      >
        <Icon name="undo" size={14} />
      </button>
      <button
        type="button"
        class="bld-ico"
        disabled={busy || stage?.signals.history.value.canRedo !== true}
        title="Redo (Ctrl+Y)"
        aria-label="Redo"
        onClick={() => {
          void stage?.redo();
        }}
      >
        <Icon name="redo" size={14} />
      </button>
      <i class="mode-sep" aria-hidden="true" />
      <StepSpeeds stage={stage} />
    </div>
  );
}

/** The camera's bar: the views, and the picked part. */
export function ViewsBar({ stage }: { stage: Stage | null }): JSX.Element {
  const picked = stage?.selected.value ?? null;
  return (
    <div class="mode-bar bld-views" role="toolbar" aria-label="Camera">
      {/* oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- a fieldset brings its own box styles */}
      <div class="seg" role="group" aria-label="View">
        {VIEWS.map((v) => (
          <button type="button" key={v} disabled={!stage} onClick={() => stage?.preset(v)}>
            {v.charAt(0).toUpperCase() + v.slice(1)}
          </button>
        ))}
      </div>
      <button
        type="button"
        disabled={!stage || picked === null || picked === ''}
        title="Fly to the picked part (F)"
        onClick={() => {
          if (picked !== null && picked !== '') {
            stage?.focusDevice(picked);
          }
        }}
      >
        <Icon name="focus" size={13} />
        Focus
      </button>
    </div>
  );
}
