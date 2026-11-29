/* oxlint-disable import/max-dependencies -- the panel puts its parts together: one import for each */
import type { JSX, RefObject } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { debugOn } from '@/app/debugflag';
import { Icon } from '@/core/ui/kit/Icons';
import { specSheet } from '@/features/board/sim/buildspecs';
import type * as buildspecs from '@/features/board/sim/buildspecs';
import { getSpec } from '@/features/board/sim/specs';
import { groupByKind, plural } from './buildhud';
import type { Source } from './builddrag';
import { BuildAlerts } from './BuildAlerts';
import { BenchFoot } from './BuildMachineBench';
import { PartGroup } from './BuildMachineGroup';
import type * as machinegroup from './BuildMachineGroup';
import { ShellRows } from './BuildMachineShell';
import { BuildNet } from './BuildNet';
import { BuildStart } from './BuildStart';
import type * as buildmode3d from '../render/three/buildmode3d';

type Stage = buildmode3d.BuildStage;
type Device = Stage['board']['devices'][number];
type Sheet = ReturnType<typeof specSheet> | null;
type RowContext = machinegroup.RowContext;

const money = (n: number): string => `$${n.toLocaleString('en-US')}`;

interface MachineProps {
  stage: Stage | null;
  /** Counts up with every change of the machine: the list draws again. */
  rev: number | undefined;
  kinds: readonly string[];
  saved: buildspecs.SavedBuild[];
  setSaved: (s: buildspecs.SavedBuild[]) => void;
  busy: boolean;
  begin: (src: Source, e: PointerEvent, click: () => void) => void;
  selected: string | null;
  /** Open the benchmark screen. */
  onBench: () => void;
  /** The shelf shows this category (the case and the board are changed from there). */
  onShelf: (kind: string) => void;
  /** The machine was replaced by a start (a preset, a saved build, Empty, Full rig): what was done. */
  onStart: (line: string) => void;
  /** The tab is open (the panel shows) or shut to its tab. */
  open: boolean;
  onToggle: () => void;
}

/** The list's folds, by kind, and the row of the part picked on the stage: it opens its group and comes into view. */
function useFolds(devices: readonly Device[], selected: string | null) {
  const list = useRef<HTMLUListElement>(null);
  // a group's fold, by kind: the player's click decides; until then a group of more than a few folds
  const [folded, setFolded] = useState<Record<string, boolean>>({});
  const reveal = useRef(false);
  useEffect(() => {
    // oxlint-disable-next-line react/immutability -- an effect writes a ref the render does not read
    reveal.current = selected !== null && selected !== '';
    const d = devices.find((x) => x.id === selected),
      kind = d && getSpec(d.spec)?.kind;
    if (kind !== undefined) {
      setFolded((f) => (f[kind] === false ? f : { ...f, [kind]: false }));
    }
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- only a new pick opens its group: a change of the machine must not undo the player's fold
  }, [selected]);
  useEffect(() => {
    if (!reveal.current) {
      return;
    }
    const row = list.current?.querySelector('li.on');
    if (row) {
      // oxlint-disable-next-line react/immutability -- an effect writes a ref the render does not read
      reveal.current = false;
      row.scrollIntoView({ block: 'nearest' });
    }
  });
  const fold = (kind: string, to: boolean): void => {
    setFolded((f) => ({ ...f, [kind]: to }));
  };
  return { list, folded, fold };
}

/** The tab's own button: it opens and shuts the panel. */
function TabToggle({ sheet, open, onToggle }: { sheet: Sheet; open: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      class="bld-mtog"
      data-cue="ui_click"
      aria-expanded={open}
      title={open ? 'Shut the machine tab' : 'Open the machine tab'}
      onClick={onToggle}
    >
      <span class="bld-mtog-eye">{sheet ? `${plural(sheet.parts, 'part')} · ${money(sheet.budget)}` : 'Machine'}</span>
      <b>In the machine</b>
      <i aria-hidden="true" />
    </button>
  );
}

function Head({ sheet, shows, off, onClick }: { sheet: Sheet; shows: boolean; off: boolean; onClick: () => void }) {
  return (
    <header class="mode-head bld-head">
      <span class="bld-ht">
        <span class="mode-eyebrow">{sheet ? plural(sheet.parts, 'part') : 'Loading…'}</span>
        <b>In the machine</b>
      </span>
      <button
        type="button"
        class={`bld-startbtn ${shows ? 'on' : ''}`}
        aria-expanded={shows}
        disabled={off}
        title="Start again from a ready-made machine, or one you saved (Undo brings the old one back)"
        onClick={onClick}
      >
        <Icon name="layers" size={12} />
        <span>
          Start<span class="bld-from"> from</span>
        </span>
        <i class="bld-chev" aria-hidden="true" />
      </button>
    </header>
  );
}

/** What a list with no parts says. */
const NOTHING_FITTED: Record<buildspecs.Shown, [string, string]> = {
  nothing: ['Nothing on the stage yet', 'Pick a case from the shelf to bring it in.'],
  case: ['Nothing fitted yet', 'Fit a motherboard first: every other part plugs into it.'],
  machine: ['Nothing fitted yet', 'Drag a part from the shelf onto the PC.'],
};

function EmptyNote({ shown }: { shown: buildspecs.Shown }) {
  const [title, text] = NOTHING_FITTED[shown];
  return (
    <li class="bld-none">
      <b>{title}</b>
      <span>{text}</span>
    </li>
  );
}

interface ListProps {
  list: RefObject<HTMLUListElement | null>;
  shown: buildspecs.Shown;
  groups: { kind: string; items: Device[] }[];
  folded: Record<string, boolean>;
  fold: (kind: string, to: boolean) => void;
  ctx: RowContext;
  onShelf: (kind: string) => void;
}

function PartList({ list, shown, groups, folded, fold, ctx, onShelf }: ListProps) {
  const { stage, busy } = ctx;
  const snap = stage?.signals.snapshot.peek();
  return (
    <ul class="bld-list" ref={list} aria-label="Parts in the machine">
      {snap && <ShellRows snap={snap} shown={shown} onShelf={onShelf} />}
      {groups.map(({ kind, items }) => (
        <PartGroup
          key={kind}
          kind={kind}
          items={items}
          folded={folded[kind]}
          onFold={(to) => {
            fold(kind, to);
          }}
          ctx={ctx}
        />
      ))}
      {/* (until the stage is open the machine is not known: rows that wait, not a claim that the case is empty) */}
      {!stage &&
        [0, 1, 2, 3].map((i) => (
          <li class="bld-skel" key={i} aria-hidden="true" style={{ animationDelay: `calc(${i} * var(--d-med))` }} />
        ))}
      {stage && stage.signals.parts.value.length === 0 && <EmptyNote shown={shown} />}
      {/* (the OS, the router and the internet plan: not parts of the board, so they have rows of their own, and the link they make) */}
      {snap && <BuildNet stage={stage} snap={snap} busy={busy} onShelf={onShelf} />}
    </ul>
  );
}

/** The log of what was done. */
function History({ log }: { log: readonly string[] }) {
  if (log.length === 0) {
    return null;
  }
  return (
    <details class="bld-history">
      <summary>
        What was done <em>{log.length}</em>
      </summary>
      <ol class="bld-log">
        {log.slice(-12).map((l, i) => (
          // oxlint-disable-next-line react/no-array-index-key -- a log line has no id of its own, and lines repeat
          <li key={i}>{l}</li>
        ))}
      </ol>
    </details>
  );
}

/** What the stage holds, as the panel reads it. Until it is open: no parts, and a whole machine is assumed. */
function readMachine(stage: Stage | null, kinds: readonly string[]) {
  const devices = stage ? stage.signals.parts.value : [];
  const snap = stage?.signals.snapshot.peek();
  // (a bare case has no motherboard in it, and an empty stage has no case: the game's own, with no parts, are held aside and do not count)
  const shown = stage?.shown.value ?? 'machine';
  const sheet = snap
    ? specSheet({ boardTier: snap.boardTier, caseTier: snap.caseTier, specs: devices.map((d) => d.spec), shown })
    : null;
  return { devices, groups: groupByKind(devices, kinds), shown, sheet };
}

/**
 * The right panel: what is in the machine, by kind with its price (a group of more than three folds to one line), the way to start again (the
 * "Start from" button opens `BuildStart`; an empty machine shows it at once), what is wrong with it (`BuildAlerts`, at the top, and a mark on the row of
 * each part it is about), and the benchmark at the foot. A row outlines its part on the stage while the pointer is on it, a click picks the part, and a
 * drag takes it out (drop it on the shelf), as the part itself does on the stage.
 */
export function BuildMachine(props: MachineProps): JSX.Element {
  const { stage, busy, selected, open, onShelf } = props;
  void props.rev;
  const { devices, groups, shown, sheet } = readMachine(stage, props.kinds);
  const { list, folded, fold } = useFolds(devices, selected);
  // the starting points: the player's click decides; until then they show for an empty machine and are folded away for one with parts
  const [startOpen, setStartOpen] = useState<boolean | null>(null);
  const showStart = Boolean(stage) && (startOpen ?? devices.length === 0);
  const off = busy || !stage;
  const ctx = { stage, busy, selected, begin: props.begin };
  // (the log is for whoever debugs: `?debug` in the address)
  const log = debugOn(globalThis.location.search) ? (stage?.status.value.log ?? []) : [];

  return (
    <aside class={`bld-inst mode-panel ${open ? 'open' : 'closed'}`} data-cue="ui_panel_open">
      <TabToggle sheet={sheet} open={open} onToggle={props.onToggle} />
      <Head
        sheet={sheet}
        shows={showStart}
        off={off}
        onClick={() => {
          setStartOpen(!showStart);
        }}
      />
      {showStart && (
        <BuildStart
          stage={stage}
          saved={props.saved}
          setSaved={props.setSaved}
          off={off}
          hasParts={devices.length > 0}
          done={(line) => {
            setStartOpen(null);
            props.onStart(line);
          }}
        />
      )}
      {/* what is wrong with the machine (a part it is about is marked in its row; the list is at the top) */}
      <BuildAlerts stage={stage} alerts={stage ? stage.alerts : []} />
      <PartList list={list} shown={shown} groups={groups} folded={folded} fold={fold} ctx={ctx} onShelf={onShelf} />
      {stage && <BenchFoot stage={stage} busy={busy} onOpen={props.onBench} />}
      <History log={log} />
    </aside>
  );
}
