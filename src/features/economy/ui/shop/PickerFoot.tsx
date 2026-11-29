import type { JSX } from 'preact';
import * as boardSim from '@/features/board/sim/specs';
import { DeclineButton } from '@/features/jobs/ui/Jobs';
import type * as picker from './picker';
import { Action } from './PickerAction';
import { shortName } from './pickerText';

/** A CPU row the board's VRM cannot feed says so in words, once, under the bars. */
export function OptionWarning({ m, option }: { m: picker.PickerModel; option: string | null }): JSX.Element | null {
  if ((m.kind !== 'cpu' && m.kind !== 'os') || option === null || option === '') {
    return null;
  }
  const warn = m.ladder.find((r) => r.specId === option)?.warn;
  if (warn === undefined || warn === '') {
    return null;
  }
  return (
    <div class="pline warn">
      {shortName(boardSim.getSpec(option)?.name ?? option)}: {warn}
    </div>
  );
}

/** The card's buttons, and the decline button of its job. */
export function Actions({ m }: { m: picker.PickerModel }): JSX.Element | null {
  if (m.actions.length === 0) {
    return null;
  }
  return (
    <div class="pactions">
      {m.actions.map((a) => (
        <Action key={`${a.id}${a.keyId ?? ''}`} a={a} />
      ))}
      {m.job && <DeclineButton job={m.job} via="key" />}
    </div>
  );
}
