/* oxlint-disable import/max-dependencies -- the screen puts its parts together: one import for each */
import type { JSX } from 'preact';
import { useRef, useState } from 'preact/hooks';
import { buildOpen } from '@/core/ui/state';
import type { SavedBuild } from '@/features/board/sim/buildspecs';
import { Icon } from '@/core/ui/kit/Icons';
import { STUDIO_KINDS } from '@/features/economy/ui/shop/shopdata';
import { NET_KINDS } from '@/features/board/sim/buildnet';
import { BuildMachine } from './BuildMachine';
import { BuildShelf } from './BuildShelf';
import { Foot, ViewOptions } from './BuildBars';
import { CableTip, Ghost } from './BuildGhost';
import { BuildPointed, BuildSheets } from './BuildOverlays';
import { Readout } from './BuildReadout';
import { stageHint } from './buildhint';
import { useFraming, useNotes, usePanes, usePhone, useSheets, useShelfKind } from './buildhooks';
import { useStageOpen } from './buildstage';
import type * as buildstage from './buildstage';
import { useBuildDrag } from './builddrag';
import { savedBuilds } from './savedbuilds';

type Stage = buildstage.Stage;

// BUILD MY PC (main menu): the machine alone on a stage. A free sandbox: no inventory, no money. The shelf on the left holds every catalogue part,
// unlimited. The machine answers as the game's board does: the part under the pointer is outlined and named, a click picks it (its card opens beside
// it), a click on the shut side panel opens it. Drag a part onto the PC: the sockets it fits light up, and it fits the one it lands on. Drag a part off
// the PC onto the shelf to take it out (with everything in its way; the order is `sim/removal.ts`). Styles: ui.css (the Build my PC section).
// Keys as the game's (`buildkeys.ts`): O the side panel, P and A the overlays. Also F focus, R reset, Delete take out, Ctrl+Z / Ctrl+Y, Escape lets go, then leaves.
// The benchmark (the summary's button, or the right panel's card) is a sheet over the stage (`BuildBench.tsx`): while it is open the stage's keys wait and Escape closes it first.
// The machine runs on the stage: the power bar at the foot (`BuildBars.tsx` `RunBar`) switches it on and off and sets its speed, the case's own button does the same, a cable's
// plug is pulled and plugged by hand (the stage's hand, as the game's), and the OS sheet (`BuildOs.tsx`: the game's OS window, and the OS to install) is a sheet like the benchmark's.

/** The shelf's categories, in the order the Gallery and the shop list them (the monitor stands on the desk, not in the case), then the network: the OS, the router and the internet plan. */
const KINDS = [
  ...STUDIO_KINDS.filter((k) => k !== 'display' && !(NET_KINDS as readonly string[]).includes(k)),
  ...NET_KINDS,
];

/** The screen's state: the panes, the sheets, the notes, the drag, and the stage that opens with it. */
function useBuildScreen() {
  const open = buildOpen.value;
  const phone = usePhone();
  const panes = usePanes();
  const [machineOpen, setMachineOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const shelf = useRef<HTMLElement>(null);
  // the stage for the handlers, which outlive the render they were made in
  const stageRef = useRef<Stage | null>(null);
  const [saved, setSaved] = useState<SavedBuild[]>(() => savedBuilds());
  const sheets = useSheets();
  const notes = useNotes(stageRef);
  const { drag, begin, cancel, air } = useBuildDrag({ stage: stageRef, host, shelf, note: notes.note });
  const run = { host, stageRef, drag: { begin, cancel, air }, sheets, leave: notes.clear };
  const { stage, parts, failed } = useStageOpen(open, run);
  const st = stage?.status.value;
  const shown = stage?.shown.value ?? 'machine';
  const shelfKind = useShelfKind(shown);
  useFraming(root, host, stage);
  // (a run tick changes only this and the ticks: the alerts, the row marks and the link line read plain getters, so the tree follows it)
  void stage?.state.value;
  return {
    open,
    phone,
    panes,
    machineOpen,
    setMachineOpen,
    root,
    host,
    shelf,
    stageRef,
    saved,
    setSaved,
    sheets,
    notes,
    drag,
    begin,
    stage,
    parts,
    failed,
    shown,
    shelfKind,
    rev: stage?.signals.revision.value,
    busy: Boolean(st?.busy),
  };
}

type Screen = ReturnType<typeof useBuildScreen>;

/** What the shelf takes from the screen. */
function shelfProps({ shelf, parts, shelfKind, busy, drag, begin, stageRef }: Screen) {
  const fit = (item: string): void => {
    void stageRef.current?.fit(item);
  };
  return {
    shelf,
    parts,
    busy,
    fit,
    ...shelfKind,
    press: (t: { item: string; spec: string; name: string }, e: PointerEvent) => {
      begin({ from: 'shelf', ...t }, e, () => {
        fit(t.item);
      });
    },
    taking: drag?.from === 'machine',
    over: drag?.over === 'bin',
    lift: Boolean(drag),
  };
}

/** What the machine's list takes from the screen. */
function machineProps(v: Screen) {
  const { stage, rev, saved, setSaved, busy, begin, shelfKind, notes, machineOpen } = v;
  return {
    stage,
    rev,
    saved,
    setSaved,
    busy,
    begin,
    selected: stage?.selected.value ?? null,
    onBench: () => {
      v.sheets.setBench(true);
    },
    onShelf: shelfKind.setKind,
    onStart: notes.say,
    open: machineOpen,
    onToggle: () => {
      v.setMachineOpen((o) => !o);
    },
  };
}

function LoadNote({ stage, failed }: { stage: Stage | null; failed: boolean }) {
  return (
    <>
      {!stage && !failed && (
        // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- an output element is inline: the note keeps its box
        <div class="bld-note mute" role="status">
          <span class="bld-wait">
            <i class="starting-ring" aria-hidden="true" />
            Loading the workshop…
          </span>
        </div>
      )}
      {failed && <div class="bld-note mute">3D is not available here.</div>}
    </>
  );
}

function Back() {
  return (
    <button
      type="button"
      class="bld-back"
      data-cue="ui_panel_close"
      title="Back to the game (Esc)"
      onClick={() => {
        buildOpen.value = false;
      }}
    >
      <Icon name="prev" size={12} />
      Back<em>Esc</em>
    </button>
  );
}

/** The foot, with the line it shows and what that line offers: Undo after a start, or a dismiss on a refusal. */
function ScreenFoot({ v }: { v: Screen }) {
  const { stage, failed, drag, shown, notes, sheets, panes } = v;
  const picked = stage?.selected.value ?? null;
  const { hint, flash, refused } = stageHint({ stage, failed, drag, said: notes.said, picked, shown });
  const warned = refused !== null && refused !== '';
  const undo =
    !warned && flash !== null && flash !== '' && stage
      ? () => {
          void stage.undo();
        }
      : undefined;
  return (
    <Foot
      stage={stage}
      hint={hint}
      undo={undo}
      warn={
        warned && stage
          ? () => {
              stage.clearRefusal();
            }
          : undefined
      }
      onOs={() => {
        sheets.setOsSheet(true);
      }}
      pane={panes.pane}
      onPane={panes.choosePane}
    />
  );
}

/** What lies over the stage: the sheets, the picked part's card, the hover line, what the pointer holds and the toast. */
function ScreenOverlays({ v, avoid }: { v: Screen; avoid: () => (HTMLElement | null)[] }) {
  const { stage, drag, busy, phone, root, sheets, shown } = v;
  const { toast } = v.notes;
  const foot = () => root.current?.querySelector<HTMLElement>('.bld-foot') ?? null;
  return (
    <>
      {stage && <BuildSheets stage={stage} sheets={sheets} />}
      {stage && (
        <BuildPointed
          stage={stage}
          picked={stage.selected.value ?? null}
          covered={Boolean(drag) || sheets.bench || sheets.osSheet}
          busy={busy}
          avoid={avoid}
          sheet={phone ? foot : undefined}
        />
      )}
      {stage && <CableTip stage={stage} />}
      {drag && <Ghost drag={drag} shown={shown} />}
      {toast && (
        // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- an output element is inline: the toast keeps its box
        <div class="bld-toast" role="status" style={{ left: `${toast.x}px`, top: `${toast.y}px` }}>
          {toast.text}
        </div>
      )}
    </>
  );
}

export function BuildMode(): JSX.Element | null {
  const v = useBuildScreen();
  if (!v.open) {
    return null;
  }
  const { stage, drag, phone, root } = v;
  // the bottom box: on the phone the dock is `display: contents` and has no box, so the bottom bar (`.bld-foot`) stands for it
  const bottom = phone ? '.bld-foot' : '.bld-dock';
  const avoid = () =>
    ['.bld-bin', '.bld-inst', '.bld-read', bottom, '.bld-lens'].map(
      (q) => root.current?.querySelector<HTMLElement>(q) ?? null,
    );

  return (
    <div
      class="build mode bld-tabs"
      data-cue="ui_panel_open"
      data-layout={phone ? 'phone' : 'desk'}
      data-pane={v.panes.pane}
      data-shelf={v.panes.shelfOpen ? 'open' : 'shut'}
      data-machine={v.machineOpen ? 'open' : 'shut'}
      // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- a dialog element brings its own box styles and stays shut without showModal
      role="dialog"
      aria-modal="true"
      aria-label="Build my PC"
      ref={root}
    >
      <div class={`bld-host ${drag?.over === 'stage' ? 'drop' : ''}`} ref={v.host} />
      <LoadNote stage={stage} failed={v.failed} />
      {/* oxlint-disable-next-line react/jsx-props-no-spreading -- the shelf's props come from one helper over the screen's state */}
      <BuildShelf kinds={KINDS} {...shelfProps(v)} />
      <Back />
      {stage && <Readout stage={stage} rev={v.rev} />}
      <ViewOptions
        ready={Boolean(stage)}
        stage={stage}
        onBench={() => {
          v.sheets.setBench(true);
        }}
      />
      {/* oxlint-disable-next-line react/jsx-props-no-spreading -- the list's props come from one helper over the screen's state */}
      <BuildMachine kinds={KINDS} {...machineProps(v)} />
      <ScreenFoot v={v} />
      <ScreenOverlays v={v} avoid={avoid} />
    </div>
  );
}
