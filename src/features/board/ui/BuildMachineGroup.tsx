// One kind's group in the machine tab (`BuildMachine`): its heading, then the parts' rows or the fold line.
import type { JSX } from 'preact';
import { Icon } from '@/core/ui/kit/Icons';
import { devNode } from '@/features/board/sim/removal';
import { DEVICE_SPECS } from '@/features/board/sim/specs';
import { PartArt } from '@/features/economy/ui/shop/PartArt';
import { kindIcon, kindLabel, splitName } from '@/features/economy/ui/shop/shopdata';
import { countNames, OPEN_UP_TO, priceOf } from './buildhud';
import type { Source } from './builddrag';
import type * as buildmode3d from '../render/three/buildmode3d';

type Stage = buildmode3d.BuildStage;
type Device = Stage['board']['devices'][number];
type Level = 'bad' | 'warn';
interface Flag {
  level: Level;
  text: string;
}

/** What the rows share. */
export interface RowContext {
  stage: Stage | null;
  busy: boolean;
  selected: string | null;
  begin: (src: Source, e: PointerEvent, click: () => void) => void;
}

const money = (n: number): string => `$${n.toLocaleString('en-US')}`;
const nameOf = (spec: string): string => DEVICE_SPECS[spec]?.name ?? spec;
const worstOf = (levels: Level[]): Level | null => {
  if (levels.length === 0) {
    return null;
  }
  return levels.includes('bad') ? 'bad' : 'warn';
};

/** What is wrong with one part: the worst level, and every line about it. */
function flagOf(alerts: Stage['alerts'], id: string): Flag | null {
  const own = alerts.filter((a) => a.part === id);
  const level = worstOf(own.map((a) => (a.level === 'bad' ? 'bad' : 'warn')));
  return level ? { level, text: own.map((a) => a.text).join(' ') } : null;
}

interface PartRowProps {
  d: Device;
  ctx: RowContext;
  flag: Flag | null;
  /** The part is alone in its group: its price is in the heading and its socket's name is of no use. */
  alone: boolean;
}

function EjectButton({ id, name, ctx }: { id: string; name: string; ctx: RowContext }) {
  const { stage, busy } = ctx;
  return (
    <button
      type="button"
      class="bld-out"
      disabled={busy}
      aria-label={`Take out ${name}`}
      title={`Take it out, with everything in its way: ${stage?.plan(devNode(id)).length ?? 0} steps`}
      onPointerDown={(e) => {
        e.stopPropagation();
      }}
      onClick={() => {
        void stage?.remove(devNode(id));
      }}
    >
      <Icon name="eject" size={11} />
    </button>
  );
}

function PartRow({ d, ctx, flag, alone }: PartRowProps) {
  const { stage, busy, selected, begin } = ctx;
  const name = nameOf(d.spec),
    price = priceOf(d.spec),
    { title, detail } = splitName(name);
  const where = alone ? '' : d.slot;
  return (
    <li
      class={`bld-part ${selected === d.id ? 'on' : ''} ${flag ? `flagged ${flag.level}` : ''}`}
      data-dev={d.id}
      onPointerEnter={() => stage?.glow(d.id)}
      onPointerLeave={() => stage?.glow(null)}
      onPointerDown={(e) => {
        if (e.button === 0 && !busy) {
          begin({ from: 'machine', item: d.id, spec: d.spec, name }, e, () => stage?.select(d.id));
        }
      }}
    >
      <span class="bld-thumb">
        <PartArt id={d.spec} size={32} />
      </span>
      <span class="bld-row">
        <span class="bld-name" title={`${name} (${d.slot})`}>
          {title}
        </span>
        <em>{[detail, where].filter(Boolean).join(' · ')}</em>
      </span>
      {flag && (
        <span class={`bld-flag ${flag.level}`} title={flag.text} aria-label={flag.text}>
          <Icon name="warn" size={12} />
        </span>
      )}
      {!alone && price !== null && <span class="bld-cost">{money(price)}</span>}
      <EjectButton id={d.id} name={name} ctx={ctx} />
    </li>
  );
}

interface HeadProps {
  kind: string;
  items: Device[];
  open: boolean;
  /** The worst mark of its parts: a folded group hides its rows, so its heading carries it. */
  worst: Level | null;
  flip: () => void;
}

function GroupHead({ kind, items, open, worst, flip }: HeadProps) {
  const sub = items.reduce((sum, d) => sum + (priceOf(d.spec) ?? 0), 0);
  return (
    <li class="bld-grp">
      <button type="button" aria-expanded={open} title={open ? 'Fold this group' : 'Show these parts'} onClick={flip}>
        <span class="bld-gk">
          <Icon name={kindIcon(kind)} size={11} />
          {kindLabel(kind)}
        </span>
        {items.length > 1 && <em class="bld-gn">×{items.length}</em>}
        {!open && worst && (
          <span class={`bld-flag ${worst}`} aria-label="A part here has a problem">
            <Icon name="warn" size={11} />
          </span>
        )}
        {sub > 0 && <span class="bld-gp">{money(sub)}</span>}
        <i class="bld-chev" aria-hidden="true" />
      </button>
    </li>
  );
}

export function PartGroup({
  kind,
  items,
  folded,
  onFold,
  ctx,
}: {
  kind: string;
  items: Device[];
  /** The player's click; until then a group of more than a few folds. */
  folded: boolean | undefined;
  onFold: (folded: boolean) => void;
  ctx: RowContext;
}): JSX.Element {
  const open = !(folded ?? items.length > OPEN_UP_TO);
  const flip = (): void => {
    onFold(open);
  };
  const alerts = ctx.stage?.alerts ?? [];
  const flags = items.map((d) => flagOf(alerts, d.id));
  const worst = worstOf(flags.flatMap((f) => (f ? [f.level] : [])));
  return (
    <>
      <GroupHead kind={kind} items={items} open={open} worst={worst} flip={flip} />
      {open ? (
        items.map((d, i) => <PartRow key={d.id} d={d} ctx={ctx} flag={flags[i] ?? null} alone={items.length === 1} />)
      ) : (
        // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions -- a pointer shortcut: the group's heading button does the same by keyboard
        <li class="bld-fold" title="Show these parts" onClick={flip}>
          {countNames(items.map((d) => splitName(nameOf(d.spec)).title))}
        </li>
      )}
    </>
  );
}
