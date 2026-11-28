// The job log: a modal like the almanac and the shop. It opens on the whole machine seen from far away, drawn rather than written: a ring of where
// the time goes, bars for what the cycles of the runs were spent on, and a card per kind of job with its sprite, its time bar and one coloured tag for
// what held it up (the sentence and the hint are in the tooltip). Each kind links to its almanac page (docs/JOBS.md "The log").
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

export { logOpen, toggleLog } from './logState';

function LogHead({ count }: { count: number }) {
  return (
    <header class="alm-head">
      <span class="alm-title">
        <Icon name="clock" size={16} /> Job log
      </span>
      <span class="alm-sub">{count} finished</span>
      <button class="close" data-cue="ui_panel_close" aria-label="Close job log" title="Close (Esc)" onClick={closeLog}>
        <Icon name="close" size={12} />
      </button>
    </header>
  );
}

function OrderFilter() {
  return (
    <div class="jl-filter" role="group" aria-label="Order">
      <button
        class={order.value === 'new' ? 'on' : ''}
        aria-pressed={order.value === 'new'}
        onClick={() => {
          order.value = 'new';
        }}
      >
        Newest
      </button>
      <button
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
  const rows = [...all].sort(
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

export function LogPanel() {
  const open = logOpen.value;
  useEffect(() => {
    if (!open) {
      return;
    }
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        closeLog();
      }
    };
    globalThis.addEventListener('keydown', onKey);
    return () => globalThis.removeEventListener('keydown', onKey);
  }, [open]);
  if (!open) {
    return null;
  }
  const snap = snapshot.value;
  const { jobs: all, contracts: finishedContracts } = splitLog(snap?.jobLog ?? []);
  const live = snap ? inFlight(snap) : [];
  return (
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
