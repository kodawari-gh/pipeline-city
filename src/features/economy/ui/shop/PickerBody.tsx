import type { ComponentChildren, JSX, RefObject } from 'preact';
import { useState } from 'preact/hooks';
import { Deadline, NeedChips } from '@/features/jobs/ui/Jobs';
import type { Snapshot } from '@/worker/game/game';
import * as picker from './picker';
import { Actions, OptionWarning } from './PickerFoot';
import { PickerHead } from './PickerHead';
import { OsBlock } from './PickerOs';
import { Readings, VrmBlock } from './PickerReadings';

/** The option the bars compare against: the selected part, else the first upgrade on offer. */
function defaultOption(m: picker.PickerModel): string | null {
  const offer = m.ladder.find(
    (r) => r.state === 'crate' || r.state === 'ready' || r.state === 'poor' || r.state === 'blocked',
  );
  // With nothing on offer the bars still compare with the next tier up (locked or not), so its cost and delta show.
  return m.focus ?? offer?.specId ?? picker.nextUpgrade(m.ladder)?.specId ?? null;
}

/** The part the card's picture shows. */
function artIdOf(m: picker.PickerModel, s: Snapshot): string | null {
  if (m.device) {
    return m.device.spec;
  }
  if (m.kind === 'board') {
    return picker.boardId(s.boardTier);
  }
  return m.kind === 'case' ? picker.caseId(s.caseTier) : m.focus;
}

const isCalm = (l: picker.PickerLine): boolean => l.level === 'info' || l.level === 'ok';

/** Words only where something is wrong or the object has nothing else to show: warnings always, one plain line for a bare socket. */
function shownLines(m: picker.PickerModel): picker.PickerLine[] {
  // With a clock dial the overclock warnings are shown by the dial's zone, not as text.
  const lines = m.clock ? m.lines.filter((l) => isCalm(l)) : m.lines;
  const bare = !m.device && m.ladder.length === 0;
  return [...lines.filter((l) => !isCalm(l)), ...(bare ? lines.filter((l) => isCalm(l)).slice(0, 1) : [])];
}

/** The power supply's load bar. */
function PsuLoad({ power }: { power: Snapshot['power'] }): JSX.Element {
  const frac = power.budgetW > 0 ? power.totalW / power.budgetW : 0;
  let tone = frac > 0.85 ? 'warn' : '';
  if (power.tripped) {
    tone = 'bad';
  }
  return (
    <div class={`bar load ${tone}`} title={`${power.totalW.toFixed(0)} W of ${power.budgetW} W`}>
      <i style={{ width: `${Math.min(100, frac * 100)}%` }} />
    </div>
  );
}

/** What the card reads: the job's needs, the part's live numbers, the power load and the text lines. */
function Status({ m, s }: { m: picker.PickerModel; s: Snapshot }): JSX.Element {
  const { job, device, kind } = m;
  return (
    <>
      {job && (job.needs.length > 0 || !job.runnable) && (
        <div class="jobrow">
          <NeedChips job={job} />
          <Deadline job={job} />
        </div>
      )}
      {device && !device.burnt && kind !== 'psu' && kind !== 'cooler' && kind !== 'fan' && <Readings dev={device} />}
      {kind === 'psu' && <PsuLoad power={s.power} />}
      {shownLines(m).map((l) => (
        <div key={`${l.level}:${l.text}`} class={`pline ${l.level === 'info' ? '' : l.level}`}>
          {l.text}
        </div>
      ))}
    </>
  );
}

/** The content of the card; `dials` are the clock controls of the shell's file. */
export function PickerBody({
  m,
  s,
  content,
  dials,
}: {
  m: picker.PickerModel;
  s: Snapshot;
  content: RefObject<HTMLDivElement | null>;
  dials: ComponentChildren;
}): JSX.Element {
  const [picked, setPicked] = useState<string | null>(null);
  const option = picked ?? defaultOption(m);
  return (
    <div class="pk-content" ref={content} data-kind={m.kind} aria-label={m.title}>
      <PickerHead m={m} artId={artIdOf(m, s)} />
      <Status m={m} s={s} />
      {m.vrm && m.kind === 'info' && <VrmBlock v={m.vrm} s={s} />}
      {dials}
      {m.vrm && (m.kind === 'cpu' || m.kind === 'ram') && <VrmBlock v={m.vrm} s={s} />}
      <OptionWarning m={m} option={option} />
      {m.osSection && <OsBlock sec={m.osSection} picked={option} onPick={setPicked} />}
      <Actions m={m} />
    </div>
  );
}
