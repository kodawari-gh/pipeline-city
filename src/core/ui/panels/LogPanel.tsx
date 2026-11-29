/* oxlint-disable import/max-dependencies -- the log panel puts the parts of the job log together, each in its own module */
// The job log: a modal like the almanac and the shop. It opens on the whole machine seen from far away, drawn rather than written: a ring of where
// the time goes, bars for what the cycles of the runs were spent on, and a card per kind of job with its sprite, its time bar and one coloured tag for
// what held it up (the sentence and the hint are in the tooltip). Each kind links to its almanac page (docs/JOBS.md "The log").
import type { VNode } from 'preact';
import { useEffect } from 'preact/hooks';
import { snapshot } from '@/app/store';
import { Icon } from '../kit/Icons';
import { fmtTicks } from '../logic';
import { JobSprite } from '../kit/Sprite';
import { ContractsSection } from '@/features/economy/ui/progress/ContractsSection';
import { splitLog } from '@/features/economy/ui/progress/contractui';
import { inFlight, joblog, KIND_ICON, nameOf } from './logData';
import { Now } from './logNow';
import { PhaseBar } from './logParts';
import { closeLog, logOpen, order, picked } from './logState';
import { Detail, Macro } from './logViews';

function LogHead({ count }: { count: number }) {
  return (
    <header class="alm-head">
      <span class="alm-title">
        <Icon name="clock" size={16} /> Job log
      </span>
      <span class="alm-sub">{count} finished</span>
      <button
        type="button"
        class="close"
        data-cue="ui_panel_close"
        aria-label="Close job log"
        title="Close (Esc)"
        onClick={closeLog}
      >
        <Icon name="close" size={12} />
      </button>
    </header>
  );
}

function OrderFilter() {
  return (
    // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- a fieldset brings its own box styles
    <div class="jl-filter" role="group" aria-label="Order">
      <button
        type="button"
        class={order.value === 'new' ? 'on' : ''}
        aria-pressed={order.value === 'new'}
        onClick={() => {
          order.value = 'new';
        }}
      >
        Newest
      </button>
      <button
        type="button"
        class={order.value === 'slow' ? 'on' : ''}
        aria-pressed={order.value === 'slow'}
        onClick={() => {
          order.value = 'slow';
        }}
      >
        Slowest
      </button>
    </div>
  );
}

/** One finished job in the list. */
function LogRow({ e, on, max }: { e: joblog.JobLogEntry; on: boolean; max: number }) {
  const p = joblog.phasesOf(e),
    v = joblog.verdictOf(e);
  const done = e.outcome === 'done';
  return (
    <button
      type="button"
      // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- a rich row: an option element takes text only
      role="option"
      aria-selected={on}
      class={`jl-row ${on ? 'on' : ''} ${done ? '' : 'off'}`}
      title={`${nameOf(e.type)} #${e.id}`}
      onClick={() => {
        picked.value = e.id;
      }}
    >
      <JobSprite id={e.type} silhouette={!done} />
      <span class="mid">
        <span class="nm">{nameOf(e.type)}</span>
        <PhaseBar p={p} max={max} />
      </span>
      <span class="tm">{done ? fmtTicks(p.total) : ''}</span>
      <span class={`dotk k-${v.kind}`} title={v.tag}>
        {v.kind !== 'none' && <Icon name={KIND_ICON[v.kind]} size={11} />}
      </span>
    </button>
  );
}

/** The finished jobs: the list on the left, the picked job or the overview on the right. */
function LogBody({ all }: { all: joblog.JobLogEntry[] }) {
  const rows = all.toSorted(
    order.value === 'slow'
      ? (a, b) => joblog.phasesOf(b).total - joblog.phasesOf(a).total
      : (a, b) => b.end - a.end || b.id - a.id,
  );
  const maxTotal = Math.max(1, ...all.map((e) => joblog.phasesOf(e).total));
  const sel = all.find((e) => e.id === picked.value) ?? null;
  return (
    <div class="alm-body">
      <div class="jl-left">
        <OrderFilter />
        {/* oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- rich rows: a select element takes text options only */}
        <div class="jl-list" role="listbox" aria-label="Jobs">
          {rows.map((e) => (
            <LogRow key={e.id} e={e} on={sel?.id === e.id} max={maxTotal} />
          ))}
        </div>
      </div>
      <div class="alm-main">{sel ? <Detail e={sel} /> : <Macro list={all} />}</div>
    </div>
  );
}

const onEscape = (ev: KeyboardEvent) => {
  if (ev.key === 'Escape') {
    closeLog();
  }
};

function listenEscape(): () => void {
  globalThis.addEventListener('keydown', onEscape);
  return () => {
    globalThis.removeEventListener('keydown', onEscape);
  };
}

export function LogPanel(): VNode | null {
  const open = logOpen.value;
  useEffect(() => (open ? listenEscape() : undefined), [open]);
  if (!open) {
    return null;
  }
  const snap = snapshot.value;
  const { jobs: all, contracts: finishedContracts } = splitLog(snap?.jobLog ?? []);
  const live = snap ? inFlight(snap) : [];
  return (
    // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- a click on the backdrop closes; Esc is the keyboard way
    <div
      class="modal-back almanac-back joblog-back"
      onClick={(ev) => {
        if (ev.target === ev.currentTarget) {
          closeLog();
        }
      }}
    >
      <div
        class={`card almanac joblog${all.length === 0 ? ' jl-none' : ''}`}
        data-cue="ui_panel_open"
        // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- a dialog element brings its own box and open state
        role="dialog"
        aria-modal="true"
        aria-label="Job log"
      >
        <LogHead count={all.length} />
        {snap?.contracts && <ContractsSection contracts={snap.contracts} finished={finishedContracts} />}
        {snap && live.length > 0 && <Now list={live} s={snap} />}
        {all.length === 0 ? <p class="mute jl-empty">No job has ended yet.</p> : <LogBody all={all} />}
      </div>
    </div>
  );
}
