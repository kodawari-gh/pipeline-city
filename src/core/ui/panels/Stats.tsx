/* oxlint-disable import/max-dependencies -- the stats panel puts its blocks together, each in its own module */
import type { VNode } from 'preact';
import { must } from '@/core/sim/must';
import { snapshot } from '@/app/store';
import type { Snapshot } from '@/worker/game/game';
import { cacheHitRate, cpiIpc, fmtNum, powerLevel, stallsByCause, totalStalls } from '../logic';
import { postBreakdown } from '@/features/economy/ui/progress/levelui';
import { history } from '../state';
import { Meter } from '../kit/Meter';
import { Fold } from './StatsFold';
import { VrmFold } from './StatsVrm';
import { Devices } from './StatsDevices';

function Sparkline() {
  const h = history.value;
  if (h.length < 2) {
    return <div class="mute sub">collecting...</div>;
  }
  const w = 220;
  const ht = 36;
  const max = Math.max(1, ...h.map((x) => Math.max(x.retired, x.stalls)));
  const pts = (key: 'retired' | 'stalls') =>
    h
      .map((x, i) => `${((i / (h.length - 1)) * w).toFixed(1)},${(ht - 2 - (x[key] / max) * (ht - 4)).toFixed(1)}`)
      .join(' ');
  return (
    <svg
      class="spark"
      viewBox={`0 0 ${w} ${ht}`}
      role="img"
      aria-label="Instructions retired and stall cycles per tick, last minute"
    >
      <polyline class="s-ok" points={pts('retired')} fill="none" />
      <polyline class="s-warn" points={pts('stalls')} fill="none" stroke-dasharray="3 2" />
    </svg>
  );
}

function Speed({ c }: { c: Snapshot['counters'] }) {
  const perf = cpiIpc(c);
  return (
    <section>
      <h3 title="Cycles per instruction and its inverse. Lower CPI is better; 1.0 is the ideal for a simple pipeline.">
        Speed
      </h3>
      <div class="kv">
        <span>CPI</span>
        <b>{perf ? fmtNum(perf.cpi, 2) : '-'}</b>
      </div>
      <div class="kv">
        <span>IPC</span>
        <b>{perf ? fmtNum(perf.ipc, 2) : '-'}</b>
      </div>
      <div class="kv">
        <span>retired</span>
        <b>{c['retired'] ?? 0}</b>
      </div>
      <div class="kv">
        <span>cycles</span>
        <b>{c['cycles'] ?? 0}</b>
      </div>
      <div class="kv" title="Mispredicted branches that threw away work">
        <span>flushes</span>
        <b>{c['flushes'] ?? 0}</b>
      </div>
    </section>
  );
}

function Stalls({ c }: { c: Snapshot['counters'] }) {
  const stalls = stallsByCause(c);
  const stallMax = Math.max(1, ...stalls.map((x) => x.value));
  return (
    <section>
      <h3>
        Stalls <span class="mute">({totalStalls(c)})</span>
      </h3>
      {stalls.map((x) => (
        <div class="bar-row" key={x.key} title={x.hint}>
          <span>{x.label}</span>
          <Meter value={x.value} max={stallMax} level="warn" label={x.label} text={String(x.value)} />
          <b>{x.value}</b>
        </div>
      ))}
    </section>
  );
}

function Cache({ c }: { c: Snapshot['counters'] }) {
  const hit = cacheHitRate(c);
  return (
    <Fold title="Cache" note={hit === null ? undefined : `${(hit * 100).toFixed(0)}% hit`}>
      <div class="kv">
        <span>hits</span>
        <b>{c['cacheHits'] ?? 0}</b>
      </div>
      <div class="kv">
        <span>misses</span>
        <b>{c['cacheMisses'] ?? 0}</b>
      </div>
      <div class="kv">
        <span>hit rate</span>
        <b>{hit === null ? '-' : `${(hit * 100).toFixed(0)}%`}</b>
      </div>
    </Fold>
  );
}

function Power({ power }: { power: Snapshot['power'] }) {
  return (
    <section>
      <h3>Power</h3>
      <div class="bar-row" title="Total draw against what the power supply can deliver.">
        <span>load</span>
        <Meter
          value={power.totalW}
          max={Math.max(power.budgetW, power.totalW, 1)}
          mark={power.budgetW}
          level={powerLevel(power.totalW, power.budgetW)}
          label="Power load against budget"
          text={`${power.totalW.toFixed(0)} of ${power.budgetW} watts`}
        />
        <b>
          {power.totalW.toFixed(0)}/{power.budgetW} W
        </b>
      </div>
    </section>
  );
}

function Boot({ s }: { s: Snapshot }) {
  const post = postBreakdown(s);
  return (
    <Fold
      title="Boot (POST)"
      hint="POST: what the machine does at every cold boot before it looks for a program. A no-OS machine pays it for every job."
      note={`${post.total} s`}
    >
      {post.parts.map((p) => (
        <div class="kv" key={p.label} title={p.hint}>
          <span>{p.label}</span>
          <b>{p.ticks} s</b>
        </div>
      ))}
    </Fold>
  );
}

function Clients({ s }: { s: Snapshot }) {
  return (
    <Fold title="Clients" note={`${s.completed} served`} open={s.expired > 0}>
      <div class="kv" title="Jobs finished and paid">
        <span>served</span>
        <b>{s.completed}</b>
      </div>
      <div
        class="kv"
        title="Jobs the machine could not run, taken back by the client at their deadline. Each one costs reputation."
      >
        <span>expired</span>
        <b class={s.expired > 0 ? 'warn' : ''}>{s.expired}</b>
      </div>
      <div class="kv" title="Jobs you sent away yourself. Each costs a little reputation (free in the sandbox).">
        <span>declined</span>
        <b>{s.declined}</b>
      </div>
    </Fold>
  );
}

export function Stats(): VNode {
  const s = must(snapshot.value, 'snapshot');
  return (
    <div class="stats">
      <h2>Stats</h2>
      <Speed c={s.counters} />
      <Stalls c={s.counters} />
      <Cache c={s.counters} />
      <Power power={s.power} />
      <VrmFold s={s} />
      <Boot s={s} />
      <Clients s={s} />
      <Devices devices={s.devices} />
      <section>
        <h3>Last minute</h3>
        <Sparkline />
        <div class="legend">
          <span class="key ok" /> retired <span class="key warn" /> stalls
        </div>
      </section>
    </div>
  );
}
