// The lower half of the Trace panel: the filters, and the CPU's events, a card's steps or its kernel.
import { Fragment } from 'preact';
import type * as preact from 'preact';
import { gpuListing } from '../../gpu/sim/gpucode';
import { gpuLines } from './trace';
import type * as traceTypes from './trace';
import type { Card } from './TraceMachine';
import { goTo, gpuShown, kernelShown, shown, toggled } from './tracestate';

const GROUPS: { id: traceTypes.TraceGroup; label: string; title: string }[] = [
  { id: 'os', label: 'OS', title: 'Interrupts, returns and address-space switches' },
  { id: 'tlb', label: 'TLB', title: 'Translations: hits, walks and page faults' },
  { id: 'mem', label: 'Mem', title: 'Loads and stores' },
  { id: 'dram', label: 'DRAM', title: 'Row hits, opens, conflicts and refresh' },
  { id: 'cache', label: 'Cache', title: 'Cache hits and fills' },
  { id: 'reg', label: 'Reg', title: 'Register writes' },
  { id: 'pred', label: 'Pred', title: 'Branch predictor updates' },
];

const GPU_GROUPS: { id: traceTypes.GpuGroup; label: string; title: string }[] = [
  { id: 'launch', label: 'Launch', title: 'The launch and the end of the kernel' },
  { id: 'mask', label: 'Mask', title: 'Mask changes and branches' },
  { id: 'mem', label: 'Mem', title: 'Loads and stores, with their bank loads' },
  { id: 'reg', label: 'Reg', title: 'Arithmetic that writes a vector register' },
  { id: 'sched', label: 'Sched', title: 'Which warp the scheduler issues, and stalls' },
];

/** The shown cycle of the paused die (`at`), which a click on a line moves. */
interface Scrub {
  at: number;
  paused: boolean;
}

interface LineListProps extends Scrub {
  lines: readonly { cycle: number; group: string; text: string }[];
  /** What a paused click on a line shows. */
  hint: string;
}

function lineRows({ lines, hint, at, paused }: LineListProps) {
  return lines.map((l, i) => (
    // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- a mouse shortcut only; the scrubber's slider and buttons give the keyboard the same move
    <div
      // oxlint-disable-next-line react/no-array-index-key -- a line has no id, and two lines can be equal
      key={i}
      class={`tl tl-${l.group}${paused && l.cycle === at ? ' now' : ''}`}
      title={paused ? hint : undefined}
      onClick={
        paused
          ? () => {
              goTo(l.cycle);
            }
          : undefined
      }
    >
      <span class="tc">{l.cycle}</span> {l.text}
    </div>
  ));
}

interface CpuTraceProps extends Scrub {
  box: preact.RefObject<HTMLDivElement | null>;
  /** The lines of the shown groups. */
  lines: readonly traceTypes.TraceLine[];
  on: ReadonlySet<traceTypes.TraceGroup>;
}

export function CpuTrace({ box, lines, on, at, paused }: CpuTraceProps): preact.JSX.Element {
  return (
    <>
      {/* oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- a fieldset changes the dock's styles */}
      <div class="trace-filter" role="group" aria-label="Show">
        {GROUPS.map((g) => (
          <button
            type="button"
            key={g.id}
            class={on.has(g.id) ? 'on' : ''}
            aria-pressed={on.has(g.id)}
            title={g.title}
            onClick={() => {
              shown.value = toggled(on, g.id);
            }}
          >
            {g.label}
          </button>
        ))}
      </div>
      <div class="trace-lines" ref={box}>
        {lines.length === 0 && (
          <div class="mute">Nothing yet. Pause and step, or run: events appear as the CPU does them.</div>
        )}
        {lineRows({ lines, hint: 'Show the die at this cycle', at, paused })}
      </div>
    </>
  );
}

interface CardFilterProps {
  on: ReadonlySet<traceTypes.GpuGroup>;
  kernel: boolean;
}

function CardFilter({ on, kernel }: CardFilterProps) {
  return (
    // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- a fieldset changes the dock's styles
    <div class="trace-filter" role="group" aria-label="Show">
      {GPU_GROUPS.map((g) => (
        <button
          type="button"
          key={g.id}
          class={on.has(g.id) ? 'on' : ''}
          aria-pressed={on.has(g.id)}
          title={g.title}
          disabled={kernel}
          onClick={() => {
            gpuShown.value = toggled(on, g.id);
          }}
        >
          {g.label}
        </button>
      ))}
      <button
        type="button"
        class={kernel ? 'on' : ''}
        aria-pressed={kernel}
        title="The kernel in the card's memory, word by word, with the instruction the card is at marked"
        onClick={() => {
          kernelShown.value = !kernel;
        }}
      >
        Kernel
      </button>
    </div>
  );
}

function CardKernel({ card }: { card: Card }) {
  const listing = gpuListing(card.code ?? []);
  return (
    <div class="trace-lines trace-kernel" aria-label="Kernel in card memory">
      {listing.length === 0 && (
        <div class="mute">No kernel in card memory yet. The CPU copies it in before a launch.</div>
      )}
      {listing.map((l) => (
        <Fragment key={l.addr}>
          {l.labels.map((n) => (
            <div key={n} class="tl tl-lbl">
              {n}:
            </div>
          ))}
          <div class={`tl tl-k-${l.cls}${l.addr === card.pc && card.phase !== 'idle' ? ' now' : ''}`}>
            <span class="tc">{l.addr.toString(16).padStart(4, '0')}</span> {l.text}
          </div>
        </Fragment>
      ))}
    </div>
  );
}

interface CardStepsProps extends Scrub {
  card: Card;
  on: ReadonlySet<traceTypes.GpuGroup>;
}

function CardSteps({ card, on, at, paused }: CardStepsProps) {
  const lines = gpuLines(card.trace, card.launches).filter((l) => on.has(l.group));
  return (
    <div class="trace-lines">
      {lines.length === 0 && <div class="mute">Nothing yet. The card has not run a kernel since power-on.</div>}
      {lineRows({ lines, hint: 'Show the card at this cycle', at, paused })}
    </div>
  );
}

export function CardTrace({ card, on, kernel, at, paused }: CardStepsProps & { kernel: boolean }): preact.JSX.Element {
  return (
    <>
      <CardFilter on={on} kernel={kernel} />
      {kernel ? <CardKernel card={card} /> : <CardSteps card={card} on={on} at={at} paused={paused} />}
    </>
  );
}
