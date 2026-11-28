// The upper half of the Trace panel: the machine's health, the running programs, the core tiles, the CPU or card choice and the step buttons.
import type * as preact from 'preact';
import { viewCore } from '@/app/store';
import { selectScrub } from '@/app/scrub';
import type { Snapshot } from '../../../worker/protocol';
import { memoryTable, sizeText } from '../../memory/render/ramlayout';
import type * as coretiles from '../render/core/coretiles';
import { buffer, rev, stepBy, stepOneTick } from './tracestate';

export type Card = NonNullable<Snapshot['gpus']>[number];

const HEALTH_MARK = { ok: 'ok', warn: '!', bad: 'BAD' } as const;

export function TraceHealth({ items }: { items: NonNullable<Snapshot['health']> }): preact.JSX.Element | null {
  if (items.length === 0) {
    return null;
  }
  return (
    <div class="trace-health" aria-label="Health">
      {items.map((h, i) => (
        // oxlint-disable-next-line react/no-array-index-key -- a health item has no id, and the list is short
        <div key={i} class={`th th-${h.level}`}>
          {HEALTH_MARK[h.level]} {h.text}
        </div>
      ))}
    </div>
  );
}

/** The running jobs, each with the memory its program holds. */
export function TracePrograms({ s }: { s: Snapshot | null }): preact.JSX.Element | null {
  const mt = s?.ram ? memoryTable(s.ram.regions, s.ram.bytes) : null;
  const progs = (s?.os?.queue ?? [])
    .filter((j) => j.state === 'running')
    .map((j) => {
      const p = mt?.procs.find((x) => x.owner === j.keyId);
      return { label: j.label, image: p?.image ?? 0, claimed: p?.claimed ?? 0 };
    });
  if (progs.length === 0) {
    return null;
  }
  return (
    <div class="trace-progs" aria-label="Programs">
      {progs.map((p) => (
        <div key={p.label} class="tp">
          <span>{p.label}</span>
          <span class="mute">
            image {sizeText(p.image)}, data {sizeText(p.claimed)}
          </span>
        </div>
      ))}
    </div>
  );
}

/** The tile's colours: the core's own, and the tint of the thread that runs on it. */
const tileStyle = ({ color, tint }: coretiles.TileModel) => ({
  '--core': color,
  ...(tint === null
    ? {}
    : {
        borderTopColor: tint,
        borderRightColor: tint,
        borderBottomColor: tint,
        background: `color-mix(in srgb, ${tint} 22%, transparent)`,
      }),
});

function CoreTileButton({ t }: { t: coretiles.TileModel }) {
  const idle = t.parked && t.tint === null;
  const ipc = t.ipc.toFixed(2);
  const stall = Math.round(t.stall * 100);
  return (
    <button
      type="button"
      class={`tcore${idle ? ' idle' : ''}`}
      aria-pressed={t.selected}
      style={tileStyle(t)}
      title={`Show core ${t.core} in the die detail (hardware core ${t.hw}). ${ipc} instructions per cycle, ${stall}% of the cycles lost to stalls.`}
      onClick={() => {
        viewCore(t.core);
      }}
    >
      <b>{t.label}</b> <span class="mute">{t.sub}</span>
      <span class="tcells" aria-hidden="true">
        {t.cells.map((c, i) => (
          // oxlint-disable-next-line react/no-array-index-key -- a cell is a fixed position in the tile
          <i key={i} class={`tc-${c ?? 'none'}`} />
        ))}
      </span>
      <span class="trate mute">{idle ? 'zz' : `${ipc} IPC · ${stall}% stall`}</span>
    </button>
  );
}

export function TraceCores({ tiles }: { tiles: readonly coretiles.TileModel[] }): preact.JSX.Element | null {
  if (tiles.length === 0) {
    return null;
  }
  return (
    // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- a fieldset changes the dock's styles
    <div class="trace-cores" role="group" aria-label="Core shown in the detail">
      {tiles.map((t) => (
        <CoreTileButton key={t.core} t={t} />
      ))}
    </div>
  );
}

interface TraceTargetsProps {
  cards: readonly Card[];
  card: Card | undefined;
}

/** Which die the steps and the scrubber move: the CPU's or a card's. */
export function TraceTargets({ cards, card }: TraceTargetsProps): preact.JSX.Element | null {
  if (cards.length === 0) {
    return null;
  }
  return (
    // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- a fieldset changes the dock's styles
    <div class="trace-cores" role="group" aria-label="What the steps and the scrubber move">
      <button
        type="button"
        class="tcore"
        aria-pressed={!card}
        title="Step and scrub the CPU die"
        onClick={() => {
          selectScrub('cpu');
        }}
      >
        <b>CPU</b>
      </button>
      {cards.map((c) => (
        <button
          type="button"
          key={c.slot}
          class="tcore"
          aria-pressed={card?.slot === c.slot}
          title={`Step and scrub the card in ${c.slot} (${c.lanes} lanes)`}
          onClick={() => {
            selectScrub(`gpu:${c.slot}`);
          }}
        >
          <b>{c.slot}</b> <span class="mute">{c.phase}</span>
        </button>
      ))}
    </div>
  );
}

const ONE_CARD_CYCLE =
  'Run one cycle of the card (pauses the game first). A card with nothing running first runs the machine until the CPU launches a kernel on it.';

export function TraceSteps({ onCard }: { onCard: boolean }): preact.JSX.Element {
  return (
    // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- a fieldset changes the dock's styles
    <div class="trace-steps" role="group" aria-label="Step the paused machine">
      <button
        type="button"
        title={onCard ? ONE_CARD_CYCLE : 'Run one CPU cycle (pauses the game first)'}
        onClick={() => {
          stepBy(1);
        }}
      >
        +1 cycle
      </button>
      <button
        type="button"
        title={onCard ? 'Run 10 cycles of the card' : 'Run 10 CPU cycles'}
        onClick={() => {
          stepBy(10);
        }}
      >
        +10
      </button>
      <button
        type="button"
        title={onCard ? 'Run 100 cycles of the card' : 'Run 100 CPU cycles'}
        onClick={() => {
          stepBy(100);
        }}
      >
        +100
      </button>
      <button type="button" title="Run one base tick" onClick={stepOneTick}>
        +1 tick
      </button>
      <button
        type="button"
        title="Clear the trace"
        onClick={() => {
          buffer.clear();
          rev.value++;
        }}
      >
        clear
      </button>
    </div>
  );
}
