/* oxlint-disable typescript/no-non-null-assertion -- a group lists ids of entries; the filter drops any that is missing */
/* oxlint-disable jsx-a11y/prefer-tag-over-role -- the role names the tile; another tag would change the look */
// The almanac's list: the groups of jobs, one tile per job with its locks and badge.
import type { JSX } from 'preact';
import { dexEntry, needChips, dexNumber, taskLevel } from '../sim/jobdex';
import type * as jobdexTypes from '../sim/jobdex';
import { Icon } from '@/core/ui/kit/Icons';
import { needIcon } from '@/core/ui/kit/spriteIcons';
import { isMet, pick, shut } from './almanacState';
import type * as stateTypes from './almanacState';

type State = stateTypes.State;

/** What a kind of job is locked behind, small: the hardware it needs (an icon each) and, while clients do not send it yet, the level they start. */
function Locks({ e, level }: { e: jobdexTypes.DexEntry; level: number }) {
  const lv = taskLevel(e),
    chips = needChips(e);
  if (chips.length === 0 && level >= lv) {
    return null;
  }
  return (
    <span class="lk">
      {chips.map((n) => (
        <span key={n.kind + n.short} class="nd" title={`Needs ${n.long}`}>
          <Icon name={needIcon(n.kind)} size={10} />
        </span>
      ))}
      {level < lv && (
        <span class="lv hi" title={`Locked until level ${lv}`}>
          L{lv}
        </span>
      )}
    </span>
  );
}

/** The tile's corner mark. `sandbox`: everything is open, so a finished or met mark on each row would say nothing. */
function Badge({ state, sandbox }: { state: State; sandbox: boolean }) {
  return (
    <>
      {!sandbox && state === 'done' && (
        <span class="bdg gold" aria-label="Finished">
          <Icon name="star" size={10} />
        </span>
      )}
      {!sandbox && state === 'seen' && (
        <span class="bdg" aria-label="Met">
          <Icon name="check" size={10} />
        </span>
      )}
      {(state === 'unseen' || state === 'planned') && (
        <span class="bdg" aria-label="Locked">
          <Icon name="lock" size={10} />
        </span>
      )}
    </>
  );
}

function Tile({
  e,
  state,
  on,
  no,
  level,
  sandbox,
}: {
  e: jobdexTypes.DexEntry;
  state: State;
  on: boolean;
  no: number;
  level: number;
  sandbox: boolean;
}) {
  return (
    <button
      type="button"
      role="option"
      aria-selected={on}
      class={`dx-tile st-${state}${on ? ' on' : ''}`}
      title={state === 'unseen' ? 'Not met yet' : e.name}
      onClick={() => {
        pick(e.id);
      }}
    >
      <span class="no">{String(no).padStart(2, '0')}</span>
      <span class="nm">{state === 'unseen' ? '? ? ?' : e.name}</span>
      {e.planned !== true && <Locks e={e} level={level} />}
      <Badge state={state} sandbox={sandbox} />
    </button>
  );
}

/** The class of a job's pip in the group's head. */
const PIP: Record<State, string> = { done: 'full', seen: 'half', unseen: '', planned: '' };

/** The group's bar, which folds it: its name, a pip per job and how many are met. */
function GroupHead({
  g,
  items,
  stateOf,
}: {
  g: jobdexTypes.DexGroup;
  items: jobdexTypes.DexEntry[];
  stateOf: (id: string) => State;
}) {
  const closed = Boolean(shut.value[g.id]);
  const got = items.filter((x) => isMet(stateOf(x.id))).length;
  return (
    <button
      type="button"
      class="dx-ghead"
      aria-expanded={!closed}
      onClick={() => {
        shut.value = { ...shut.value, [g.id]: !closed };
      }}
    >
      <span class="chev" aria-hidden="true">
        ›
      </span>
      <span class="gn">{g.name}</span>
      <span class="pips" aria-label={`${got} of ${items.length} met`}>
        {items.map((x) => (
          <i key={x.id} class={PIP[stateOf(x.id)]} />
        ))}
      </span>
      <span class="cnt">
        {got}/{items.length}
      </span>
    </button>
  );
}

export function Group({
  g,
  stateOf,
  sel,
  level,
  sandbox,
}: {
  g: jobdexTypes.DexGroup;
  stateOf: (id: string) => State;
  sel: string;
  level: number;
  sandbox: boolean;
}): JSX.Element {
  const closed = Boolean(shut.value[g.id]);
  const items = g.ids.map((id) => dexEntry(id)!).filter(Boolean);
  return (
    <section class={`dx-group${closed ? ' shut' : ''}`} style={{ '--g': g.color }}>
      <GroupHead g={g} items={items} stateOf={stateOf} />
      {!closed && (
        <div class="dx-grid">
          {items.map((x) => (
            <Tile
              key={x.id}
              e={x}
              state={stateOf(x.id)}
              on={sel === x.id}
              no={dexNumber(x.id)}
              level={level}
              sandbox={sandbox}
            />
          ))}
        </div>
      )}
    </section>
  );
}
