// The job log's main pane: the whole machine seen from far away (`Macro`), or one job (`Detail`).
import { Icon } from '../kit/Icons';
import { fmtMoney, fmtTicks } from '../logic';
import { JobSprite } from '../kit/Sprite';
import { hasPage, joblog, nameOf, openAlmanacFor, phasesFrom } from './logData';
import { AlmanacLink, Inside, PhaseBar, PhaseSummary, Tag } from './logParts';
import { closeLog, picked } from './logState';

/** One kind of job: its sprite, its time bar and the tag of what held it up. */
function KindCard({ k, max }: { k: ReturnType<typeof joblog.byKind>[number]; max: number }): preact.JSX.Element {
  const t = phasesFrom(k);
  const go = (): void => {
    if (hasPage(k.type)) {
      closeLog();
      openAlmanacFor(k.type);
    }
  };
  return (
    <button type="button" class="jl-kind" title={`Open the almanac page for ${nameOf(k.type)}`} onClick={go}>
      <JobSprite id={k.type} silhouette={k.n === 0} />
      <span class="mid">
        <span class="nm">
          {nameOf(k.type)} <span class="cnt">x{k.n}</span>
          {k.lost > 0 && (
            <span class="bad" title="Taken back or declined">
              <Icon name="lock" size={10} /> {k.lost}
            </span>
          )}
          {k.late > 0 && (
            <span class="late" title="Delivered late">
              <Icon name="warn" size={10} /> {k.late}
            </span>
          )}
        </span>
        <PhaseBar p={t} max={max} />
      </span>
      <span class="v">{k.n > 0 ? fmtTicks(t.total) : ''}</span>
      {k.verdict.kind === 'none' ? <span /> : <Tag v={k.verdict} />}
      <span class="go" aria-hidden="true">
        ›
      </span>
    </button>
  );
}

export function Macro({ list }: { list: joblog.JobLogEntry[] }): preact.JSX.Element {
  const all = joblog.aggregate(list),
    kinds = joblog.byKind(list);
  const maxAvg = Math.max(1, ...kinds.map((k) => k.wait + k.queue + k.run + k.collect));
  if (all.n === 0) {
    return (
      <p class="mute jl-empty">
        <Icon name="clock" size={14} /> Nothing finished yet.
      </p>
    );
  }
  const avg = phasesFrom(all);
  const v = all.verdict;
  return (
    <div class="jl-macro">
      <section class="jl-card">
        <div class="jl-head">
          <h3>
            An average job takes <b>{fmtTicks(avg.total)}</b>
          </h3>
          <Tag v={v} />
        </div>
        <PhaseSummary p={avg} />
        {v.kind !== 'none' && (
          <p class="jl-why">
            {v.text}
            {v.hint ? ` ${v.hint}` : ''}
          </p>
        )}
        <Inside a={all} />
      </section>
      <h4>By kind of job</h4>
      <div class="jl-kinds">
        {kinds.map((k) => (
          <KindCard key={k.type} k={k} max={maxAvg} />
        ))}
      </div>
    </div>
  );
}

/** The tags under a job's name: its verdict, its pay, late, and loaded while on the machine. */
function Caps({ e, v }: { e: joblog.JobLogEntry; v: joblog.Verdict }): preact.JSX.Element {
  const how = e.outcome === 'done' ? fmtMoney(e.payout) : '';
  return (
    <div class="jl-cap">
      {v.kind !== 'none' && <Tag v={v} />}
      {how !== '' && (
        <span class="jl-pay">
          <Icon name="dollar" size={11} /> {how.slice(1)}
        </span>
      )}
      {e.late && e.outcome === 'done' && (
        <span class="jl-tag k-queue">
          <Icon name="warn" size={11} /> Late
        </span>
      )}
      {e.reloaded && (
        <span
          class="jl-tag k-none"
          title={
            e.win
              ? 'The game was loaded while this job was on the machine: the counters below are since the reload.'
              : 'The game was loaded while this job was on the machine, so there are no counters for it.'
          }
        >
          <Icon name="disk" size={11} /> {e.win ? 'Counters since reload' : 'Reloaded'}
        </span>
      )}
    </div>
  );
}

/** One job: what held it up, its time in parts, the cycle bars of its run, and the way to its almanac page. */
export function Detail({ e }: { e: joblog.JobLogEntry }): preact.JSX.Element {
  const p = joblog.phasesOf(e),
    v = joblog.verdictOf(e),
    w = e.win;
  return (
    <div class="jl-detail">
      <div class="jl-dhead">
        <JobSprite id={e.type} />
        <div>
          <h3>
            {nameOf(e.type)} <span class="mute">#{e.id}</span>
          </h3>
          <Caps e={e} v={v} />
        </div>
        <AlmanacLink type={e.type} label />
        <button
          type="button"
          class="link"
          onClick={() => {
            picked.value = null;
          }}
        >
          Overview
        </button>
      </div>
      <section class="jl-card">
        {e.outcome === 'done' && <PhaseSummary p={p} />}
        {v.kind !== 'none' && (
          <p class="jl-why">
            {v.text}
            {v.hint ? ` ${v.hint}` : ''}
          </p>
        )}
        {w && w.cycles > 0 && !e.gpu && (
          <Inside
            open
            a={{ n: 1, late: 0, wait: p.wait, queue: p.queue, run: p.run, collect: p.collect, win: w, verdict: v }}
          />
        )}
      </section>
    </div>
  );
}
