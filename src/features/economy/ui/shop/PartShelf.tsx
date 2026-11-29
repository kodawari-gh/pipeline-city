import type { ComponentChildren, JSX, RefObject } from 'preact';
import { useMemo, useRef } from 'preact/hooks';
import { PartArt } from './PartArt';
import { ShelfRail } from './ShelfRail';
import { useCurrentTileInView, useRailFit } from './shelfScroll';
import { kindLabel, pips, priceOf } from './shopdata';

/** A part the shelf lists: its catalogue id, name, kind (the rail's category) and tier. */
export interface ShelfPart {
  id: string;
  name: string;
  kind: string;
  tier: number;
}

const money = (n: number): string => (n <= 0 ? 'free' : `$${n.toLocaleString('en-US')}`);

function TileBody({ p, lit, price }: { p: ShelfPart; lit: number; price: number | null }): JSX.Element {
  return (
    <>
      <span class="bld-art">
        <PartArt id={p.id} fill label={p.name} />
      </span>
      <span class="bld-tname">{p.name}</span>
      <span class="bld-tmeta">
        {/* oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- the span and its styles stay */}
        <span class="bld-pips" role="img" aria-label={`Tier ${p.tier}`}>
          {Array.from({ length: 5 }, (_, i) => (
            <i key={i} class={i < lit ? 'on' : ''} />
          ))}
        </span>
        {price !== null && <span class="bld-price">{money(price)}</span>}
      </span>
    </>
  );
}

/** What a tile does: the screen's own. */
interface TileActions {
  /** The part the screen shows now (its tile is lit, and kept in view). */
  current?: string;
  /** The tiles are out of reach for the moment (a step of the machine plays). */
  dim?: boolean;
  /** A tile's tooltip. */
  tip: (p: ShelfPart) => string;
  /** The pointer goes down on a tile (button 0): the screen starts what a press does. */
  onPress?: (p: ShelfPart, e: PointerEvent) => void;
  /** Enter or Space on a focused tile, and a click when `onPress` is not given. */
  onActivate: (p: ShelfPart) => void;
}

interface PartShelfProps extends TileActions {
  shelf?: RefObject<HTMLElement | null> | undefined;
  /** More classes for the panel (Build my PC's drop zone marks). */
  class?: string;
  eyebrow: string;
  title: string;
  kinds: readonly string[];
  parts: readonly ShelfPart[];
  /** The chosen category, or `all` when the rail offers that. */
  kind: string;
  setKind: (k: string) => void;
  /** The rail starts with an "all parts" button. */
  all?: boolean;
  /** The rail of kinds (off where the kinds are a list of their own beside the shelf, as the Gallery's spine is). */
  rail?: boolean;
  /** Over the panel (Build my PC's drop note). */
  children?: ComponentChildren;
}

/** A tile's pointer handlers: with `onPress` the press starts it, else the click does. */
function pointerHandlers(
  p: ShelfPart,
  { dim = false, onPress, onActivate }: TileActions,
): { press?: (e: PointerEvent) => void; click?: () => void } {
  if (onPress) {
    return {
      press: (e) => {
        if (e.button === 0 && !dim) {
          onPress(p, e);
        }
      },
    };
  }
  return {
    click: () => {
      if (!dim) {
        onActivate(p);
      }
    },
  };
}

/** One tile of the shelf; `top` is the highest tier of its kind. */
function ShelfTile({ p, top, actions }: { p: ShelfPart; top: number; actions: TileActions }): JSX.Element {
  const { current, dim = false, tip, onActivate } = actions;
  const on = current === p.id;
  const { press, click } = pointerHandlers(p, actions);
  return (
    <div
      // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- the div and its styles stay
      role="button"
      tabIndex={0}
      data-item={p.id}
      class={`bld-tile ${on ? 'on' : ''} ${dim ? 'dim' : ''}`}
      aria-disabled={dim}
      aria-pressed={current === undefined ? undefined : on}
      title={tip(p)}
      onPointerDown={press}
      onClick={click}
      onKeyDown={(e) => {
        if ((e.key === 'Enter' || e.key === ' ') && !dim) {
          e.preventDefault();
          onActivate(p);
        }
      }}
    >
      <TileBody p={p} lit={pips(p.tier, top)} price={priceOf(p.id)} />
    </div>
  );
}

/** One kind's tiles under its heading and count. */
function ShelfSection({
  kind,
  count,
  parts,
  top,
  actions,
}: {
  kind: string;
  count: number;
  parts: readonly ShelfPart[];
  top: number;
  actions: TileActions;
}): JSX.Element {
  return (
    <section>
      <div class="bld-sub">
        {kindLabel(kind)} <span class="mute">{count}</span>
      </div>
      <div class="bld-tiles">
        {parts
          .filter((p) => p.kind === kind)
          .map((p) => (
            <ShelfTile key={p.id} p={p} top={top} actions={actions} />
          ))}
      </div>
    </section>
  );
}

/**
 * The studio's shelf, the left panel of both studio screens (the Gallery and Build my PC): a rail of categories (an icon and a short name each; the full
 * name and the count in its tooltip), then the tiles of the chosen category (or of all, under their headings): the part's picture, its name, its tier as pips and its price. What a tile does
 * is the screen's: the Gallery's click shows the part (`current` is the one shown), Build my PC's press starts a drag (`onPress`) and Enter fits it
 * (`onActivate`). Styles: ui.css (the shelf, `.bld-*`).
 */
export function PartShelf(props: PartShelfProps): JSX.Element {
  const { shelf, class: cls = '', eyebrow, title, kinds, parts, kind, setKind, children } = props;
  const { all = false, rail = true, current } = props;
  const list = useRef<HTMLDivElement>(null);
  const railBox = useRef<HTMLDivElement>(null);
  const count = (k: string): number => parts.filter((p) => p.kind === k).length;
  // (the top tier of each kind: a tile's pips are its tier against it)
  const top = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of parts) {
      m.set(p.kind, Math.max(m.get(p.kind) ?? 0, p.tier));
    }
    return m;
  }, [parts]);
  const shown = kind === 'all' ? kinds : [kind];
  // the rail's tag that is chosen: the desk's flyout hangs beside it (`--sel`, ui.css)
  const sel = Math.max(0, (all ? ['all', ...kinds] : [...kinds]).indexOf(kind));
  useCurrentTileInView(list, current, kind);
  useRailFit(railBox, kind, rail);

  return (
    <aside class={`bld-bin mode-panel ${cls}`} ref={shelf ?? null} style={{ '--sel': String(sel) }}>
      <header class="mode-head">
        <span class="mode-eyebrow">{eyebrow}</span>
        <b>{title}</b>
      </header>
      <div class="bld-shelf">
        {rail && (
          <ShelfRail
            box={railBox}
            kinds={kinds}
            all={all}
            kind={kind}
            setKind={setKind}
            count={count}
            total={parts.length}
          />
        )}
        <div class="bld-parts" aria-label="Parts" ref={list}>
          {shown.map((k) => (
            <ShelfSection key={k} kind={k} count={count(k)} parts={parts} top={top.get(k) ?? 0} actions={props} />
          ))}
        </div>
      </div>
      {children}
    </aside>
  );
}
