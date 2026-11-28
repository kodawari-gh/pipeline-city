import type { JSX } from 'preact';
import { Icon } from '@/core/ui/kit/Icons';
import { DeclineButton, Deadline, NeedChips } from '@/features/jobs/ui/Jobs';
import type * as picker from './picker';
import { Rung } from './PickerRung';

/** The tier, the slots and the space on the host drive. */
function OsChips({ sec }: { sec: picker.OsSection }): JSX.Element {
  return (
    <div class="chips">
      <span class="chip" title="Operating system tier">
        <Icon name="gauge" size={12} /> tier {sec.tier}
      </span>
      <span class="chip" title="Programs it runs at once">
        <Icon name="cpu" size={12} /> {sec.programSlots} at once
      </span>
      <span class="chip" title="Jobs in the queue, out of its slots">
        <Icon name="slot" size={12} /> {sec.queue.length}/{sec.queueSlots}
      </span>
      {sec.host && (
        <span class="chip" title={`Space used on the drive in ${sec.host.slot}`}>
          <Icon name="memory" size={12} /> {sec.host.usedK}/{sec.host.capK}K
        </span>
      )}
    </div>
  );
}

/** One job of the queue, with its needs, deadline and decline when it has any. */
function QueueRow({ q }: { q: picker.OsSection['queue'][number] }): JSX.Element {
  const { job } = q;
  return (
    <div class={`osrow ${job && !job.runnable ? 'stuck' : ''}`}>
      <span class="oname">{q.label}</span>
      <span class="mute">{q.type}</span>
      <span class={q.state === 'result' ? 'ok' : 'mute'}>{q.text}</span>
      {job && (job.needs.length > 0 || !job.runnable || job.declinable) && (
        <div class="osrow-sub">
          <NeedChips job={job} />
          <Deadline job={job} />
          <span class="grow" />
          <DeclineButton job={job} via="job" compact />
        </div>
      )}
    </div>
  );
}

/** The installed OS: status, slots, the queue, the running job, held keys to collect, the host drive and the later tiers. */
export function OsBlock({
  sec,
  picked,
  onPick,
}: {
  sec: picker.OsSection;
  picked: string | null;
  onPick: (id: string) => void;
}): JSX.Element {
  return (
    <section class="pblock os-sec" aria-label={sec.name}>
      <h3 title={sec.name}>
        <Icon name="cpu" size={11} /> OS <span class={`chip ${sec.level}`}>{sec.status}</span>
      </h3>
      <OsChips sec={sec} />
      {sec.running !== null && sec.running !== '' && (
        <div class="pline info">
          <Icon name="clock" size={12} /> Running {sec.running}
        </div>
      )}
      {sec.queue.map((q) => (
        <QueueRow key={`q${q.keyId}`} q={q} />
      ))}
      {sec.ladder.length > 0 && (
        <div class="rungs">
          {sec.ladder.map((r) => (
            <Rung key={r.specId} step={r} picked={r.specId === picked} onPick={onPick} />
          ))}
        </div>
      )}
    </section>
  );
}
