// The job log's live strip: the jobs on the machine right now, drawn with the log's own phases.
import type { KeySnap, Snapshot } from '@/worker/game/game';
import { Icon } from '../kit/Icons';
import { fmtTicks } from '../logic';
import { JobSprite } from '../kit/Sprite';
import { joblog, nameOf, PHASES, phaseText, STAGE } from './logData';
import { AlmanacLink, Bar, Tag } from './logParts';

const NOW_ROWS = 6;

/** The text after a job's stage word: its transfer progress, or the jobs ahead of it. */
function moreText(percent: number | undefined, ahead: number | undefined): string {
  if (percent !== undefined) {
    return ` ${Math.round(percent)}%`;
  }
  return ahead !== undefined && ahead > 0 ? ` · ${ahead} ahead` : '';
}

/** Where a job is: the stage's icon and word, with its progress; or that it cannot run. */
function NowState({ k, s }: { k: KeySnap; s: Snapshot }): preact.JSX.Element {
  const [icon, word, fam] = STAGE[k.stage];
  const ahead = k.stage === 'queued' ? s.os?.queue.find((j) => j.keyId === k.id)?.ahead : undefined;
  const xfer =
    k.stage === 'downloading' || k.stage === 'uploading' ? s.net?.transfers.find((t) => t.jobId === k.id) : undefined;
  const more = moreText(xfer?.percent, ahead);
  return (
    <span
      class={`jl-state k-${k.runnable ? fam : 'lost'}`}
      title={
        k.runnable
          ? undefined
          : `It cannot run yet: it needs ${k.missing.join(', ')}. The client takes it back at its deadline.`
      }
    >
      <Icon name={k.runnable ? icon : 'lock'} size={11} /> {k.runnable ? word : 'Cannot run'}
      {k.runnable ? more : ''}
    </span>
  );
}

/** One job on the machine: its picture, where it is, a bar that fills as it waits and runs toward its deadline, and, while it runs, what is holding it up so far. */
function NowRow({ k, s }: { k: KeySnap; s: Snapshot }): preact.JSX.Element {
  const now = s.baseTick,
    p = joblog.livePhases(k, now);
  const span = Math.max(1, k.deadlineTick - k.arrivalTick, p.total);
  const w = (n: number): string => `${(n / span) * 100}%`;
  const v = joblog.liveVerdict(k, now);
  const late = p.total > k.deadlineTick - k.arrivalTick;
  return (
    <div class={`jl-now-row ${k.runnable ? '' : 'off'}`}>
      <JobSprite id={k.type} silhouette={!k.runnable} />
      <span class="who">
        <b>{nameOf(k.type)}</b> <span class="mute">#{k.jobNo}</span>
      </span>
      <NowState k={k} s={s} />
      <Bar cls={`jl-bar jl-live ${late ? 'late' : ''}`} label={`${phaseText(p)} of ${Math.round(span)}s`}>
        {PHASES.map(([n]) => p[n] > 0 && <i key={n} class={`jl-${n}`} style={{ width: w(p[n]) }} />)}
        <u title="Deadline" style={{ left: w(k.deadlineTick - k.arrivalTick) }} />
      </Bar>
      <span class="tm">{fmtTicks(p.total)}</span>
      {v ? <Tag v={v} quiet /> : <span />}
      <AlmanacLink type={k.type} />
    </div>
  );
}

/** The jobs on the machine right now, live: the log's own phases, drawn as they happen. */
export function Now({ list, s }: { list: KeySnap[]; s: Snapshot }): preact.JSX.Element {
  return (
    <section class="jl-now" aria-label="On the machine now">
      <h4>
        <Icon name="bolt" size={12} /> On the machine now <span class="count">{list.length}</span>
      </h4>
      {list.slice(0, NOW_ROWS).map((k) => (
        <NowRow key={k.id} k={k} s={s} />
      ))}
      {list.length > NOW_ROWS && <p class="mute jl-more">+{list.length - NOW_ROWS} more waiting</p>}
    </section>
  );
}
