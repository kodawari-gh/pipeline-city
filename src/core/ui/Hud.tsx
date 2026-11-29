/* oxlint-disable import/max-dependencies -- the HUD puts every panel of the game on the screen */
// oxlint-disable-next-line import/no-unassigned-import -- the styles of the HUD
import './ui.css';
import type { JSX } from 'preact';
import { useEffect } from 'preact/hooks';
import { booted } from '../../app/boot';
import { leaving, snapshot, starting, zoomSlowdown } from '../../app/store';
import { fmtMoney, fmtTicks } from './logic';
import { Icon } from './kit/Icons';
import { PowerBill } from '../../features/economy/ui/progress/PowerBill';
import { InventoryBar, InventoryPanel } from '../../features/economy/ui/shop/Inventory';
import { PickerCard } from '../../features/economy/ui/shop/PickerCard';
import { Stats } from './panels/Stats';
import { NetDock } from '../../features/network/ui/NetPanel';
import { OsModal } from '../../features/os/ui/OsPanel';
import { Tooltip } from './kit/Hover';
import { Notice, Toasts } from './panels/Toasts';
import { watchPanelCues } from './panelCues';
import { NewGameScreen } from './panels/NewGame';
import { MainMenu } from './panels/MainMenu';
import * as pausedPanel from './panels/Paused';
import { LoadConfirm } from './panels/LoadConfirm';
import { Controls } from './panels/Controls';
import { SandboxJobs } from '../../features/sandbox/ui/SandboxJobs';
import { SandboxTools } from '../../features/sandbox/ui/SandboxTools';
import { LevelBar, LevelUpModal, MilestoneScreen } from '../../features/economy/ui/progress/Levels';
import { BuildMode, Gallery, Shop } from '../../features/economy/ui/shop/Shop';
import { TutorialCard } from '../../features/tutorial/ui/TutorialCard';
import { TracePanel } from '../../features/cpu/ui/TracePanel';
import { AlmanacPanel } from '../../features/jobs/ui/AlmanacPanel';
import { LogPanel } from './panels/LogPanel';
import { CrashPanel } from './panels/CrashPanel';
import { SettingsScreen } from './panels/Settings';
import { NetChipButton, PhaseChip, Reputation } from './HudChips';
import { PAUSED_FEATURES } from './hudFeatures';
import { InsetReporter } from './HudInsets';
import { MenuKeys, PauseKey } from './HudKeys';
import { lit } from './hudLit';
import { SpeedControl } from './HudSpeed';
import { gameMenuOpen, osOpen, toggleOs, statsOpen, toggleStats } from './state';

type Snap = NonNullable<typeof snapshot.value>;

/**
 * The game's name over the live board before a game, where the boot screen had it (index.html): it stays as that screen fades. It fades out
 * as the game starts, and stays in the page for that (the HUD keeps the same element).
 */
function Title({ on, quick = false }: { on: boolean; quick?: boolean }) {
  // `quick`: a studio screen covers the room, and the name must not show through it as it fades
  return (
    <div class={`title ${on ? '' : 'gone'} ${quick ? 'quick' : ''}`} aria-hidden={!on}>
      Pipeline City
    </div>
  );
}

/** Zoomed in, the machine is shown in slow motion so a block can be followed: a line under the rail says so, and how to get the full pace back. */
function SlowNote() {
  const slow = zoomSlowdown.value;
  return slow < 0.97 ? (
    <div
      class="slow-note"
      // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- an output element brings no box of its own: the element stays
      role="status"
    >
      Slow motion {Math.round(slow * 100)}% <span class="mute">zoomed in · zoom out for full pace</span>
    </div>
  ) : null;
}

/** OS chip: appears once an OS is installed. Opens the OS panel (resource monitor, spool settings). */
function OsChipButton({ s }: { s: Snap }) {
  if (!s.os) {
    return null;
  }
  return (
    <button
      type="button"
      class="chip idle"
      data-cue="ui_click"
      data-cue-next="ui_transition_in"
      title="The operating system: resource monitor, job queue and apps"
      aria-pressed={osOpen.value}
      onClick={toggleOs}
    >
      <Icon name="layers" size={12} /> OS {s.os.spool.used}/{s.os.spool.slots}
    </button>
  );
}

/** What "Starting…" says to do next: wait a few seconds, and reload when nothing comes (a worker that fails shows its own notice, `store.ts`). */
const STARTING_HINT = 'This takes a few seconds. If nothing happens, reload the page.';

/** A game is starting (the worker boots): this stands where the menu was, so the click is seen at once. The ring turns on the compositor, so it turns while the page works. */
function Starting({ text = 'Starting…', hint }: { text?: string; hint?: string }) {
  return (
    <div
      class="starting"
      // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- an output element brings no box of its own: the element stays
      role="status"
      aria-live="polite"
    >
      <i class="starting-ring" aria-hidden="true" />
      <span class="starting-text">
        {text}
        {hint !== undefined && hint !== '' && <small class="starting-hint">{hint}</small>}
      </span>
    </div>
  );
}

// The parts below are plain functions, not components: the element tree stays flat, so what the two screens of `Hud` share keeps its state.

/** Before the first snapshot: the main menu (or the "Starting…" note) and what shows over it. */
function bootScreen(ready: boolean) {
  return (
    <>
      {starting.value ? (
        <Starting text={ready ? 'Starting…' : 'Getting the room ready…'} hint={STARTING_HINT} />
      ) : (
        <MainMenu ready={ready} />
      )}
      <NewGameScreen />
      {ready && (
        <>
          <Gallery />
          <BuildMode />
        </>
      )}
      <LoadConfirm />
      <div class="stack over-menu">
        <Notice />
      </div>
    </>
  );
}

/** The left tab. What the player earns and spends, then what the machine is doing, then (a sandbox) its tools: three groups with a hairline between. */
function leftTab(s: Snap) {
  return (
    <div class="hud-side hud-left">
      <div class="hud-grp hud-econ">
        <div class={`money ${lit('money')}`} data-hud="money" title="Money. Finish client keys to earn more.">
          {s.sandbox ? '∞' : fmtMoney(s.money)}
        </div>
        <span class="time" title="Game time">
          {fmtTicks(s.baseTick)}
        </span>
        <Reputation s={s} />
        <PowerBill s={s} />
      </div>
      <i class="hud-sep" aria-hidden="true" />
      <div class="hud-grp hud-sys">
        <PhaseChip s={s} />
        <NetChipButton s={s} />
        <OsChipButton s={s} />
      </div>
      {s.sandbox && (
        <>
          <i class="hud-sep" aria-hidden="true" />
          <div
            class="hud-grp hud-sbx"
            // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- a fieldset brings its own box styles
            role="group"
            aria-label="Sandbox"
          >
            <SandboxTools s={s} />
            <SandboxJobs s={s} />
          </div>
        </>
      )}
    </div>
  );
}

function rightTab() {
  const menuOpen = gameMenuOpen.value;
  return (
    <div class="hud-side hud-right">
      <SpeedControl />
      <div class="menu">
        <button
          type="button"
          class={`icon ${menuOpen ? 'on' : ''}`}
          data-cue="silent"
          aria-expanded={menuOpen}
          aria-haspopup="menu"
          aria-label="Menu"
          title="Menu (Esc)"
          onClick={() => {
            gameMenuOpen.value = !menuOpen;
          }}
        >
          <Icon name="menu" size={14} />
        </button>
      </div>
      <SlowNote />
    </div>
  );
}

function topBar(s: Snap) {
  return (
    <header class="hud">
      {leftTab(s)}
      {/* (a sandbox pins the rules level: its Jobs button says it, so the bar has no second pill for it) */}
      {!s.sandbox && (
        <div class={`hud-side hud-center ${lit('level')}`} data-hud="level">
          <LevelBar s={s} />
        </div>
      )}
      {rightTab()}
    </header>
  );
}

function statsDock() {
  return (
    <aside class="dock" aria-label="Stats">
      <button type="button" class="close" data-cue="ui_panel_close" aria-label="Close stats" onClick={toggleStats}>
        <Icon name="close" size={11} />
      </button>
      <Stats />
    </aside>
  );
}

function cardStack(s: Snap) {
  return (
    <div class="stack">
      <Notice />
      <Toasts />
      <TutorialCard />
      <InventoryPanel s={s} />
      <InventoryBar s={s} />
    </div>
  );
}

export function Hud(): JSX.Element {
  const s = snapshot.value;
  useEffect(() => watchPanelCues(), []);
  // (the menu shows over the boot screen while the world loads, app/boot.ts: what needs the 3D world waits for `booted`, and a game chosen
  // meanwhile starts when the screen goes, `startSim`)
  // (a game that is starting stands in place of the menu; the notice shows a refused file here as in a game)
  if (!s) {
    return bootScreen(booted.value);
  }
  return (
    <>
      <Title on={false} />
      <InsetReporter />
      <PauseKey />
      <MenuKeys />
      {topBar(s)}
      <pausedPanel.Paused features={PAUSED_FEATURES} />
      <PickerCard />
      <NewGameScreen />
      <MilestoneScreen s={s} />
      <Shop s={s} />
      {statsOpen.value && statsDock()}
      <NetDock />
      <SettingsScreen />
      <LoadConfirm />
      <Controls />
      {leaving.value && <Starting text="Saving…" />}
      <OsModal />
      <TracePanel />
      <AlmanacPanel />
      <LogPanel />
      <CrashPanel />
      <Tooltip />
      <LevelUpModal />
      {cardStack(s)}
    </>
  );
}
