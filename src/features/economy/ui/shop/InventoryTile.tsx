import type { JSX } from 'preact';
import type { InventorySnap } from '@/worker/game/game';
import { selected } from '@/app/hover';
import * as uiLogic from '@/core/ui/logic';
import { Icon } from '@/core/ui/kit/Icons';
import { PartArt } from './PartArt';
import { tierOfSpec } from './shopdata';
import { beginPartDrag } from '@/core/ui/worldDrag';
import { TileQueue, TileSell } from './TileActions';

function shortName(name: string): string {
  return name.split(' (')[0] ?? name;
}

function toggleSelect(id: string): void {
  selected.value = selected.value === `inv:${id}` ? null : `inv:${id}`;
}

/** The hover text: why the part cannot go in now, or how to fit it; a queued part says when it goes in. */
function tileTitle(st: uiLogic.Stack<InventorySnap>, why: string, waiting: boolean): string {
  const it = st.rep;
  if (waiting) {
    return `${it.name} is queued: it goes in the moment the running job is done.`;
  }
  const n = st.items.length;
  const plain = uiLogic.describeId(it.spec)?.plain ?? '';
  const how = why === '' ? ' Drag it onto a socket.' : ` ${why}.`;
  return `${it.name}${n > 1 ? ` x${n}` : ''}. ${plain}${how}`;
}

/** The picture and the labels of a tile: name, tier, stack count and the lock or the drag hint. */
function TileFace({
  st,
  why,
  active,
}: {
  st: uiLogic.Stack<InventorySnap>;
  why: string;
  active: boolean;
}): JSX.Element {
  const it = st.rep;
  const n = st.items.length;
  const tier = tierOfSpec(it.spec);
  const price = it.sellPrice ?? 0;
  return (
    <>
      <div class="tart">
        <PartArt id={it.spec} size={112} />
      </div>
      <span class="tname">{shortName(it.name)}</span>
      <span class="tmeta">{tier !== null && <span class="ttier">Tier {tier}</span>}</span>
      {active && price !== 0 && <TileSell id={it.id} name={shortName(it.name)} price={price} />}
      {n > 1 && (
        <b class="tcount" aria-label={`${n} of them`}>
          x{n}
        </b>
      )}
      {why === '' ? (
        <span class="tgrab" aria-hidden="true">
          drag
        </span>
      ) : (
        <span class="tlock" aria-label={why}>
          <Icon name="lock" size={12} />
        </span>
      )}
    </>
  );
}

interface TileProps {
  st: uiLogic.Stack<InventorySnap>;
  pulse: boolean;
  queued: number;
  queuedId: string | undefined;
  active: boolean;
  onHover: (id: string | null) => void;
}

function tileClass({ pulse, active, queued }: TileProps, locked: boolean): string {
  const waiting = queued > 0;
  return `tile ${pulse ? 'pulse' : ''} ${waiting ? 'queued' : ''} ${active ? 'sel' : ''} ${locked && !waiting ? 'dim' : ''}`;
}

/** Enter and Space select the tile, as a click does. */
function selectByKey(e: KeyboardEvent, id: string): void {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    toggleSelect(id);
  }
}

/** One spare part, or a stack of identical ones (count badge): big illustration, short name, tier. Pressing it starts a drag; clicking it selects it for the picker. */
export function Tile(props: TileProps): JSX.Element {
  const { st, queued, queuedId, active, onHover } = props;
  const it = st.rep;
  const why = it.installable ? '' : (it.reason ?? 'Nothing to fit it to right now');
  const waiting = queued > 0;
  const enter = (): void => {
    onHover(it.id);
  };
  const leave = (): void => {
    onHover(null);
  };
  return (
    <div
      // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- the tile holds its own queue and sell buttons, and a button cannot hold buttons
      role="button"
      tabIndex={0}
      data-inv={st.items.map((x) => x.id).join(' ')}
      class={tileClass(props, why !== '')}
      title={tileTitle(st, why, waiting)}
      onPointerDown={(e) => {
        if (e.button === 0) {
          beginPartDrag(it.id, e);
        }
      }}
      onPointerEnter={enter}
      onPointerLeave={leave}
      onFocus={enter}
      onBlur={leave}
      onClick={() => {
        toggleSelect(it.id);
      }}
      onKeyDown={(e) => {
        selectByKey(e, it.id);
      }}
    >
      {waiting && <TileQueue place={queued} invId={queuedId} />}
      <TileFace st={st} why={why} active={active} />
    </div>
  );
}
