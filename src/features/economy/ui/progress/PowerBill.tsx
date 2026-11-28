import type { JSX } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import type { Snapshot } from '@/worker/game/game';
import { billOpen } from '@/core/ui/state';
import { Icon } from '@/core/ui/kit/Icons';
import { billChip, fmtNum, fmtTicks } from '@/core/ui/logic';

// The power bill in the HUD bar (docs/GAME.md "The power bill"): a chip with what is running up and when it is due, and a
// popover with the rate and the figures behind it. Styles are in ui.css (the power bill section).
// Keyboard: the chip toggles the popover, Escape closes it and gives focus back to the chip.
// On a phone the chip is hidden and the menu opens the card through `billOpen`.

type Bill = NonNullable<Snapshot['bill']>;

function billMessage(b: Bill, baseTick: number): string {
  if (b.cut) {
    return 'The wall is cut. The bill is paid by itself once you have the money (sell a spare part if you must), then press power.';
  }
  if (b.unpaid > 0) {
    const when = b.cutTick === null ? 'soon' : `in ${fmtTicks(b.cutTick - baseTick)}`;
    return `Not enough money. The wall is cut ${when} unless the bill is paid.`;
  }
  return 'Bills are paid from your money by themselves. A bill you cannot pay cuts the wall after a short grace.';
}

function BillPopover({ b, wallW, baseTick, rate }: { b: Bill; wallW: number; baseTick: number; rate: string }) {
  return (
    // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- a dialog element brings its own box styles and stays shut without showModal
    <div id="bill-pop" class="card bill-pop" role="dialog" aria-label="Power bill">
      <dl>
        <dt>Rate</dt>
        <dd>{rate}</dd>
        <dt>Drawing now</dt>
        <dd>{fmtNum(wallW, 0)} W</dd>
        <dt>Since the last bill</dt>
        <dd>
          {fmtNum(b.accruedWh, 1)} Wh = ${b.accruedCost}
        </dd>
        <dt>Next bill</dt>
        <dd>{b.nextTick === null ? 'after the first power-on' : `in ${fmtTicks(b.nextTick - baseTick)}`}</dd>
        <dt>Last bill</dt>
        <dd>{b.last ? `$${b.last.amount} (${fmtNum(b.last.wh, 1)} Wh)` : 'none yet'}</dd>
        <dt>Paid so far</dt>
        <dd>${b.paidTotal}</dd>
        {b.unpaid > 0 && (
          <>
            <dt>Unpaid</dt>
            <dd class="bad">${b.unpaid}</dd>
          </>
        )}
      </dl>
      <div class="bill-msg">{billMessage(b, baseTick)}</div>
    </div>
  );
}

const setOpen = (v: boolean) => {
  billOpen.value = v;
};

export function PowerBill({ s }: { s: Snapshot }): JSX.Element | null {
  const open = billOpen.value;
  const chip = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) {
      // oxlint-disable-next-line unicorn/no-useless-undefined -- noImplicitReturns needs the value
      return undefined;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') {
        return;
      }
      setOpen(false);
      chip.current?.focus();
    };
    globalThis.addEventListener('keydown', onKey);
    return () => {
      globalThis.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const c = billChip(s);
  const b = s.bill;
  if (!c || !b) {
    return null;
  }
  const rate = `$${fmtNum(b.ratePerWh, 2)} per Wh`;
  return (
    <div class="bill">
      <button
        type="button"
        ref={chip}
        class={`chip ${c.level}`}
        data-cue="ui_click"
        aria-expanded={open}
        aria-controls="bill-pop"
        data-hud="bill"
        title={`Power bill: ${rate}, issued every ${fmtTicks(b.periodTicks)} and paid from your money. Click for the details.`}
        onClick={() => {
          setOpen(!open);
        }}
      >
        <Icon name="bolt" size={12} /> {c.text}
      </button>
      {open && <BillPopover b={b} wallW={s.energy.wallW} baseTick={s.baseTick} rate={rate} />}
    </div>
  );
}
