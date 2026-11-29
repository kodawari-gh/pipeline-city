import type { JSX } from 'preact';
import { highlight } from '@/app/interaction';
import { purchase } from '@/app/store';
import { fmtMoney } from '@/core/ui/logic';
import { Icon } from '@/core/ui/kit/Icons';
import { openMilestones } from '@/core/ui/state';
import * as levelUi from '../progress/levelui';
import type * as picker from './picker';
import { PartArt } from './PartArt';
import { shortName } from './pickerText';

/** The lock and "Level N" of an item the player level still gates. Pressing it opens the milestone screen at that level. */
function LockBadge({ lock, reason }: { lock: levelUi.LevelLock; reason?: string | undefined }): JSX.Element {
  return (
    <button
      type="button"
      class="lockbadge"
      title={reason}
      aria-label={`Locked: unlocks at Level ${lock.level}, ${lock.name}. Show the levels`}
      onClick={(e) => {
        e.stopPropagation();
        openMilestones(lock.level);
      }}
    >
      <Icon name="lock" size={11} /> {levelUi.lockBadge(lock)}
    </button>
  );
}

/** The small "+ price" on a fitted or spare tile (or board card): buy another copy, which goes into the inventory. */
function MoreButton({ specId, more }: { specId: string; more: levelUi.MoreOffer | undefined }): JSX.Element | null {
  if (!more || (more.state !== 'ready' && more.state !== 'poor')) {
    return null;
  }
  const free = more.free === true;
  const cost = free ? 'free' : fmtMoney(more.price);
  if (more.state === 'poor') {
    return (
      <span class="need warn more" title={`Buy another: ${more.reason ?? ''}`}>
        + {cost}
      </span>
    );
  }
  return (
    <button
      type="button"
      class="primary buy more"
      aria-label={free ? 'Take another' : `Buy another for ${cost}`}
      title={
        free ? 'Take another. It goes into your inventory.' : `Buy another for ${cost}. It goes into your inventory.`
      }
      onClick={(e) => {
        e.stopPropagation();
        purchase(specId);
      }}
    >
      {free ? '+ 1' : `+ ${cost}`}
    </button>
  );
}

/** The foot of a part you own (fitted, or a spare in the inventory), with the offer of another copy. */
function OwnedFoot({ step }: { step: picker.LadderStep }): JSX.Element {
  const spares = step.spares ?? 0;
  const fitted = step.state === 'installed';
  return (
    <>
      {fitted ? (
        <span class="need ok" title={spares > 0 ? `${spares} more in your inventory` : undefined}>
          <Icon name="check" size={11} /> Fitted{spares > 0 ? ` +${spares}` : ''}
        </span>
      ) : (
        <span class="need ok">
          <Icon name="box" size={11} /> Spare{spares > 1 ? ` x${spares}` : ''}
        </span>
      )}
      <MoreButton specId={step.specId} more={step.more} />
    </>
  );
}

function BuyButton({ step }: { step: picker.LadderStep }): JSX.Element {
  const free = step.free === true;
  const cost = free ? 'free' : fmtMoney(step.price ?? 0);
  return (
    <button
      type="button"
      class="primary buy"
      onClick={(e) => {
        e.stopPropagation();
        purchase(step.specId);
      }}
      title={free ? 'Take one. It goes into your inventory.' : `Buy for ${cost}. It goes into your inventory.`}
    >
      {free ? 'Take' : `Buy ${cost}`}
    </button>
  );
}

/** What the rung offers: what you own, the buy button, or why there is none. */
function RungFoot({ step }: { step: picker.LadderStep }): JSX.Element | null {
  const { state, reason } = step;
  // A spare the sim will not fit right now (e.g. the OS needs more memory fitted first): the reason is in the rung.
  if (state === 'crate' && reason?.startsWith('In your inventory') !== true) {
    return (
      <span class="need warn" title={reason}>
        <Icon name="lock" size={11} /> Not yet
      </span>
    );
  }
  if (state === 'installed' || state === 'crate') {
    return <OwnedFoot step={step} />;
  }
  if (state === 'ready') {
    return <BuyButton step={step} />;
  }
  if (state === 'poor') {
    return (
      <span class="need warn" title={reason}>
        <Icon name="dollar" size={11} /> {step.free === true ? 'free' : fmtMoney(step.price ?? 0)}
      </span>
    );
  }
  if (state === 'level') {
    return step.lock ? <LockBadge lock={step.lock} reason={reason} /> : null;
  }
  return (
    <span class={`need ${state === 'blocked' ? 'bad' : 'mute'}`} title={reason}>
      <Icon name="lock" size={11} /> {state === 'blocked' ? 'Blocked' : 'Later'}
    </span>
  );
}

/** The rung's tooltip: the reason when there is one, and the warning after it. */
function rungTitle(step: picker.LadderStep): string | undefined {
  let title = step.reason;
  if (title === undefined && step.state !== 'crate') {
    title = step.state === 'installed' ? 'Fitted in the machine' : step.name;
  }
  return step.warn !== undefined && step.warn !== '' ? `${String(title)}. Warning: ${step.warn}` : title;
}

function rungClass(step: picker.LadderStep, picked: boolean): string {
  const pulse = highlight.value.includes(`buy:${step.specId}`) ? 'pulse' : '';
  return `rung ${step.state} ${step.soon === true ? 'soon' : ''} ${picked ? 'picked' : ''} ${pulse}`;
}

/** One upgrade rung: owned, next (buy), blocked or later. Pressing the card compares it with the current part. */
export function Rung({
  step,
  picked,
  onPick,
}: {
  step: picker.LadderStep;
  picked: boolean;
  onPick: (id: string) => void;
}): JSX.Element {
  return (
    <div
      // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- the card holds its own buttons, and a button cannot hold a button
      role="button"
      tabIndex={0}
      data-buy={step.specId}
      class={rungClass(step, picked)}
      title={rungTitle(step)}
      aria-pressed={picked}
      onClick={() => {
        onPick(step.specId);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onPick(step.specId);
        }
      }}
    >
      {step.warn !== undefined && step.warn !== '' && (
        <span class="rwarn" aria-label={`Warning: ${step.warn}`}>
          <Icon name="warn" size={11} />
        </span>
      )}
      <span class="rtier">Tier {step.tier}</span>
      <PartArt id={step.specId} size={76} />
      <span class="rname">{shortName(step.name)}</span>
      <span class="rfoot">
        <RungFoot step={step} />
      </span>
    </div>
  );
}
