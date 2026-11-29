import type { JSX } from 'preact';
import { Icon } from '@/core/ui/kit/Icons';
import { fullDrawW } from '@/features/board/sim/compat';
import { specSheet } from '@/features/board/sim/buildspecs';
import type * as buildspecs from '@/features/board/sim/buildspecs';
import { pillOf, powerMeter } from './buildhud';
import type * as buildmode3d from '../render/three/buildmode3d';

type Stage = buildmode3d.BuildStage;

const money = (n: number): string => `$${n.toLocaleString('en-US')}`;

/** Why nothing draws power, or why the machine counts its parts so: by what is on the stage. */
const NO_DRAW: Record<buildspecs.Shown, { title: string; note: string; parts: string }> = {
  nothing: { title: 'There is no case yet.', note: 'no case', parts: 'Nothing is on the stage yet' },
  case: { title: 'There is no board to draw power yet.', note: 'no board', parts: 'The case counts as one' },
  machine: {
    title: 'No power supply is fitted.',
    note: 'no supply',
    parts: 'The case and the board count as one each',
  },
};

interface Draw {
  sheet: buildspecs.SpecSheet;
  shown: buildspecs.Shown;
}

function drawTitle({ sheet, shown }: Draw, over: boolean, pct: number): string {
  if (!sheet.psuW) {
    return NO_DRAW[shown].title;
  }
  const warn = over ? ' The supply is too small: the machine slows down or trips.' : '';
  return `Idle to full load, against the ${sheet.psuW} W supply: ${pct}% at full load.${warn}`;
}

function drawNote({ sheet, shown }: Draw, over: boolean): string {
  if (!sheet.psuW) {
    return NO_DRAW[shown].note;
  }
  if (!over) {
    return `of ${sheet.psuW} W`;
  }
  const short = sheet.loadW > sheet.psuW ? sheet.loadW - sheet.psuW : 0;
  return short ? `${short} W short` : `over ${sheet.psuW} W`;
}

/** What the machine draws against its supply (the bar is full load over the supply's rating, green to red). */
function PowerFig(d: Draw) {
  const { sheet } = d;
  const meter = powerMeter(sheet),
    over = meter.tone === 'bad';
  return (
    <span class={`bld-fig bld-power ${meter.tone}`} title={drawTitle(d, over, meter.pct)}>
      <b>{d.shown === 'machine' ? `${sheet.idleW}–${sheet.loadW} W` : '— W'}</b>
      <em>{drawNote(d, over)}</em>
      {/* oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- a meter drawn with a span and its fill, not a picture file */}
      <span class="bld-meter" role="img" aria-label={`Full load is ${meter.pct}% of the supply`}>
        <i style={{ width: `${meter.pct}%` }} />
      </span>
    </span>
  );
}

/**
 * The summary over the stage: can it start and will it run well (the pill: green, amber or red, with the problem in words; the list is in the right panel,
 * `BuildAlerts`), what it costs, what it draws against its supply, how many parts, and the benchmark (its button opens the benchmark screen). From the part
 * tables and the game's static checks; the machine is not run here. `rev` draws it again on a change.
 */
export function Readout({ stage, rev }: { stage: Stage; rev: number | undefined }): JSX.Element {
  void rev;
  void stage.status.value; // (the alerts wait while a job runs: they are worked out again at its end)
  const s = stage.signals.snapshot.peek(),
    devices = stage.signals.parts.value,
    board = stage.signals.board.peek(),
    shown = stage.shown.value;
  // (the draw is the machine's own, the one the supply alert quotes: it counts what the regulators waste, which the part list's watts do not)
  const sheet = specSheet({
    boardTier: s.boardTier,
    caseTier: s.caseTier,
    specs: devices.map((d) => d.spec),
    shown,
    drawW: shown === 'machine' ? fullDrawW(board) : undefined,
  });
  const status = pillOf(stage.alerts, shown);
  return (
    <section class="bld-read mode-bar" aria-label="Build summary">
      <span class={`bld-ready ${status.tone}`} role={status.tone === 'bad' ? 'alert' : 'status'} title={status.title}>
        <Icon name={status.tone === 'ok' ? 'check' : 'warn'} size={13} />
        {status.label}
      </span>
      <i class="mode-sep" aria-hidden="true" />
      <span class="bld-fig" title="List price of the case, the board and every part">
        <b>{money(sheet.budget)}</b>
        <em>Budget</em>
      </span>
      <PowerFig sheet={sheet} shown={shown} />
      <span class="bld-fig" title={NO_DRAW[shown].parts}>
        <b>{sheet.parts}</b>
        <em>Parts</em>
      </span>
    </section>
  );
}
