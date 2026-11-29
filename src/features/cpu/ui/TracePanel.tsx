// The Trace panel: the engine's event log as lines (interrupts, address-space switches, page faults, TLB walks, memory, DRAM rows, cache and register writes),
// with step buttons for the paused machine. Meant for watching what the OS and the CPU do, and for spotting what looks wrong (docs/render/live.md "Following the machine").
import { useEffect, useRef } from 'preact/hooks';
import type { JSX, RefObject } from 'preact';
import { snapshot, speed } from '@/app/store';
import { scrubCursor, scrubRange, scrubShown, scrubTarget, selectScrub, traceOpen } from '@/app/scrub';
import { CoreRateTracker } from '../render/core/corestats';
import { tileModels } from '../render/core/coretiles';
import { Icon } from '@/core/ui/kit/Icons';
import { CardTrace, CpuTrace } from './TraceLines';
import * as machine from './TraceMachine';
import { buffer, goTo, gpuShown, kernelShown, rev, shown } from './tracestate';

const toggleTrace = () => {
  traceOpen.value = !traceOpen.value;
};

/** Per-core rates between the snapshots (a render without a new snapshot leaves them as they are). */
const coreRates = new CoreRateTracker();

const scrollToEnd = (e: HTMLElement): void => {
  e.scrollTop = e.scrollHeight;
};

/**
 * Collect the new events, keep the CPU's lines scrolled to the end, and drop the scrub cursor when the game runs.
 * Returns the ref for the box of the CPU's lines.
 */
function useTraceEffects(events: readonly number[] | undefined): RefObject<HTMLDivElement | null> {
  const box = useRef<HTMLDivElement>(null);
  // the signals are read here, so a change renders the panel again and the effects see it
  const open = traceOpen.value,
    revision = rev.value,
    rate = speed.value;
  useEffect(() => {
    if (!open) {
      return;
    }
    if (!events) {
      buffer.clear();
      rev.value++;
      return;
    }
    if (buffer.add(events)) {
      rev.value++;
    }
  }, [events, open]);
  useEffect(() => {
    if (box.current) {
      scrollToEnd(box.current);
    }
  }, [revision, open]);
  useEffect(() => {
    if (rate !== 0) {
      scrubCursor.value = null;
    }
  }, [rate]); // running again: follow the machine
  return box;
}

interface ScrubberProps {
  range: NonNullable<typeof scrubRange.value>;
  at: number;
  /** What the shown cycle belongs to. */
  owner: string;
}

function Scrubber({ range, at, owner }: ScrubberProps) {
  return (
    // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- a fieldset brings its own border and layout rules; this is a flex row
    <div class="trace-scrub" role="group" aria-label="Move the die to a cycle">
      <button
        type="button"
        title="One cycle back"
        disabled={at <= range.lo}
        onClick={() => {
          goTo(at - 1);
        }}
      >
        &#9664;
      </button>
      <input
        type="range"
        data-cue="ui_slider_tick"
        aria-label="Cycle"
        min={range.lo}
        max={range.hi}
        value={at < 0 ? range.hi : at}
        onInput={(e) => {
          goTo(Number(e.currentTarget.value));
        }}
      />
      <button
        type="button"
        title="One cycle forward"
        disabled={at >= range.hi}
        onClick={() => {
          goTo(at + 1);
        }}
      >
        &#9654;
      </button>
      <span class="mute">{`${owner} at cycle ${at}`}</span>
    </div>
  );
}

/** The card the steps and the scrubber move, or none for the CPU. A card that is gone gives the CPU back. */
function scrubbedCard(cards: readonly machine.Card[]): machine.Card | undefined {
  const target = scrubTarget.value;
  if (target === 'cpu') {
    return undefined;
  }
  if (cards.length === 0) {
    selectScrub('cpu');
  }
  return cards.find((c) => `gpu:${c.slot}` === target);
}

export function TracePanel(): JSX.Element | null {
  const s = snapshot.value;
  const box = useTraceEffects(s?.pipe?.stored?.events);
  if (!traceOpen.value) {
    return null;
  }
  const on = shown.value;
  const range = scrubRange.value,
    at = scrubShown.value,
    paused = speed.value === 0;
  const tiles = s?.cores ? tileModels(s.cores, coreRates.update(s.cores.stats)) : [];
  const cards = s?.gpus ?? [],
    card = scrubbedCard(cards);
  return (
    <aside class="dock tracedock" aria-label="Trace">
      <button type="button" class="close" aria-label="Close trace" onClick={toggleTrace}>
        <Icon name="close" size={11} />
      </button>
      <div class="trace-head">
        <b>Trace</b>
        <span class="mute"> cycle {s?.cycle ?? 0}</span>
      </div>
      <machine.TraceHealth items={s?.health ?? []} />
      <machine.TracePrograms s={s} />
      <machine.TraceCores tiles={tiles} />
      <machine.TraceTargets cards={cards} card={card} />
      <machine.TraceSteps onCard={card !== undefined} />
      {paused && range && <Scrubber range={range} at={at} owner={card?.slot ?? 'die'} />}
      {card ? (
        <CardTrace card={card} on={gpuShown.value} kernel={kernelShown.value} at={at} paused={paused} />
      ) : (
        <CpuTrace box={box} lines={buffer.lines.filter((l) => on.has(l.group))} on={on} at={at} paused={paused} />
      )}
    </aside>
  );
}
