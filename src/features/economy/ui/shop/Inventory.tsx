/* oxlint-disable import/max-dependencies -- the bar and the shelf compose their buttons, tiles and signals here */
import type { JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { InventorySnap, Snapshot } from '@/worker/game/game';
import { selected } from '@/app/hover';
import { dragging, highlight, overInventory } from '@/app/interaction';
import * as uiLogic from '@/core/ui/logic';
import { Icon } from '@/core/ui/kit/Icons';
import { StatCard } from './StatCard';
import { kindIcon, kindLabel } from './shopdata';
import { fitTarget, inventoryKind, inventoryOpen, toggleInventory } from '@/core/ui/state';
import { AlmanacButton, InventoryButton, LogButton, OsButton, ShopButton } from './DockButtons';
import { LensBranch } from './LensBranch';
import { Tile } from './InventoryTile';

/** The bottom bar: the inventory button sits where the shelf opens, so the button and its shelf are never far apart. */
export function InventoryBar({ s }: { s: Snapshot }): JSX.Element {
  // one glass bar in three groups: what the player owns and buys, the lenses on the machine, the references and monitors
  return (
    <div class="invbar">
      <div class="dockbar" role="toolbar" aria-label="Panels">
        <InventoryButton s={s} />
        <ShopButton />
        <i class="dock-sep" aria-hidden="true" />
        <LensBranch s={s} />
        <i class="dock-sep" aria-hidden="true" />
        <AlmanacButton />
        <LogButton />
        <OsButton s={s} />
      </div>
    </div>
  );
}

/** How long the pointer rests on a tile before its stats open (a tiny delay: passing over tiles does not flash cards). */
const HOVER_MS = 380;

/** The tile the pointer rested on, and the setter the tiles call. */
function useRestingHover(): [string | null, (id: string | null) => void] {
  const [hover, setHover] = useState<string | null>(null);
  const timerRef = useRef(0);
  const onHover = (id: string | null): void => {
    globalThis.clearTimeout(timerRef.current);
    if (id === null) {
      setHover(null);
    } else {
      timerRef.current = globalThis.setTimeout(() => {
        setHover(id);
      }, HOVER_MS);
    }
  };
  useEffect(
    () => () => {
      globalThis.clearTimeout(timerRef.current);
    },
    [],
  );
  return [hover, onHover];
}

/** The part whose stats show in the side card: the one the pointer rested on, else the selected one. */
function infoPart(s: Snapshot, hover: string | null): InventorySnap | undefined {
  const sel = selected.value;
  const id = hover ?? (sel?.startsWith('inv:') === true ? sel.slice(4) : null);
  return id === null ? undefined : s.inventory.find((x) => x.id === id);
}

function InfoCard({ s, info }: { s: Snapshot; info: InventorySnap }): JSX.Element {
  const text = info.installable ? 'Fits: drag it onto a socket' : (info.reason ?? 'Nothing to fit it to right now');
  return (
    <aside class="card inv-info" aria-label={`${info.name} stats`}>
      <StatCard s={s} specId={info.spec} fit={{ ok: info.installable, text }} />
    </aside>
  );
}

/** What the shelf shows: selecting something on the PC narrows it to what fits there; a kind chip narrows it by hand. */
function shelfView(s: Snapshot): { fitLabel: string | null; shown: InventorySnap[] } {
  const fit = fitTarget.value === null ? null : uiLogic.fitFilterFor(fitTarget.value, s);
  const fitting = fit ? s.inventory.filter((it) => uiLogic.fitsFilter(fit, it)) : [];
  if (fit && fitting.length > 0) {
    return { fitLabel: fit.label, shown: fitting };
  }
  const kind = inventoryKind.value;
  return { fitLabel: null, shown: kind === null ? s.inventory : s.inventory.filter((it) => it.kind === kind) };
}

function FitChip({ label }: { label: string }): JSX.Element {
  return (
    <span class="inv-fit">
      <span class="chip ok" title={`Only the parts that fit ${label}`}>
        <Icon name="check" size={11} /> Fits {label}
      </span>
      <button
        type="button"
        class="link"
        data-cue="ui_click"
        onClick={() => {
          fitTarget.value = null;
        }}
      >
        Show all
      </button>
    </span>
  );
}

function KindChips({ s }: { s: Snapshot }): JSX.Element | null {
  const kind = inventoryKind.value;
  const kinds = uiLogic.inventoryGroups(s.inventory).map((g) => g.k);
  if (kinds.length <= 1) {
    return null;
  }
  return (
    // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- a fieldset brings its own box styles
    <span class="inv-chips" role="group" aria-label="Filter by kind">
      <button
        type="button"
        class={kind === null ? 'on' : ''}
        data-cue="ui_tab_switch"
        aria-pressed={kind === null}
        onClick={() => {
          inventoryKind.value = null;
        }}
      >
        All
      </button>
      {kinds.map((k) => (
        <button
          type="button"
          key={k}
          class={`ic ${kind === k ? 'on' : ''}`}
          data-cue="ui_tab_switch"
          aria-pressed={kind === k}
          aria-label={kindLabel(k)}
          title={kindLabel(k)}
          onClick={() => {
            inventoryKind.value = kind === k ? null : k;
          }}
        >
          <Icon name={kindIcon(k)} size={12} /> <span>{kindLabel(k)}</span>
        </button>
      ))}
    </span>
  );
}

function InventoryHead({ s, fitLabel }: { s: Snapshot; fitLabel: string | null }): JSX.Element {
  return (
    <header class="inv-head">
      <span class="inv-title">
        <Icon name="box" size={15} /> Inventory <b>{s.inventory.length}</b>
      </span>
      {fitLabel === null ? <KindChips s={s} /> : <FitChip label={fitLabel} />}
      <button
        type="button"
        class="close"
        data-cue="ui_panel_close"
        aria-label="Close inventory"
        title="Close"
        onClick={toggleInventory}
      >
        <Icon name="close" size={12} />
      </button>
    </header>
  );
}

function EmptyShelf(): JSX.Element {
  return (
    <div class="inv-empty mute">
      <div class="inv-group ghost" aria-hidden="true">
        <div class="inv-gname">&nbsp;</div>
        <div class="tile">
          <div class="tart" />
          <span class="tname">&nbsp;</span>
          <span class="tmeta" />
        </div>
      </div>
      <span class="inv-msg">No spare parts. Buy one in the shop.</span>
    </div>
  );
}

/** One tile per stack of identical parts, with its place in the swap queue (0: not queued). */
function stackTile(s: Snapshot, st: uiLogic.Stack<InventorySnap>, onHover: (id: string | null) => void): JSX.Element {
  const at = s.pendingSwaps.findIndex((p) => st.items.some((x) => x.id === p.invId));
  return (
    <Tile
      key={st.spec}
      st={st}
      pulse={st.items.some((x) => highlight.value.includes(`inv:${x.id}`))}
      queued={at + 1}
      queuedId={s.pendingSwaps[at]?.invId}
      active={st.items.some((x) => selected.value === `inv:${x.id}`)}
      onHover={onHover}
    />
  );
}

/** The parts grouped by kind. */
function Groups({
  s,
  shown,
  onHover,
}: {
  s: Snapshot;
  shown: InventorySnap[];
  onHover: (id: string | null) => void;
}): JSX.Element {
  return (
    <div class="inv-groups">
      {uiLogic.inventoryGroups(shown).map((g) => (
        <div class="inv-group" key={g.k}>
          <div class="inv-gname" title={kindLabel(g.k)}>
            <Icon name={kindIcon(g.k)} size={12} /> {kindLabel(g.k)}
          </div>
          <div class="inv-tiles">{uiLogic.stackItems(g.items).map((st) => stackTile(s, st, onHover))}</div>
        </div>
      ))}
    </div>
  );
}

/**
 * The inventory shelf: a large glass panel docked at the bottom (or at the right on tall screens, see ui.css), parts
 * grouped by kind. It collapses while a part is being dragged (`dragging` is written by the renderer), so the board is
 * visible for the drop; it keeps its layout space so nothing re-flows under the pointer.
 */
export function InventoryPanel({ s }: { s: Snapshot }): JSX.Element | null {
  const [hover, onHover] = useRestingHover();
  const lifted = dragging.value?.fromBoard === true;
  // a part lifted off the board is dropped on the shelf: it opens, and stays in view
  useEffect(() => {
    if (lifted) {
      inventoryOpen.value = true;
    }
  }, [lifted]);
  if (!inventoryOpen.value) {
    return null;
  }
  const away = dragging.value?.kind === 'part' && !lifted;
  const { fitLabel, shown } = shelfView(s);
  const info = infoPart(s, hover);
  return (
    <section
      class={`inv ${away ? 'away' : ''} ${lifted ? 'drop' : ''} ${lifted && overInventory.value ? 'over' : ''}`}
      data-cue="ui_panel_open"
      aria-label="Inventory"
    >
      {info && !away && <InfoCard s={s} info={info} />}
      <InventoryHead s={s} fitLabel={fitLabel} />
      {s.inventory.length === 0 ? <EmptyShelf /> : <Groups s={s} shown={shown} onHover={onHover} />}
    </section>
  );
}
