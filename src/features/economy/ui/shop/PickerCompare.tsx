import type { JSX } from 'preact';
import * as boardSim from '@/features/board/sim/specs';
import { Icon } from '@/core/ui/kit/Icons';
import type * as picker from './picker';
import { shortName } from './pickerText';
import { STAT_HELP } from './stathelp';

/** One property: its label and delta over the bar of the current part and the bar of the option. */
function CompareLine({ r }: { r: picker.CompareRow }): JSX.Element {
  const hasCur = r.curText !== null && r.curText !== '';
  const now = hasCur ? `${r.label}: ${r.curText} now, ${r.optText} with this` : `${r.label}: ${r.optText}`;
  return (
    <div class="crow" title={`${now}. ${STAT_HELP[r.key] ?? ''}`}>
      <div class="ctop">
        <Icon name={r.icon} size={12} />
        <span class="clabel">{r.label}</span>
        {r.deltaText !== null && r.deltaText !== '' && <b class={`delta ${r.trend ?? ''}`}>{r.deltaText}</b>}
      </div>
      {r.cur !== null && (
        <div class="bar cur">
          <i style={{ width: `${r.cur * 100}%` }} />
        </div>
      )}
      <div class={`bar opt ${r.trend ?? ''}`}>
        <i style={{ width: `${r.opt * 100}%` }} />
      </div>
    </div>
  );
}

/** Before/after bars: grey is the current part, coloured is the option; the delta is coloured by whether it is better. */
export function Compare({ rows, option }: { rows: picker.CompareRow[]; option: string }): JSX.Element | null {
  if (rows.length === 0) {
    return null;
  }
  return (
    <div class="compare" aria-label={`Compared with ${shortName(boardSim.getSpec(option)?.name ?? option)}`}>
      {rows.map((r) => (
        <CompareLine key={r.key} r={r} />
      ))}
    </div>
  );
}
