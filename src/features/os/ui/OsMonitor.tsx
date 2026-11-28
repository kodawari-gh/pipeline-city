import { useState } from 'preact/hooks';
import type { JSX } from 'preact';
import { Icon } from '@/core/ui/kit/Icons';
import { Meter } from '@/core/ui/kit/Meter';
import type { Snapshot } from '@/worker/game/game';
import type { CoreLive } from '../../cpu/sim/pipesnap';
import { must } from '../../cpu/sim/must';
import { HISTORY } from './ostabs';
import type * as ostabs from './ostabs';
import * as osui from './osui';

// The OS window's performance and processes pages (see `OsViews.tsx`).

/** A filled line graph of the last samples; `big` draws grid lines. */
function Graph({ h, level, big }: { h: number[]; level: string; big?: boolean }) {
  const pts = h.map(
    (v, i) => `${((i + (HISTORY - h.length)) / (HISTORY - 1)) * 100},${(1 - Math.min(1, Math.max(0, v))) * 100}`,
  );
  const line = pts.join(' ');
  return (
    <svg class={`os-graph ${level}`} viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      {big === true &&
        [25, 50, 75].map((y) => (
          <line key={y} x1="0" x2="100" y1={y} y2={y} class="grid" vector-effect="non-scaling-stroke" />
        ))}
      {pts.length > 1 && (
        <polygon points={`${must(pts[0], 'first point').split(',')[0]},100 ${line} 100,100`} class="area" />
      )}
      {pts.length > 1 && <polyline points={line} class="ln" vector-effect="non-scaling-stroke" />}
    </svg>
  );
}

function Tile({ r, h, on, onPick }: { r: osui.ResRow; h: number[]; on: boolean; onPick: () => void }) {
  return (
    <button type="button" class={`os-tile ${r.level}${on ? ' sel' : ''}`} onClick={onPick} aria-current={on}>
      <Graph h={h} level={r.level} />
      <span class="os-tile-txt">
        <b>
          <Icon name={r.icon} size={11} /> {r.label}
        </b>
        <span>{r.text}</span>
      </span>
    </button>
  );
}

const CORE_TEXT = { parked: 'parked by the OS', busy: 'running a job', idle: 'waiting for work' } as const;

function coreState(c: CoreLive): keyof typeof CORE_TEXT {
  if (c.parked) {
    return 'parked';
  }
  return c.job === 0 ? 'idle' : 'busy';
}

/** The line over the graphs: the bottleneck, or why there is none. */
function Banner({ powered, b }: { powered: boolean; b: ReturnType<typeof osui.bottleneck> }) {
  if (!powered) {
    return (
      <div class="os-banner off">
        <span class="os-pulse" />
        <b>The machine is off</b>
        <span>Switch it on to see live numbers. The graphs fill in as it works.</span>
      </div>
    );
  }
  return (
    <div class={`os-banner ${b ? b.level : 'ok'}`}>
      <span class="os-pulse" />
      <b>{b ? `Bottleneck: ${b.label}` : 'Nothing holds the machine back'}</b>
      {b && <span>{b.text}</span>}
    </div>
  );
}

/**
 * The processor's logical cores, the ones that share a hardware core side by side: lit while a job runs on one, dim while the OS has it parked, outlined while it waits for work. A
 * job on several lit cores at once is a threaded job; several jobs on several cores are a machine that runs programs side by side.
 */
function CoreStrip({ s }: { s: Snapshot }) {
  const live = s.cores?.live;
  if (!s.powered || !live || live.length < 2) {
    return null;
  }
  const hw = new Map<number, CoreLive[]>();
  for (const c of live) {
    hw.set(c.hw, [...(hw.get(c.hw) ?? []), c]);
  }
  const busy = live.filter((c) => !c.parked && c.job !== 0).length;
  return (
    <div class="os-cores">
      <span class="os-cores-head">
        Cores <b>{busy}</b> of {live.length} working
      </span>
      {/* oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- an img element cannot hold the core cells */}
      <div class="os-cores-row" role="img" aria-label={`${busy} of ${live.length} logical cores working`}>
        {[...hw.entries()].map(([k, cs]) => (
          <span key={k} class="os-core" title={cs.length > 1 ? `Core ${k}: ${cs.length} logical cores` : `Core ${k}`}>
            {cs.map((c) => (
              <i key={c.core} class={coreState(c)} title={`Logical core ${c.core}: ${CORE_TEXT[coreState(c)]}`} />
            ))}
          </span>
        ))}
      </div>
    </div>
  );
}

function Detail({ r, h, s }: { r: osui.ResRow; h: number[]; s: Snapshot }) {
  return (
    <div class={`os-detail ${r.level}`}>
      <div class="os-detail-head">
        <span class="os-detail-name">
          <Icon name={r.icon} size={18} /> {r.label}
        </span>
        <b class="os-big">{r.load === null ? r.text : `${Math.round(r.load * 100)}%`}</b>
      </div>
      <div class="os-chart">
        <Graph h={h} level={r.level} big />
      </div>
      <div class="os-axis">
        <span>60 s ago</span>
        <span>now</span>
      </div>
      {r.load !== null && <Meter value={r.load} level={r.level} label={r.label} text={r.text} />}
      <div class="os-stats">
        <b>{r.text}</b>
        <span>{r.detail}</span>
      </div>
      {r.id === 'cpu' && <CoreStrip s={s} />}
      {r.advice !== undefined && <div class={`os-advice ${r.level}`}>{r.advice}</div>}
    </div>
  );
}

/** The performance tab: graph tiles on the left, the chosen part in full on the right. */
export function Monitor({ s, history }: { s: Snapshot; history: ostabs.OsHistory }): JSX.Element {
  const [pick, setPick] = useState<string>('cpu');
  const rows = osui.resourceRows(s);
  const b = osui.bottleneck(rows);
  const cur = rows.find((r) => r.id === pick) ?? rows[0];
  const of = (r: osui.ResRow): number[] => history.get(r.id) ?? [];
  return (
    <div class="os-perf">
      <div class="os-tiles">
        {rows.map((r) => (
          <Tile
            key={r.id}
            r={r}
            h={of(r)}
            on={r === cur}
            onPick={() => {
              setPick(r.id);
            }}
          />
        ))}
      </div>
      <div class="os-main">
        <Banner powered={s.powered} b={b} />
        {cur && <Detail r={cur} h={of(cur)} s={s} />}
      </div>
    </div>
  );
}

const STATE_LABEL = { running: 'Running', queued: 'Waiting', result: 'Done' } as const;

/** The job queue as a process table. */
export function Procs({ s }: { s: Snapshot }): JSX.Element | null {
  const { os } = s;
  if (!os) {
    return null;
  }
  const { used, slots } = os.spool;
  return (
    <div class="os-procs">
      <CoreStrip s={s} />
      <div class="os-table">
        <div
          class="os-slots"
          title={`${used} of ${slots} queue slots hold a job. ${os.programSlots} program slots run them.`}
        >
          <span>Queue slots</span>
          {/* oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- an img element cannot hold the bar's fill */}
          <span class="os-slotbar" role="img" aria-label={`${used} of ${slots} queue slots in use`}>
            <i style={{ width: `${slots > 0 ? (used / slots) * 100 : 0}%` }} />
          </span>
          <b>
            {used}/{slots}
          </b>
        </div>
        <div class="os-tr os-th">
          <span>Job</span>
          <span>State</span>
          <span>Slot</span>
          <span>Ahead</span>
        </div>
        {os.queue.length === 0 && (
          <div class="os-empty">
            <Icon name="slot" size={16} /> Nothing queued. A job waits here until a program slot is free.
          </div>
        )}
        {os.queue.map((q) => (
          <div key={`${q.slot}:${q.keyId}`} class={`os-tr ${q.state}`}>
            <span class="os-job">{q.label}</span>
            <span>
              <i class={`os-dot ${q.state}`} /> {STATE_LABEL[q.state]}
            </span>
            <span class="mono">{q.slot}</span>
            <span class="mono">{q.ahead >= 0 ? q.ahead : '-'}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
