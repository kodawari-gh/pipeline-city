// The "Case and board" rows of the machine tab (`BuildMachine`): they are changed from the shelf.
import type { JSX } from 'preact';
import { Icon } from '@/core/ui/kit/Icons';
import { BOARD_TIERS, CASE_TIERS } from '@/features/board/sim/specs';
import type * as buildspecs from '@/features/board/sim/buildspecs';
import { PartArt } from '@/features/economy/ui/shop/PartArt';
import { priceOf } from './buildhud';
import type * as buildmode3d from '../render/three/buildmode3d';

type Stage = buildmode3d.BuildStage;

const money = (n: number): string => `$${n.toLocaleString('en-US')}`;

interface ShellRow {
  id: string;
  kind: string;
  name: string;
  note: string;
}

/** The case, and the board when one is in it (a bare case has none; an empty stage has neither). */
function fittedShell(snap: Stage['snapshot'], shown: buildspecs.Shown): ShellRow[] {
  if (shown === 'nothing') {
    return [];
  }
  const tier = CASE_TIERS[snap.caseTier];
  const box = {
    id: `case${snap.caseTier}`,
    kind: 'case',
    name: tier?.name ?? 'Case',
    note: `${tier?.form ?? ''} case`,
  };
  if (shown !== 'machine') {
    return [box];
  }
  const board = {
    id: `board${snap.boardTier}`,
    kind: 'board',
    name: `${BOARD_TIERS[snap.boardTier]?.name ?? ''} board`,
    note: 'motherboard',
  };
  return [box, board];
}

interface Vacant {
  icon: 'case' | 'board';
  name: string;
  title: string;
}

/** The place that is empty, as a dashed row: an empty stage lacks the case, a bare case lacks the board. */
const VACANT: Partial<Record<buildspecs.Shown, Vacant>> = {
  nothing: { icon: 'case', name: 'No case', title: 'Choose a case from the shelf' },
  case: { icon: 'board', name: 'No motherboard', title: 'Choose a motherboard from the shelf' },
};

/** A click on the dashed row opens the shelf at that kind. */
function VacantRow({ vacant, onShelf }: { vacant: Vacant; onShelf: (kind: string) => void }) {
  return (
    <li class="bld-part shell vacant">
      <button
        type="button"
        class="bld-shellbtn"
        title={vacant.title}
        onClick={() => {
          onShelf(vacant.icon);
        }}
      >
        <span class="bld-thumb">
          <Icon name={vacant.icon} size={16} />
        </span>
        <span class="bld-row">
          <span class="bld-name">{vacant.name}</span>
          <em>Pick one from the shelf</em>
        </span>
        <Icon name="next" size={10} class="bld-go" />
      </button>
    </li>
  );
}

export function ShellRows({
  snap,
  shown,
  onShelf,
}: {
  snap: Stage['snapshot'];
  shown: buildspecs.Shown;
  onShelf: (kind: string) => void;
}): JSX.Element {
  const shell = fittedShell(snap, shown);
  const cost = shell.reduce((n, r) => n + (priceOf(r.id) ?? 0), 0);
  const vacant = VACANT[shown];
  return (
    <>
      <li class="bld-grp static">
        <span class="bld-gk">
          <Icon name="case" size={11} />
          Case and board
        </span>
        {cost > 0 && <span class="bld-gp">{money(cost)}</span>}
      </li>
      {shell.map((r) => (
        <li class="bld-part shell" key={r.id}>
          <button
            type="button"
            class="bld-shellbtn"
            title={`Choose another ${r.kind} from the shelf`}
            onClick={() => {
              onShelf(r.kind);
            }}
          >
            <span class="bld-thumb">
              <PartArt id={r.id} size={32} />
            </span>
            <span class="bld-row">
              <span class="bld-name">{r.name}</span>
              <em>{r.note}</em>
            </span>
            <span class="bld-cost">{money(priceOf(r.id) ?? 0)}</span>
            <Icon name="next" size={10} class="bld-go" />
          </button>
        </li>
      ))}
      {vacant && <VacantRow vacant={vacant} onShelf={onShelf} />}
    </>
  );
}
