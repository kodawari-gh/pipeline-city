/* oxlint-disable typescript/no-non-null-assertion -- a job with a program has at least one scale */
// The almanac's main page: the hero, the picture a graphics job draws, the code window and the tips.
import type { JSX } from 'preact';
import { dexGroup } from '../sim/jobdex';
import type * as jobdexTypes from '../sim/jobdex';
import { CODE_SOURCE, profileOf } from '../sim/jobcode';
import { Icon } from '@/core/ui/kit/Icons';
import { PART_ICON } from '@/core/ui/kit/spriteIcons';
import { scaleOf, tipOpen } from './almanacState';
import type * as stateTypes from './almanacState';
import { CodePanel } from './AlmanacCode';
import { Hero } from './AlmanacHero';
import { Preview } from './AlmanacPreview';

type State = stateTypes.State;

/** The ways to do the job better as chips with an icon for the part of the machine; a click opens the sentence. A part that does not help is crossed out. */
function Tips({ e, locked }: { e: jobdexTypes.DexEntry; locked: boolean }) {
  if (e.tips.length === 0) {
    return null;
  }
  const openId = tipOpen.value,
    cur = e.tips.find((x) => `${e.id}:${x.short}` === openId);
  return (
    <div class="dx-tips">
      <div class="dx-tiphead">
        <Icon name="bolt" size={12} /> Do it better{' '}
        {locked && (
          <span class="mute">
            <Icon name="lock" size={10} /> finish one
          </span>
        )}
      </div>
      <div class="chips">
        {e.tips.map((x) => {
          const id = `${e.id}:${x.short}`;
          return locked ? (
            <span key={id} class="dx-tip lock">
              <Icon name="lock" size={11} /> ? ? ?
            </span>
          ) : (
            <button
              type="button"
              key={id}
              class={`dx-tip${x.none === true ? ' none' : ''}${openId === id ? ' on' : ''}`}
              aria-expanded={openId === id}
              onClick={() => {
                tipOpen.value = openId === id ? null : id;
              }}
            >
              <Icon name={PART_ICON[x.part]} size={12} /> {x.short}
            </button>
          );
        })}
      </div>
      {cur && !locked && <p class="dx-tiptext">{cur.text}</p>}
    </div>
  );
}

/** How far the player is with a job: 0 not met, 1 met, 2 finished. */
const RANK: Record<State, number> = { done: 2, seen: 1, unseen: 0, planned: 0 };

export function Page({
  e,
  state,
  d,
  level,
  sandbox,
}: {
  e: jobdexTypes.DexEntry;
  state: State;
  d: jobdexTypes.DexSnap;
  level: number;
  sandbox: boolean;
}): JSX.Element {
  const g = dexGroup(e.id),
    rank = RANK[state];
  const src = CODE_SOURCE[e.id];
  const p = src && (sandbox || rank >= 1) ? profileOf(src.template, scaleOf.value[e.id] ?? src.scales[0]!) : null;
  return (
    <div class="dx-page" style={{ '--g': g?.color ?? '#8893b0' }}>
      <Hero e={e} g={g} state={state} d={d} level={level} sandbox={sandbox} p={p} />
      {e.cls === 'gpu' && state !== 'planned' && state !== 'unseen' && <Preview e={e} />}
      {state !== 'planned' && state !== 'unseen' && <CodePanel e={e} rank={rank} open={sandbox} />}
      {state === 'unseen' && src && <CodePanel e={e} rank={0} open={false} />}
      {state !== 'planned' && <Tips e={e} locked={rank < 2 && !sandbox} />}
    </div>
  );
}
